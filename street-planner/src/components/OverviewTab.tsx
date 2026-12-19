import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  Wand2,
} from 'lucide-react';
import { TRIP_PRESETS } from '../data/presets';
import { TripPace } from '../lib/planner';
import {
  BudgetSummary,
  RoadCondition,
  TripPreset,
  TripSettings,
  TripStopSelection,
} from '../types';
import { ROAD_SPEED_KMPH, formatDateId, rp } from '../lib/utils';

interface OverviewTabProps {
  settings: TripSettings;
  budget: BudgetSummary;
  orphanStops: TripStopSelection[];
  activePresetId?: string;
  availableCities: string[];
  totalKm: number;
  totalWarnings: number;
  onUpdateSettings: (patch: Partial<TripSettings>) => void;
  onApplyPreset: (preset: TripPreset) => void;
  onGeneratePlan: (cities: string[], daysCount: number, pace: TripPace, rainSafeOnly: boolean) => void;
  onResolveOrphans: (action: 'unschedule' | 'clamp') => void;
  onGoToTab: (tab: 'explore' | 'hotels' | 'transit' | 'itinerary') => void;
  onOpenIssuesPopover: () => void;
}

export function OverviewTab({
  settings,
  budget,
  orphanStops,
  activePresetId,
  availableCities,
  totalKm,
  totalWarnings,
  onUpdateSettings,
  onApplyPreset,
  onGeneratePlan,
  onResolveOrphans,
  onGoToTab,
  onOpenIssuesPopover,
}: OverviewTabProps) {
  const [openAcc, setOpenAcc] = useState<'dasar' | 'biaya' | 'lanjutan'>('dasar');
  const [genCities, setGenCities] = useState<string[]>(['Jakarta', 'Bandung']);
  const [genDays, setGenDays] = useState<number>(3);
  const [genPace, setGenPace] = useState<TripPace>('pas');
  const [genRainSafe, setGenRainSafe] = useState<boolean>(false);

  const carouselPresets = TRIP_PRESETS.filter((p) => p.id !== 'blank' && p.id !== 'jawa-1minggu').slice(0, 5);
  const blankPreset = TRIP_PRESETS.find((p) => p.id === 'blank');

  const toggleGenCity = (city: string) => {
    setGenCities((prev) =>
      prev.includes(city)
        ? prev.length > 1
          ? prev.filter((c) => c !== city)
          : prev
        : [...prev, city]
    );
  };

  const formattedDate = formatDateId(settings.startDate);

  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      {/* Orphan stop warning */}
      {orphanStops.length > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-warn-bg)] p-4 md:flex-row md:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-warn)]" />
            <div>
              <p className="text-sm font-semibold text-[var(--color-warn)]">
                Ada {orphanStops.length} tempat di luar Hari 1–{settings.days}
              </p>
              <p className="text-xs text-[var(--color-ink)]/80">
                Karena jumlah hari diperkecil, tempat ini sementara tidak masuk jadwal maupun perhitungan biaya.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onResolveOrphans('clamp')}
              className="rounded-xl bg-[var(--color-primary)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Geser ke Hari {settings.days}
            </button>
            <button
              type="button"
              onClick={() => onResolveOrphans('unschedule')}
              className="rounded-xl bg-[var(--color-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
            >
              Kembalikan ke Belum
            </button>
          </div>
        </div>
      )}

      {/* Desktop 2-Column Layout */}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px] lg:items-start">
        {/* LEFT COLUMN */}
        <div className="min-w-0 space-y-6">
          {/* [1] Mau mulai dari mana? — Horizontal 1-row carousel */}
          <section>
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
                  Mau mulai dari mana?
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  Pilih rute siap pakai biar langsung kebayang, semua isi tetap bisa kamu ubah nanti.
                </p>
              </div>
              {blankPreset && (
                <button
                  type="button"
                  onClick={() => onApplyPreset(blankPreset)}
                  className="shrink-0 text-xs font-semibold text-[var(--color-primary)] hover:underline"
                >
                  Mulai dari nol
                </button>
              )}
            </div>

            <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
              {carouselPresets.map((preset) => {
                const isActive = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onApplyPreset(preset)}
                    className={`flex w-60 shrink-0 flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 ${
                      isActive
                        ? 'border-2 border-[var(--color-primary)] bg-[var(--color-surface-soft)]'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-primary)]/50'
                    }`}
                  >
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="rounded-full bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-warn)]">
                          {preset.badge}
                        </span>
                        <span className="text-[11px] text-[var(--color-ink-soft)]">
                          {preset.settings.days ?? 3} hari
                        </span>
                      </div>
                      <h3 className="font-display text-[15px] font-semibold text-[var(--color-ink)]">
                        {preset.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--color-ink-soft)]">
                        {preset.subtitle}
                      </p>
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)]">
                      {isActive ? 'Sedang dipakai' : 'Pakai rute ini'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* [2] Detail trip — 3 clean accordions */}
          <section className="card-elevated overflow-hidden">
            <div className="border-b border-[var(--color-line)] px-5 py-4">
              <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
                Detail perjalanan
              </h2>
            </div>

            {/* Accordion 1: Dasar (open by default) */}
            <div className="border-b border-[var(--color-line)]">
              <button
                type="button"
                onClick={() => setOpenAcc(openAcc === 'dasar' ? 'biaya' : 'dasar')}
                className="flex w-full items-center justify-between px-5 py-3.5 text-left"
              >
                <div>
                  <span className="font-display text-base font-semibold text-[var(--color-ink)]">
                    Dasar
                  </span>
                  <span className="ml-2 text-xs text-[var(--color-ink-soft)]">
                    {settings.people} orang · {settings.days} hari · {settings.nights} malam
                  </span>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-[var(--color-ink-soft)] transition-transform duration-200 ${
                    openAcc === 'dasar' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openAcc === 'dasar' && (
                <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="sm:col-span-2 lg:col-span-2">
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Nama trip
                    </label>
                    <input
                      type="text"
                      value={settings.tripTitle}
                      onChange={(e) => onUpdateSettings({ tripTitle: e.target.value })}
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)] focus:border-[var(--color-primary)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Tanggal berangkat {formattedDate ? `(${formattedDate.ddmmyyyy})` : ''}
                    </label>
                    <input
                      type="date"
                      lang="id-ID"
                      value={settings.startDate}
                      onChange={(e) => onUpdateSettings({ startDate: e.target.value })}
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums text-[var(--color-ink)] focus:border-[var(--color-primary)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Jumlah orang
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={settings.people}
                      onChange={(e) =>
                        onUpdateSettings({ people: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums focus:border-[var(--color-primary)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Jumlah hari (1–14)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={14}
                      value={settings.days}
                      onChange={(e) =>
                        onUpdateSettings({
                          days: Math.min(14, Math.max(1, Number(e.target.value) || 1)),
                        })
                      }
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums focus:border-[var(--color-primary)] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                        Malam
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={13}
                        value={settings.nights}
                        onChange={(e) =>
                          onUpdateSettings({ nights: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                        Kamar
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={15}
                        value={settings.rooms}
                        onChange={(e) =>
                          onUpdateSettings({ rooms: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Accordion 2: Biaya */}
            <div className="border-b border-[var(--color-line)]">
              <button
                type="button"
                onClick={() => setOpenAcc(openAcc === 'biaya' ? 'dasar' : 'biaya')}
                className="flex w-full items-center justify-between px-5 py-3.5 text-left"
              >
                <div>
                  <span className="font-display text-base font-semibold text-[var(--color-ink)]">
                    Biaya & cadangan
                  </span>
                  <span className="ml-2 text-xs text-[var(--color-ink-soft)]">
                    Makan {rp(settings.dailyExtraFood)}/org · Faktor {settings.seasonMultiplier.toFixed(1)}× · Cadangan {settings.emergencyPct}%
                  </span>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-[var(--color-ink-soft)] transition-transform duration-200 ${
                    openAcc === 'biaya' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openAcc === 'biaya' && (
                <div className="grid gap-4 px-5 pb-5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Makan di luar jadwal (Rp/org/hr)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      value={settings.dailyExtraFood}
                      onChange={(e) =>
                        onUpdateSettings({ dailyExtraFood: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Faktor tarif hotel
                    </label>
                    <select
                      value={settings.seasonMultiplier}
                      onChange={(e) =>
                        onUpdateSettings({ seasonMultiplier: Number(e.target.value) || 1 })
                      }
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
                    >
                      <option value={1}>1.0× (Hari biasa)</option>
                      <option value={1.2}>1.2× (Akhir pekan)</option>
                      <option value={1.3}>1.3× (Libur panjang)</option>
                      <option value={1.5}>1.5× (Musim puncak)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Cadangan biaya tak terduga (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={settings.emergencyPct}
                      onChange={(e) =>
                        onUpdateSettings({
                          emergencyPct: Math.min(30, Math.max(0, Number(e.target.value) || 0)),
                        })
                      }
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Accordion 3: Lanjutan */}
            <div>
              <button
                type="button"
                onClick={() => setOpenAcc(openAcc === 'lanjutan' ? 'dasar' : 'lanjutan')}
                className="flex w-full items-center justify-between px-5 py-3.5 text-left"
              >
                <div>
                  <span className="font-display text-base font-semibold text-[var(--color-ink)]">
                    Lanjutan
                  </span>
                  <span className="ml-2 text-xs text-[var(--color-ink-soft)]">
                    Mulai {settings.startTime} · Lalu lintas {settings.roadCondition} · Waktu longgar {settings.spareTimePct}%
                  </span>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-[var(--color-ink-soft)] transition-transform duration-200 ${
                    openAcc === 'lanjutan' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openAcc === 'lanjutan' && (
                <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Jam mulai jalan
                    </label>
                    <input
                      type="time"
                      value={settings.startTime}
                      onChange={(e) => onUpdateSettings({ startTime: e.target.value })}
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Kondisi lalu lintas
                    </label>
                    <select
                      value={settings.roadCondition}
                      onChange={(e) =>
                        onUpdateSettings({ roadCondition: e.target.value as RoadCondition })
                      }
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
                    >
                      {(['Lancar', 'Normal', 'Padat'] as RoadCondition[]).map((rc) => (
                        <option key={rc} value={rc}>
                          {rc} (±{ROAD_SPEED_KMPH[rc]} km/jam)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Waktu longgar di jalan (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={5}
                      value={settings.spareTimePct}
                      onChange={(e) =>
                        onUpdateSettings({
                          spareTimePct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                        })
                      }
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[var(--color-ink-soft)]">
                      Hitung makan
                    </label>
                    <select
                      value={settings.foodBudgetMode}
                      onChange={(e) =>
                        onUpdateSettings({
                          foodBudgetMode: e.target.value as TripSettings['foodBudgetMode'],
                        })
                      }
                      className="h-11 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm"
                    >
                      <option value="auto">Otomatis (anti ganda)</option>
                      <option value="fixed">Buffer penuh</option>
                    </select>
                  </div>
                  <label className="sm:col-span-2 lg:col-span-4 flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--color-ink)]">
                    <input
                      type="checkbox"
                      checked={settings.returnToHotelTimeIncluded}
                      onChange={(e) =>
                        onUpdateSettings({ returnToHotelTimeIncluded: e.target.checked })
                      }
                      className="h-4 w-4 accent-[var(--color-primary)]"
                    />
                    Sertakan perkiraan waktu pulang ke hotel di akhir hari
                  </label>
                </div>
              )}
            </div>
          </section>

          {/* [3] Susun otomatis — compact 1-card */}
          <section className="card-elevated p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
                  Susun otomatis
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  Liburan singkat atau seminggu? Pilih kotanya, biar kami yang atur hari-harinya.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface-soft)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink)]">
                <input
                  type="checkbox"
                  checked={genRainSafe}
                  onChange={(e) => setGenRainSafe(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--color-primary)]"
                />
                Prioritaskan indoor
              </label>
            </div>

            <div className="mb-4 flex flex-wrap gap-1.5">
              {availableCities.map((city) => {
                const on = genCities.includes(city);
                return (
                  <button
                    key={city}
                    type="button"
                    onClick={() => toggleGenCity(city)}
                    className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      on
                        ? 'bg-[var(--color-primary)] text-white'
                        : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-primary)]'
                    }`}
                  >
                    {on && <Check className="h-3 w-3" />}
                    {city}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={genDays}
                onChange={(e) => setGenDays(Number(e.target.value))}
                aria-label="Lama perjalanan"
                className="h-11 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)]"
              >
                {[1, 2, 3, 4, 5, 6, 7, 10, 14].map((d) => (
                  <option key={d} value={d}>
                    {d === 7 ? '7 hari (1 minggu)' : `${d} hari`}
                  </option>
                ))}
              </select>

              <select
                value={genPace}
                onChange={(e) => setGenPace(e.target.value as TripPace)}
                aria-label="Ritme perjalanan"
                className="h-11 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 text-sm font-medium text-[var(--color-ink)]"
              >
                <option value="santai">Santai (3 tempat/hari)</option>
                <option value="pas">Pas (4 tempat/hari)</option>
                <option value="padat">Padat (5 tempat/hari)</option>
              </select>

              <button
                type="button"
                onClick={() => onGeneratePlan(genCities, genDays, genPace, genRainSafe)}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary)] hover:text-white"
              >
                <Wand2 className="h-4 w-4" /> Susun ulang jadwal
              </button>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (Sticky Summary Card on Desktop — ONLY 1 Accent CTA!) */}
        <aside className="hidden lg:sticky lg:top-20 lg:block">
          <div className="card-elevated p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-ink-soft)]">
              Ringkasan sementara
            </p>
            <div className="mt-1 font-display text-3xl font-bold tabular-nums text-[var(--color-ink)]">
              {rp(budget.total)}
            </div>
            <p className="mt-0.5 text-xs text-[var(--color-ink-soft)] tabular-nums">
              Perkiraan {rp(budget.perPerson)} per orang ({settings.people} org)
            </p>

            <div className="mt-4 space-y-2.5 border-t border-[var(--color-line)] pt-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--color-ink-soft)]">Jarak lokal</span>
                <strong className="tabular-nums text-[var(--color-ink)]">±{totalKm.toFixed(0)} km</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--color-ink-soft)]">Status jadwal</span>
                {totalWarnings > 0 ? (
                  <button
                    type="button"
                    onClick={onOpenIssuesPopover}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--color-warn-bg)] px-2.5 py-0.5 font-semibold text-[var(--color-warn)] hover:underline"
                  >
                    <AlertTriangle className="h-3 w-3" /> {totalWarnings} perlu dicek
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-primary-soft)] px-2.5 py-0.5 font-semibold text-[var(--color-primary-deep)]">
                    <Check className="h-3 w-3" /> Aman
                  </span>
                )}
              </div>
            </div>

            {/* Single Primary Orange CTA on this screen */}
            <button
              type="button"
              onClick={() => onGoToTab('itinerary')}
              className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-accent-hover)]"
            >
              Susun Jadwalku <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onGoToTab('explore')}
              className="mt-2 flex h-10 w-full items-center justify-center rounded-xl text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-soft)]"
            >
              Atau jelajah tempat dulu →
            </button>
          </div>
        </aside>
      </div>

      {/* Mobile Sticky Summary Bar (above bottom nav) */}
      <div className="no-print fixed inset-x-0 bottom-16 z-30 border-t border-[var(--color-line)] bg-[var(--color-surface)]/95 px-4 py-2.5 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div>
            <div className="text-[11px] text-[var(--color-ink-soft)]">Perkiraan total</div>
            <div className="font-display text-base font-bold tabular-nums text-[var(--color-ink)]">
              {rp(budget.total)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onGoToTab('itinerary')}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--color-accent)] px-4 text-xs font-semibold text-white"
          >
            Susun Jadwalku <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
