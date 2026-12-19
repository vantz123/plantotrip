import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarRange,
  Check,
  Clock,
  Compass,
  LayoutGrid,
  Moon,
  Sun,
  TrainFront,
  X,
} from 'lucide-react';
import { DESTINATIONS } from './data/destinations';
import { HOTELS } from './data/hotels';
import { TRIP_PRESETS } from './data/presets';
import { computeBudget } from './lib/budget';
import { TripPace, buildItinerary, generateSuggestedItinerary, optimizeDayOrder } from './lib/planner';
import {
  copyToClipboard,
  decodeStateFromHash,
  encodeStateToHash,
  makeId,
  rpShort,
} from './lib/utils';
import { DailyWeather, fetchTripWeather } from './lib/weather';
import {
  Destination,
  Hotel,
  SelectedTransitLeg,
  TripPreset,
  TripSettings,
  TripState,
} from './types';
import { ExploreTab } from './components/ExploreTab';
import { HotelsTab } from './components/HotelsTab';
import { ItineraryBudgetTab } from './components/ItineraryBudgetTab';
import { OverviewTab } from './components/OverviewTab';
import { PlaceDetailDrawer } from './components/PlaceDetailDrawer';
import { TransitTab } from './components/TransitTab';

const STORAGE_KEY = 'street_planner_v2';

const CITY_BANNER_SRC: Record<string, string> = {
  Jakarta: '/banners/jakarta.svg',
  Bandung: '/banners/bandung.svg',
  Surabaya: '/banners/surabaya.svg',
  Yogyakarta: '/banners/yogyakarta.svg',
  Malang: '/banners/malang.svg',
  Bali: '/banners/bali.svg',
};

const START_TIME_OPTIONS = [
  '06:00',
  '06:30',
  '07:00',
  '07:30',
  '08:00',
  '08:30',
  '09:00',
  '09:30',
  '10:00',
];

function buildStateFromPreset(preset: TripPreset): TripState {
  const baseSettings: TripSettings = {
    tripTitle: preset.settings.tripTitle ?? preset.title,
    startDate: '',
    people: preset.settings.people ?? 2,
    days: preset.settings.days ?? 3,
    nights: preset.settings.nights ?? 2,
    rooms: preset.settings.rooms ?? 1,
    startTime: preset.settings.startTime ?? '08:00',
    roadCondition: 'Normal',
    spareTimePct: 25,
    dailyExtraFood: 50000,
    foodBudgetMode: 'auto',
    emergencyPct: 10,
    seasonMultiplier: preset.settings.seasonMultiplier ?? 1.2,
    localTransportId: preset.settings.localTransportId ?? 'online',
    activeCityFilter: preset.settings.activeCityFilter ?? 'Semua',
    selectedHotelIdsByCity: { ...(preset.settings.selectedHotelIdsByCity ?? {}) },
    defaultHotelId: preset.settings.defaultHotelId ?? 'h-bdg-deluxe-braga',
    returnToHotelTimeIncluded: true,
    formulaLocale: 'id',
  };

  const orderByDay = new Map<number, number>();
  const stops = preset.stops.map((s) => {
    const nextOrd = (orderByDay.get(s.day) ?? 0) + 1;
    orderByDay.set(s.day, nextOrd);
    return { destinationId: s.id, day: s.day, order: nextOrd };
  });

  const transits: SelectedTransitLeg[] = preset.transits.map((t) => ({
    ...t,
    id: makeId('tr'),
  }));

  return {
    settings: baseSettings,
    stops,
    transits,
    customDestinations: [],
    customHotels: [],
    activeTab: 'overview',
    presetAppliedId: preset.id,
  };
}

