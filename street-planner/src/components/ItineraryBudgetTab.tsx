import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  CloudRain,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  Link2,
  MapPin,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  Sparkles,
  Sun,
  TrainFront,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  BudgetSummary,
  Category,
  Destination,
  FormulaLocale,
  Hotel,
  PlannedDay,
  TripSettings,
  TripStopSelection,
} from '../types';
import {
  CAR_ACCESS_LABEL,
  CATEGORY_LIST,
  CATEGORY_META,
  copyToClipboard,
  downloadBlob,
  formatMinToTime,
  getDayStyle,
  makeId,
  rp,
  slugifyFilename,
} from '../lib/utils';
import {
  googleMapsDayEmbedUrl,
  googleMapsDayRouteChunks,
  googleMapsSearchUrl,
} from '../lib/links';
import { buildSpreadsheetCopyTSV, exportSunsetLagoonXlsx } from '../lib/exportXlsx';
import { DailyWeather } from '../lib/weather';
import { fetchOsrmDayDistanceKm } from '../lib/planner';

interface ItineraryBudgetTabProps {
  settings: TripSettings;
  days: PlannedDay[];
  budget: BudgetSummary;
  stops: TripStopSelection[];
  destinations: Destination[];
  hotels: Hotel[];
  weatherByDate: Record<string, DailyWeather>;
  onMoveStop: (day: number, destinationId: string, dir: -1 | 1) => void;
  onSetStopDay: (destinationId: string, day: number) => void;
  onUpdateStopDetails: (
    destinationId: string,
    patch: { customDurationMin?: number; customStartTime?: string; customNote?: string }
  ) => void;
  onSwapWithPlanB: (destinationId: string, planBDestId: string) => void;
  onOptimizeDay: (day: number) => void;
  onFindNearbyFromStop: (destId: string) => void;
  onAddCustomDestination: (dest: Destination, assignDay: number) => void;
  onResetSchedule: () => void;
  onUpdateSettings: (patch: Partial<TripSettings>) => void;
  onCopyShareLink: () => Promise<boolean>;
  onExportJson: () => string;
  onImportJson: (raw: string) => boolean;
}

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

