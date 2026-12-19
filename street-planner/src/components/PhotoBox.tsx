import { useEffect, useState } from 'react';
import { fetchWikiPhoto, getCachedPhotoUrl } from '../lib/images';
import { CATEGORY_META } from '../lib/utils';
import { Category } from '../types';

interface PhotoBoxProps {
  cacheKey: string;
  query?: string;
  imageUrl?: string;
  category?: Category;
  fallbackEmoji?: string;
  alt: string;
  className?: string;
  cityTag?: string;
}

export function PhotoBox({
  cacheKey,
  query,
  imageUrl,
  category = 'Santai',
  fallbackEmoji,
  alt,
  className = 'h-36',
  cityTag,
}: PhotoBoxProps) {
  const [src, setSrc] = useState<string | null>(() => {
    if (imageUrl) return imageUrl;
    const cached = getCachedPhotoUrl(cacheKey);
    return cached ?? null;
  });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (imageUrl) {
      setSrc(imageUrl);
      return;
    }
    const cached = getCachedPhotoUrl(cacheKey);
    if (cached !== undefined) {
      setSrc(cached);
      return;
    }
    let alive = true;
    if (query) {
      fetchWikiPhoto(cacheKey, query).then((url) => {
        if (alive && url) setSrc(url);
      });
    }
    return () => {
      alive = false;
    };
  }, [cacheKey, query, imageUrl]);

  const meta = CATEGORY_META[category];
  const emoji = fallbackEmoji ?? meta.emoji;

  return (
    <div
      className={`relative overflow-hidden rounded-xl select-none ${className}`}
      style={{
        background: `linear-gradient(135deg, ${meta.gradFrom} 0%, ${meta.gradTo} 100%)`,
      }}
      aria-label={alt}
    >
      {src && !failed ? (
        <>
          <img
            src={src}
            alt={alt}
            loading="lazy"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/45 to-transparent" />
          <span className="pointer-events-none absolute right-2 bottom-1.5 rounded bg-black/40 px-1.5 py-0.5 text-[10px] font-medium text-white/95 backdrop-blur-xs">
            {imageUrl ? 'Foto custom' : 'Wikipedia'}
          </span>
        </>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-white/95">
          <span className="text-3xl drop-shadow-xs">{emoji}</span>
          <span className="text-[11px] font-medium tracking-wide opacity-90">{cityTag || category}</span>
        </div>
      )}
    </div>
  );
}
