import { Hotel, PlannedDay } from '../types';
import { addDaysIso } from './utils';

const MAX_MAPS_POINTS = 9; // origin + destination + 7 waypoints safely supported on Google Maps URLs

export function googleMapsSearchUrl(name: string, city: string): string {
  const q = city ? `${name}, ${city}` : name;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export function googleMapsEmbedUrl(name: string, city: string): string {
  const q = city ? `${name}, ${city}` : name;
  return `https://maps.google.com/maps?q=${encodeURIComponent(q)}&output=embed`;
}

/**
 * Splits a multi-stop day route into chunks of up to 9 points so Google Maps never truncates stops.
 */
export function googleMapsDayRouteChunks(day: PlannedDay): { label: string; url: string }[] {
  const rawPoints: string[] = [];
  if (day.hotel && day.stops.length > 0 && day.stops[0].destination.city === day.hotel.city) {
    rawPoints.push(`${day.hotel.name}, ${day.hotel.city}`);
  }
  day.stops.forEach((s) => {
    rawPoints.push(`${s.destination.name}, ${s.destination.city}`);
  });
  if (
    day.hotel &&
    day.stops.length > 0 &&
    day.stops[day.stops.length - 1].destination.city === day.hotel.city
  ) {
    rawPoints.push(`${day.hotel.name}, ${day.hotel.city}`);
  }

  if (rawPoints.length === 0) return [];
  if (rawPoints.length === 1) {
    return [{ label: 'Buka Lokasi', url: googleMapsSearchUrl(rawPoints[0], '') }];
  }

  const chunks: { label: string; url: string }[] = [];
  for (let start = 0; start < rawPoints.length - 1; start += MAX_MAPS_POINTS - 1) {
    const slice = rawPoints.slice(start, start + MAX_MAPS_POINTS);
    if (slice.length < 2) continue;
    const origin = encodeURIComponent(slice[0]);
    const destination = encodeURIComponent(slice[slice.length - 1]);
    const waypoints = slice.slice(1, -1).map(encodeURIComponent).join('%7C');
    const url =
      `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${origin}&destination=${destination}` +
      (waypoints ? `&waypoints=${waypoints}` : '');
    chunks.push({
      label: chunks.length === 0 && start + MAX_MAPS_POINTS >= rawPoints.length ? 'Buka Rute Maps' : `Rute Bagian ${chunks.length + 1}`,
      url,
    });
  }
  return chunks;
}

export function googleMapsDayEmbedUrl(day: PlannedDay): string | null {
  const pts = day.stops.map((s) => `${s.destination.name}, ${s.destination.city}`);
  if (pts.length === 0) return null;
  if (pts.length === 1) {
    return googleMapsEmbedUrl(day.stops[0].destination.name, day.stops[0].destination.city);
  }
  const saddr = day.hotel ? `${day.hotel.name}, ${day.hotel.city}` : pts[0];
  const daddrs = day.hotel ? [...pts, `${day.hotel.name}, ${day.hotel.city}`] : pts.slice(1);
  return `https://maps.google.com/maps?saddr=${encodeURIComponent(saddr)}&daddr=${daddrs
    .slice(0, 8)
    .map(encodeURIComponent)
    .join('+to:')}&output=embed`;
}

export function travelokaHotelUrl(
  hotel: Hotel,
  startDate: string,
  nights: number,
  rooms: number,
  adults: number
): string {
  const base = 'https://www.traveloka.com/id-id/hotel/search';
  const q = encodeURIComponent(`${hotel.name} ${hotel.city}`);
  if (startDate) {
    const endDate = addDaysIso(startDate, Math.max(1, nights)) ?? startDate;
    const fmt = (iso: string) => {
      const [y, m, d] = iso.split('-');
      return `${d}-${m}-${y}`;
    };
    return `${base}?spec=${fmt(startDate)}.${fmt(endDate)}.${Math.max(1, nights)}.${Math.max(
      1,
      rooms
    )}.HOTEL_GEO.0.${q}.${Math.max(1, adults)}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(
    `${hotel.name} ${hotel.city} Traveloka`
  )}`;
}

export function tiketHotelUrl(hotel: Hotel, startDate: string, nights: number, rooms: number): string {
  if (startDate) {
    const out = addDaysIso(startDate, Math.max(1, nights)) ?? startDate;
    return `https://www.tiket.com/hotel/search?q=${encodeURIComponent(
      hotel.name + ' ' + hotel.city
    )}&checkin=${startDate}&checkout=${out}&room=${Math.max(1, rooms)}`;
  }
  return `https://www.tiket.com/hotel/search?q=${encodeURIComponent(hotel.name + ' ' + hotel.city)}`;
}

export function travelokaFlightUrl(fromCity: string, toCity: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(
    `tiket pesawat ${fromCity} ke ${toCity} Traveloka`
  )}`;
}
