import { useEffect, useMemo, useState } from 'react';
import {
  Car,
  CloudRain,
  Compass,
  ExternalLink,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Umbrella,
  X,
} from 'lucide-react';
import {
  CarAccess,
  Category,
  Destination,
  Hotel,
  TripSettings,
  TripStopSelection,
} from '../types';
import {
  CAR_ACCESS_LABEL,
  CATEGORY_LIST,
  CATEGORY_META,
  DAY_PALETTE,
  haversineRoadKm,
  makeId,
  parseCoordInput,
  rp,
} from '../lib/utils';
import { googleMapsEmbedUrl, googleMapsSearchUrl } from '../lib/links';
import { InteractiveMap } from './InteractiveMap';
import { PhotoBox } from './PhotoBox';

interface ExploreTabProps {
  settings: TripSettings;
  destinations: Destination[];
  hotels: Hotel[];
  stops: TripStopSelection[];
  onSetStopDay: (destinationId: string, day: number) => void;
  onAddCustomDestination: (dest: Destination) => void;
  onRemoveCustomDestination: (id: string) => void;
  onUpdateSettings: (patch: Partial<TripSettings>) => void;
  onInspectDestination: (dest: Destination) => void;
  initialNearbyAnchor?: string;
}

export function ExploreTab({
  settings,
  destinations,
  hotels,
  stops,
  onSetStopDay,
  onAddCustomDestination,
  onRemoveCustomDestination,
  onUpdateSettings,
  onInspectDestination,
  initialNearbyAnchor,
}: ExploreTabProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Semua');
  const [carOnly, setCarOnly] = useState(false);
  const [rainSafeOnly, setRainSafeOnly] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);
  const [unscheduledOnly, setUnscheduledOnly] = useState(false);
  const [showMap, setShowMap] = useState(true);
  const [embedId, setEmbedId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [clickedCoords, setClickedCoords] = useState<string | null>(null);

  // Nearby mode
  const [nearbyAnchor, setNearbyAnchor] = useState<string>(initialNearbyAnchor || 'off'); // 'off' | 'gps' | 'hotel:<id>' | 'dest:<id>'
  const [nearbyRadiusKm, setNearbyRadiusKm] = useState<number>(5);
  const [gpsCoord, setGpsCoord] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');

  // Auto "Nearby Suggestion" after picking a destination!
  const [lastPicked, setLastPicked] = useState<{ dest: Destination; day: number } | null>(null);

  useEffect(() => {
    if (initialNearbyAnchor) {
      setNearbyAnchor(initialNearbyAnchor);
    }
  }, [initialNearbyAnchor]);

  const cityList = useMemo(
    () => ['Semua', ...Array.from(new Set(destinations.map((d) => d.city)))],
    [destinations]
  );

  const stopMap = useMemo(
    () => new Map(stops.map((s) => [s.destinationId, s])),
    [stops]
  );

  const selectedHotelIds = useMemo(() => {
    const ids = new Set<string>();
    if (settings.defaultHotelId) ids.add(settings.defaultHotelId);
    Object.values(settings.selectedHotelIdsByCity).forEach((id) => ids.add(id));
    return ids;
  }, [settings.defaultHotelId, settings.selectedHotelIdsByCity]);

  const activeAnchorPoint = useMemo(() => {
    if (nearbyAnchor === 'off') return null;
    if (nearbyAnchor === 'gps') {
      return gpsCoord ? { lat: gpsCoord.lat, lng: gpsCoord.lng, label: 'Lokasi saya (GPS)' } : null;
    }
    if (nearbyAnchor.startsWith('hotel:')) {
      const h = hotels.find((x) => x.id === nearbyAnchor.slice(6));
      return h ? { lat: h.lat, lng: h.lng, label: h.name } : null;
    }
    if (nearbyAnchor.startsWith('dest:')) {
      const d = destinations.find((x) => x.id === nearbyAnchor.slice(5));
      return d ? { lat: d.lat, lng: d.lng, label: d.name } : null;
    }
    return null;
  }, [nearbyAnchor, gpsCoord, hotels, destinations]);

  const requestGps = () => {
    if (!navigator.geolocation) {
      setGpsError('Browser tidak mendukung GPS.');
      return;
    }
    setGpsLoading(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoord({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setNearbyAnchor('gps');
        setGpsLoading(false);
        onUpdateSettings({ activeCityFilter: 'Semua' });
      },
      () => {
        setGpsError('Izin lokasi ditolak / tidak tersedia.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: false, timeout: 6000 }
    );
  };

  const handleSelectDay = (dest: Destination, day: number) => {
    onSetStopDay(dest.id, day);
    if (day > 0) {
      setLastPicked({ dest, day });
    } else if (lastPicked?.dest.id === dest.id) {
      setLastPicked(null);
    }
  };

  // Top 4 nearest unscheduled destinations from the just-picked destination
  const postPickNearby = useMemo(() => {
    if (!lastPicked) return [];
    const anchor = lastPicked.dest;
    return destinations
      .filter((d) => d.id !== anchor.id && !stopMap.has(d.id) && d.category !== 'Transit')
      .map((d) => ({
        dest: d,
        km: Math.round(haversineRoadKm(anchor, d, 1.35) * 10) / 10,
      }))
      .filter((x) => x.km <= 12)
      .sort((a, b) => a.km - b.km)
      .slice(0, 4);
  }, [lastPicked, destinations, stopMap]);

  const filteredWithDist = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = destinations
      .map((d) => {
        const distKm = activeAnchorPoint
          ? Math.round(haversineRoadKm(activeAnchorPoint, d, 1.35) * 10) / 10
          : null;
        return { dest: d, distKm };
      })
      .filter(({ dest: d, distKm }) => {
        if (activeAnchorPoint && distKm !== null && distKm > nearbyRadiusKm) {
          return false;
        }
        if (
          !activeAnchorPoint &&
          settings.activeCityFilter !== 'Semua' &&
          d.city !== settings.activeCityFilter
        ) {
          return false;
        }
        if (categoryFilter !== 'Semua' && d.category !== categoryFilter) return false;
        if (carOnly && d.carAccess === 'K') return false;
        if (rainSafeOnly && !d.rainSafe) return false;
        if (freeOnly && d.costPerPerson > 0) return false;
        if (unscheduledOnly && stopMap.has(d.id)) return false;
        if (q) {
          const hay = `${d.name} ${d.city} ${d.area} ${d.category} ${d.note} ${d.planB}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    if (activeAnchorPoint) {
      list.sort((a, b) => (a.distKm ?? 999) - (b.distKm ?? 999));
    }
    return list;
  }, [
    destinations,
    activeAnchorPoint,
    nearbyRadiusKm,
    settings.activeCityFilter,
    categoryFilter,
    carOnly,
    rainSafeOnly,
    freeOnly,
    unscheduledOnly,
    search,
    stopMap,
  ]);

  const filtered = useMemo(() => filteredWithDist.map((x) => x.dest), [filteredWithDist]);

  const filteredHotels = useMemo(
    () =>
      settings.activeCityFilter === 'Semua' || activeAnchorPoint
        ? hotels
        : hotels.filter((h) => h.city === settings.activeCityFilter),
    [hotels, settings.activeCityFilter, activeAnchorPoint]
  );

  const primaryHotel = hotels.find((h) => h.id === settings.defaultHotelId) ?? hotels[0];

  return (
    <div className="space-y-4">
      {/* Search & Filter Card */}
      <div className="card-elevated p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--color-ink-soft)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari tempat, area, Whoosh, kafe, kuliner..."
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-soft)] pr-9 pl-10 text-sm text-[var(--color-ink)] focus:border-[var(--color-primary)] focus:bg-[var(--color-surface)] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-[var(--color-ink-soft)] hover:bg-[var(--color-line)]/40"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMap((v) => !v)}
              className={`inline-flex h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                showMap
                  ? 'border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary-deep)]'
                  : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              {showMap ? 'Sembunyi peta' : 'Tampilkan peta'}
            </button>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[var(--color-primary)] bg-[var(--color-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--color-primary-deep)]"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah tempat
            </button>
          </div>
        </div>

        {/* City Pills */}
        <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {cityList.map((city) => {
            const on = !activeAnchorPoint && settings.activeCityFilter === city;
            return (
              <button
                key={city}
                type="button"
                onClick={() => {
                  setNearbyAnchor('off');
                  onUpdateSettings({ activeCityFilter: city });
                }}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  on
                    ? 'bg-[var(--color-primary-deep)] text-white'
                    : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]'
                }`}
              >
                {city === 'Bandung' ? 'Bandung (+Whoosh)' : city}
              </button>
            );
          })}
        </div>

        {/* Nearby Radius Filter Bar */}
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface-soft)] px-3 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary-deep)]">
            <Compass className="h-3.5 w-3.5" /> Cari terdekat (Nearby):
          </span>

          <button
            type="button"
            onClick={requestGps}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              nearbyAnchor === 'gps'
                ? 'bg-[var(--color-primary)] text-white'
                : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-primary)]'
            }`}
          >
            <LocateFixed className="h-3 w-3" />
            {gpsLoading ? 'Mencari GPS...' : 'Sekitar saya'}
          </button>

          {primaryHotel && (
            <button
              type="button"
              onClick={() =>
                setNearbyAnchor(
                  nearbyAnchor === `hotel:${primaryHotel.id}` ? 'off' : `hotel:${primaryHotel.id}`
                )
              }
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                nearbyAnchor === `hotel:${primaryHotel.id}`
                  ? 'bg-[var(--color-primary)] text-white'
                  : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-primary)]'
              }`}
            >
              Dekat {primaryHotel.name.split(' ')[0]}
            </button>
          )}

          {lastPicked && (
            <button
              type="button"
              onClick={() =>
                setNearbyAnchor(
                  nearbyAnchor === `dest:${lastPicked.dest.id}` ? 'off' : `dest:${lastPicked.dest.id}`
                )
              }
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                nearbyAnchor === `dest:${lastPicked.dest.id}`
                  ? 'bg-[var(--color-primary)] text-white'
                  : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-primary)]'
              }`}
            >
              Dekat {lastPicked.dest.name.split(' ')[0]}
            </button>
          )}

          <select
            value={nearbyAnchor}
            onChange={(e) => setNearbyAnchor(e.target.value)}
            aria-label="Titik pusat nearby"
            className="max-w-[200px] rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1 text-xs font-medium text-[var(--color-ink)]"
          >
            <option value="off">Pilih titik acuan lain...</option>
            {stops.map((s) => {
              const d = destinations.find((x) => x.id === s.destinationId);
              if (!d) return null;
              return (
                <option key={d.id} value={`dest:${d.id}`}>
                  Dekat {d.name}
                </option>
              );
            })}
            {hotels.slice(0, 12).map((h) => (
              <option key={h.id} value={`hotel:${h.id}`}>
                Hotel: {h.name}
              </option>
            ))}
          </select>

          {activeAnchorPoint && (
            <div className="flex items-center gap-1">
              {[2, 5, 10, 25].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setNearbyRadiusKm(r)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                    nearbyRadiusKm === r
                      ? 'bg-[var(--color-primary-deep)] text-white'
                      : 'bg-[var(--color-surface)] text-[var(--color-ink-soft)] ring-1 ring-[var(--color-line)]'
                  }`}
                >
                  {r} km
                </button>
              ))}
              <button
                type="button"
                onClick={() => setNearbyAnchor('off')}
                className="ml-1 text-xs font-semibold text-[var(--color-warn)] hover:underline"
              >
                Reset
              </button>
            </div>
          )}
          {gpsError && <span className="text-[11px] text-[var(--color-warn)]">{gpsError}</span>}
        </div>

        {/* Category + Smart Chips */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {['Semua', ...CATEGORY_LIST].map((cat) => {
            const on = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  on
                    ? 'bg-[var(--color-primary)] text-white'
                    : 'bg-[var(--color-primary-soft)] text-[var(--color-primary-deep)] hover:opacity-85'
                }`}
              >
                {cat === 'Semua' ? 'Semua kategori' : `${CATEGORY_META[cat as Category].emoji} ${cat}`}
              </button>
            );
          })}
          <span className="mx-1 h-4 w-px bg-[var(--color-line)]" />
          <button
            type="button"
            onClick={() => setCarOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              carOnly
                ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
            }`}
          >
            <Car className="h-3 w-3" /> Mobil masuk
          </button>
          <button
            type="button"
            onClick={() => setRainSafeOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              rainSafeOnly
                ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
            }`}
          >
            <Umbrella className="h-3 w-3" /> Aman hujan
          </button>
          <button
            type="button"
            onClick={() => setFreeOnly((v) => !v)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              freeOnly
                ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
            }`}
          >
            Gratis
          </button>
          <button
            type="button"
            onClick={() => setUnscheduledOnly((v) => !v)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              unscheduledOnly
                ? 'border-[var(--color-primary-deep)] bg-[var(--color-primary-deep)] text-white'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
            }`}
          >
            Belum dijadwalkan
          </button>
        </div>
      </div>

      {/* AUTO NEARBY SUGGESTIONS RIGHT AFTER PICKING A DESTINATION! */}
      {lastPicked && postPickNearby.length > 0 && (
        <section className="rounded-2xl border border-[var(--color-primary)]/40 bg-[var(--color-surface-soft)] p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--color-primary)]" />
              <p className="text-xs font-semibold text-[var(--color-ink)]">
                Baru masuk Hari {lastPicked.day}: <strong>{lastPicked.dest.name}</strong> — sekalian mampir ke yang terdekat?
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLastPicked(null)}
              className="rounded-full p-1 text-[var(--color-ink-soft)] hover:bg-[var(--color-line)]/40"
              aria-label="Tutup saran terdekat"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {postPickNearby.map(({ dest, km }) => (
              <div
                key={dest.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-[var(--color-ink)]">{dest.name}</div>
                  <div className="text-[11px] text-[var(--color-ink-soft)] tabular-nums">
                    {CATEGORY_META[dest.category].emoji} {dest.category} · <strong>{km} km</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectDay(dest, lastPicked.day)}
                  className="shrink-0 rounded-lg bg-[var(--color-primary)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--color-primary-deep)]"
                >
                  + H{lastPicked.day}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Interactive Map (click anywhere on map to add custom spot!) */}
      {showMap && (
        <InteractiveMap
          destinations={filtered}
          hotels={filteredHotels}
          stops={stops}
          selectedHotelIds={selectedHotelIds}
          seasonMultiplier={settings.seasonMultiplier}
          activeCity={settings.activeCityFilter}
          onMapClick={(lat, lng) => {
            setClickedCoords(`${lat}, ${lng}`);
            setShowAddModal(true);
          }}
          nearbyCircle={
            activeAnchorPoint
              ? {
                  lat: activeAnchorPoint.lat,
                  lng: activeAnchorPoint.lng,
                  radiusKm: nearbyRadiusKm,
                  label: activeAnchorPoint.label,
                }
              : null
          }
        />
      )}

      {/* Results count */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[var(--color-ink-soft)]">
        <span>
          Menampilkan <strong className="text-[var(--color-ink)]">{filtered.length}</strong> tempat
          {activeAnchorPoint
            ? ` dalam radius ${nearbyRadiusKm} km dari ${activeAnchorPoint.label}`
            : settings.activeCityFilter !== 'Semua'
              ? ` di ${settings.activeCityFilter}`
              : ' se-Pulau Jawa'}
        </span>
        <span>Pilih hari lewat dropdown — langsung muncul saran tempat terdekatnya.</span>
      </div>

      {/* Destination Cards Grid */}
      {filtered.length === 0 ? (
        <div className="card-elevated p-10 text-center">
          <p className="font-display text-lg font-bold text-[var(--color-ink)]">
            Belum ada tempat di radius atau filter ini
          </p>
          <p className="mt-1 text-sm text-[var(--color-ink-soft)]">
            Coba perluas radius km, ubah filter, atau tambah tempat sendiri.
          </p>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Tambah tempat sendiri
          </button>
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredWithDist.map(({ dest: d, distKm }) => {
            const sel = stopMap.get(d.id);
            const catMeta = CATEGORY_META[d.category];
            const palette = sel ? DAY_PALETTE[sel.day % 3] : null;
            const isEmbedOpen = embedId === d.id;

            return (
              <article
                key={d.id}
                className={`card-elevated card-hover group flex flex-col p-3.5 ${
                  sel ? 'border-2 border-[var(--color-primary)] bg-[var(--color-surface-soft)]' : ''
                }`}
              >
                <PhotoBox
                  cacheKey={d.id}
                  query={d.wikiQuery}
                  imageUrl={d.imageUrl}
                  category={d.category}
                  cityTag={d.city}
                  alt={d.name}
                  className="h-36"
                />

                <div className="mt-3 flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectDestination(d)}
                    className="text-left font-display text-[15.5px] font-bold leading-snug text-[var(--color-ink)] hover:text-[var(--color-primary)]"
                  >
                    {d.name}
                  </button>
                  {sel && palette && (
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold"
                      style={{ background: palette.bg, color: palette.badge }}
                    >
                      H{sel.day} #{sel.order}
                    </span>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap gap-1">
                  <span
                    className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                    style={{ background: catMeta.bg, color: catMeta.text }}
                  >
                    {catMeta.emoji} {d.category}
                  </span>
                  <span className="rounded-full bg-[var(--color-surface-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--color-ink)] ring-1 ring-[var(--color-line)]">
                    {d.city} · {d.area}
                  </span>
                  {distKm !== null && (
                    <span className="rounded-full bg-[var(--color-primary-soft)] px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--color-primary-deep)]">
                      {distKm} km
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                      d.carAccess === 'M'
                        ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary-deep)]'
                        : 'bg-[var(--color-accent-soft)] text-[var(--color-warn)]'
                    }`}
                  >
                    {CAR_ACCESS_LABEL[d.carAccess]}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[var(--color-ink-soft)] tabular-nums">
                  <span className="font-semibold text-[var(--color-ink)]">
                    {d.costPerPerson > 0 ? `${rp(d.costPerPerson)}/org` : 'Gratis'}
                  </span>
                  <span>·</span>
                  <span>{d.durationMin} mnt</span>
                  <span>·</span>
                  <span>{d.is24h ? '24 jam' : `${d.openTime}–${d.closeTime}`}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5">
                    {d.rainSafe ? (
                      <>
                        <Umbrella className="h-3 w-3 text-[var(--color-primary)]" /> Indoor/aman
                      </>
                    ) : (
                      <>
                        <CloudRain className="h-3 w-3 text-[var(--color-warn)]" /> Outdoor
                      </>
                    )}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-[var(--color-ink-soft)]">
                  {d.note}
                </p>

                <div className="mt-2 rounded-xl bg-[var(--color-accent-soft)]/60 px-2.5 py-1.5 text-[11.5px] text-[var(--color-warn)]">
                  <strong>Plan B:</strong> {d.planB}
                </div>

                <div className="mt-auto space-y-2 pt-3">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Pilih hari untuk ${d.name}`}
                      value={sel?.day ?? 0}
                      onChange={(e) => handleSelectDay(d, Number(e.target.value))}
                      className={`h-10 flex-1 rounded-xl border px-2.5 text-xs font-semibold focus:outline-none ${
                        sel
                          ? 'border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary-deep)]'
                          : 'border-[var(--color-line)] bg-[var(--color-surface-soft)] text-[var(--color-ink)]'
                      }`}
                    >
                      <option value={0}>Belum dijadwalkan</option>
                      {Array.from({ length: settings.days }, (_, idx) => (
                        <option key={idx + 1} value={idx + 1}>
                          Masuk Hari {idx + 1}
                        </option>
                      ))}
                    </select>
                    {d.isCustom && (
                      <button
                        type="button"
                        onClick={() => onRemoveCustomDestination(d.id)}
                        title="Hapus tempat custom"
                        className="rounded-xl border border-[var(--color-line)] bg-[var(--color-warn-bg)] p-2 text-[var(--color-warn)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => onInspectDestination(d)}
                      className="text-[var(--color-primary)] hover:underline"
                    >
                      Info & sekitar
                    </button>
                    <div className="flex items-center gap-3">
                      <a
                        href={googleMapsSearchUrl(d.name, d.city)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--color-ink-soft)] hover:text-[var(--color-primary)]"
                      >
                        <MapPin className="h-3.5 w-3.5" /> Maps <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setEmbedId(isEmbedOpen ? null : d.id)}
                        className="text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                      >
                        {isEmbedOpen ? 'Tutup' : 'Peta'}
                      </button>
                    </div>
                  </div>

                  {isEmbedOpen && (
                    <div className="overflow-hidden rounded-xl border border-[var(--color-line)]">
                      <iframe
                        title={`Peta ${d.name}`}
                        loading="lazy"
                        src={googleMapsEmbedUrl(d.name, d.city)}
                        className="h-44 w-full border-0"
                      />
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showAddModal && (
        <AddDestinationModal
          defaultCity={settings.activeCityFilter === 'Semua' ? 'Bandung' : settings.activeCityFilter}
          initialCoords={clickedCoords ?? undefined}
          days={settings.days}
          onClose={() => {
            setShowAddModal(false);
            setClickedCoords(null);
          }}
          onAdd={(dest, addToDay) => {
            onAddCustomDestination(dest);
            if (addToDay > 0) handleSelectDay(dest, addToDay);
            setShowAddModal(false);
            setClickedCoords(null);
          }}
        />
      )}
    </div>
  );
}

interface AddDestinationModalProps {
  defaultCity: string;
  initialCoords?: string;
  days: number;
  onClose: () => void;
  onAdd: (dest: Destination, addToDay: number) => void;
}

function AddDestinationModal({
  defaultCity,
  initialCoords,
  days,
  onClose,
  onAdd,
}: AddDestinationModalProps) {
  const [name, setName] = useState('');
  const [city, setCity] = useState(defaultCity);
  const [area, setArea] = useState('');
  const [category, setCategory] = useState<Category>('Kuliner');
  const [coordText, setCoordText] = useState(initialCoords || '-6.9175, 107.6191');
  const [cost, setCost] = useState(50000);
  const [duration, setDuration] = useState(75);
  const [openTime, setOpenTime] = useState('09:00');
  const [closeTime, setCloseTime] = useState('21:00');
  const [rainSafe, setRainSafe] = useState(true);
  const [carAccess, setCarAccess] = useState<CarAccess>('S');
  const [planB, setPlanB] = useState('');
  const [note, setNote] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [assignDay, setAssignDay] = useState(0);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !city.trim()) {
      setError('Nama tempat dan kota wajib diisi.');
      return;
    }
    const coords = parseCoordInput(coordText);
    if (!coords) {
      setError('Format koordinat tidak valid. Contoh: -6.9175, 107.6191 (klik kanan di Google Maps).');
      return;
    }
    onAdd(
      {
        id: makeId('custom'),
        name: name.trim(),
        city: city.trim(),
        area: area.trim() || 'Pusat Kota',
        category,
        lat: coords.lat,
        lng: coords.lng,
        costPerPerson: Math.max(0, cost),
        durationMin: Math.max(15, duration),
        openTime,
        closeTime,
        rainSafe,
        carAccess,
        note: note.trim() || 'Destinasi tambahan pilihan sendiri.',
        planB: planB.trim() || 'Kafe / mal indoor terdekat',
        imageUrl: imageUrl.trim() || undefined,
        isCustom: true,
      },
      assignDay
    );
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 shadow-xl md:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="font-display text-xl font-bold text-[var(--color-ink)]">
              Tambah destinasi sendiri
            </h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Bebas kota mana aja (Semarang, Solo, Banyuwangi, Bali, dll).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--color-ink-soft)] hover:bg-[var(--color-surface-soft)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Nama tempat *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Lawang Sewu Semarang"
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm focus:border-[var(--color-primary)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Kota *
            </label>
            <input
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Area / kecamatan
            </label>
            <input
              type="text"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="Contoh: Dago / Simpang Lima"
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Kategori
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as Category)}
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
            >
              {CATEGORY_LIST.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Akses mobil
            </label>
            <select
              value={carAccess}
              onChange={(e) => setCarAccess(e.target.value as CarAccess)}
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
            >
              <option value="M">Mobil mudah</option>
              <option value="S">Parkir terbatas</option>
              <option value="K">Sebaiknya taksi online / jalan</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Koordinat Lat, Lng (klik kanan di Google Maps)
            </label>
            <input
              type="text"
              value={coordText}
              onChange={(e) => setCoordText(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums"
            />
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Biaya / orang (Rp)
            </label>
            <input
              type="number"
              min={0}
              step={5000}
              value={cost}
              onChange={(e) => setCost(Number(e.target.value) || 0)}
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums"
            />
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Durasi (menit)
            </label>
            <input
              type="number"
              min={15}
              step={15}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) || 60)}
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums"
            />
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Jam buka
            </label>
            <input
              type="time"
              value={openTime}
              onChange={(e) => setOpenTime(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Jam tutup
            </label>
            <input
              type="time"
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              URL gambar langsung (opsional)
            </label>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://.../foto.jpg"
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Plan B kalau hujan
            </label>
            <input
              type="text"
              value={planB}
              onChange={(e) => setPlanB(e.target.value)}
              placeholder="Kafe / mall terdekat"
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Langsung masuk hari?
            </label>
            <select
              value={assignDay}
              onChange={(e) => setAssignDay(Number(e.target.value))}
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
            >
              <option value={0}>Simpan dulu (Belum)</option>
              {Array.from({ length: days }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Hari {i + 1}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
              Catatan singkat
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Tips parkir, antrean, menu wajib, dll."
              className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
            />
          </div>

          <label className="sm:col-span-2 flex cursor-pointer items-center gap-2 pt-1 text-xs font-medium text-[var(--color-ink)]">
            <input
              type="checkbox"
              checked={rainSafe}
              onChange={(e) => setRainSafe(e.target.checked)}
              className="h-4 w-4 accent-[var(--color-primary)]"
            />
            Aman dikunjungi saat hujan (indoor / beratap)
          </label>

          {error && (
            <div className="sm:col-span-2 rounded-xl bg-[var(--color-warn-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-warn)]">
              {error}
            </div>
          )}

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-xl border border-[var(--color-line)] px-4 text-xs font-semibold text-[var(--color-ink)]"
            >
              Batal
            </button>
            <button
              type="submit"
              className="h-11 rounded-xl bg-[var(--color-primary)] px-5 text-xs font-semibold text-white hover:bg-[var(--color-primary-deep)]"
            >
              Simpan destinasi
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
