import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Clock,
  Filter,
  History,
  MapPin,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  LanguageCode,
  SafeZone,
  SafeZoneHistoryEvent,
  SafeZoneHistoryEventType,
} from '../../types/safecircle';
import { formatCoords, formatRelativeTime } from '../../lib/geo';
import { ConfirmDialog } from '../ConfirmDialog';

interface SafeZoneHistoryLogProps {
  events: SafeZoneHistoryEvent[];
  safeZones: SafeZone[];
  language: LanguageCode;
  onFocusCoords?: (coords: { lat: number; lng: number }) => void;
  onClearHistory: () => Promise<void>;
}

interface DailyFrequencyPoint {
  dateKey: string;
  dayLabel: string;
  fullDateLabel: string;
  entered: number;
  exited: number;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatExactTimestamp(epochMs: number, language: LanguageCode): string {
  try {
    return new Intl.DateTimeFormat(language === 'ta' ? 'ta-IN' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(epochMs));
  } catch {
    return new Date(epochMs).toLocaleString();
  }
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    value?: number;
    payload?: DailyFrequencyPoint;
  }>;
  isTa: boolean;
}

const HistoryFrequencyTooltip: React.FC<CustomTooltipProps> = ({ active, payload, isTa }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-sky-800/70 bg-white dark:bg-[#081028] px-3 py-2 shadow-lg text-xs space-y-1">
      <p className="font-semibold text-[#0F172A] dark:text-white">{point.fullDateLabel}</p>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <span className="w-2 h-2 rounded-xs bg-[#16A34A]" aria-hidden="true" />
          {isTa ? 'நுழைவுகள்' : 'Entries'}
        </span>
        <span className="font-mono font-bold text-[#16A34A]">{point.entered}</span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <span className="w-2 h-2 rounded-xs bg-[#F59E0B]" aria-hidden="true" />
          {isTa ? 'வெளியேற்றங்கள்' : 'Exits'}
        </span>
        <span className="font-mono font-bold text-[#F59E0B]">{point.exited}</span>
      </div>
    </div>
  );
};

