import { useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  MapPin,
  Plus,
  Star,
  TrainFront,
  Trash2,
  X,
} from 'lucide-react';
import { Destination, Hotel, TripSettings, TripStopSelection } from '../types';
import { haversineRoadKm, makeId, parseCoordInput, rp } from '../lib/utils';
import { googleMapsSearchUrl, tiketHotelUrl, travelokaHotelUrl } from '../lib/links';
import { PhotoBox } from './PhotoBox';

interface HotelsTabProps {
  settings: TripSettings;
  hotels: Hotel[];
  destinations: Destination[];
  stops: TripStopSelection[];
  onSelectHotelForCity: (city: string, hotelId: string) => void;
  onAddCustomHotel: (hotel: Hotel) => void;
  onRemoveCustomHotel: (id: string) => void;
  onInspectHotel: (hotel: Hotel) => void;
}

export function HotelsTab({
  settings,
  hotels,
  destinations,
  stops,
  onSelectHotelForCity,
  onAddCustomHotel,
  onRemoveCustomHotel,
  onInspectHotel,
}: HotelsTabProps) {
  const [cityFilter, setCityFilter] = useState<string>(
    settings.activeCityFilter === 'Semua' ? 'Semua' : settings.activeCityFilter
  );
  const [minStars, setMinStars] = useState<number>(3);
  const [showAdd, setShowAdd] = useState(false);

  const cityList = useMemo(
    () => ['Semua', ...Array.from(new Set(hotels.map((h) => h.city)))],
    [hotels]
  );

  const selectedStopsDest = useMemo(() => {
    const destMap = new Map(destinations.map((d) => [d.id, d]));
    return stops
      .map((s) => destMap.get(s.destinationId))
      .filter((d): d is Destination => Boolean(d));
  }, [destinations, stops]);

  const ranked = useMemo(() => {
    const filtered = hotels.filter((h) => {
      if (cityFilter !== 'Semua' && h.city !== cityFilter) return false;
      if (h.stars < minStars) return false;
      return true;
    });

    const enriched = filtered.map((h) => {
      const sameCityStops = selectedStopsDest.filter((d) => d.city === h.city);
      const avgKm =
        sameCityStops.length > 0
          ? sameCityStops.reduce((s, d) => s + haversineRoadKm(h, d, 1.35), 0) /
            sameCityStops.length
          : null;
      const nearest = destinations
        .filter((d) => d.city === h.city && d.category !== 'Transit')
        .map((d) => ({ name: d.name.split(' (')[0].split(' &')[0], km: haversineRoadKm(h, d, 1.35) }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 2);
      return { hotel: h, avgKm, nearest };
    });

    enriched.sort((a, b) => {
      if (a.avgKm !== null && b.avgKm !== null) return a.avgKm - b.avgKm;
      if (a.avgKm !== null) return -1;
      if (b.avgKm !== null) return 1;
      return a.hotel.city.localeCompare(b.hotel.city) || a.hotel.basePrice - b.hotel.basePrice;
    });

    return enriched;
  }, [hotels, cityFilter, minStars, selectedStopsDest, destinations]);

  return (
    <div className="space-y-4">
      <div className="card-elevated p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
              Hotel & penginapan (bintang 3–5)
            </h2>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Bisa pilih 1 hotel per kota kalau trip-mu multi-kota. Otomatis diurutkan paling dekat ke destinasi pilihanmu.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--color-primary-deep)]"
          >
            <Plus className="h-3.5 w-3.5" /> Tambah hotel
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {cityList.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => setCityFilter(city)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  cityFilter === city
                    ? 'bg-[var(--color-primary-deep)] text-white'
                    : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-primary)]'
                }`}
              >
                {city}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {[3, 4, 5].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setMinStars(st)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  minStars === st
                    ? 'bg-[var(--color-primary)] text-white'
                    : 'bg-[var(--color-accent-soft)] text-[var(--color-warn)]'
                }`}
              >
                {st}★+
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {ranked.map(({ hotel, avgKm, nearest }, idx) => {
          const isCitySelected = settings.selectedHotelIdsByCity[hotel.city] === hotel.id;
          const isDefault = settings.defaultHotelId === hotel.id && !settings.selectedHotelIdsByCity[hotel.city];
          const isSelected = isCitySelected || isDefault;
          const estPrice = hotel.basePrice * settings.seasonMultiplier;

          return (
            <article
              key={hotel.id}
              className={`card-elevated card-hover group flex flex-col p-3.5 ${
                isSelected ? 'border-2 border-[var(--color-primary)] bg-[var(--color-surface-soft)]' : ''
              }`}
            >
              <PhotoBox
                cacheKey={hotel.id}
                query={hotel.wikiQuery}
                imageUrl={hotel.imageUrl}
                fallbackEmoji="🏨"
                cityTag={`${hotel.city} · ${'★'.repeat(hotel.stars)}`}
                alt={hotel.name}
                className="h-36"
              />

              <div className="mt-3 flex items-start justify-between gap-2">
                <h3 className="font-display text-[15.5px] font-bold leading-snug text-[var(--color-ink)]">
                  {hotel.name}
                </h3>
                {hotel.isCustom && (
                  <button
                    type="button"
                    onClick={() => onRemoveCustomHotel(hotel.id)}
                    className="rounded-lg p-1 text-[var(--color-coral-dark)] hover:bg-[var(--color-coral-soft)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-1.5 flex flex-wrap gap-1">
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--color-sun-soft)] px-2 py-0.5 text-[10.5px] font-bold text-[#9A5B00]">
                  <Star className="h-2.5 w-2.5 fill-current" /> Bintang {hotel.stars}
                </span>
                <span className="rounded-full bg-[var(--color-sand)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--color-ink)]">
                  {hotel.city} · {hotel.area}
                </span>
                {avgKm !== null && idx === 0 && cityFilter !== 'Semua' && (
                  <span className="rounded-full bg-[#DCF0E5] px-2 py-0.5 text-[10.5px] font-bold text-[#1C5E3C]">
                    Paling strategis
                  </span>
                )}
              </div>

              <div className="mt-2.5 tabular-nums">
                <span className="font-display text-lg font-bold text-[var(--color-ink)]">
                  {rp(estPrice)}
                </span>
                <span className="text-xs text-[var(--color-muted)]"> / malam</span>
                <div className="text-[11px] text-[var(--color-muted)]">
                  Weekday {rp(hotel.basePrice)} · Peak {rp(hotel.basePrice * 1.6)}
                </div>
              </div>

              <p className="mt-2 text-[12px] leading-relaxed text-[var(--color-muted)]">
                {hotel.note}
              </p>

              {hotel.transitNote && (
                <div className="mt-2 flex items-start gap-1.5 rounded-xl bg-[var(--color-sun-soft)]/70 px-2.5 py-1.5 text-[11px] text-[#7A4A00]">
                  <TrainFront className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{hotel.transitNote}</span>
                </div>
              )}

              <div className="mt-2 space-y-0.5 text-[11.5px] text-[var(--color-muted)]">
                {avgKm !== null && (
                  <p className="font-semibold text-[var(--color-teal-dark)]">
                    Rata-rata ke spot pilihanmu di {hotel.city}: ±{avgKm.toFixed(1)} km
                  </p>
                )}
                {nearest.length > 0 && (
                  <p>Terdekat: {nearest.map((n) => `${n.name} (${n.km.toFixed(1)} km)`).join(', ')}</p>
                )}
                <p>Parkir: {hotel.parkingNote}</p>
              </div>

              <div className="mt-auto pt-3 space-y-2">
                <button
                  type="button"
                  onClick={() => onSelectHotelForCity(hotel.city, hotel.id)}
                  className={`flex h-11 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'bg-[var(--color-primary-deep)] text-white'
                      : 'border border-[var(--color-primary)] text-[var(--color-primary)] hover:bg-[var(--color-primary)] hover:text-white'
                  }`}
                >
                  {isSelected ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Terpilih untuk {hotel.city}
                    </>
                  ) : (
                    `Pilih hotel ${hotel.city}`
                  )}
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-semibold">
                  <button
                    type="button"
                    onClick={() => onInspectHotel(hotel)}
                    className="text-[var(--color-primary)] hover:underline"
                  >
                    Sekitar hotel
                  </button>
                  <a
                    href={travelokaHotelUrl(
                      hotel,
                      settings.startDate,
                      settings.nights,
                      settings.rooms,
                      settings.people
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#0194F3] hover:underline"
                  >
                    Traveloka <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={tiketHotelUrl(hotel, settings.startDate, settings.nights, settings.rooms)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#0064D2] hover:underline"
                  >
                    Tiket.com <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={googleMapsSearchUrl(hotel.name, hotel.city)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-teal)] hover:underline"
                  >
                    <MapPin className="h-3 w-3" /> Maps
                  </a>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {showAdd && (
        <AddHotelModal
          defaultCity={cityFilter === 'Semua' ? 'Bandung' : cityFilter}
          onClose={() => setShowAdd(false)}
          onAdd={(h) => {
            onAddCustomHotel(h);
            onSelectHotelForCity(h.city, h.id);
            setShowAdd(false);
          }}
        />
      )}
    </div>
  );
}

function AddHotelModal({
  defaultCity,
  onClose,
  onAdd,
}: {
  defaultCity: string;
  onClose: () => void;
  onAdd: (hotel: Hotel) => void;
}) {
  const [name, setName] = useState('');
  const [city, setCity] = useState(defaultCity);
  const [area, setArea] = useState('');
  const [stars, setStars] = useState<3 | 4 | 5>(4);
  const [basePrice, setBasePrice] = useState(750000);
  const [coordText, setCoordText] = useState('-6.9147, 107.6098');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const coords = parseCoordInput(coordText);
    if (!name.trim() || !coords) {
      setError('Isi nama hotel dan koordinat valid (contoh: -6.9147, 107.6098).');
      return;
    }
    onAdd({
      id: makeId('hotel'),
      name: name.trim(),
      city: city.trim() || 'Bandung',
      area: area.trim() || 'Pusat Kota',
      stars,
      lat: coords.lat,
      lng: coords.lng,
      basePrice: Math.max(100000, basePrice),
      note: note.trim() || 'Hotel tambahan pilihan sendiri.',
      parkingNote: 'Cek ketersediaan parkir di hotel.',
      isCustom: true,
    });
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-lg font-bold">Tambah Hotel Sendiri</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-[var(--color-muted)] hover:bg-[var(--color-sand)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Nama hotel / villa / guesthouse"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Kota"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Area"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={stars}
              onChange={(e) => setStars(Number(e.target.value) as 3 | 4 | 5)}
              className="rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm"
            >
              <option value={3}>Bintang 3</option>
              <option value={4}>Bintang 4</option>
              <option value={5}>Bintang 5</option>
            </select>
            <input
              type="number"
              min={100000}
              step={50000}
              value={basePrice}
              onChange={(e) => setBasePrice(Number(e.target.value) || 0)}
              placeholder="Harga weekday"
              className="rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <input
            type="text"
            placeholder="Koordinat Lat, Lng dari Google Maps"
            value={coordText}
            onChange={(e) => setCoordText(e.target.value)}
            className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm tabular-nums"
          />
          <input
            type="text"
            placeholder="Catatan (opsional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-xl border border-[var(--color-line)] px-3 py-2 text-sm"
          />
          {error && <p className="text-xs font-semibold text-[var(--color-coral-dark)]">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--color-line)] px-4 py-2 text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[var(--color-coral)] px-4 py-2 text-xs font-semibold text-white"
            >
              Simpan & Pilih
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
