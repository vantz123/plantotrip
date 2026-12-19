const CACHE_KEY = 'jalanin_wiki_img_v1';
const memoryCache = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

let cacheLoaded = false;

function loadCache() {
  if (cacheLoaded) return;
  cacheLoaded = true;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string | null>;
    Object.entries(parsed).forEach(([k, v]) => memoryCache.set(k, v));
  } catch {
    // ignore
  }
}

function persistCache() {
  try {
    const obj: Record<string, string | null> = {};
    memoryCache.forEach((v, k) => {
      obj[k] = v;
    });
    localStorage.setItem(CACHE_KEY, JSON.stringify(obj));
  } catch {
    // ignore quota errors
  }
}

export function getCachedPhotoUrl(key: string): string | null | undefined {
  loadCache();
  if (memoryCache.has(key)) return memoryCache.get(key);
  return undefined;
}

export async function fetchWikiPhoto(key: string, query?: string): Promise<string | null> {
  loadCache();
  if (!query) return null;
  if (memoryCache.has(key)) return memoryCache.get(key) ?? null;
  if (inflight.has(key)) return inflight.get(key)!;

  const task = (async () => {
    let found: string | null = null;
    for (const lang of ['id', 'en']) {
      try {
        const res = await fetch(
          `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
            query
          )}&gsrlimit=1&prop=pageimages&piprop=thumbnail&pithumbsize=600&format=json&origin=*`
        );
        if (!res.ok) continue;
        const json = await res.json();
        const pages = json?.query?.pages;
        if (pages) {
          const first = Object.values(pages)[0] as { thumbnail?: { source?: string } } | undefined;
          if (first?.thumbnail?.source) {
            found = first.thumbnail.source;
            break;
          }
        }
      } catch {
        // continue fallback
      }
    }
    memoryCache.set(key, found);
    persistCache();
    inflight.delete(key);
    return found;
  })();

  inflight.set(key, task);
  return task;
}

/**
 * Fetch image bytes safely for ExcelJS embedding (returns null if CORS or offline blocks it).
 */
export async function fetchImageAsDataBuffer(
  url: string
): Promise<{ buffer: ArrayBuffer; extension: 'jpeg' | 'png' } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, { signal: controller.signal, mode: 'cors' });
    clearTimeout(timer);
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') || '').toLowerCase();
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength < 1000 || buffer.byteLength > 2_500_000) return null;
    if (type.includes('png')) return { buffer, extension: 'png' };
    if (type.includes('jpeg') || type.includes('jpg')) return { buffer, extension: 'jpeg' };
    return null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}
