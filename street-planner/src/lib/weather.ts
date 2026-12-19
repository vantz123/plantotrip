export interface DailyWeather {
  dateIso: string;
  rainProb: number; // 0..100
  tempMin: number;
  tempMax: number;
  weatherCode: number;
  label: string;
  isRainy: boolean;
}

const WEATHER_LABELS: Record<number, string> = {
  0: 'Cerah',
  1: 'Cerah berawan',
  2: 'Berawan',
  3: 'Mendung',
  45: 'Berkabut',
  51: 'Gerimis ringan',
  53: 'Gerimis',
  55: 'Gerimis lebat',
  61: 'Hujan ringan',
  63: 'Hujan sedang',
  65: 'Hujan lebat',
  80: 'Hujan lokal',
  81: 'Hujan cukup deras',
  82: 'Hujan deras',
  95: 'Badai petir',
};

/**
 * Fetches free 16-day weather forecast from Open-Meteo (no API key required).
 */
export async function fetchTripWeather(
  lat: number,
  lng: number,
  startIso: string,
  days: number
): Promise<Record<string, DailyWeather>> {
  if (!startIso) return {};
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(startIso + 'T00:00:00');
  const diffDays = Math.round((start.getTime() - today.getTime()) / 86_400_000);

  // Open-Meteo covers roughly today - 1 day through today + 15 days
  if (Number.isNaN(diffDays) || diffDays < -1 || diffDays > 15) return {};

  const endDate = new Date(start);
  endDate.setDate(start.getDate() + Math.max(0, Math.min(days - 1, 15 - diffDays)));
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(
      2,
      '0'
    )}`;

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
      `&timezone=Asia%2FJakarta&start_date=${fmt(start)}&end_date=${fmt(endDate)}`;
    const res = await fetch(url);
    if (!res.ok) return {};
    const json = await res.json();
    const daily = json?.daily;
    if (!daily?.time) return {};
    const out: Record<string, DailyWeather> = {};
    daily.time.forEach((dateIso: string, i: number) => {
      const prob = Number(daily.precipitation_probability_max?.[i] ?? 0);
      const code = Number(daily.weather_code?.[i] ?? 0);
      out[dateIso] = {
        dateIso,
        rainProb: prob,
        tempMin: Math.round(Number(daily.temperature_2m_min?.[i] ?? 24)),
        tempMax: Math.round(Number(daily.temperature_2m_max?.[i] ?? 31)),
        weatherCode: code,
        label: WEATHER_LABELS[code] ?? (prob >= 55 ? 'Berpotensi hujan' : 'Berawan'),
        isRainy: prob >= 55 || code >= 61,
      };
    });
    return out;
  } catch {
    return {};
  }
}
