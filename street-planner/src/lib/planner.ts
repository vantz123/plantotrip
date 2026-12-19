import { INTERCITY_ROUTES } from '../data/transits';
import {
  Destination,
  Hotel,
  PlannedDay,
  PlannedStop,
  SelectedTransitLeg,
  TripSettings,
  TripStopSelection,
} from '../types';
import {
  ROAD_SPEED_KMPH,
  addDaysIso,
  formatDateId,
  formatMinToTime,
  haversineRoadKm,
  parseTimeToMin,
} from './utils';

const DAY_NAME_FULL = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function computeLegMinutes(
  km: number,
  speedKmph: number,
  spareTimePct: number
): { driveMin: number; spareMin: number } {
  if (km <= 0.15) return { driveMin: 5, spareMin: 5 };
  const rawDrive = Math.max(5, Math.round((km / Math.max(8, speedKmph)) * 60));
  const spareMin = Math.max(8, Math.round((rawDrive * Math.max(0, spareTimePct)) / 100));
  return { driveMin: rawDrive, spareMin };
}

export function resolveHotelForCity(
  city: string | undefined,
  hotels: Hotel[],
  settings: TripSettings
): Hotel | null {
  if (city && settings.selectedHotelIdsByCity[city]) {
    const found = hotels.find((h) => h.id === settings.selectedHotelIdsByCity[city]);
    if (found) return found;
  }
  const fallback = hotels.find((h) => h.id === settings.defaultHotelId);
  if (fallback) return fallback;
  if (city) {
    const sameCity = hotels.find((h) => h.city === city);
    if (sameCity) return sameCity;
  }
  return hotels[0] ?? null;
}

export function findAutoPlanB(dest: Destination, allDestinations: Destination[]): Destination | null {
  if (dest.rainSafe) return null;
  const sameCityArea = allDestinations.find(
    (d) =>
      d.id !== dest.id &&
      d.rainSafe &&
      d.city === dest.city &&
      d.area.toLowerCase() === dest.area.toLowerCase() &&
      d.category !== 'Transit'
  );
  if (sameCityArea) return sameCityArea;
  const sameCity = allDestinations.find(
    (d) => d.id !== dest.id && d.rainSafe && d.city === dest.city && d.category !== 'Transit'
  );
  if (sameCity) return sameCity;
  return (
    allDestinations.find((d) => d.id !== dest.id && d.rainSafe && d.category !== 'Transit') ?? null
  );
}

/**
 * Pure itinerary computation fixing all legacy bugs:
 * - Calculates inter-stop leg distance/time & explicit return-to-hotel time
 * - Handles midnight rollover (+1 day)
 * - Properly handles 24h vs specific open/close HH:mm + closedDays
 * - Detects orphan stops assigned to day > settings.days (returned separately)
 * - Integrates intercity transit legs (e.g., Whoosh!) into the daily plan
 */