function loadInitialState(): TripState {
  if (window.location.hash.startsWith('#plan=')) {
    const decoded = decodeStateFromHash<Partial<TripState>>(window.location.hash);
    if (decoded && decoded.settings) {
      const base = buildStateFromPreset(TRIP_PRESETS[0]);
      return {
        ...base,
        ...decoded,
        settings: { ...base.settings, ...decoded.settings },
        stops: Array.isArray(decoded.stops) ? decoded.stops : base.stops,
        transits: Array.isArray(decoded.transits) ? decoded.transits : base.transits,
        customDestinations: Array.isArray(decoded.customDestinations) ? decoded.customDestinations : [],
        customHotels: Array.isArray(decoded.customHotels) ? decoded.customHotels : [],
        activeTab: 'itinerary',
      };
    }
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TripState>;
      if (parsed && parsed.settings) {
        const base = buildStateFromPreset(TRIP_PRESETS[0]);
        return {
          ...base,
          ...parsed,
          settings: { ...base.settings, ...parsed.settings },
          stops: Array.isArray(parsed.stops) ? parsed.stops : base.stops,
          transits: Array.isArray(parsed.transits) ? parsed.transits : base.transits,
          customDestinations: Array.isArray(parsed.customDestinations) ? parsed.customDestinations : [],
          customHotels: Array.isArray(parsed.customHotels) ? parsed.customHotels : [],
        };
      }
    }
  } catch {
    // ignore
  }

  // Default: start clean from 0 (TRIP_PRESETS[0] is 'blank')
  return buildStateFromPreset(TRIP_PRESETS[0]);
}

