import { useMemo } from 'react';
import {
  Clock,
  ExternalLink,
  MapPin,
  ShoppingBag,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import { Destination, Hotel, TripStopSelection } from '../types';
import { CAR_ACCESS_LABEL, CATEGORY_META, haversineRoadKm, rp } from '../lib/utils';
import { googleMapsSearchUrl } from '../lib/links';
import { PhotoBox } from './PhotoBox';

interface PlaceDetailDrawerProps {
  target: { type: 'dest'; item: Destination } | { type: 'hotel'; item: Hotel } | null;
  allDestinations: Destination[];
  stops: TripStopSelection[];
  daysCount: number;
  seasonMultiplier: number;
  onClose: () => void;
  onSetStopDay: (destId: string, day: number) => void;
  onSelectHotelForCity: (city: string, hotelId: string) => void;
}

function getBestTimeSuggestion(d: Destination): string {
  const note = d.note.toLowerCase();
  if (note.includes('sunset') || note.includes('magrib')) {
    return 'Sore menjelang sunset (16:00 – 18:30)';
  }
  if (note.includes('malam')) {
    return 'Sore sampai malam (17:30 – 21:30)';
  }
  if (note.includes('pagi') || d.openTime <= '07:30') {
    return `Pagi (${d.openTime} – 10:30) biar sejuk dan belum ramai`;
  }
  if (d.category === 'Kafe' || d.category === 'Kuliner') {
    return d.openTime >= '11:00' ? `Siang atau sore (${d.openTime} – 19:00)` : 'Sarapan, makan siang, atau ngopi sore';
  }
  if (d.category === 'Belanja') {
    return 'Siang saat terik atau sore sebagai tempat berteduh';
  }
  return `Antara jam ${d.openTime} – ${d.closeTime}`;
}

export function PlaceDetailDrawer({
  target,
  allDestinations,
  stops,
  daysCount,
  seasonMultiplier,
  onClose,
  onSetStopDay,
  onSelectHotelForCity,
}: PlaceDetailDrawerProps) {
  const stopMap = useMemo(() => new Map(stops.map((s) => [s.destinationId, s])), [stops]);

  const nearbyGroups = useMemo(() => {
    if (!target) return { malls: [], food: [], sights: [] };
    const origin = target.item;
    const excludeId = target.type === 'dest' ? target.item.id : '';

    const ranked = allDestinations
      .filter((d) => d.id !== excludeId && d.category !== 'Transit')
      .map((d) => ({
        dest: d,
        km: Math.round(haversineRoadKm(origin, d, 1.35) * 10) / 10,
      }))
      .filter((x) => x.km <= 15)
      .sort((a, b) => a.km - b.km);

    return {
      malls: ranked.filter((x) => x.dest.category === 'Belanja').slice(0, 3),
      food: ranked.filter((x) => x.dest.category === 'Kuliner' || x.dest.category === 'Kafe').slice(0, 4),
      sights: ranked
        .filter((x) => x.dest.category !== 'Belanja' && x.dest.category !== 'Kuliner' && x.dest.category !== 'Kafe')
        .slice(0, 4),
    };
  }, [target, allDestinations]);

  if (!target) return null;

  const isDest = target.type === 'dest';
  const dest = isDest ? target.item : null;
  const hotel = !isDest ? target.item : null;
  const selectedStop = dest ? stopMap.get(dest.id) : undefined;
  const defaultAddDay = selectedStop?.day ?? 1;

  const renderNearbyRow = (d: Destination, km: number) => {
    const sel = stopMap.get(d.id);
    return (
      <div
        key={d.id}
        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2"
      >
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-[var(--color-ink)]">{d.name}</div>
          <div className="text-[11px] text-[var(--color-ink-soft)] tabular-nums">
            {CATEGORY_META[d.category].emoji} {d.category} · <strong>{km} km</strong> ·{' '}
            {d.costPerPerson > 0 ? rp(d.costPerPerson) : 'Gratis'}
          </div>
        </div>
        {sel ? (
          <span className="shrink-0 rounded-lg bg-[var(--color-primary-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--color-primary-deep)]">
            Hari {sel.day}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onSetStopDay(d.id, defaultAddDay)}
            className="shrink-0 rounded-lg bg-[var(--color-primary)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--color-primary-deep)]"
          >
            + Hari {defaultAddDay}
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      className="no-print fixed inset-0 z-[1050] flex justify-end bg-black/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-[var(--color-line)] bg-[var(--color-bg)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <span className="rounded-full bg-[var(--color-primary-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--color-primary-deep)]">
            {isDest ? 'Info Destinasi & Sekitarnya' : 'Info Hotel & Sekitarnya'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
            aria-label="Tutup detail"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <PhotoBox
          cacheKey={target.item.id}
          query={target.item.wikiQuery}
          imageUrl={target.item.imageUrl}
          category={dest?.category ?? 'Santai'}
          fallbackEmoji={hotel ? '🏨' : undefined}
          cityTag={target.item.city}
          alt={target.item.name}
          className="h-44 shrink-0"
        />

        <h2 className="mt-3.5 font-display text-xl font-bold text-[var(--color-ink)]">
          {target.item.name}
        </h2>
        <p className="mt-0.5 text-xs text-[var(--color-ink-soft)]">
          {target.item.city} · {target.item.area}
        </p>

        {/* Key Details */}
        {dest && (
          <div className="mt-3 space-y-2.5">
            <div className="flex items-start gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3 text-xs">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" />
              <div>
                <div className="font-semibold text-[var(--color-ink)]">Waktu yang pas ke sini</div>
                <div className="text-[var(--color-ink-soft)]">{getBestTimeSuggestion(dest)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-2.5">
                <div className="text-[11px] text-[var(--color-ink-soft)]">Estimasi biaya</div>
                <div className="font-semibold tabular-nums text-[var(--color-ink)]">
                  {dest.costPerPerson > 0 ? `${rp(dest.costPerPerson)} / orang` : 'Gratis'}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-2.5">
                <div className="text-[11px] text-[var(--color-ink-soft)]">Akses & durasi</div>
                <div className="font-semibold text-[var(--color-ink)]">
                  {dest.durationMin} mnt · {CAR_ACCESS_LABEL[dest.carAccess]}
                </div>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-[var(--color-ink-soft)]">{dest.note}</p>

            <div className="flex items-center gap-2 pt-1">
              <select
                value={selectedStop?.day ?? 0}
                onChange={(e) => onSetStopDay(dest.id, Number(e.target.value))}
                className="h-10 flex-1 rounded-xl border border-[var(--color-primary)] bg-[var(--color-surface)] px-3 text-xs font-semibold text-[var(--color-ink)]"
              >
                <option value={0}>Belum dijadwalkan</option>
                {Array.from({ length: daysCount }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Jadwalkan di Hari {i + 1}
                  </option>
                ))}
              </select>
              <a
                href={googleMapsSearchUrl(dest.name, dest.city)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-xs font-semibold text-[var(--color-primary)]"
              >
                <MapPin className="h-3.5 w-3.5" /> Maps <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        )}

        {hotel && (
          <div className="mt-3 space-y-2.5">
            <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3 text-xs">
              <div className="text-[11px] text-[var(--color-ink-soft)]">Perkiraan tarif per malam</div>
              <div className="font-display text-lg font-bold tabular-nums text-[var(--color-ink)]">
                {rp(hotel.basePrice * seasonMultiplier)}
              </div>
              <p className="mt-1 text-[var(--color-ink-soft)]">{hotel.note}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onSelectHotelForCity(hotel.city, hotel.id)}
                className="h-10 flex-1 rounded-xl bg-[var(--color-primary)] text-xs font-semibold text-white hover:bg-[var(--color-primary-deep)]"
              >
                Pilih hotel ini untuk {hotel.city}
              </button>
              <a
                href={googleMapsSearchUrl(hotel.name, hotel.city)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-xs font-semibold text-[var(--color-primary)]"
              >
                Maps <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        )}

        {/* NEARBY SUGGESTIONS GROUPED (Mall, Food, Attractions) */}
        <div className="mt-6 space-y-4 border-t border-[var(--color-line)] pt-4">
          <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-[var(--color-ink)]">
            <Sparkles className="h-4 w-4 text-[var(--color-primary)]" />
            Ada apa aja di sekitar sini?
          </h3>

          {nearbyGroups.malls.length > 0 && (
            <div className="space-y-1.5">
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-soft)]">
                <ShoppingBag className="h-3.5 w-3.5" /> Mall & Belanja terdekat
              </p>
              {nearbyGroups.malls.map((x) => renderNearbyRow(x.dest, x.km))}
            </div>
          )}

          {nearbyGroups.food.length > 0 && (
            <div className="space-y-1.5">
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-soft)]">
                <Utensils className="h-3.5 w-3.5" /> Kuliner & Kafe terdekat
              </p>
              {nearbyGroups.food.map((x) => renderNearbyRow(x.dest, x.km))}
            </div>
          )}

          {nearbyGroups.sights.length > 0 && (
            <div className="space-y-1.5">
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-soft)]">
                <MapPin className="h-3.5 w-3.5" /> Wisata terdekat
              </p>
              {nearbyGroups.sights.map((x) => renderNearbyRow(x.dest, x.km))}
            </div>
          )}

          {nearbyGroups.malls.length === 0 &&
            nearbyGroups.food.length === 0 &&
            nearbyGroups.sights.length === 0 && (
              <p className="text-xs text-[var(--color-ink-soft)]">
                Belum ada spot lain dalam radius 15 km dari titik ini di katalog. Kamu bisa klik peta untuk tambah tempat baru.
              </p>
            )}
        </div>
      </aside>
    </div>
  );
}