export function buildItinerary(
  settings: TripSettings,
  selections: TripStopSelection[],
  transits: SelectedTransitLeg[],
  allDestinations: Destination[],
  allHotels: Hotel[]
): {
  days: PlannedDay[];
  totalKm: number;
  orphanStops: TripStopSelection[];
  totalWarnings: number;
} {
  const destMap = new Map(allDestinations.map((d) => [d.id, d]));
  const speed = ROAD_SPEED_KMPH[settings.roadCondition] ?? 22;
  const startBaseMin = parseTimeToMin(settings.startTime, 480);

  const orphanStops = selections.filter(
    (s) => s.day > settings.days && destMap.has(s.destinationId)
  );

  const days: PlannedDay[] = [];
  let grandTotalKm = 0;
  let totalWarnings = 0;

  for (let day = 1; day <= settings.days; day++) {
    const dateIso = addDaysIso(settings.startDate, day - 1);
    const dateInfo = formatDateId(dateIso);

    const daySelections = selections
      .filter((s) => s.day === day && destMap.has(s.destinationId))
      .sort((a, b) => a.order - b.order);

    const dayDestList = daySelections.map((s) => destMap.get(s.destinationId)!);

    // Determine primary non-transit city for this day
    const cityCounts = new Map<string, number>();
    dayDestList.forEach((d) => {
      if (d.category !== 'Transit') {
        cityCounts.set(d.city, (cityCounts.get(d.city) ?? 0) + 1);
      }
    });
    let primaryCity = dayDestList[0]?.city;
    let maxCount = 0;
    cityCounts.forEach((cnt, city) => {
      if (cnt > maxCount) {
        maxCount = cnt;
        primaryCity = city;
      }
    });

    const uniqueCities = Array.from(new Set(dayDestList.map((d) => d.city)));
    const cityLabel =
      uniqueCities.length > 0 ? uniqueCities.join(' → ') : settings.activeCityFilter !== 'Semua' ? settings.activeCityFilter : 'Fleksibel';

    const hotel = resolveHotelForCity(primaryCity, allHotels, settings);

    // Compute intercity transit legs scheduled on this day
    const dayTransits = transits
      .filter((leg) => leg.enabled && leg.day === day)
      .map((leg) => {
        const route = INTERCITY_ROUTES.find((r) => r.id === leg.routeId);
        const option = route?.options.find((o) => o.id === leg.optionId);
        if (!route || !option) return null;
        const departMin = parseTimeToMin(leg.departureTime, 510);
        const arriveMin = departMin + option.railOrDriveMin + option.doorToDoorBufferMin;
        const isPerVehicle = Boolean(option.pricePerVehicle && option.pricePerVehicle > 0);
        const unitCount = isPerVehicle
          ? Math.max(1, Math.ceil(settings.people / (option.vehicleCapacity ?? 6)))
          : settings.people;
        const unitBase =
          leg.customPricePerPerson !== undefined
            ? leg.customPricePerPerson
            : isPerVehicle
              ? option.pricePerVehicle!
              : option.pricePerPerson + (option.feederCostPerPerson ?? 0);
        const totalCost = unitBase * unitCount;
        return { leg, route, option, departMin, arriveMin, unitCost: unitBase, totalCost, unitCount };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.departMin - b.departMin);

    let cursorMin = startBaseMin;
    let prevPoint: { lat: number; lng: number; name: string; city: string } | null = hotel
      ? { lat: hotel.lat, lng: hotel.lng, name: hotel.name, city: hotel.city }
      : null;

    let dayKm = 0;
    const plannedStops: PlannedStop[] = [];
    const dayWarnings: string[] = [];

    daySelections.forEach((sel, idx) => {
      const dest = destMap.get(sel.destinationId)!;
      const warnings: string[] = [];

      let legKm = 0;
      let driveMin = 0;
      let spareMin = 0;
      let fromLabel = prevPoint ? prevPoint.name : 'Titik awal';

      if (prevPoint) {
        const dist = haversineRoadKm(prevPoint, dest, 1.35);
        // If jumping >50 km between different cities (intercity transit leg like Whoosh/KAI),
        // don't count intercity highway driving inside local city km!
        if (dist > 55 && prevPoint.city !== dest.city) {
          legKm = 0;
          const matchingTransit = dayTransits.find(
            (t) =>
              (t.route.fromCity === prevPoint!.city && t.route.toCity === dest.city) ||
              (t.route.toCity === prevPoint!.city && t.route.fromCity === dest.city)
          );
          if (matchingTransit) {
            driveMin = matchingTransit.option.railOrDriveMin;
            spareMin = matchingTransit.option.doorToDoorBufferMin;
            fromLabel = `${prevPoint.city} (${matchingTransit.option.label})`;
            if (matchingTransit.departMin > cursorMin) {
              cursorMin = matchingTransit.departMin;
            }
          } else {
            driveMin = Math.round((dist / 65) * 60);
            spareMin = 15;
            warnings.push(
              `Loncat kota (${prevPoint.city} → ${dest.city}, ±${Math.round(dist)} km) — tambah opsi Transit Antar-Kota biar budget & waktu pas.`
            );
          }
        } else {
          legKm = Math.round(dist * 10) / 10;
          const timing = computeLegMinutes(legKm, speed, settings.spareTimePct);
          driveMin = timing.driveMin;
          spareMin = timing.spareMin;
          dayKm += legKm;
        }
      }

      const effectiveDuration =
        sel.customDurationMin && sel.customDurationMin >= 10
          ? sel.customDurationMin
          : dest.durationMin;

      let arrivalMin = idx === 0 && !prevPoint ? cursorMin : cursorMin + driveMin + spareMin;
      if (sel.customStartTime) {
        const fixedMin = parseTimeToMin(sel.customStartTime, -1);
        if (fixedMin >= 0) {
          arrivalMin = fixedMin;
        }
      }
      const endMin = arrivalMin + effectiveDuration;

      // Check closed weekday
      if (dateInfo && dest.closedDays && dest.closedDays.includes(dateInfo.weekday)) {
        warnings.push(`Perhatian: biasanya tutup hari ${DAY_NAME_FULL[dateInfo.weekday]}.`);
      }

      // Check open/close hours (skip for 24h)
      if (!dest.is24h) {
        const openMin = parseTimeToMin(dest.openTime, 0);
        let closeMin = parseTimeToMin(dest.closeTime, 1440);
        if (closeMin <= openMin) closeMin += 1440; // overnight venue
        const arrMod = arrivalMin % 1440;
        if (arrivalMin < 1440 && arrMod < openMin - 5) {
          warnings.push(`Tiba terlalu pagi (buka ${dest.openTime}).`);
        }
        if (endMin > closeMin && closeMin < 1440) {
          warnings.push(`Melewati jam tutup (${dest.closeTime}).`);
        }
      }

      if (endMin >= 1440) {
        warnings.push(`Selesai lewat tengah malam (${formatMinToTime(endMin)}).`);
      } else if (endMin >= 22 * 60 + 30 && dest.category !== 'Kuliner' && dest.category !== 'Transit') {
        warnings.push('Jadwal sudah cukup larut malam.');
      }

      totalWarnings += warnings.length;

      plannedStops.push({
        destination: dest,
        day,
        order: idx + 1,
        legKm,
        driveMin,
        spareMin,
        arrivalMin,
        endMin,
        customDurationMin: sel.customDurationMin,
        customStartTime: sel.customStartTime,
        customNote: sel.customNote,
        effectiveDurationMin: effectiveDuration,
        warnings,
        autoPlanB: findAutoPlanB(dest, allDestinations),
        fromLabel,
      });

      cursorMin = endMin;
      prevPoint = { lat: dest.lat, lng: dest.lng, name: dest.name, city: dest.city };
    });

    // Return-to-hotel calculation (BUG #1 FIX!)
    let returnToHotelKm = 0;
    let returnToHotelMin = 0;
    let returnArrivalMin: number | null = null;
    if (plannedStops.length > 0 && hotel && prevPoint) {
      const lastDist = haversineRoadKm(prevPoint, hotel, 1.35);
      // Only calculate return-to-hotel if same city or within 55km
      if (lastDist <= 55 || prevPoint.city === hotel.city) {
        returnToHotelKm = Math.round(lastDist * 10) / 10;
        const timing = computeLegMinutes(returnToHotelKm, speed, settings.spareTimePct);
        returnToHotelMin = timing.driveMin + timing.spareMin;
        returnArrivalMin = cursorMin + (settings.returnToHotelTimeIncluded ? returnToHotelMin : 0);
        dayKm += returnToHotelKm;
      }
    }

    if (plannedStops.length > 8) {
      dayWarnings.push(`Jadwal cukup padat (${plannedStops.length} tempat) — pastikan jam istirahat cukup.`);
      totalWarnings += 1;
    }

    dayKm = Math.round(dayKm * 10) / 10;
    grandTotalKm += dayKm;

    days.push({
      day,
      dateIso,
      dateLabel: dateInfo?.label,
      weekday: dateInfo?.weekday,
      cityLabel,
      hotel,
      stops: plannedStops,
      transits: dayTransits,
      totalKm: dayKm,
      returnToHotelKm,
      returnToHotelMin,
      returnArrivalMin,
      warnings: dayWarnings,
    });
  }

  return {
    days,
    totalKm: Math.round(grandTotalKm * 10) / 10,
    orphanStops,
    totalWarnings,
  };
}

/**
 * Nearest-neighbor route optimizer inside one day (keeps transit stations anchored sensibly).
 * User clicks button once to tidy up zig-zagging — NO drag and drop required!
 */
export function optimizeDayOrder(
  day: number,
  selections: TripStopSelection[],
  allDestinations: Destination[],
  anchorHotel: Hotel | null
): TripStopSelection[] {
  const destMap = new Map(allDestinations.map((d) => [d.id, d]));
  const inDay = selections
    .filter((s) => s.day === day && destMap.has(s.destinationId))
    .sort((a, b) => a.order - b.order);

  if (inDay.length <= 2) return selections;

  const remaining = [...inDay];
  const ordered: TripStopSelection[] = [];

  // Keep first stop if it's a Transit station (e.g. Whoosh arrival)
  const firstIsTransit = destMap.get(remaining[0].destinationId)?.category === 'Transit';
  let currentPoint: { lat: number; lng: number } | null = anchorHotel
    ? { lat: anchorHotel.lat, lng: anchorHotel.lng }
    : null;

  if (firstIsTransit) {
    const first = remaining.shift()!;
    ordered.push(first);
    const d = destMap.get(first.destinationId)!;
    currentPoint = { lat: d.lat, lng: d.lng };
  }

  // Pull off any trailing transit station so it stays at the end
  let trailingTransit: TripStopSelection | null = null;
  if (remaining.length > 0) {
    const lastDest = destMap.get(remaining[remaining.length - 1].destinationId);
    if (lastDest?.category === 'Transit') {
      trailingTransit = remaining.pop()!;
    }
  }

  while (remaining.length > 0) {
    let bestIdx = 0;
    if (currentPoint) {
      let bestDist = Infinity;
      remaining.forEach((s, i) => {
        const d = destMap.get(s.destinationId)!;
        const dist = haversineRoadKm(currentPoint!, d, 1);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      });
    }
    const picked = remaining.splice(bestIdx, 1)[0];
    ordered.push(picked);
    const pd = destMap.get(picked.destinationId)!;
    currentPoint = { lat: pd.lat, lng: pd.lng };
  }

  if (trailingTransit) ordered.push(trailingTransit);

  const newOrderMap = new Map(ordered.map((s, idx) => [s.destinationId, idx + 1]));

  return selections.map((s) =>
    s.day === day && newOrderMap.has(s.destinationId)
      ? { ...s, order: newOrderMap.get(s.destinationId)! }
      : s
  );
}

export type TripPace = 'santai' | 'pas' | 'padat';

/**
 * Smart Trip Suggestion Generator:
 * Given chosen cities, trip duration (e.g. 7 days / 1 week), and pace,
 * produces a balanced daily plan combining sightseeing + kuliner/kafe + nearby clustering,
 * and auto-attaches Whoosh transit when both Jakarta & Bandung are included.
 */
export function generateSuggestedItinerary(params: {
  cities: string[];
  days: number;
  pace: TripPace;
  rainSafeOnly?: boolean;
  allDestinations: Destination[];
  allHotels: Hotel[];
}): {
  stops: TripStopSelection[];
  transits: Omit<SelectedTransitLeg, 'id'>[];
  selectedHotelIdsByCity: Record<string, string>;
  defaultHotelId: string;
  tripTitle: string;
  nights: number;
} {
  const { cities, days, pace, rainSafeOnly = false, allDestinations, allHotels } = params;
  const safeDays = Math.min(14, Math.max(1, Math.round(days)));
  const activeCities = cities.length > 0 ? cities : ['Jakarta', 'Bandung'];
  const stopsPerDay = pace === 'santai' ? 3 : pace === 'padat' ? 5 : 4;

  // Allocate days evenly across selected cities (respecting order)
  const dayCities: string[] = [];
  if (activeCities.length >= safeDays) {
    for (let i = 0; i < safeDays; i++) dayCities.push(activeCities[i]);
  } else {
    const base = Math.floor(safeDays / activeCities.length);
    const rem = safeDays % activeCities.length;
    activeCities.forEach((c, idx) => {
      const count = base + (idx < rem ? 1 : 0);
      for (let k = 0; k < count; k++) dayCities.push(c);
    });
  }

  // Pick a balanced mid-to-upscale default hotel for each city
  const selectedHotelIdsByCity: Record<string, string> = {};
  activeCities.forEach((city) => {
    const cityHotels = allHotels
      .filter((h) => h.city === city)
      .sort((a, b) => a.basePrice - b.basePrice);
    if (cityHotels.length > 0) {
      // Pick middle option for realistic balance
      const pick = cityHotels[Math.min(cityHotels.length - 1, Math.floor(cityHotels.length / 2))];
      selectedHotelIdsByCity[city] = pick.id;
    }
  });

  const usedIds = new Set<string>();
  const resultStops: TripStopSelection[] = [];

  for (let d = 1; d <= safeDays; d++) {
    const city = dayCities[d - 1];
    const pool = allDestinations.filter(
      (dest) =>
        dest.city === city &&
        dest.category !== 'Transit' &&
        !usedIds.has(dest.id) &&
        (!rainSafeOnly || dest.rainSafe)
    );

    const sightseeing = pool.filter(
      (x) => x.category !== 'Kuliner' && x.category !== 'Kafe'
    );
    const foodSpots = pool.filter(
      (x) => x.category === 'Kuliner' || x.category === 'Kafe'
    );

    // Balance: ~60% sightseeing + ~40% kuliner/kafe per day
    const targetFood = stopsPerDay >= 5 ? 2 : stopsPerDay >= 3 ? 1 : 1;
    const pickedDay: Destination[] = [];

    // First anchor spot (prefer earliest opening / iconic)
    const sortedSight = [...sightseeing].sort((a, b) => {
      const aOpen = parseTimeToMin(a.openTime, 480);
      const bOpen = parseTimeToMin(b.openTime, 480);
      return aOpen - bOpen;
    });
    if (sortedSight.length > 0) {
      const anchor = sortedSight.shift()!;
      pickedDay.push(anchor);
      usedIds.add(anchor.id);
    } else if (foodSpots.length > 0) {
      const anchor = foodSpots.shift()!;
      pickedDay.push(anchor);
      usedIds.add(anchor.id);
    }

    // Pick remaining sightseeing nearest to last anchor
    while (pickedDay.length < Math.max(1, stopsPerDay - targetFood) && sortedSight.length > 0) {
      const ref = pickedDay[pickedDay.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      sortedSight.forEach((cand, i) => {
        const dist = haversineRoadKm(ref, cand, 1);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      });
      const chosen = sortedSight.splice(bestIdx, 1)[0];
      pickedDay.push(chosen);
      usedIds.add(chosen.id);
    }

    // Add nearest kuliner/kafe spots to end or middle
    let addedFood = 0;
    while (addedFood < targetFood && pickedDay.length < stopsPerDay && foodSpots.length > 0) {
      const ref = pickedDay[pickedDay.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      foodSpots.forEach((cand, i) => {
        const dist = haversineRoadKm(ref, cand, 1);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      });
      const chosen = foodSpots.splice(bestIdx, 1)[0];
      pickedDay.push(chosen);
      usedIds.add(chosen.id);
      addedFood++;
    }

    // Top up if pool still has any unused stops
    const leftovers = pool.filter((x) => !usedIds.has(x.id));
    while (pickedDay.length < stopsPerDay && leftovers.length > 0) {
      const ref = pickedDay[pickedDay.length - 1];
      const next = leftovers.shift()!;
      if (ref) {
        pickedDay.push(next);
        usedIds.add(next.id);
      }
    }

    pickedDay.forEach((dest, idx) => {
      resultStops.push({
        destinationId: dest.id,
        day: d,
        order: idx + 1,
      });
    });
  }

  // Auto-attach Whoosh / KAI transit legs when consecutive days switch cities!
  const transits: Omit<SelectedTransitLeg, 'id'>[] = [];
  for (let d = 1; d < safeDays; d++) {
    const fromCity = dayCities[d - 1];
    const toCity = dayCities[d];
    if (fromCity === toCity) continue;
    const match = INTERCITY_ROUTES.find(
      (r) =>
        (r.fromCity === fromCity && r.toCity === toCity) ||
        (r.fromCity === toCity && r.toCity === fromCity)
    );
    if (match) {
      const recOpt = match.options.find((o) => o.recommended) ?? match.options[0];
      const isReturn = match.fromCity === toCity && match.toCity === fromCity;
      transits.push({
        routeId: match.id,
        optionId: recOpt.id,
        day: d + 1,
        departureTime: '08:30',
        direction: isReturn ? 'return' : 'outbound',
        enabled: true,
      });
    }
  }

  // If Jakarta + Bandung only, add Whoosh return on the last day for convenience
  const hasJkt = activeCities.includes('Jakarta');
  const hasBdg = activeCities.includes('Bandung');
  if (hasJkt && hasBdg && activeCities.length === 2 && dayCities[safeDays - 1] === 'Bandung') {
    transits.push({
      routeId: 'jkt-bdg',
      optionId: 'whoosh_premium',
      day: safeDays,
      departureTime: '17:30',
      direction: 'return',
      enabled: true,
    });
  }

  const labelDays = safeDays === 7 ? '1 Minggu (7H6M)' : `${safeDays}H${Math.max(0, safeDays - 1)}M`;
  return {
    stops: resultStops,
    transits,
    selectedHotelIdsByCity,
    defaultHotelId:
      selectedHotelIdsByCity[activeCities[0]] ?? allHotels[0]?.id ?? 'h-bdg-deluxe-braga',
    tripTitle: `Saran Trip ${labelDays} · ${activeCities.join(' – ')}`,
    nights: Math.max(0, safeDays - 1),
  };
}

/** Optional live OSRM road distance check (free, public demo server, graceful fallback). */
export async function fetchOsrmDayDistanceKm(
  points: { lat: number; lng: number }[]
): Promise<{ km: number; minutes: number } | null> {
  if (points.length < 2) return null;
  const coords = points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coords}?overview=false`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = await res.json();
    const route = json?.routes?.[0];
    if (!route) return null;
    return {
      km: Math.round((route.distance / 1000) * 10) / 10,
      minutes: Math.round(route.duration / 60),
    };
  } catch {
    clearTimeout(timer);
    return null;
  }
}