export const SafeZoneHistoryLog: React.FC<SafeZoneHistoryLogProps> = ({
  events,
  safeZones,
  language,
  onFocusCoords,
  onClearHistory,
}) => {
  const isTa = language === 'ta';
  const [typeFilter, setTypeFilter] = useState<'all' | SafeZoneHistoryEventType>('all');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const zoneOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of events) {
      counts.set(ev.zoneId, (counts.get(ev.zoneId) ?? 0) + 1);
    }
    const byId = new Map<string, string>();
    for (const z of safeZones) {
      byId.set(z.id, z.name);
    }
    for (const ev of events) {
      if (!byId.has(ev.zoneId)) {
        byId.set(ev.zoneId, ev.zoneName);
      }
    }
    return Array.from(byId.entries()).map(([id, name]) => ({
      id,
      name,
      count: counts.get(id) ?? 0,
    }));
  }, [safeZones, events]);

  const effectiveZoneFilter =
    zoneFilter === 'all' || zoneOptions.some((z) => z.id === zoneFilter) ? zoneFilter : 'all';

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (typeFilter !== 'all' && ev.eventType !== typeFilter) return false;
      if (effectiveZoneFilter !== 'all' && ev.zoneId !== effectiveZoneFilter) return false;
      return true;
    });
  }, [events, typeFilter, effectiveZoneFilter]);

  const sevenDayData = useMemo<DailyFrequencyPoint[]>(() => {
    const locale = language === 'ta' ? 'ta-IN' : 'en-US';
    const shortFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric' });
    const fullFmt = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const buckets: DailyFrequencyPoint[] = [];
    const byDateKey = new Map<string, DailyFrequencyPoint>();

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const dateKey = toLocalDateKey(d);
      const point: DailyFrequencyPoint = {
        dateKey,
        dayLabel: shortFmt.format(d),
        fullDateLabel: fullFmt.format(d),
        entered: 0,
        exited: 0,
      };
      buckets.push(point);
      byDateKey.set(dateKey, point);
    }

    for (const ev of events) {
      if (effectiveZoneFilter !== 'all' && ev.zoneId !== effectiveZoneFilter) continue;
      const recordedMs = ev.recordedAt?.toMillis?.() ?? Date.now();
      if (!Number.isFinite(recordedMs)) continue;
      const key = toLocalDateKey(new Date(recordedMs));
      const bucket = byDateKey.get(key);
      if (!bucket) continue;
      if (ev.eventType === 'entered') {
        bucket.entered += 1;
      } else if (ev.eventType === 'exited') {
        bucket.exited += 1;
      }
    }

    return buckets;
  }, [events, effectiveZoneFilter, language]);

  const sevenDayTotals = useMemo(() => {
    let entries = 0;
    let exits = 0;
    for (const d of sevenDayData) {
      entries += d.entered;
      exits += d.exited;
    }
    return { entries, exits, total: entries + exits };
  }, [sevenDayData]);

  const handleConfirmClear = async () => {
    setClearing(true);
    try {
      await onClearHistory();
    } finally {
      setClearing(false);
      setConfirmClearOpen(false);
    }
  };

  return (
    <section
      aria-label={isTa ? 'உள்ளே / வெளியே சென்ற வரலாறு' : 'Entry/Exit History'}
      className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200/70 dark:border-sky-800/60 flex items-center justify-center shrink-0">
            <History className="w-4 h-4 text-[#0EA5E9]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-bold text-[#0F172A] dark:text-white">
                {isTa ? 'உள்ளே / வெளியே சென்ற வரலாறு' : 'Entry/Exit History'}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#081028] text-[11px] font-mono font-semibold text-[#64748B] dark:text-slate-300 tabular-nums">
                {filteredEvents.length}
              </span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              {isTa
                ? 'நீங்கள் பாதுகாப்பு மண்டலங்களுக்குள் நுழைந்த மற்றும் வெளியேறிய நேரப் பதிவுகள்.'
                : 'Timestamped log of when you entered or left your configured Safe Zones.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative inline-flex items-center">
            <Filter className="w-3.5 h-3.5 text-[#0EA5E9] absolute left-2.5 pointer-events-none" />
            <select
              aria-label={isTa ? 'மண்டலம் வாரியாக வடிகட்டு' : 'Filter by Safe Zone'}
              value={effectiveZoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="pl-8 pr-7 py-1.5 rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0EA5E9] max-w-[200px] truncate cursor-pointer"
            >
              <option value="all">
                {isTa
                  ? `எல்லா மண்டலங்களும் (${events.length})`
                  : `All Safe Zones (${events.length})`}
              </option>
              {zoneOptions.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name} ({z.count})
                </option>
              ))}
            </select>
          </div>

          <div
            role="group"
            aria-label={isTa ? 'நிகழ்வு வடிகட்டி' : 'Filter by event type'}
            className="inline-flex rounded-xl border border-slate-200 dark:border-sky-900/50 bg-slate-50 dark:bg-[#081028] p-0.5"
          >
            {(['all', 'entered', 'exited'] as const).map((val) => {
              const active = typeFilter === val;
              const label =
                val === 'all'
                  ? isTa
                    ? 'அனைத்தும்'
                    : 'All'
                  : val === 'entered'
                  ? isTa
                    ? 'நுழைந்தது'
                    : 'Entered'
                  : isTa
                  ? 'வெளியேறியது'
                  : 'Left';
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => setTypeFilter(val)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#0C1532] text-[#0EA5E9] shadow-xs'
                      : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {events.length > 0 && (
            <button
              type="button"
              disabled={clearing}
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-sky-900/50 text-xs font-semibold text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isTa ? 'அழி' : 'Clear'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 7-Day Entry & Exit Frequency Chart (Recharts) */}
      <div className="rounded-xl border border-slate-200/80 dark:border-sky-900/50 bg-slate-50/70 dark:bg-[#081028]/80 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#0EA5E9]" />
            <h3 className="font-display text-xs sm:text-sm font-bold text-[#0F172A] dark:text-white">
              {isTa
                ? 'கடந்த 7 நாட்களில் மண்டல நுழைவு & வெளியேற்றங்கள்'
                : 'Last 7 Days Zone Activity'}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium tabular-nums">
            {typeFilter !== 'exited' && (
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" aria-hidden="true" />
                <span>
                  {isTa ? 'நுழைவுகள்' : 'Entries'}:{' '}
                  <strong className="font-mono text-[#16A34A]">{sevenDayTotals.entries}</strong>
                </span>
              </span>
            )}
            {typeFilter !== 'entered' && (
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#F59E0B]" aria-hidden="true" />
                <span>
                  {isTa ? 'வெளியேற்றங்கள்' : 'Exits'}:{' '}
                  <strong className="font-mono text-[#F59E0B]">{sevenDayTotals.exits}</strong>
                </span>
              </span>
            )}
          </div>
        </div>

        <div className="w-full h-[185px] min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={sevenDayData}
              margin={{ top: 6, right: 8, left: -12, bottom: 0 }}
              barGap={4}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="rgba(148, 163, 184, 0.22)"
              />
              <XAxis
                dataKey="dayLabel"
                tick={{ fontSize: 11, fill: '#94A3B8' }}
                axisLine={false}
                tickLine={false}
                interval={0}
              />
              <YAxis
                allowDecimals={false}
                domain={[0, (dataMax: number) => Math.max(4, Math.ceil(dataMax))]}
                tick={{ fontSize: 11, fill: '#94A3B8' }}
                axisLine={false}
                tickLine={false}
                width={32}
              />
              <Tooltip
                cursor={{ fill: 'rgba(14, 165, 233, 0.08)' }}
                content={<HistoryFrequencyTooltip isTa={isTa} />}
              />
              {typeFilter !== 'exited' && (
                <Bar
                  dataKey="entered"
                  name={isTa ? 'நுழைவுகள்' : 'Entries'}
                  fill="#16A34A"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={20}
                />
              )}
              {typeFilter !== 'entered' && (
                <Bar
                  dataKey="exited"
                  name={isTa ? 'வெளியேற்றங்கள்' : 'Exits'}
                  fill="#F59E0B"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={20}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {filteredEvents.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-sky-900/50 bg-slate-50/70 dark:bg-[#081028]/70 px-4 py-6 text-center space-y-1.5">
          <Clock className="w-5 h-5 text-slate-400 mx-auto" />
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {events.length === 0
              ? isTa
                ? 'உள்ளே / வெளியே சென்ற பதிவுகள் இன்னும் இல்லை.'
                : 'No Safe Zone entry or exit events recorded yet.'
              : isTa
              ? 'தேர்ந்தெடுக்கப்பட்ட வடிகட்டிக்குப் பொருந்தும் பதிவுகள் இல்லை.'
              : 'No history events match the selected filter.'}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 max-w-md mx-auto">
            {isTa
              ? 'GPS இயக்கப்பட்ட நிலையில் நீங்கள் ஒரு பாதுகாப்பு மண்டலத்திற்குள் நுழையும்போது அல்லது வெளியேறும்போது நேர முத்திரைகள் தானாகப் பதிவு செய்யப்படும்.'
              : 'Timestamps are automatically logged whenever live GPS detects you entering or leaving an enabled Safe Zone.'}
          </p>
          {(typeFilter !== 'all' || effectiveZoneFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter('all');
                setZoneFilter('all');
              }}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 text-xs font-semibold text-[#0EA5E9] hover:border-[#0EA5E9] cursor-pointer mt-1"
            >
              {isTa ? 'வடிகட்டிகளை மீட்டமை' : 'Reset Filters'}
            </button>
          )}
        </div>
      ) : (
        <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100 dark:divide-sky-900/40 pr-1">
          {filteredEvents.map((ev) => {
            const isEntered = ev.eventType === 'entered';
            const recordedMs = ev.recordedAt?.toMillis?.() ?? Date.now();
            const matchingZone = safeZones.find((z) => z.id === ev.zoneId);
            const focusLat =
              typeof ev.latitude === 'number' ? ev.latitude : matchingZone?.latitude;
            const focusLng =
              typeof ev.longitude === 'number' ? ev.longitude : matchingZone?.longitude;
            const canFocus =
              Boolean(onFocusCoords) &&
              typeof focusLat === 'number' &&
              typeof focusLng === 'number';

            return (
              <div
                key={ev.id}
                className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      isEntered
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-[#16A34A] border border-emerald-200/70 dark:border-emerald-800/50'
                        : 'bg-amber-50 dark:bg-amber-950/50 text-[#D97706] border border-amber-200/70 dark:border-amber-800/50'
                    }`}
                  >
                    {isEntered ? (
                      <ArrowDownLeft className="w-4 h-4" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide ${
                          isEntered
                            ? 'bg-emerald-100/80 dark:bg-emerald-950/70 text-[#16A34A]'
                            : 'bg-amber-100/80 dark:bg-amber-950/70 text-[#D97706]'
                        }`}
                      >
                        {isEntered
                          ? isTa
                            ? 'நுழைந்தது'
                            : 'Entered'
                          : isTa
                          ? 'வெளியேறியது'
                          : 'Left'}
                      </span>
                      <span className="text-sm font-semibold text-[#0F172A] dark:text-white truncate">
                        {ev.zoneName}
                      </span>
                      <span className="text-[11px] capitalize text-[#64748B] dark:text-slate-400">
                        · {ev.zoneCategory}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B] dark:text-slate-300 font-mono tabular-nums">
                      <span>{formatExactTimestamp(recordedMs, language)}</span>
                      <span className="text-slate-400 dark:text-slate-500">·</span>
                      <span className="font-sans text-[11px] text-[#64748B] dark:text-slate-400">
                        {formatRelativeTime(recordedMs)}
                      </span>
                    </div>

                    {typeof ev.latitude === 'number' && typeof ev.longitude === 'number' && (
                      <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                        {formatCoords(ev.latitude, ev.longitude)}
                      </p>
                    )}
                  </div>
                </div>

                {canFocus && (
                  <button
                    type="button"
                    onClick={() => onFocusCoords!({ lat: focusLat!, lng: focusLng! })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-sky-900/50 bg-slate-50 dark:bg-[#081028] hover:border-[#0EA5E9] text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer transition-colors"
                    title={isTa ? 'வரைபடத்தில் காட்டு' : 'Focus on map'}
                  >
                    <MapPin className="w-3 h-3 text-[#0EA5E9]" />
                    <span className="hidden sm:inline">{isTa ? 'வரைபடம்' : 'Map'}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmClearOpen}
        title={isTa ? 'நுழைவு/வெளியேற்ற வரலாற்றை அழிக்கவா?' : 'Clear Entry/Exit History?'}
        description={
          isTa
            ? 'பதிவுசெய்யப்பட்ட அனைத்து பாதுகாப்பு மண்டல நுழைவு மற்றும் வெளியேற்ற நேர முத்திரைகளும் நீக்கப்படும்.'
            : 'This will permanently remove all recorded Safe Zone entry and exit timestamps.'
        }
        confirmLabel={isTa ? 'வரலாற்றை அழி' : 'Clear History'}
        tone="danger"
        onConfirm={() => void handleConfirmClear()}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </section>
  );
};
