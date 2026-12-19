import { useState } from 'react';
import {
  Car,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  Plus,
  TrainFront,
  Trash2,
} from 'lucide-react';
import { INTERCITY_ROUTES, LOCAL_TRANSPORT_MODES, WHOOSH_INFO } from '../data/transits';
import { SelectedTransitLeg, TransitModeId, TripSettings } from '../types';
import { formatDuration, makeId, rp } from '../lib/utils';

interface TransportTabProps {
  settings: TripSettings;
  transits: SelectedTransitLeg[];
  onAddTransit: (leg: SelectedTransitLeg) => void;
  onUpdateTransit: (id: string, patch: Partial<SelectedTransitLeg>) => void;
  onRemoveTransit: (id: string) => void;
  onUpdateSettings: (patch: Partial<TripSettings>) => void;
}

export function TransitTab({
  settings,
  transits,
  onAddTransit,
  onUpdateTransit,
  onRemoveTransit,
  onUpdateSettings,
}: TransportTabProps) {
  const [subTab, setSubTab] = useState<'intercity' | 'local'>('intercity');
  const [activeRouteId, setActiveRouteId] = useState<string>('jkt-bdg');
  const [showWhooshTip, setShowWhooshTip] = useState(false);

  const route = INTERCITY_ROUTES.find((r) => r.id === activeRouteId) ?? INTERCITY_ROUTES[0];

  const handleQuickAdd = (optionId: TransitModeId, direction: 'outbound' | 'return') => {
    const defaultDay = direction === 'outbound' ? 1 : settings.days;
    const defaultTime = direction === 'outbound' ? '08:30' : '17:30';
    onAddTransit({
      id: makeId('tr'),
      routeId: route.id,
      optionId,
      day: defaultDay,
      departureTime: defaultTime,
      direction,
      enabled: true,
    });
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] p-1">
          <button
            type="button"
            onClick={() => setSubTab('intercity')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'intercity'
                ? 'bg-[var(--color-primary-deep)] text-white'
                : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
            }`}
          >
            <TrainFront className="h-3.5 w-3.5" /> Antar kota (Whoosh / KAI)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('local')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              subTab === 'local'
                ? 'bg-[var(--color-primary-deep)] text-white'
                : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
            }`}
          >
            <Car className="h-3.5 w-3.5" /> Transport lokal
          </button>
        </div>

        {/* Small Check-in Tooltip Trigger */}
        {subTab === 'intercity' && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowWhooshTip((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
            >
              <Info className="h-3.5 w-3.5 text-[var(--color-primary)]" /> Info KA Feeder & check-in Whoosh
            </button>
            {showWhooshTip && (
              <div className="card-elevated absolute right-0 z-20 mt-2 w-80 p-3.5 text-xs leading-relaxed">
                <p className="font-semibold text-[var(--color-ink)]">Tips Whoosh Jakarta ↔ Bandung</p>
                <p className="mt-1 text-[var(--color-ink-soft)]">{WHOOSH_INFO.feederTip}</p>
                <p className="mt-1.5 text-[var(--color-warn)]">{WHOOSH_INFO.checkInTip}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {subTab === 'intercity' ? (
        <>
          {/* Compact Active Segments List (1-line empty state if 0) */}
          {transits.length === 0 ? (
            <div className="flex items-center justify-between rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-3 text-xs text-[var(--color-ink-soft)]">
              <span>Belum ada tiket antar-kota. Pilih koridor di bawah, lalu tap Berangkat atau Pulang.</span>
            </div>
          ) : (
            <section className="card-elevated p-4">
              <h3 className="mb-2.5 font-display text-base font-semibold text-[var(--color-ink)]">
                Tiket antar-kota di rencanamu ({transits.length})
              </h3>
              <div className="space-y-2">
                {transits.map((leg) => {
                  const r = INTERCITY_ROUTES.find((x) => x.id === leg.routeId);
                  const opt = r?.options.find((x) => x.id === leg.optionId);
                  if (!r || !opt) return null;
                  const isVeh = Boolean(opt.pricePerVehicle && opt.pricePerVehicle > 0);
                  const unitCount = isVeh
                    ? Math.max(1, Math.ceil(settings.people / (opt.vehicleCapacity ?? 6)))
                    : settings.people;
                  const unitPrice =
                    leg.customPricePerPerson !== undefined
                      ? leg.customPricePerPerson
                      : isVeh
                        ? opt.pricePerVehicle!
                        : opt.pricePerPerson + (opt.feederCostPerPerson ?? 0);
                  const subtotal = leg.enabled ? unitPrice * unitCount : 0;

                  return (
                    <div
                      key={leg.id}
                      className={`grid items-center gap-3 rounded-xl border p-3 md:grid-cols-[auto_1fr_auto] ${
                        leg.enabled
                          ? 'border-[var(--color-primary)]/40 bg-[var(--color-surface-soft)]'
                          : 'border-[var(--color-line)] opacity-60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={leg.enabled}
                        onChange={(e) => onUpdateTransit(leg.id, { enabled: e.target.checked })}
                        aria-label="Aktifkan segmen"
                        className="h-4 w-4 accent-[var(--color-primary)]"
                      />
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded-full bg-[var(--color-accent-soft)] px-2 py-0.5 font-semibold text-[var(--color-warn)]">
                            {leg.direction === 'outbound' ? 'Berangkat' : 'Pulang'}
                          </span>
                          <strong className="font-display text-sm text-[var(--color-ink)]">
                            {opt.label}
                          </strong>
                          <span className="text-[var(--color-ink-soft)]">
                            ({r.fromCity} → {r.toCity})
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <select
                            value={leg.day}
                            onChange={(e) => onUpdateTransit(leg.id, { day: Number(e.target.value) })}
                            className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs font-medium"
                          >
                            {Array.from({ length: settings.days }, (_, i) => (
                              <option key={i + 1} value={i + 1}>
                                Hari {i + 1}
                              </option>
                            ))}
                          </select>
                          <input
                            type="time"
                            value={leg.departureTime}
                            onChange={(e) =>
                              onUpdateTransit(leg.id, { departureTime: e.target.value })
                            }
                            className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs tabular-nums"
                          />
                          <label className="inline-flex items-center gap-1 text-[var(--color-ink-soft)]">
                            Tarif/{isVeh ? 'mobil' : 'org'}:
                            <input
                              type="number"
                              step={10000}
                              value={unitPrice}
                              onChange={(e) =>
                                onUpdateTransit(leg.id, {
                                  customPricePerPerson: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-24 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs font-semibold tabular-nums text-[var(--color-ink)]"
                            />
                          </label>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 md:justify-end">
                        <div className="text-right tabular-nums">
                          <div className="font-display text-sm font-bold text-[var(--color-ink)]">
                            {rp(subtotal)}
                          </div>
                          <div className="text-[11px] text-[var(--color-ink-soft)]">
                            {unitCount} {isVeh ? 'mobil' : 'org'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveTransit(leg.id)}
                          className="rounded-lg p-1.5 text-[var(--color-warn)] hover:bg-[var(--color-warn-bg)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Corridor Comparison */}
          <section className="card-elevated p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
                Bandingkan rute antar-kota
              </h2>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {INTERCITY_ROUTES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveRouteId(r.id)}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      activeRouteId === r.id
                        ? 'bg-[var(--color-primary)] text-white'
                        : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-primary)]'
                    }`}
                  >
                    {r.fromCity} ↔ {r.toCity}
                  </button>
                ))}
              </div>
            </div>

            <p className="mb-4 text-xs text-[var(--color-ink-soft)]">
              Jarak darat ±{route.distanceKm} km · Total biaya dihitung untuk {settings.people} orang.
            </p>

            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {route.options.map((opt) => {
                const isWhoosh = opt.id.startsWith('whoosh');
                const isVeh = Boolean(opt.pricePerVehicle && opt.pricePerVehicle > 0);
                const units = isVeh
                  ? Math.max(1, Math.ceil(settings.people / (opt.vehicleCapacity ?? 6)))
                  : settings.people;
                const totalOnce = isVeh
                  ? opt.pricePerVehicle! * units
                  : (opt.pricePerPerson + (opt.feederCostPerPerson ?? 0)) * units;
                const doorToDoor = opt.railOrDriveMin + opt.doorToDoorBufferMin;

                return (
                  <div
                    key={opt.id}
                    className={`flex flex-col rounded-2xl border p-4 transition-all ${
                      isWhoosh
                        ? 'border-[var(--color-primary)] bg-[var(--color-surface-soft)]'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-ink-soft)]">
                        {opt.provider}
                      </span>
                      {opt.id === 'whoosh_premium' ? (
                        <span className="rounded-full bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--color-warn)]">
                          Tercepat
                        </span>
                      ) : opt.recommended ? (
                        <span className="rounded-full bg-[var(--color-primary-soft)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--color-primary-deep)]">
                          Direkomendasikan
                        </span>
                      ) : null}
                    </div>

                    <h3 className="mt-1 font-display text-base font-bold text-[var(--color-ink)]">
                      {opt.label}
                    </h3>

                    <div className="mt-2 tabular-nums">
                      <div className="font-display text-xl font-bold text-[var(--color-ink)]">
                        {rp(totalOnce)}
                        <span className="ml-1 text-xs font-normal text-[var(--color-ink-soft)]">
                          ({settings.people} org)
                        </span>
                      </div>
                      <div className="text-[11.5px] text-[var(--color-ink-soft)]">
                        {isVeh ? `${rp(opt.pricePerVehicle!)}/mobil` : `${rp(opt.pricePerPerson)}/orang`}
                      </div>
                    </div>

                    <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-primary-soft)]/70 px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--color-primary-deep)]">
                      <Clock className="h-3.5 w-3.5" />
                      <span>
                        {formatDuration(opt.railOrDriveMin)} · ±{formatDuration(doorToDoor)} door-to-door
                      </span>
                    </div>

                    <ul className="mt-2.5 space-y-1 text-[11.5px] text-[var(--color-ink-soft)]">
                      {opt.highlights.map((h) => (
                        <li key={h} className="flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]" />
                          {h}
                        </li>
                      ))}
                    </ul>

                    <div className="mt-auto space-y-2 pt-3">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(opt.id, 'outbound')}
                          className="inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-[var(--color-primary)] bg-[var(--color-primary)] text-xs font-semibold text-white hover:bg-[var(--color-primary-deep)]"
                        >
                          <Plus className="h-3 w-3" /> Berangkat
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(opt.id, 'return')}
                          className="inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-[var(--color-primary)] text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-soft)]"
                        >
                          <Plus className="h-3 w-3" /> Pulang
                        </button>
                      </div>
                      <a
                        href={opt.bookingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-1 text-[11.5px] font-semibold text-[var(--color-primary)] hover:underline"
                      >
                        {isWhoosh ? 'Cek tiket resmi KCIC' : `Cek di ${opt.provider}`}{' '}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        /* LOCAL TRANSPORT SUB-TAB */
        <section className="card-elevated p-5">
          <h2 className="font-display text-xl font-semibold text-[var(--color-ink)]">
            Transportasi lokal di dalam kota
          </h2>
          <p className="mt-1 text-xs text-[var(--color-ink-soft)]">
            Otomatis menghitung jumlah armada sesuai kapasitas untuk {settings.people} orang.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {LOCAL_TRANSPORT_MODES.map((m) => {
              const active = settings.localTransportId === m.id;
              const units = Math.max(1, Math.ceil(settings.people / m.capacity));
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateSettings({ localTransportId: m.id })}
                  className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                    active
                      ? 'border-2 border-[var(--color-primary)] bg-[var(--color-surface-soft)]'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-primary)]/50'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-semibold text-[var(--color-ink)]">
                        {m.name}
                      </h3>
                      {active && (
                        <span className="rounded-full bg-[var(--color-primary)] px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
                          Dipilih
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[var(--color-ink-soft)]">{m.note}</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-[var(--color-line)] pt-2.5 text-xs tabular-nums">
                    <span className="text-[var(--color-ink-soft)]">
                      Butuh <strong>{units} armada</strong> (maks {m.capacity}/unit)
                    </span>
                    <span className="font-semibold text-[var(--color-primary-deep)]">
                      {m.dailyBasePerUnit > 0 ? `${rp(m.dailyBasePerUnit)}/hr` : ''}
                      {m.dailyBasePerUnit > 0 && m.perKmRate > 0 ? ' + ' : ''}
                      {m.perKmRate > 0 ? `${rp(m.perKmRate)}/km` : ''}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