export function ItineraryBudgetTab({
  settings,
  days,
  budget,
  stops,
  destinations,
  hotels,
  weatherByDate,
  onMoveStop,
  onSetStopDay,
  onUpdateStopDetails,
  onSwapWithPlanB,
  onOptimizeDay,
  onFindNearbyFromStop,
  onAddCustomDestination,
  onResetSchedule,
  onUpdateSettings,
  onCopyShareLink,
  onExportJson,
  onImportJson,
}: ItineraryBudgetTabProps) {
  const [embedDay, setEmbedDay] = useState<number | null>(null);
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [osrmStats, setOsrmStats] = useState<Record<number, { km: number; minutes: number } | 'loading' | 'err'>>({});
  const [imageScope, setImageScope] = useState<'none' | 'selected' | 'all'>('selected');
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string>('');
  const [toast, setToast] = useState<string>('');
  const [splitPeople, setSplitPeople] = useState<number>(settings.people);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Quick Finalisasi Add-by-Name state
  const [quickName, setQuickName] = useState('');
  const [quickCity, setQuickCity] = useState(
    settings.activeCityFilter === 'Semua' ? 'Bandung' : settings.activeCityFilter
  );
  const [quickCat, setQuickCat] = useState<Category>('Kuliner');
  const [quickDay, setQuickDay] = useState(1);
  const [quickDur, setQuickDur] = useState(60);
  const [quickLoading, setQuickLoading] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const handleQuickAddByName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) return;
    setQuickLoading(true);
    let lat = -6.9175;
    let lng = 107.6191;

    // Reference anchor from selected city or existing stop
    const refPlace =
      destinations.find((d) => d.city.toLowerCase() === quickCity.toLowerCase()) ??
      destinations[0];
    if (refPlace) {
      lat = refPlace.lat;
      lng = refPlace.lng;
    }

    // Try free Nominatim OSM lookup (graceful fallback to city center if offline)
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          `${quickName.trim()}, ${quickCity}`
        )}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (res.ok) {
        const arr = await res.json();
        if (arr?.[0]?.lat && arr?.[0]?.lon) {
          lat = Math.round(Number(arr[0].lat) * 10000) / 10000;
          lng = Math.round(Number(arr[0].lon) * 10000) / 10000;
        }
      }
    } catch {
      // keep fallback coordinates
    }

    onAddCustomDestination(
      {
        id: makeId('quick'),
        name: quickName.trim(),
        city: quickCity.trim() || 'Custom',
        area: 'Pilihan sendiri',
        category: quickCat,
        lat,
        lng,
        costPerPerson: 0,
        durationMin: Math.max(15, quickDur),
        openTime: '08:00',
        closeTime: '22:00',
        rainSafe: true,
        carAccess: 'M',
        note: 'Ditambahkan saat finalisasi jadwal.',
        planB: 'Area indoor terdekat',
        isCustom: true,
      },
      quickDay
    );
    setQuickName('');
    setQuickLoading(false);
    showToast(`Ditambahkan ke Hari ${quickDay}.`);
  };

  const handleExportXlsx = async () => {
    setExporting(true);
    setExportMsg('Menyiapkan file Excel...');
    try {
      const res = await exportSunsetLagoonXlsx({
        settings,
        days,
        budget,
        stops,
        destinations,
        hotels,
        imageScope,
        formulaLocale: settings.formulaLocale,
        onProgress: setExportMsg,
      });
      showToast(
        `Berhasil unduh ${res.filename}${
          res.embeddedImageCount > 0 ? ` (${res.embeddedImageCount} foto tertanam)` : ''
        }.`
      );
    } catch (err) {
      console.error(err);
      showToast('Gagal membuat file .xlsx. Coba ubah opsi foto ke Tanpa foto.');
    } finally {
      setExporting(false);
      setExportMsg('');
    }
  };

  const handleCopyTSV = async () => {
    const tsv = buildSpreadsheetCopyTSV(settings, days, budget);
    const ok = await copyToClipboard(tsv);
    showToast(ok ? 'Data tersalin. Tempel di sel A1 Google Sheets.' : 'Gagal menyalin otomatis.');
  };

  const handleCopyWhatsApp = async () => {
    const lines = [
      `*${settings.tripTitle}*`,
      `${settings.days} hari, ${settings.nights} malam, ${settings.people} orang`,
      '',
      ...days.flatMap((d) => [
        `*Hari ${d.day}${d.dateLabel ? ` (${d.dateLabel})` : ''}* - ${d.cityLabel}`,
        ...d.transits.map(
          (t) => `- ${formatMinToTime(t.departMin)} ${t.option.label} (${t.route.fromCity} ke ${t.route.toCity})`
        ),
        ...(d.stops.length
          ? d.stops.map(
              (s) => `- ${formatMinToTime(s.arrivalMin)} sampai ${formatMinToTime(s.endMin)}: ${s.destination.name}`
            )
          : ['- (belum ada tempat)']),
        '',
      ]),
      '*Perkiraan Biaya*',
      ...budget.rows.map((r) => `- ${r.label}: ${rp(r.estimate)}`),
      `- Cadangan biaya (${settings.emergencyPct}%): ${rp(budget.emergencyAmount)}`,
      `*Total: ${rp(budget.total)}*`,
      `*Patungan (${Math.max(1, splitPeople)} orang): ${rp(budget.total / Math.max(1, splitPeople))} / orang*`,
    ];
    const ok = await copyToClipboard(lines.join('\n'));
    showToast(ok ? 'Ringkasan WhatsApp tersalin.' : 'Gagal menyalin.');
  };

  const handleCheckOsrm = async (day: PlannedDay) => {
    const pts: { lat: number; lng: number }[] = [];
    if (day.hotel && day.stops[0]?.destination.city === day.hotel.city) {
      pts.push({ lat: day.hotel.lat, lng: day.hotel.lng });
    }
    day.stops.forEach((s) => pts.push({ lat: s.destination.lat, lng: s.destination.lng }));
    if (day.hotel && day.stops[day.stops.length - 1]?.destination.city === day.hotel.city) {
      pts.push({ lat: day.hotel.lat, lng: day.hotel.lng });
    }
    if (pts.length < 2) return;
    setOsrmStats((prev) => ({ ...prev, [day.day]: 'loading' }));
    const res = await fetchOsrmDayDistanceKm(pts);
    setOsrmStats((prev) => ({ ...prev, [day.day]: res ?? 'err' }));
  };

  const handleJsonDownload = () => {
    const raw = onExportJson();
    const blob = new Blob([raw], { type: 'application/json' });
    downloadBlob(blob, `${slugifyFilename(settings.tripTitle)}-backup.json`);
    showToast('Backup JSON berhasil diunduh.');
  };

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImportJson(String(reader.result ?? ''));
      showToast(ok ? 'Backup JSON berhasil dipulihkan.' : 'File JSON tidak valid.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="no-print fixed right-4 bottom-20 z-[1100] inline-flex items-center gap-2 rounded-2xl bg-[var(--color-primary-deep)] px-4 py-2.5 text-xs font-semibold text-white shadow-lg md:bottom-5">
          <Check className="h-4 w-4 text-[#FDDCC4]" />
          {toast}
        </div>
      )}

      {/* PRE-EXPORT FINALISASI SEGMENT (Quick Edit + Add by Name + Start Time Scroll) */}
      <section className="no-print card-elevated p-4 md:p-5">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
              Finalisasi sebelum cetak atau export
            </h2>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Geser jam mulai harian atau tambah tempat langsung lewat nama sebelum diunduh.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-[var(--color-ink-soft)]">
              Jam mulai harian:
            </label>
            <select
              value={START_TIME_OPTIONS.includes(settings.startTime) ? settings.startTime : '08:00'}
              onChange={(e) => onUpdateSettings({ startTime: e.target.value })}
              className="h-10 rounded-xl border border-[var(--color-primary)] bg-[var(--color-surface)] px-3 text-xs font-bold tabular-nums text-[var(--color-primary-deep)]"
            >
              {START_TIME_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={handleQuickAddByName} className="mt-3 grid gap-2 sm:grid-cols-[1.5fr_1fr_1fr_90px_90px_auto]">
          <input
            type="text"
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            placeholder="Tambah tempat cepat (ketik nama tempat / mall / resto)..."
            className="h-10 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-xs focus:border-[var(--color-primary)] focus:outline-none"
          />
          <input
            type="text"
            value={quickCity}
            onChange={(e) => setQuickCity(e.target.value)}
            placeholder="Kota"
            className="h-10 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-xs"
          />
          <select
            value={quickCat}
            onChange={(e) => setQuickCat(e.target.value as Category)}
            className="h-10 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 text-xs"
          >
            {CATEGORY_LIST.filter((c) => c !== 'Transit').map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={quickDay}
            onChange={(e) => setQuickDay(Number(e.target.value))}
            className="h-10 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 text-xs font-semibold"
          >
            {Array.from({ length: settings.days }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                Hari {i + 1}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={15}
            step={15}
            value={quickDur}
            onChange={(e) => setQuickDur(Number(e.target.value) || 60)}
            title="Durasi (menit)"
            className="h-10 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 text-center text-xs tabular-nums"
          />
          <button
            type="submit"
            disabled={quickLoading || !quickName.trim()}
            className="inline-flex h-10 items-center justify-center gap-1 rounded-xl bg-[var(--color-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--color-primary-deep)] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" /> {quickLoading ? 'Cari...' : 'Tambah'}
          </button>
        </form>
      </section>

      {/* Main Split Layout: Timeline (Left) + Budget Summary (Right) */}
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        {/* DAY-BY-DAY TIMELINE (Clean Print-ready, ZERO arrow symbols) */}
        <div className="space-y-4">
          {days.map((day) => {
            const style = getDayStyle(day.day);
            const routeChunks = googleMapsDayRouteChunks(day);
            const weather = day.dateIso ? weatherByDate[day.dateIso] : undefined;
            const osrm = osrmStats[day.day];
            const isEmbed = embedDay === day.day;
            const embedUrl = isEmbed ? googleMapsDayEmbedUrl(day) : null;

            return (
              <section
                key={day.day}
                className="print-break-inside-avoid rounded-2xl border p-4 md:p-5 text-[#2E1A17]"
                style={{ background: style.bg, borderColor: style.border }}
              >
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-full px-3 py-0.5 font-display text-sm font-bold text-white"
                        style={{ background: style.badge }}
                      >
                        Hari {day.day}
                      </span>
                      {day.dateLabel && (
                        <span className="text-xs font-semibold text-[var(--color-ink)]">
                          {day.dateLabel}
                        </span>
                      )}
                      <span className="rounded-full bg-[var(--color-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-ink)]">
                        {day.cityLabel}
                      </span>
                      {weather && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            weather.isRainy
                              ? 'bg-[var(--color-warn-bg)] text-[var(--color-warn)]'
                              : 'bg-[var(--color-surface)] text-[var(--color-ink)]'
                          }`}
                        >
                          {weather.isRainy ? (
                            <CloudRain className="h-3 w-3" />
                          ) : (
                            <Sun className="h-3 w-3 text-[var(--color-accent)]" />
                          )}
                          {weather.label} {weather.tempMin}–{weather.tempMax}°C ({weather.rainProb}%)
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--color-ink-soft)]">
                      Hotel: <strong className="text-[var(--color-ink)]">{day.hotel ? day.hotel.name : 'Belum dipilih'}</strong>
                      {day.stops.length > 0 && ` · Perkiraan jarak lokal ${day.totalKm.toFixed(1)} km`}
                      {osrm && osrm !== 'loading' && osrm !== 'err' && (
                        <span className="ml-1 font-semibold text-[var(--color-primary-deep)]">
                          (Jarak jalan asli: {osrm.km} km, sekitar {osrm.minutes} menit)
                        </span>
                      )}
                    </p>
                  </div>

                  {day.stops.length >= 2 && (
                    <div className="no-print flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onOptimizeDay(day.day);
                          showToast(`Urutan Hari ${day.day} dirapikan searah.`);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--color-ink)] hover:border-[var(--color-primary)]"
                      >
                        <Wand2 className="h-3.5 w-3.5 text-[var(--color-primary)]" /> Rapikan rute
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCheckOsrm(day)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--color-ink)] hover:border-[var(--color-primary)]"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                        {osrm === 'loading' ? 'Menghitung...' : osrm === 'err' ? 'Gagal hitung' : 'Cek km asli'}
                      </button>
                    </div>
                  )}
                </div>

                {day.warnings.map((w) => (
                  <div
                    key={w}
                    className="mb-2.5 flex items-center gap-2 rounded-xl bg-[var(--color-warn-bg)] px-3 py-2 text-xs font-medium text-[var(--color-warn)]"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {w}
                  </div>
                ))}

                {day.transits.map((t) => (
                  <div
                    key={t.leg.id}
                    className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="rounded-xl bg-[var(--color-accent-soft)] p-2 text-[var(--color-warn)]">
                        <TrainFront className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold tabular-nums text-[var(--color-warn)]">
                            {formatMinToTime(t.departMin)} sampai {formatMinToTime(t.arriveMin)}
                          </span>
                          <strong className="font-display text-sm text-[var(--color-ink)]">
                            {t.option.label}
                          </strong>
                        </div>
                        <p className="text-[11.5px] text-[var(--color-ink-soft)]">
                          {t.route.fromCity} ke {t.route.toCity} · {rp(t.totalCost)} total · {t.option.departureStation}
                        </p>
                      </div>
                    </div>
                    <a
                      href={t.option.bookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="no-print inline-flex items-center gap-1 rounded-xl bg-[var(--color-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-warn)]"
                    >
                      Cek tiket <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}

                {day.stops.length === 0 ? (
                  <div className="rounded-2xl bg-[var(--color-surface)]/80 p-5 text-center text-xs text-[var(--color-ink-soft)]">
                    Belum ada kegiatan. Tambah lewat kolom di atas atau pilih di tab <strong>Jelajah</strong>.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {day.stops.map((s, idx) => {
                      const d = s.destination;
                      const catMeta = CATEGORY_META[d.category];
                      const showRainTip = weather?.isRainy && !d.rainSafe && s.autoPlanB;

                      return (
                        <div
                          key={d.id}
                          className="rounded-2xl border border-[var(--color-line)]/70 bg-[var(--color-surface)] p-3"
                        >
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex gap-3">
                              <div className="min-w-[82px] shrink-0 text-right tabular-nums">
                                <div className="font-display text-sm font-bold text-[var(--color-ink)]">
                                  {formatMinToTime(s.arrivalMin)}
                                </div>
                                <div className="text-[11px] text-[var(--color-ink-soft)]">
                                  sampai {formatMinToTime(s.endMin)}
                                </div>
                                {s.legKm > 0 && (
                                  <div className="mt-0.5 text-[10px] text-[var(--color-primary)]">
                                    {s.legKm} km ({s.driveMin + s.spareMin} mnt)
                                  </div>
                                )}
                              </div>

                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <h4 className="font-display text-[15px] font-bold text-[var(--color-ink)]">
                                    {d.name}
                                  </h4>
                                  <span
                                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                    style={{ background: catMeta.bg, color: catMeta.text }}
                                  >
                                    {d.category}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11.5px] text-[var(--color-ink-soft)] tabular-nums">
                                  {d.city} ({d.area}) · {s.effectiveDurationMin} menit
                                  {s.customStartTime ? ` · Jam tetap ${s.customStartTime}` : ''} ·{' '}
                                  {d.costPerPerson > 0 ? rp(d.costPerPerson) + '/org' : 'Gratis'} ·{' '}
                                  {CAR_ACCESS_LABEL[d.carAccess]}
                                </p>
                                {s.customNote && (
                                  <p className="mt-1 rounded-lg bg-[var(--color-surface-soft)] px-2 py-0.5 text-[11px] italic text-[var(--color-ink)]">
                                    Catatan: {s.customNote}
                                  </p>
                                )}

                                {s.warnings.map((w) => (
                                  <div
                                    key={w}
                                    className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-[var(--color-warn-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-warn)]"
                                  >
                                    <AlertTriangle className="h-3 w-3 shrink-0" />
                                    {w}
                                  </div>
                                ))}

                                {showRainTip && s.autoPlanB && (
                                  <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--color-primary-soft)] px-2.5 py-1 text-[11px] text-[var(--color-primary-deep)]">
                                    <span className="inline-flex items-center gap-1 font-medium">
                                      <CloudRain className="h-3 w-3" /> Potensi hujan, opsi indoor terdekat:{' '}
                                      <strong>{s.autoPlanB.name}</strong>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => onSwapWithPlanB(d.id, s.autoPlanB!.id)}
                                      className="rounded bg-[var(--color-primary)] px-2 py-0.5 font-semibold text-white"
                                    >
                                      Tukar otomatis
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="no-print flex shrink-0 items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => onFindNearbyFromStop(d.id)}
                                title="Cari tempat terdekat dari sini"
                                className="rounded-lg border border-[var(--color-line)] px-2 py-1 text-[11px] font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-soft)]"
                              >
                                Nearby
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingStopId((prev) => (prev === d.id ? null : d.id))
                                }
                                title="Atur jam mulai, durasi, dan catatan"
                                className={`rounded-lg border p-1 transition-colors ${
                                  editingStopId === d.id
                                    ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white'
                                    : 'border-[var(--color-line)] text-[var(--color-primary-deep)] hover:bg-[var(--color-primary-soft)]'
                                }`}
                              >
                                <Clock className="h-3.5 w-3.5" />
                              </button>
                              <a
                                href={googleMapsSearchUrl(d.name, d.city)}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Buka di Google Maps"
                                className="rounded-lg p-1.5 text-[var(--color-primary)] hover:bg-[var(--color-primary-soft)]"
                              >
                                <MapPin className="h-3.5 w-3.5" />
                              </a>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => onMoveStop(day.day, d.id, -1)}
                                title="Naikkan urutan"
                                className="rounded-lg border border-[var(--color-line)] p-1 text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)] disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === day.stops.length - 1}
                                onClick={() => onMoveStop(day.day, d.id, 1)}
                                title="Turunkan urutan"
                                className="rounded-lg border border-[var(--color-line)] p-1 text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)] disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <select
                                aria-label={`Pindah hari ${d.name}`}
                                value={day.day}
                                onChange={(e) => onSetStopDay(d.id, Number(e.target.value))}
                                className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-soft)] px-1.5 py-1 text-[11px] font-semibold"
                              >
                                {Array.from({ length: settings.days }, (_, k) => (
                                  <option key={k + 1} value={k + 1}>
                                    H{k + 1}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => onSetStopDay(d.id, 0)}
                                title="Hapus dari jadwal"
                                className="rounded-lg p-1.5 text-[var(--color-warn)] hover:bg-[var(--color-warn-bg)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {editingStopId === d.id && (
                            <div className="no-print mt-2.5 grid gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-soft)] p-2.5 sm:grid-cols-[120px_130px_1fr_auto] sm:items-end">
                              <div>
                                <label className="mb-0.5 block text-[10.5px] font-semibold text-[var(--color-ink-soft)]">
                                  Durasi (menit)
                                </label>
                                <input
                                  type="number"
                                  min={15}
                                  max={600}
                                  step={15}
                                  value={s.effectiveDurationMin}
                                  onChange={(e) =>
                                    onUpdateStopDetails(d.id, {
                                      customDurationMin: Math.max(15, Number(e.target.value) || d.durationMin),
                                    })
                                  }
                                  className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs font-semibold tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="mb-0.5 block text-[10.5px] font-semibold text-[var(--color-ink-soft)]">
                                  Jam mulai tetap
                                </label>
                                <input
                                  type="time"
                                  value={s.customStartTime ?? ''}
                                  onChange={(e) =>
                                    onUpdateStopDetails(d.id, {
                                      customStartTime: e.target.value || undefined,
                                    })
                                  }
                                  className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="mb-0.5 block text-[10.5px] font-semibold text-[var(--color-ink-soft)]">
                                  Catatan pribadi
                                </label>
                                <input
                                  type="text"
                                  placeholder="Mis. pesan tiket online H-1"
                                  value={s.customNote ?? ''}
                                  onChange={(e) =>
                                    onUpdateStopDetails(d.id, {
                                      customNote: e.target.value || undefined,
                                    })
                                  }
                                  className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs"
                                />
                              </div>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateStopDetails(d.id, {
                                      customDurationMin: undefined,
                                      customStartTime: undefined,
                                    })
                                  }
                                  className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--color-ink-soft)]"
                                >
                                  Reset jam
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingStopId(null)}
                                  className="rounded-lg bg-[var(--color-primary)] px-2.5 py-1.5 text-[11px] font-semibold text-white"
                                >
                                  Selesai
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {day.returnArrivalMin !== null && day.hotel && (
                      <div className="flex items-center justify-between rounded-xl bg-[var(--color-surface)]/80 px-3.5 py-2 text-[11.5px] text-[var(--color-ink-soft)]">
                        <span>
                          Kembali ke hotel: <strong className="text-[var(--color-ink)]">{day.hotel.name}</strong>
                          {day.returnToHotelKm > 0 && ` (${day.returnToHotelKm} km, ${day.returnToHotelMin} menit)`}
                        </span>
                        <span className="font-semibold tabular-nums text-[var(--color-ink)]">
                          {formatMinToTime(day.returnArrivalMin)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {routeChunks.length > 0 && (
                  <div className="no-print mt-3 flex flex-wrap items-center gap-2 border-t border-black/8 pt-2.5">
                    {routeChunks.map((chunk) => (
                      <a
                        key={chunk.label}
                        href={chunk.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary)] hover:text-white transition-colors"
                      >
                        <MapPin className="h-3.5 w-3.5" /> {chunk.label} <ExternalLink className="h-3 w-3" />
                      </a>
                    ))}
                    <button
                      type="button"
                      onClick={() => setEmbedDay(isEmbed ? null : day.day)}
                      className="text-[11.5px] font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                    >
                      {isEmbed ? 'Tutup peta rute' : 'Lihat rute di sini'}
                    </button>
                  </div>
                )}

                {isEmbed && embedUrl && (
                  <div className="no-print mt-2.5 overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]">
                    <iframe
                      title={`Rute Hari ${day.day}`}
                      loading="lazy"
                      src={embedUrl}
                      className="h-60 w-full border-0"
                    />
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {/* BUDGET SUMMARY PANEL (at the end / right column) */}
        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <div className="print-break-inside-avoid card-elevated p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-primary)]">
              Ringkasan Biaya Final
            </p>
            <h3 className="mt-0.5 font-display text-3xl font-bold tabular-nums text-[var(--color-ink)]">
              {rp(budget.total)}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--color-ink-soft)] tabular-nums">
              Rentang hemat sampai musim puncak: {rp(budget.totalLow)} sampai {rp(budget.totalHigh)}
            </p>

            <div className="mt-3 space-y-3 border-t border-[var(--color-line)] pt-3">
              {budget.rows.map((r) => {
                const pct = budget.total > 0 ? Math.min(100, (r.estimate / budget.total) * 100) : 0;
                return (
                  <div key={r.key}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--color-ink)]">{r.label}</span>
                      <span className="font-bold tabular-nums text-[var(--color-ink)]">
                        {rp(r.estimate)}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--color-surface-soft)]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pct}%`,
                          background: r.key === 'transit' ? '#E0832B' : '#1F7F86',
                        }}
                      />
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10.5px] text-[var(--color-ink-soft)]">
                      <span>{r.detail}</span>
                      <span className="tabular-nums">{pct.toFixed(0)}%</span>
                    </div>
                  </div>
                );
              })}

              <div className="rounded-xl bg-[var(--color-accent-soft)]/70 px-3 py-2 text-xs">
                <div className="flex items-center justify-between font-semibold text-[var(--color-warn)]">
                  <span>Cadangan biaya ({settings.emergencyPct}%)</span>
                  <span className="tabular-nums">{rp(budget.emergencyAmount)}</span>
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-2xl bg-[var(--color-primary-soft)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--color-primary-deep)]">
                  Patungan per orang
                </span>
                <label className="inline-flex items-center gap-1 text-[11px] text-[var(--color-ink-soft)]">
                  Bagi:
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={splitPeople}
                    onChange={(e) => setSplitPeople(Math.max(1, Number(e.target.value) || 1))}
                    className="w-12 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-1.5 py-0.5 text-center text-xs font-bold tabular-nums"
                  />
                </label>
              </div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--color-primary-deep)]">
                {rp(budget.total / Math.max(1, splitPeople))}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* FINAL EXPORT & PRINT STUDIO */}
      <section className="no-print card-elevated p-5 md:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-primary-soft)] px-3 py-0.5 text-[11px] font-semibold text-[var(--color-primary-deep)]">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel & Cetak PDF
            </span>
            <h2 className="mt-2 font-display text-xl font-bold text-[var(--color-ink)]">
              Unduh jadwal bersih (hanya tempat yang kamu pilih)
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--color-ink-soft)]">
              Format Excel terdiri dari Ringkasan (Jam Mulai otomatis), Catatan Wisata, Penginapan, Jadwal Harian Final, dan Budget. Untuk PDF, klik Cetak / Simpan PDF agar hasil cetak bersih tanpa tombol.
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
            <select
              value={imageScope}
              onChange={(e) => setImageScope(e.target.value as 'none' | 'selected' | 'all')}
              className="h-11 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-xs font-semibold text-[var(--color-ink)]"
              aria-label="Opsi foto di Excel"
            >
              <option value="selected">Foto: spot terpilih</option>
              <option value="none">Tanpa foto (instan)</option>
            </select>
            <select
              value={settings.formulaLocale}
              onChange={(e) =>
                onUpdateSettings({ formulaLocale: e.target.value as FormulaLocale })
              }
              className="h-11 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-xs font-semibold text-[var(--color-ink)]"
              aria-label="Locale rumus Google Sheets"
            >
              <option value="id">Sheets Indonesia (;)</option>
              <option value="en">Sheets English (,)</option>
            </select>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--color-primary)] bg-[var(--color-surface)] px-4 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-soft)]"
            >
              <Printer className="h-4 w-4" /> Cetak / PDF
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportXlsx}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] px-5 text-xs font-semibold text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              {exporting ? exportMsg || 'Memproses...' : 'Export Excel (.xlsx)'}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--color-line)] pt-3">
          <button
            type="button"
            onClick={handleCopyTSV}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
          >
            <Copy className="h-3.5 w-3.5 text-[var(--color-primary)]" /> Copy ke Google Sheets
          </button>
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
          >
            <Share2 className="h-3.5 w-3.5 text-[var(--color-primary)]" /> Copy ringkasan WhatsApp
          </button>
          <button
            type="button"
            onClick={async () => {
              const ok = await onCopyShareLink();
              showToast(ok ? 'Link share tersalin.' : 'Gagal menyalin link.');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
          >
            <Link2 className="h-3.5 w-3.5 text-[var(--color-primary)]" /> Salin link share
          </button>
          <button
            type="button"
            onClick={handleJsonDownload}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
          >
            <FileJson className="h-3.5 w-3.5 text-[var(--color-ink-soft)]" /> Backup JSON
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--color-ink-soft)]" /> Restore JSON
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={handleJsonUpload} />
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Kosongkan semua jadwal?')) {
                onResetSchedule();
                showToast('Jadwal dikosongkan.');
              }
            }}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--color-warn)] hover:bg-[var(--color-warn-bg)]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset jadwal
          </button>
        </div>
      </section>
    </div>
  );
}
