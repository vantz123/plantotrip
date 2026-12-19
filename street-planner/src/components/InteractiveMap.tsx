import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Destination, Hotel, TripStopSelection } from '../types';
import { googleMapsSearchUrl } from '../lib/links';
import { CAR_ACCESS_LABEL, DAY_PALETTE, rp } from '../lib/utils';

interface InteractiveMapProps {
  destinations: Destination[];
  hotels: Hotel[];
  stops: TripStopSelection[];
  selectedHotelIds: Set<string>;
  seasonMultiplier: number;
  activeCity?: string;
  heightClass?: string;
  showRoutes?: boolean;
  nearbyCircle?: { lat: number; lng: number; radiusKm: number; label: string } | null;
  onMapClick?: (lat: number, lng: number) => void;
}

const CITY_CENTER: Record<string, [number, number]> = {
  Jakarta: [-6.19, 106.82],
  Bandung: [-6.91, 107.61],
  Surabaya: [-7.265, 112.74],
  Yogyakarta: [-7.79, 110.37],
  Malang: [-7.92, 112.57],
  Bali: [-8.55, 115.21],
};

export function InteractiveMap({
  destinations,
  hotels,
  stops,
  selectedHotelIds,
  seasonMultiplier,
  activeCity = 'Semua',
  heightClass = 'h-72 md:h-80',
  showRoutes = true,
  nearbyCircle = null,
  onMapClick,
}: InteractiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  // Initialize Leaflet ONCE (fixes legacy duplicate map init bug!)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const center = CITY_CENTER[activeCity] ?? [-7.5, 111.5];
    const map = L.map(containerRef.current, {
      center,
      zoom: activeCity === 'Semua' ? 6 : 12,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onMapClickRef.current) {
        onMapClickRef.current(
          Math.round(e.latlng.lat * 10000) / 10000,
          Math.round(e.latlng.lng * 10000) / 10000
        );
      }
    });
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-draw markers & route polylines cleanly whenever data changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds: [number, number][] = [];
    const stopMap = new Map(stops.map((s) => [s.destinationId, s]));

    if (nearbyCircle) {
      L.circle([nearbyCircle.lat, nearbyCircle.lng], {
        radius: nearbyCircle.radiusKm * 1000,
        color: '#0B8F90',
        weight: 2,
        dashArray: '5, 5',
        fillColor: '#0B8F90',
        fillOpacity: 0.08,
      })
        .bindPopup(`<strong>Radius ${nearbyCircle.radiusKm} km</strong><br>dari ${nearbyCircle.label}`)
        .addTo(group);
      bounds.push([nearbyCircle.lat, nearbyCircle.lng]);
    }

    // Draw connecting route polylines per day
    if (showRoutes) {
      const byDay = new Map<number, { lat: number; lng: number; order: number }[]>();
      destinations.forEach((d) => {
        const sel = stopMap.get(d.id);
        if (!sel) return;
        const list = byDay.get(sel.day) ?? [];
        list.push({ lat: d.lat, lng: d.lng, order: sel.order });
        byDay.set(sel.day, list);
      });
      byDay.forEach((pts, day) => {
        pts.sort((a, b) => a.order - b.order);
        if (pts.length >= 2) {
          const palette = DAY_PALETTE[day % 3];
          L.polyline(
            pts.map((p) => [p.lat, p.lng]),
            {
              color: palette.badge,
              weight: 3,
              opacity: 0.72,
              dashArray: '6, 6',
            }
          ).addTo(group);
        }
      });
    }

    // Destination pins
    destinations.forEach((d) => {
      const sel = stopMap.get(d.id);
      const isTransit = d.category === 'Transit';
      const color = sel ? DAY_PALETTE[sel.day % 3].badge : isTransit ? '#D97B1E' : '#0B8F90';
      const radius = sel ? 9 : isTransit ? 8 : 6;

      const marker = L.circleMarker([d.lat, d.lng], {
        radius,
        color: '#FFFFFF',
        weight: 2,
        fillColor: color,
        fillOpacity: sel ? 0.96 : 0.82,
      });

      const badge = sel
        ? `<span style="display:inline-block;padding:1px 7px;border-radius:99px;background:${DAY_PALETTE[sel.day % 3].bg};color:${DAY_PALETTE[sel.day % 3].badge};font-weight:700;font-size:11px;margin-bottom:4px">Hari ${sel.day} · #${sel.order}</span><br>`
        : isTransit
          ? `<span style="display:inline-block;padding:1px 7px;border-radius:99px;background:#FFEFCF;color:#8A5600;font-weight:700;font-size:11px;margin-bottom:4px">Stasiun Transit</span><br>`
          : '';

      marker.bindPopup(
        `<div style="min-width:170px">
          ${badge}
          <strong style="font-size:13px">${d.name}</strong>
          <div style="font-size:11.5px;color:#5E7480;margin:3px 0">${d.city} · ${d.area} · ${CAR_ACCESS_LABEL[d.carAccess]}</div>
          <a href="${googleMapsSearchUrl(d.name, d.city)}" target="_blank" rel="noopener" style="color:#0B8F90;font-size:12px;font-weight:600;text-decoration:none">Buka di Google Maps ↗</a>
        </div>`
      );
      marker.addTo(group);
      bounds.push([d.lat, d.lng]);
    });

    // Hotel pins
    hotels.forEach((h) => {
      const isSel = selectedHotelIds.has(h.id);
      const icon = L.divIcon({
        className: 'custom-pin',
        html: `<div style="display:flex;align-items:center;justify-content:center;width:${isSel ? 28 : 22}px;height:${isSel ? 28 : 22}px;border-radius:99px;background:${isSel ? '#F2493D' : '#1B2B34'};color:#fff;font-size:${isSel ? 13 : 11}px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.22)">${isSel ? '★' : 'H'}</div>`,
        iconSize: [isSel ? 28 : 22, isSel ? 28 : 22],
        iconAnchor: [isSel ? 14 : 11, isSel ? 14 : 11],
      });
      L.marker([h.lat, h.lng], { icon })
        .bindPopup(
          `<div style="min-width:175px">
            <span style="font-size:11px;font-weight:700;color:#F2493D">${'★'.repeat(h.stars)} ${isSel ? '· Hotel terpilih' : ''}</span><br>
            <strong style="font-size:13px">${h.name}</strong>
            <div style="font-size:11.5px;color:#5E7480;margin:2px 0">${h.city} · ±${rp(h.basePrice * seasonMultiplier)}/malam</div>
            <a href="${googleMapsSearchUrl(h.name, h.city)}" target="_blank" rel="noopener" style="color:#0B8F90;font-size:12px;font-weight:600;text-decoration:none">Buka di Google Maps ↗</a>
          </div>`
        )
        .addTo(group);
      bounds.push([h.lat, h.lng]);
    });

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: activeCity === 'Semua' ? 11 : 14 });
    }
  }, [destinations, hotels, stops, selectedHotelIds, seasonMultiplier, activeCity, showRoutes, nearbyCircle]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white">
      <div ref={containerRef} className={`w-full ${heightClass} z-0`} />
      <div className="pointer-events-none absolute right-2.5 bottom-2.5 z-[400] flex flex-wrap gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[10.5px] font-medium text-[var(--color-ink)] shadow-xs backdrop-blur-xs">
        {onMapClick && (
          <span className="font-semibold text-[var(--color-primary-deep)]">
            Klik peta untuk tambah titik ·
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#0B8F90]" /> Spot
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#D97B1E]" /> Whoosh/Transit
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#F2493D]" /> Hotel pilihan
        </span>
      </div>
    </div>
  );
}
