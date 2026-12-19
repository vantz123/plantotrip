import { CarAccess, Category, RoadCondition } from '../types';

export const ROAD_SPEED_KMPH: Record<RoadCondition, number> = {
  Lancar: 30,
  Normal: 22,
  Padat: 14,
};

export const CAR_ACCESS_LABEL: Record<CarAccess, string> = {
  M: 'Mobil mudah',
  S: 'Parkir terbatas',
  K: 'Taksi online / jalan',
};

export const CAR_ACCESS_SHORT: Record<CarAccess, string> = {
  M: 'Mobil OK',
  S: 'Terbatas',
  K: 'Jalan / ojol',
};

export const CATEGORY_LIST: Category[] = [
  'Sejarah',
  'Alam',
  'Keluarga',
  'Belanja',
  'Kafe',
  'Kuliner',
  'Santai',
  'Transit',
];

export const CATEGORY_META: Record<
  Category,
  { emoji: string; bg: string; text: string; gradFrom: string; gradTo: string }
> = {
  Sejarah: { emoji: '🏛️', bg: '#F2E7DC', text: '#5C3010', gradFrom: '#5C3010', gradTo: '#9E6D45' },
  Alam: { emoji: '🌿', bg: '#E0F0EF', text: '#17484B', gradFrom: '#17484B', gradTo: '#479496' },
  Keluarga: { emoji: '🎡', bg: '#E5EEF4', text: '#1F4B6E', gradFrom: '#1F5F86', gradTo: '#5DA0BD' },
  Belanja: { emoji: '🛍️', bg: '#F5E8E2', text: '#6D3428', gradFrom: '#7C4236', gradTo: '#C7856D' },
  Kafe: { emoji: '☕', bg: '#EFE6DC', text: '#4E3424', gradFrom: '#5E402D', gradTo: '#A98365' },
  Kuliner: { emoji: '🍜', bg: '#FDDCC4', text: '#5C3010', gradFrom: '#B35D22', gradTo: '#E0832B' },
  Santai: { emoji: '🌳', bg: '#E0F0EF', text: '#17484B', gradFrom: '#1F7F86', gradTo: '#6AB0AE' },
  Transit: { emoji: '🚄', bg: '#FDDCC4', text: '#5C3010', gradFrom: '#17484B', gradTo: '#E0832B' },
};

export const DAY_PALETTE = [
  { bg: '#FFF7F0', border: '#E8D6C5', badge: '#5C3010', label: 'Pasir' }, // mod 3 === 0
  { bg: '#E0F0EF', border: '#B4D7D6', badge: '#17484B', label: 'Teal' }, // mod 3 === 1
  { bg: '#FDDCC4', border: '#F0BC96', badge: '#C9711E', label: 'Persik' }, // mod 3 === 2
] as const;

export function getDayStyle(day: number) {
  return DAY_PALETTE[Math.max(0, day) % 3];
}

export function rp(amount: number): string {
  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  return 'Rp ' + rounded.toLocaleString('id-ID');
}

export function rpShort(amount: number): string {
  const val = Math.round(Number.isFinite(amount) ? amount : 0);
  if (val >= 1_000_000) {
    const jt = val / 1_000_000;
    return 'Rp ' + (Number.isInteger(jt) ? jt : jt.toFixed(1).replace('.', ',')) + ' jt';
  }
  if (val >= 1_000) return 'Rp ' + Math.round(val / 1_000) + ' rb';
  return 'Rp ' + val;
}

/** Parse "HH:mm" into minutes from 00:00. Supports "24:00" = 1440. */
export function parseTimeToMin(value: string, fallback = 480): number {
  if (!value || typeof value !== 'string') return fallback;
  const parts = value.trim().split(':');
  const hh = Number(parts[0]);
  const mm = Number(parts[1] ?? 0);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return fallback;
  return hh * 60 + mm;
}

/** Format minutes into "HH:mm" with optional "+1 hr" indicator when crossing midnight. */
export function formatMinToTime(totalMin: number, showDayOffset = true): string {
  const rounded = Math.round(totalMin);
  const dayOffset = Math.floor(rounded / 1440);
  const norm = ((rounded % 1440) + 1440) % 1440;
  const hh = String(Math.floor(norm / 60)).padStart(2, '0');
  const mm = String(norm % 60).padStart(2, '0');
  if (showDayOffset && dayOffset > 0) {
    return `${hh}:${mm} (+${dayOffset})`;
  }
  return `${hh}:${mm}`;
}

export function formatDuration(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} mnt`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? `${h} jam` : `${h} jam ${r} mnt`;
}

export function addDaysIso(startIso: string, offsetDays: number): string | undefined {
  if (!startIso) return undefined;
  const d = new Date(startIso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return undefined;
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

const DAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

export function formatDateId(iso: string | undefined): { label: string; ddmmyyyy: string; weekday: number } | undefined {
  if (!iso) return undefined;
  const d = new Date(iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return undefined;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return {
    label: `${DAY_NAMES_ID[d.getDay()]}, ${d.getDate()} ${MONTH_NAMES_ID[d.getMonth()]}`,
    ddmmyyyy: `${dd}/${mm}/${yyyy}`,
    weekday: d.getDay(),
  };
}

export function makeId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function isFoodCategory(cat: Category): boolean {
  return cat === 'Kuliner' || cat === 'Kafe';
}

export function haversineRoadKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  roadFactor = 1.35
): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const x =
    sinLat * sinLat +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * sinLng * sinLng;
  const straight = 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
  return straight * roadFactor;
}

/** Encode arbitrary JSON state safely to URL-friendly base64 */
export function encodeStateToHash(data: unknown): string {
  const json = JSON.stringify(data);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeStateFromHash<T>(hashValue: string): T | null {
  try {
    const clean = hashValue.replace(/^#plan=/, '').trim();
    if (!clean) return null;
    let b64 = clean.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return null;
  }
}

export function parseCoordInput(raw: string): { lat: number; lng: number } | null {
  const match = raw.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!match) return null;
  const lat = parseFloat(match[1]);
  const lng = parseFloat(match[2]);
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 500);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function slugifyFilename(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'rencana-liburan';
}