export function App() {
  const [state, setState] = useState<TripState>(loadInitialState);
  const [weatherByDate, setWeatherByDate] = useState<Record<string, DailyWeather>>({});
  const [showIssuesPopover, setShowIssuesPopover] = useState(false);
  const [nearbyTarget, setNearbyTarget] = useState<string | undefined>(undefined);
  const [inspectTarget, setInspectTarget] = useState<
    { type: 'dest'; item: Destination } | { type: 'hotel'; item: Hotel } | null
  >(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('street_planner_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('street_planner_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state]);

  const allDestinations = useMemo(
    () => [...state.customDestinations, ...DESTINATIONS],
    [state.customDestinations]
  );
  const allHotels = useMemo(
    () => [...state.customHotels, ...HOTELS],
    [state.customHotels]
  );

  const itinerary = useMemo(
    () =>
      buildItinerary(
        state.settings,
        state.stops,
        state.transits,
        allDestinations,
        allHotels
      ),
    [state.settings, state.stops, state.transits, allDestinations, allHotels]
  );

  const budget = useMemo(
    () => computeBudget(state.settings, itinerary.days, itinerary.orphanStops),
    [state.settings, itinerary.days, itinerary.orphanStops]
  );

  const weatherAnchor = itinerary.days[0]?.hotel ?? allHotels[0];
  useEffect(() => {
    let alive = true;
    if (!state.settings.startDate || !weatherAnchor) {
      setWeatherByDate({});
      return;
    }
    fetchTripWeather(
      weatherAnchor.lat,
      weatherAnchor.lng,
      state.settings.startDate,
      state.settings.days
    ).then((data) => {
      if (alive) setWeatherByDate(data);
    });
    return () => {
      alive = false;
    };
  }, [state.settings.startDate, state.settings.days, weatherAnchor?.lat, weatherAnchor?.lng]);

  const allIssues = useMemo(() => {
    const items: { day: number; text: string }[] = [];
    itinerary.days.forEach((d) => {
      d.warnings.forEach((w) => items.push({ day: d.day, text: w }));
      d.stops.forEach((s) => {
        s.warnings.forEach((w) =>
          items.push({ day: d.day, text: `${s.destination.name}: ${w}` })
        );
      });
    });
    return items;
  }, [itinerary.days]);

  const bannerCity = useMemo(() => {
    if (
      state.settings.activeCityFilter !== 'Semua' &&
      CITY_BANNER_SRC[state.settings.activeCityFilter]
    ) {
      return state.settings.activeCityFilter;
    }
    const firstCity = itinerary.days.find((d) => d.stops.length > 0)?.stops[0]?.destination.city;
    if (firstCity && CITY_BANNER_SRC[firstCity]) return firstCity;
    return 'Bali';
  }, [state.settings.activeCityFilter, itinerary.days]);

  const bannerImgSrc = CITY_BANNER_SRC[bannerCity] ?? '/banners/bali.svg';

  const updateSettings = (patch: Partial<TripSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const applyPreset = (preset: TripPreset) => {
    const next = buildStateFromPreset(preset);
    setState((prev) => ({
      ...next,
      customDestinations: prev.customDestinations,
      customHotels: prev.customHotels,
      settings: {
        ...next.settings,
        startDate: prev.settings.startDate,
        formulaLocale: prev.settings.formulaLocale,
      },
      activeTab: preset.id === 'blank' ? 'explore' : 'itinerary',
    }));
  };

  const setStopDay = (destinationId: string, day: number) => {
    setState((prev) => {
      const rest = prev.stops.filter((s) => s.destinationId !== destinationId);
      if (day <= 0) return { ...prev, stops: rest };
      const inTarget = rest.filter((s) => s.day === day);
      const maxOrder = inTarget.reduce((m, s) => Math.max(m, s.order), 0);
      return {
        ...prev,
        stops: [...rest, { destinationId, day, order: maxOrder + 1 }],
      };
    });
  };

  const moveStop = (day: number, destinationId: string, dir: -1 | 1) => {
    setState((prev) => {
      const dayItems = prev.stops
        .filter((s) => s.day === day)
        .sort((a, b) => a.order - b.order);
      const idx = dayItems.findIndex((s) => s.destinationId === destinationId);
      const swapIdx = idx + dir;
      if (idx < 0 || swapIdx < 0 || swapIdx >= dayItems.length) return prev;
      const reordered = [...dayItems];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(swapIdx, 0, moved);
      const orderMap = new Map(reordered.map((item, i) => [item.destinationId, i + 1]));
      return {
        ...prev,
        stops: prev.stops.map((s) =>
          s.day === day && orderMap.has(s.destinationId)
            ? { ...s, order: orderMap.get(s.destinationId)! }
            : s
        ),
      };
    });
  };

  const swapWithPlanB = (destinationId: string, planBDestId: string) => {
    setState((prev) => {
      const target = prev.stops.find((s) => s.destinationId === destinationId);
      if (!target) return prev;
      const cleaned = prev.stops.filter(
        (s) => s.destinationId !== destinationId && s.destinationId !== planBDestId
      );
      return {
        ...prev,
        stops: [...cleaned, { destinationId: planBDestId, day: target.day, order: target.order }],
      };
    });
  };

  const updateStopDetails = (
    destinationId: string,
    patch: { customDurationMin?: number; customStartTime?: string; customNote?: string }
  ) => {
    setState((prev) => ({
      ...prev,
      stops: prev.stops.map((s) =>
        s.destinationId === destinationId ? { ...s, ...patch } : s
      ),
    }));
  };

  const generatePlan = (cities: string[], daysCount: number, pace: TripPace, rainSafeOnly: boolean) => {
    const generated = generateSuggestedItinerary({
      cities,
      days: daysCount,
      pace,
      rainSafeOnly,
      allDestinations,
      allHotels,
    });
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        tripTitle: generated.tripTitle,
        days: daysCount,
        nights: generated.nights,
        activeCityFilter: cities.length === 1 ? cities[0] : 'Semua',
        selectedHotelIdsByCity: {
          ...prev.settings.selectedHotelIdsByCity,
          ...generated.selectedHotelIdsByCity,
        },
        defaultHotelId: generated.defaultHotelId,
      },
      stops: generated.stops,
      transits: generated.transits.map((t) => ({ ...t, id: makeId('tr') })),
      activeTab: 'itinerary',
      presetAppliedId: undefined,
    }));
  };

  const optimizeDay = (day: number) => {
    setState((prev) => {
      const dayInfo = itinerary.days.find((d) => d.day === day);
      return {
        ...prev,
        stops: optimizeDayOrder(day, prev.stops, allDestinations, dayInfo?.hotel ?? null),
      };
    });
  };

  const resolveOrphans = (action: 'unschedule' | 'clamp') => {
    setState((prev) => {
      if (action === 'unschedule') {
        return { ...prev, stops: prev.stops.filter((s) => s.day <= prev.settings.days) };
      }
      const maxInLast = prev.stops
        .filter((s) => s.day === prev.settings.days)
        .reduce((m, s) => Math.max(m, s.order), 0);
      let cursor = maxInLast;
      return {
        ...prev,
        stops: prev.stops.map((s) => {
          if (s.day > prev.settings.days) {
            cursor += 1;
            return { ...s, day: prev.settings.days, order: cursor };
          }
          return s;
        }),
      };
    });
  };

  const selectHotelForCity = (city: string, hotelId: string) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        defaultHotelId: hotelId,
        selectedHotelIdsByCity: {
          ...prev.settings.selectedHotelIdsByCity,
          [city]: hotelId,
        },
      },
    }));
  };

  const addCustomDestination = (dest: Destination, assignDay = 0) => {
    setState((prev) => {
      const nextCustom = [dest, ...prev.customDestinations];
      if (assignDay <= 0) {
        return { ...prev, customDestinations: nextCustom };
      }
      const inTarget = prev.stops.filter((s) => s.day === assignDay);
      const maxOrder = inTarget.reduce((m, s) => Math.max(m, s.order), 0);
      return {
        ...prev,
        customDestinations: nextCustom,
        stops: [...prev.stops, { destinationId: dest.id, day: assignDay, order: maxOrder + 1 }],
      };
    });
  };

  const removeCustomDestination = (id: string) => {
    setState((prev) => ({
      ...prev,
      customDestinations: prev.customDestinations.filter((d) => d.id !== id),
      stops: prev.stops.filter((s) => s.destinationId !== id),
    }));
  };

  const addCustomHotel = (hotel: Hotel) => {
    setState((prev) => ({
      ...prev,
      customHotels: [hotel, ...prev.customHotels],
    }));
  };

  const removeCustomHotel = (id: string) => {
    setState((prev) => ({
      ...prev,
      customHotels: prev.customHotels.filter((h) => h.id !== id),
    }));
  };

  const addTransit = (leg: SelectedTransitLeg) => {
    setState((prev) => ({ ...prev, transits: [...prev.transits, leg] }));
  };

  const updateTransit = (id: string, patch: Partial<SelectedTransitLeg>) => {
    setState((prev) => ({
      ...prev,
      transits: prev.transits.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  };

  const removeTransit = (id: string) => {
    setState((prev) => ({ ...prev, transits: prev.transits.filter((t) => t.id !== id) }));
  };

  const copyShareLink = async (): Promise<boolean> => {
    const encoded = encodeStateToHash({
      settings: state.settings,
      stops: state.stops,
      transits: state.transits,
      customDestinations: state.customDestinations,
      customHotels: state.customHotels,
    });
    const url = `${window.location.origin}${window.location.pathname}#plan=${encoded}`;
    return copyToClipboard(url);
  };

  const exportJson = () => JSON.stringify(state, null, 2);

  const importJson = (raw: string): boolean => {
    try {
      const parsed = JSON.parse(raw) as Partial<TripState>;
      if (!parsed.settings || !Array.isArray(parsed.stops)) return false;
      const base = buildStateFromPreset(TRIP_PRESETS[0]);
      setState({
        ...base,
        ...parsed,
        settings: { ...base.settings, ...parsed.settings },
        transits: Array.isArray(parsed.transits) ? parsed.transits : [],
        customDestinations: Array.isArray(parsed.customDestinations) ? parsed.customDestinations : [],
        customHotels: Array.isArray(parsed.customHotels) ? parsed.customHotels : [],
      });
      return true;
    } catch {
      return false;
    }
  };

  const totalScheduledStops = itinerary.days.reduce((s, d) => s + d.stops.length, 0);

  const navItems: {
    id: TripState['activeTab'];
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: string;
  }[] = [
    { id: 'overview', label: 'Atur Trip', shortLabel: 'Atur', icon: <LayoutGrid className="h-4 w-4" /> },
    {
      id: 'explore',
      label: 'Jelajah & Nearby',
      shortLabel: 'Jelajah',
      icon: <Compass className="h-4 w-4" />,
      badge: String(allDestinations.length),
    },
    { id: 'hotels', label: 'Hotel', shortLabel: 'Hotel', icon: <Building2 className="h-4 w-4" /> },
    {
      id: 'transit',
      label: 'Transport',
      shortLabel: 'Transport',
      icon: <TrainFront className="h-4 w-4" />,
      badge: state.transits.filter((t) => t.enabled).length
        ? String(state.transits.filter((t) => t.enabled).length)
        : undefined,
    },
    {
      id: 'itinerary',
      label: 'Finalisasi & Export',
      shortLabel: 'Final',
      icon: <CalendarRange className="h-4 w-4" />,
      badge: totalScheduledStops ? String(totalScheduledStops) : undefined,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--color-bg)] pb-24 md:pb-12">
      {/* Photo Hero Banner (160px mobile / 190px desktop) */}
      <header className="hero-banner h-[150px] md:h-[190px] bg-[var(--color-primary-deep)] text-white">
        <img
          key={bannerImgSrc}
          src={bannerImgSrc}
          alt={`Lanskap ${bannerCity}`}
          className="hero-photo absolute inset-0"
        />
        <div className="relative z-10 mx-auto flex h-full max-w-7xl flex-col justify-end px-4 pb-4 md:px-6 md:pb-5">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FDDCC4]">
                Street Planner · The Free Planner
              </p>
              <h1 className="mt-0.5 truncate font-display text-2xl font-bold leading-tight md:text-[32px]">
                {state.settings.tripTitle}
              </h1>
              <p className="mt-0.5 hidden text-xs text-white/85 sm:block">
                {state.settings.days} hari, {state.settings.people} orang · Bebas atur rute, cari tempat sekitar, dan export bersih ke Excel atau PDF
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {totalScheduledStops > 0 && (
                <div className="rounded-full bg-white/15 px-3.5 py-1.5 text-xs backdrop-blur-md">
                  <span className="text-white/80">Total jadwal </span>
                  <strong className="tabular-nums">{totalScheduledStops} tempat</strong>
                </div>
              )}

              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                title={theme === 'light' ? 'Ganti ke mode gelap' : 'Ganti ke mode terang'}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/25"
              >
                {theme === 'light' ? (
                  <>
                    <Moon className="h-3.5 w-3.5" /> Gelap
                  </>
                ) : (
                  <>
                    <Sun className="h-3.5 w-3.5" /> Terang
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowIssuesPopover((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold backdrop-blur-md transition-colors ${
                  allIssues.length > 0
                    ? 'bg-[var(--color-warn-bg)] text-[var(--color-warn)]'
                    : 'bg-white/18 text-white'
                }`}
              >
                {allIssues.length > 0 ? (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" /> {allIssues.length} perlu dicek
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" /> Aman
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Issues Popover */}
      {showIssuesPopover && (
        <div
          className="no-print fixed inset-0 z-50 flex items-start justify-center bg-black/35 p-4 pt-20"
          onClick={() => setShowIssuesPopover(false)}
        >
          <div className="card-elevated w-full max-w-md p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[var(--color-ink)]">
                {allIssues.length > 0 ? `${allIssues.length} hal perlu dicek` : 'Semua jadwal aman'}
              </h3>
              <button
                type="button"
                onClick={() => setShowIssuesPopover(false)}
                className="rounded-full p-1 text-[var(--color-ink-soft)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {allIssues.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">
                Tidak ada bentrok jam buka, tutup, atau jadwal kelewat malam.
              </p>
            ) : (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto text-xs">
                {allIssues.map((it, idx) => (
                  <li key={idx} className="rounded-xl bg-[var(--color-warn-bg)] px-3 py-2 text-[var(--color-warn)]">
                    <strong>Hari {it.day}:</strong> {it.text}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowIssuesPopover(false);
                  setState((prev) => ({ ...prev, activeTab: 'itinerary' }));
                }}
                className="rounded-xl bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white"
              >
                Lihat di jadwal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Shell: LEFT SIDEBAR + RIGHT WORKSPACE */}
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 pt-5 md:flex-row md:items-start md:px-6">
        {/* LEFT SIDEBAR (Desktop & Tablet) */}
        <aside className="no-print hidden w-[250px] shrink-0 space-y-4 md:sticky md:top-4 md:block">
          <nav className="card-elevated p-2.5 space-y-1">
            {navItems.map((item) => {
              const active = state.activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setState((prev) => ({ ...prev, activeTab: item.id }))}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors duration-200 ${
                    active
                      ? 'bg-[var(--color-primary-deep)] text-white'
                      : 'text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-[var(--color-surface-soft)] text-[var(--color-ink-soft)]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Dynamic Start Time Dropdown ("Scroll" Jam Mulai Harian) */}
          <div className="card-elevated p-4 space-y-3">
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink)]">
                <Clock className="h-3.5 w-3.5 text-[var(--color-primary)]" /> Jam mulai harian
              </label>
              <select
                value={START_TIME_OPTIONS.includes(state.settings.startTime) ? state.settings.startTime : '08:00'}
                onChange={(e) => updateSettings({ startTime: e.target.value })}
                className="h-10 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-soft)] px-3 text-xs font-bold tabular-nums text-[var(--color-primary-deep)]"
              >
                {START_TIME_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    Mulai pukul {t}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-[var(--color-ink-soft)]">
                Ubah jam ini, semua jadwal harian ikut bergeser otomatis.
              </p>
            </div>

            {totalScheduledStops > 0 && (
              <div className="border-t border-[var(--color-line)] pt-3 text-xs space-y-1">
                <div className="flex justify-between text-[var(--color-ink-soft)]">
                  <span>Jarak lokal</span>
                  <strong className="tabular-nums text-[var(--color-ink)]">{itinerary.totalKm.toFixed(0)} km</strong>
                </div>
                <div className="flex justify-between text-[var(--color-ink-soft)]">
                  <span>Perkiraan biaya</span>
                  <strong className="tabular-nums text-[var(--color-primary-deep)]">{rpShort(budget.total)}</strong>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* RIGHT MAIN WORKSPACE */}
        <main className="min-w-0 flex-1">
          {state.activeTab === 'overview' && (
            <OverviewTab
              settings={state.settings}
              budget={budget}
              orphanStops={itinerary.orphanStops}
              activePresetId={state.presetAppliedId}
              availableCities={Array.from(new Set(allDestinations.map((d) => d.city)))}
              totalKm={itinerary.totalKm}
              totalWarnings={allIssues.length}
              onUpdateSettings={updateSettings}
              onApplyPreset={applyPreset}
              onGeneratePlan={generatePlan}
              onResolveOrphans={resolveOrphans}
              onGoToTab={(tab) => setState((prev) => ({ ...prev, activeTab: tab }))}
              onOpenIssuesPopover={() => setShowIssuesPopover(true)}
            />
          )}

          {state.activeTab === 'explore' && (
            <ExploreTab
              settings={state.settings}
              destinations={allDestinations}
              hotels={allHotels}
              stops={state.stops}
              onSetStopDay={setStopDay}
              onAddCustomDestination={(d) => addCustomDestination(d)}
              onRemoveCustomDestination={removeCustomDestination}
              onUpdateSettings={updateSettings}
              onInspectDestination={(item) => setInspectTarget({ type: 'dest', item })}
              initialNearbyAnchor={nearbyTarget}
            />
          )}

          {state.activeTab === 'hotels' && (
            <HotelsTab
              settings={state.settings}
              hotels={allHotels}
              destinations={allDestinations}
              stops={state.stops}
              onSelectHotelForCity={selectHotelForCity}
              onAddCustomHotel={addCustomHotel}
              onRemoveCustomHotel={removeCustomHotel}
              onInspectHotel={(item) => setInspectTarget({ type: 'hotel', item })}
            />
          )}

          {state.activeTab === 'transit' && (
            <TransitTab
              settings={state.settings}
              transits={state.transits}
              onAddTransit={addTransit}
              onUpdateTransit={updateTransit}
              onRemoveTransit={removeTransit}
              onUpdateSettings={updateSettings}
            />
          )}

          {state.activeTab === 'itinerary' && (
            <ItineraryBudgetTab
              settings={state.settings}
              days={itinerary.days}
              budget={budget}
              stops={state.stops}
              destinations={allDestinations}
              hotels={allHotels}
              weatherByDate={weatherByDate}
              onMoveStop={moveStop}
              onSetStopDay={setStopDay}
              onUpdateStopDetails={updateStopDetails}
              onSwapWithPlanB={swapWithPlanB}
              onOptimizeDay={optimizeDay}
              onFindNearbyFromStop={(destId) => {
                setNearbyTarget(`dest:${destId}`);
                setState((prev) => ({ ...prev, activeTab: 'explore' }));
              }}
              onAddCustomDestination={(d, assignDay) => addCustomDestination(d, assignDay)}
              onResetSchedule={() => setState((prev) => ({ ...prev, stops: [] }))}
              onUpdateSettings={updateSettings}
              onCopyShareLink={copyShareLink}
              onExportJson={exportJson}
              onImportJson={importJson}
            />
          )}
        </main>
      </div>

      {/* Place / Hotel Detail & Nearby Inspector Drawer */}
      <PlaceDetailDrawer
        target={inspectTarget}
        allDestinations={allDestinations}
        stops={state.stops}
        daysCount={state.settings.days}
        seasonMultiplier={state.settings.seasonMultiplier}
        onClose={() => setInspectTarget(null)}
        onSetStopDay={setStopDay}
        onSelectHotelForCity={selectHotelForCity}
      />

      {/* Mobile Bottom Navigation */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-5 border-t border-[var(--color-line)] bg-[var(--color-surface)]/95 backdrop-blur-md md:hidden">
        {navItems.map((item) => {
          const active = state.activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setState((prev) => ({ ...prev, activeTab: item.id }))}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition-colors ${
                active ? 'text-[var(--color-primary-deep)]' : 'text-[var(--color-ink-soft)]'
              }`}
            >
              <span
                className={`rounded-full px-2.5 py-0.5 ${
                  active ? 'bg-[var(--color-primary-soft)]' : ''
                }`}
              >
                {item.icon}
              </span>
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Footer */}
      <footer className="no-print mx-auto mt-12 max-w-7xl px-4 text-center text-[11.5px] leading-relaxed text-[var(--color-ink-soft)] md:px-6">
        <p>
          Street Planner (The Free Planner) · Semua harga hotel, tiket wisata, dan transportasi adalah estimasi referensi yang bisa diubah langsung. Cek ulang jam buka dan tarif terbaru sebelum berangkat.
        </p>
      </footer>
    </div>
  );
}

export default App;
