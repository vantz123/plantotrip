import { LOCAL_TRANSPORT_MODES } from '../data/transits';
import {
  BudgetRow,
  BudgetSummary,
  LocalTransportMode,
  PlannedDay,
  TripSettings,
  TripStopSelection,
} from '../types';
import { isFoodCategory } from './utils';

/**
 * Expert budgeting calculation fixing all legacy bugs:
 * - Anti double-count food mode ('auto' reduces daily extra food on days that already include Kuliner/Kafe spots)
 * - Editable emergency fund percentage (0–30%)
 * - Fleet/vehicle capacity aware local transport comparison (e.g. 6 people needs 2 GoCars or 1 MPV)
 * - Multi-city hotel pricing averaged/summed proportionally per active night
 * - Intercity transit (Whoosh / KAI / Travel / Tol) integrated cleanly
 * - Orphan stops (day > settings.days) are NOT silently charged
 */
export function computeBudget(
  settings: TripSettings,
  days: PlannedDay[],
  orphanStops: TripStopSelection[]
): BudgetSummary {
  const people = Math.max(1, settings.people);
  const nights = Math.max(0, settings.nights);
  const rooms = Math.max(1, settings.rooms);
  const usedDays = days.filter((d) => d.stops.length > 0).length;
  const totalKm = days.reduce((sum, d) => sum + d.totalKm, 0);

  // 1. Tickets (non-food, non-transit)
  let ticketCostPerPerson = 0;
  let scheduledFoodPerPerson = 0;
  let autoFoodSavedDays = 0;
  let extraFoodTotal = 0;

  days.forEach((day) => {
    const foodCount = day.stops.filter((s) => isFoodCategory(s.destination.category)).length;
    day.stops.forEach((s) => {
      if (isFoodCategory(s.destination.category)) {
        scheduledFoodPerPerson += s.destination.costPerPerson;
      } else if (s.destination.category !== 'Transit') {
        ticketCostPerPerson += s.destination.costPerPerson;
      }
    });

    if (settings.foodBudgetMode === 'auto') {
      // If a day already has 2+ planned culinary/cafe stops, waive extra daily food budget;
      // if 1 planned stop, cut daily extra in half.
      if (foodCount >= 2) {
        autoFoodSavedDays += 1;
      } else if (foodCount === 1) {
        extraFoodTotal += settings.dailyExtraFood * 0.5 * people;
        autoFoodSavedDays += 0.5;
      } else {
        extraFoodTotal += settings.dailyExtraFood * people;
      }
    } else {
      extraFoodTotal += settings.dailyExtraFood * people;
    }
  });

  const ticketTotal = ticketCostPerPerson * people;
  const foodTotal = scheduledFoodPerPerson * people + extraFoodTotal;

  // 2. Hotels (supports multi-city nights allocation!)
  const nightHotels = days
    .slice(0, Math.max(1, nights))
    .map((d) => d.hotel)
    .filter((h): h is NonNullable<typeof h> => h !== null);

  let hotelBaseTotal = 0;
  if (nights > 0 && nightHotels.length > 0) {
    // If nights > available days, repeat last hotel for remaining nights
    for (let i = 0; i < nights; i++) {
      const h = nightHotels[Math.min(i, nightHotels.length - 1)];
      hotelBaseTotal += h.basePrice * rooms;
    }
  }
  const hotelEstimate = hotelBaseTotal * settings.seasonMultiplier;
  const hotelLow = hotelBaseTotal; // weekday rate
  const hotelHigh = hotelBaseTotal * Math.max(1.5, settings.seasonMultiplier + 0.3);

  // 3. Local transport with capacity multiplier (BUG #7 FIX!)
  const localTransportComparisons = LOCAL_TRANSPORT_MODES.map((mode: LocalTransportMode) => {
    const units = Math.max(1, Math.ceil(people / mode.capacity));
    const cost = usedDays * mode.dailyBasePerUnit * units + totalKm * mode.perKmRate * units;
    return { mode, units, cost, usedDays };
  });

  const activeLocalComp =
    localTransportComparisons.find((c) => c.mode.id === settings.localTransportId) ??
    localTransportComparisons[0];
  const localTransportCost = activeLocalComp.cost;
  const allLocalCosts = localTransportComparisons.map((c) => c.cost);
  const localLow = allLocalCosts.length ? Math.min(...allLocalCosts) * 0.9 : localTransportCost;
  const localHigh = allLocalCosts.length ? Math.max(...allLocalCosts) * 1.15 : localTransportCost;

  // 4. Intercity transit (Whoosh, KAI, Travel, Tol)
  const transitTotal = days.reduce(
    (sum, d) => sum + d.transits.reduce((s, t) => s + t.totalCost, 0),
    0
  );
  const transitLow = transitTotal * 0.85; // promo / early bird
  const transitHigh = transitTotal * 1.25; // peak weekend rate

  const rows: BudgetRow[] = [
    {
      key: 'tiket',
      label: 'Tiket masuk',
      detail: `${people} orang · semua destinasi non-kuliner`,
      estimate: ticketTotal,
      low: ticketTotal,
      high: ticketTotal * 1.15,
    },
    {
      key: 'makan',
      label: 'Makan, kafe & jajan',
      detail:
        settings.foodBudgetMode === 'auto'
          ? `Mode otomatis (hemat double-count ${autoFoodSavedDays} hari)`
          : 'Mode buffer penuh tiap hari',
      estimate: foodTotal,
      low: foodTotal * 0.72,
      high: foodTotal * 1.4,
    },
    {
      key: 'hotel',
      label: 'Hotel & menginap',
      detail: `${nights} malam × ${rooms} kamar (faktor ${settings.seasonMultiplier.toFixed(1)}×)`,
      estimate: hotelEstimate,
      low: hotelLow,
      high: hotelHigh,
    },
    {
      key: 'lokal',
      label: 'Transport lokal',
      detail: `${activeLocalComp.mode.shortName} · ${activeLocalComp.units} armada · ±${totalKm.toFixed(0)} km`,
      estimate: localTransportCost,
      low: localLow,
      high: localHigh,
    },
  ];

  if (transitTotal > 0) {
    rows.push({
      key: 'transit',
      label: 'Antar-kota (Whoosh / KAI / Tol)',
      detail: `${days.reduce((s, d) => s + d.transits.length, 0)} segmen aktif`,
      estimate: transitTotal,
      low: transitLow,
      high: transitHigh,
    });
  }

  const subtotal = rows.reduce((s, r) => s + r.estimate, 0);
  const subtotalLow = rows.reduce((s, r) => s + r.low, 0);
  const subtotalHigh = rows.reduce((s, r) => s + r.high, 0);

  const emgRate = Math.max(0, settings.emergencyPct) / 100;
  const emergencyAmount = subtotal * emgRate;

  const total = subtotal + emergencyAmount;
  const totalLow = subtotalLow * (1 + emgRate);
  const totalHigh = subtotalHigh * (1 + emgRate);

  return {
    rows,
    subtotal,
    emergencyAmount,
    total,
    totalLow,
    totalHigh,
    perPerson: total / people,
    perPersonLow: totalLow / people,
    perPersonHigh: totalHigh / people,
    localTransportComparisons,
    activeLocalUnits: activeLocalComp.units,
    autoFoodSavedDays,
    orphanStopsCount: orphanStops.length,
    transitTotal,
  };
}
