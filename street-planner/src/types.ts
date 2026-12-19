export type CityId = 'Jakarta' | 'Bandung' | 'Surabaya' | 'Yogyakarta' | 'Malang' | string;

export type Category =
  | 'Sejarah'
  | 'Alam'
  | 'Keluarga'
  | 'Belanja'
  | 'Kafe'
  | 'Kuliner'
  | 'Santai'
  | 'Transit';

export type CarAccess = 'M' | 'S' | 'K'; // M = Mudah, S = Terbatas, K = Taksi online / jalan kaki

export type RoadCondition = 'Lancar' | 'Normal' | 'Padat';

export type FoodBudgetMode = 'auto' | 'fixed';

export type FormulaLocale = 'id' | 'en';

export type TransitModeId =
  | 'whoosh_premium'
  | 'whoosh_business'
  | 'whoosh_first'
  | 'kai_argo'
  | 'shuttle'
  | 'private_car'
  | 'flight';

export interface Destination {
  id: string;
  name: string;
  city: CityId;
  area: string;
  category: Category;
  lat: number;
  lng: number;
  costPerPerson: number; // Rp (tiket atau estimasi jajan/makan per orang)
  durationMin: number;
  openTime: string; // "HH:mm"
  closeTime: string; // "HH:mm" or "24:00"
  is24h?: boolean;
  closedDays?: number[]; // 0=Minggu, 1=Senin, ...
  rainSafe: boolean;
  carAccess: CarAccess;
  note: string;
  planB: string;
  wikiQuery?: string;
  imageUrl?: string;
  isCustom?: boolean;
  tags?: string[];
}

export interface Hotel {
  id: string;
  name: string;
  city: CityId;
  area: string;
  stars: 3 | 4 | 5;
  lat: number;
  lng: number;
  basePrice: number; // weekday rate per room per night
  peakMultiplier?: number;
  note: string;
  parkingNote: string;
  transitNote?: string;
  wikiQuery?: string;
  imageUrl?: string;
  isCustom?: boolean;
}

export interface LocalTransportMode {
  id: 'driver' | 'private' | 'online' | 'motor';
  name: string;
  shortName: string;
  dailyBasePerUnit: number; // Rp/hari/unit
  perKmRate: number; // Rp/km/unit
  capacity: number; // penumpang per armada
  note: string;
}

export interface IntercityRoute {
  id: string;
  fromCity: CityId;
  toCity: CityId;
  title: string;
  distanceKm: number;
  options: IntercityOption[];
}

export interface IntercityOption {
  id: TransitModeId;
  label: string;
  provider: string;
  pricePerPerson: number; // 0 if perVehicle
  pricePerVehicle?: number; // e.g., toll + fuel for private car
  vehicleCapacity?: number;
  railOrDriveMin: number;
  doorToDoorBufferMin: number; // check-in, feeder, transfer
  feederCostPerPerson?: number; // e.g., KA Feeder Padalarang-Bandung (included/0 or transfer)
  feederNote?: string;
  bookingUrl: string;
  departureStation?: string;
  arrivalStation?: string;
  highlights: string[];
  recommended?: boolean;
}

export interface SelectedTransitLeg {
  id: string;
  routeId: string;
  optionId: TransitModeId;
  day: number; // 1..hari
  departureTime: string; // "HH:mm"
  direction: 'outbound' | 'return';
  customPricePerPerson?: number;
  enabled: boolean;
}

export interface TripStopSelection {
  destinationId: string;
  day: number;
  order: number;
  customDurationMin?: number;
  customStartTime?: string; // optional fixed "HH:mm" override
  customNote?: string;
}

export interface TripSettings {
  tripTitle: string;
  startDate: string; // "YYYY-MM-DD" or ""
  people: number;
  days: number;
  nights: number;
  rooms: number;
  startTime: string; // "HH:mm"
  roadCondition: RoadCondition;
  spareTimePct: number; // 0..100
  dailyExtraFood: number; // Rp / orang / hari
  foodBudgetMode: FoodBudgetMode;
  emergencyPct: number; // 0..30
  seasonMultiplier: number; // 1.0 - 2.0
  localTransportId: LocalTransportMode['id'];
  activeCityFilter: string; // "Semua" | CityId
  selectedHotelIdsByCity: Record<string, string>; // primary hotel per city or "__default__"
  defaultHotelId: string;
  returnToHotelTimeIncluded: boolean;
  formulaLocale: FormulaLocale;
}

export interface TripState {
  settings: TripSettings;
  stops: TripStopSelection[];
  transits: SelectedTransitLeg[];
  customDestinations: Destination[];
  customHotels: Hotel[];
  activeTab: 'overview' | 'explore' | 'hotels' | 'transit' | 'itinerary';
  presetAppliedId?: string;
}

export interface PlannedStop {
  destination: Destination;
  day: number;
  order: number;
  legKm: number;
  driveMin: number;
  spareMin: number;
  arrivalMin: number; // minutes from 00:00 of that day (can exceed 1440!)
  endMin: number;
  customDurationMin?: number;
  customStartTime?: string;
  customNote?: string;
  effectiveDurationMin: number;
  warnings: string[];
  autoPlanB?: Destination | null;
  fromLabel: string;
}

export interface PlannedDay {
  day: number;
  dateLabel?: string;
  dateIso?: string;
  weekday?: number;
  cityLabel: string;
  hotel: Hotel | null;
  stops: PlannedStop[];
  transits: {
    leg: SelectedTransitLeg;
    route: IntercityRoute;
    option: IntercityOption;
    departMin: number;
    arriveMin: number;
    unitCost: number;
    totalCost: number;
    unitCount: number;
  }[];
  totalKm: number;
  returnToHotelKm: number;
  returnToHotelMin: number;
  returnArrivalMin: number | null;
  warnings: string[];
}

export interface BudgetRow {
  key: string;
  label: string;
  detail: string;
  estimate: number;
  low: number;
  high: number;
}

export interface BudgetSummary {
  rows: BudgetRow[];
  subtotal: number;
  emergencyAmount: number;
  total: number;
  totalLow: number;
  totalHigh: number;
  perPerson: number;
  perPersonLow: number;
  perPersonHigh: number;
  localTransportComparisons: {
    mode: LocalTransportMode;
    units: number;
    cost: number;
    usedDays: number;
  }[];
  activeLocalUnits: number;
  autoFoodSavedDays: number;
  orphanStopsCount: number;
  transitTotal: number;
}

export interface TripPreset {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  cities: CityId[];
  settings: Partial<TripSettings>;
  stops: { id: string; day: number }[];
  transits: Omit<SelectedTransitLeg, 'id'>[];
}
