import React, { useMemo, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  BatteryLow,
  PlusCircle,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BatteryHistorySample, LanguageCode } from '../../types/safecircle';
import { formatRelativeTime } from '../../lib/geo';
import { ConfirmDialog } from '../ConfirmDialog';

interface BatteryUsageHistoryChartProps {
  samples: BatteryHistorySample[];
  deviceBattery: { level: number; charging: boolean } | null;
  lowBatteryThreshold?: number;
  language: LanguageCode;
  onCaptureSnapshot?: () => Promise<void>;
  onClearHistory: () => Promise<void>;
}

interface BatteryChartPoint {
  ts: number;
  level: number;
  charging: boolean;
  deltaPct: number | null;
  drainRatePerHour: number | null;
  elapsedMinutes: number | null;
  isLive?: boolean;
}

function formatAxisHour(ts: number, windowEnd: number, language: LanguageCode): string {
  if (Math.abs(windowEnd - ts) < 60_000) {
    return language === 'ta' ? 'இப்போது' : 'Now';
  }
  try {
    return new Intl.DateTimeFormat(language === 'ta' ? 'ta-IN' : 'en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleTimeString();
  }
}

function formatExactTime(ts: number, language: LanguageCode): string {
  try {
    return new Intl.DateTimeFormat(language === 'ta' ? 'ta-IN' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

interface BatteryTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: BatteryChartPoint }>;
  language: LanguageCode;
}

const BatteryTooltip: React.FC<BatteryTooltipProps> = ({ active, payload, language }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  const isTa = language === 'ta';

  const levelColor =
    point.level <= 15
      ? 'text-[#DC2626]'
      : point.level <= 30
      ? 'text-[#D97706]'
      : point.charging
      ? 'text-[#16A34A]'
      : 'text-[#0EA5E9]';

  return (
    <div className="rounded-xl border border-slate-200 dark:border-sky-800/70 bg-white dark:bg-[#081028] px-3 py-2.5 shadow-lg text-xs space-y-1.5 min-w-[170px]">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold text-[#0F172A] dark:text-white tabular-nums">
          {formatExactTime(point.ts, language)}
        </span>
        {point.isLive && (
          <span className="text-[10px] font-semibold text-[#0EA5E9]">
            {isTa ? 'நேரடி' : 'Live'}
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-[#64748B] dark:text-slate-400">
          {isTa ? 'மின்கல அளவு' : 'Battery Level'}
        </span>
        <span className={`font-mono font-bold ${levelColor}`}>{point.level}%</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[#64748B] dark:text-slate-400">
          {isTa ? 'நிலை' : 'State'}
        </span>
        <span className="font-medium text-slate-700 dark:text-slate-200">
          {point.charging
            ? isTa
              ? 'சார்ஜ் ஆகிறது'
              : 'Charging'
            : isTa
            ? 'மின்கல பயன்பாடு'
            : 'Discharging'}
        </span>
      </div>
      {point.deltaPct !== null && point.elapsedMinutes !== null && point.elapsedMinutes >= 1 && (
        <div className="pt-1 border-t border-slate-100 dark:border-sky-900/50 flex items-center justify-between gap-3 tabular-nums text-[11px]">
          <span className="text-[#64748B] dark:text-slate-400">
            {isTa ? 'மாற்றம்' : 'Change'}
          </span>
          <span
            className={`font-mono font-semibold ${
              point.deltaPct < 0
                ? 'text-[#D97706]'
                : point.deltaPct > 0
                ? 'text-[#16A34A]'
                : 'text-slate-500'
            }`}
          >
            {point.deltaPct > 0 ? `+${point.deltaPct}%` : `${point.deltaPct}%`}
            {point.drainRatePerHour !== null && point.deltaPct < 0
              ? ` (${point.drainRatePerHour.toFixed(1)}%/h)`
              : ''}
          </span>
        </div>
      )}
    </div>
  );
};

export const BatteryUsageHistoryChart: React.FC<BatteryUsageHistoryChartProps> = ({
  samples,
  deviceBattery,
  lowBatteryThreshold = 15,
  language,
  onCaptureSnapshot,
  onClearHistory,
}) => {
  const isTa = language === 'ta';
  const [capturing, setCapturing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const batteryApiSupported =
    typeof navigator !== 'undefined' &&
    'getBattery' in navigator &&
    typeof (navigator as Navigator & { getBattery?: unknown }).getBattery === 'function';

  const { windowStart, windowEnd, ticks, chartData, summary } = useMemo(() => {
    const now = Date.now();
    const start = now - 24 * 60 * 60 * 1000;

    // 7 evenly spaced 4-hour ticks spanning the last 24 hours ending at "Now"
    const computedTicks: number[] = [];
    for (let i = 6; i >= 0; i--) {
      computedTicks.push(now - i * 4 * 60 * 60 * 1000);
    }

    const rawPoints: Array<{ ts: number; level: number; charging: boolean; isLive?: boolean }> = [];
    for (const s of samples) {
      const ts = s.recordedAt?.toMillis?.();
      if (typeof ts !== 'number' || !Number.isFinite(ts)) continue;
      if (ts < start || ts > now + 60_000) continue;
      rawPoints.push({
        ts: Math.min(ts, now),
        level: Math.min(100, Math.max(0, Math.round(s.level))),
        charging: Boolean(s.charging),
      });
    }
    rawPoints.sort((a, b) => a.ts - b.ts);

    // Append live device reading if not already represented in the last 90 seconds
    if (deviceBattery) {
      const last = rawPoints[rawPoints.length - 1];
      const shouldAppendLive =
        !last ||
        now - last.ts >= 90_000 ||
        last.level !== deviceBattery.level ||
        last.charging !== deviceBattery.charging;
      if (shouldAppendLive) {
        rawPoints.push({
          ts: now,
          level: deviceBattery.level,
          charging: deviceBattery.charging,
          isLive: true,
        });
      }
    }

    const enriched: BatteryChartPoint[] = [];
    let totalDrainPct = 0;
    let totalDrainMs = 0;
    let steepestDrop: { dropPct: number; ratePerHr: number; fromTs: number; toTs: number } | null =
      null;

    for (let i = 0; i < rawPoints.length; i++) {
      const cur = rawPoints[i];
      const prev = i > 0 ? rawPoints[i - 1] : null;
      let deltaPct: number | null = null;
      let elapsedMinutes: number | null = null;
      let drainRatePerHour: number | null = null;

      if (prev) {
        deltaPct = cur.level - prev.level;
        const deltaMs = cur.ts - prev.ts;
        elapsedMinutes = deltaMs / 60_000;

        if (deltaPct < 0 && !prev.charging && !cur.charging && deltaMs >= 60_000) {
          const hrs = deltaMs / 3_600_000;
          const rate = Math.abs(deltaPct) / hrs;
          drainRatePerHour = rate;
          totalDrainPct += Math.abs(deltaPct);
          totalDrainMs += deltaMs;

          if (!steepestDrop || Math.abs(deltaPct) > steepestDrop.dropPct) {
            steepestDrop = {
              dropPct: Math.abs(deltaPct),
              ratePerHr: rate,
              fromTs: prev.ts,
              toTs: cur.ts,
            };
          }
        }
      }

      enriched.push({
        ts: cur.ts,
        level: cur.level,
        charging: cur.charging,
        deltaPct,
        drainRatePerHour,
        elapsedMinutes,
        isLive: cur.isLive,
      });
    }

    const minLevel =
      enriched.length > 0 ? Math.min(...enriched.map((p) => p.level)) : null;
    const maxLevel =
      enriched.length > 0 ? Math.max(...enriched.map((p) => p.level)) : null;
    const avgDrainPerHour =
      totalDrainMs >= 60_000 ? totalDrainPct / (totalDrainMs / 3_600_000) : null;

    return {
      windowStart: start,
      windowEnd: now,
      ticks: computedTicks,
      chartData: enriched,
      summary: {
        minLevel,
        maxLevel,
        avgDrainPerHour,
        steepestDrop,
        latestSampleTs: enriched.length > 0 ? enriched[enriched.length - 1].ts : null,
      },
    };
  }, [samples, deviceBattery]);

  const handleCapture = async () => {
    if (!onCaptureSnapshot) return;
    setCapturing(true);
    setActionError(null);
    try {
      await onCaptureSnapshot();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to save battery reading.'
      );
    } finally {
      setCapturing(false);
    }
  };

  const handleConfirmClear = async () => {
    setClearing(true);
    setActionError(null);
    try {
      await onClearHistory();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to clear battery history.'
      );
    } finally {
      setClearing(false);
      setConfirmClearOpen(false);
    }
  };

  const CurrentBatteryIcon = deviceBattery?.charging
    ? BatteryCharging
    : deviceBattery && deviceBattery.level <= lowBatteryThreshold
    ? BatteryLow
    : Battery;

  return (
    <section
      aria-label={isTa ? 'மின்கல பயன்பாட்டு வரலாறு (24 மணி நேரம்)' : 'Battery Usage History'}
      className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200/70 dark:border-sky-800/60 flex items-center justify-center shrink-0">
            <CurrentBatteryIcon
              className={`w-4 h-4 ${
                deviceBattery?.charging
                  ? 'text-[#16A34A]'
                  : deviceBattery && deviceBattery.level <= lowBatteryThreshold
                  ? 'text-[#DC2626]'
                  : 'text-[#0EA5E9]'
              }`}
            />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#0F172A] dark:text-white">
              {isTa ? 'மின்கல பயன்பாட்டு வரலாறு' : 'Battery Usage History'}
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              {isTa
                ? 'மின்கலச் சரிவு முறைகளைக் கண்டறிய கடந்த 24 மணி நேர சாதன மின்கல அளவுகள்.'
                : 'Device battery percentage over the last 24 hours to spot drain patterns and low-power windows.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {deviceBattery && onCaptureSnapshot && (
            <button
              type="button"
              disabled={capturing}
              onClick={() => void handleCapture()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-sky-900/50 bg-slate-50 dark:bg-[#081028] hover:border-[#0EA5E9] text-xs font-semibold text-[#0F172A] dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <PlusCircle className="w-3.5 h-3.5 text-[#0EA5E9]" />
              <span>{capturing ? (isTa ? 'பதிவு...' : 'Logging...') : isTa ? 'இப்போது பதிவு செய்' : 'Log Reading'}</span>
            </button>
          )}
          {samples.length > 0 && (
            <button
              type="button"
              disabled={clearing}
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-sky-900/50 text-xs font-semibold text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isTa ? 'அழி' : 'Clear'}</span>
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <p
          role="alert"
          className="text-xs text-[#DC2626] bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl px-3 py-2"
        >
          {actionError}
        </p>
      )}

      {/* Key Metrics Strip (unboxed clean dividers with tabular numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3 border-y border-slate-100 dark:border-sky-900/40">
        <div>
          <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
            {isTa ? 'தற்போதைய மின்கலம்' : 'Current Level'}
          </p>
          <p className="text-base font-bold font-mono tabular-nums text-[#0F172A] dark:text-white mt-0.5">
            {deviceBattery
              ? `${deviceBattery.level}%`
              : chartData.length > 0
              ? `${chartData[chartData.length - 1].level}%`
              : '—'}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
            {deviceBattery
              ? deviceBattery.charging
                ? isTa
                  ? 'சார்ஜ் ஆகிறது'
                  : 'Charging'
                : isTa
                ? 'மின்கலத்தில் இயங்குகிறது'
                : 'On battery'
              : batteryApiSupported
              ? isTa
                ? 'படிக்கிறது...'
                : 'Awaiting reading'
              : isTa
              ? 'உலாவி ஆதரிக்கவில்லை'
              : 'API unsupported here'}
          </p>
        </div>

        <div>
          <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
            {isTa ? '24 மணி வரம்பு' : '24h Low / High'}
          </p>
          <p className="text-base font-bold font-mono tabular-nums text-[#0F172A] dark:text-white mt-0.5">
            {summary.minLevel !== null && summary.maxLevel !== null
              ? `${summary.minLevel}% – ${summary.maxLevel}%`
              : '—'}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 tabular-nums">
            {chartData.length}{' '}
            {isTa
              ? 'பதிவுகள்'
              : chartData.length === 1
              ? 'reading logged'
              : 'readings logged'}
          </p>
        </div>

        <div>
          <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
            {isTa ? 'சராசரி சரிவு விகிதம்' : 'Avg Drain Rate'}
          </p>
          <p className="text-base font-bold font-mono tabular-nums text-[#0F172A] dark:text-white mt-0.5">
            {summary.avgDrainPerHour !== null
              ? `-${summary.avgDrainPerHour.toFixed(1)}%/hr`
              : '—'}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5">
            {summary.avgDrainPerHour !== null
              ? summary.avgDrainPerHour >= 12
                ? isTa
                  ? 'அதிக மின்கலச் சரிவு'
                  : 'Heavy drain detected'
                : isTa
                ? 'சாதாரண மின்கல பயன்பாடு'
                : 'Steady discharge'
              : isTa
              ? 'சரிவு இன்னும் இல்லை'
              : 'No drain interval yet'}
          </p>
        </div>

        <div>
          <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
            {isTa ? 'அதிகபட்ச சரிவு' : 'Peak Drain Window'}
          </p>
          <p className="text-base font-bold font-mono tabular-nums text-[#0F172A] dark:text-white mt-0.5">
            {summary.steepestDrop ? `-${summary.steepestDrop.dropPct}%` : '—'}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
            {summary.steepestDrop
              ? `${formatAxisHour(summary.steepestDrop.fromTs, windowEnd, language)} – ${formatAxisHour(summary.steepestDrop.toTs, windowEnd, language)}`
              : summary.latestSampleTs
              ? `${isTa ? 'கடைசி:' : 'Updated'} ${formatRelativeTime(summary.latestSampleTs)}`
              : isTa
              ? 'தரவு சேகரிக்கிறது'
              : 'Collecting samples'}
          </p>
        </div>
      </div>

      {/* 24-Hour Recharts Visualization */}
      {chartData.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-sky-900/50 bg-slate-50/70 dark:bg-[#081028]/70 px-4 py-8 text-center space-y-2">
          <TrendingDown className="w-5 h-5 text-slate-400 mx-auto" />
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {batteryApiSupported
              ? isTa
                ? 'கடந்த 24 மணி நேரத்தில் மின்கல அளவுகள் இன்னும் பதிவு செய்யப்படவில்லை.'
                : 'No battery readings recorded in the last 24 hours yet.'
              : isTa
              ? 'இந்த உலாவியில் Battery Status API கிடைக்கவில்லை.'
              : 'Your browser does not expose the live Battery Status API.'}
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
            {batteryApiSupported
              ? isTa
                ? 'நீங்கள் பயன்பாட்டைப் பயன்படுத்தும்போது ஒவ்வொரு 15 நிமிடங்களுக்கும் மின்கல அளவு மாறும்போதும் தானாகப் பதிவு செய்யப்படும்.'
                : 'Readings are automatically sampled every 15 minutes and whenever your battery level shifts by 2% or charger state changes.'
              : isTa
              ? 'Chrome, Edge அல்லது Android சாதனங்களில் திறக்கும்போது 24 மணி நேர மின்கல வரலாறு தானாக இங்கே காண்பிக்கப்படும்.'
              : 'Open TrustSphere on Chrome, Edge, or Android to automatically log your device battery percentage and drain curve across 24 hours.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0EA5E9]" aria-hidden="true" />
                <span>{isTa ? 'மின்கல அளவு (%)' : 'Battery Level (%)'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
                <span>{isTa ? 'சார்ஜ்' : 'Charging point'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 border-t border-dashed border-[#DC2626]" aria-hidden="true" />
                <span>
                  {isTa
                    ? `${lowBatteryThreshold}% குறைந்த மின்கல எச்சரிக்கை`
                    : `${lowBatteryThreshold}% Low-Battery Alert Line`}
                </span>
              </span>
            </div>
            <span className="tabular-nums">
              {isTa ? 'கடந்த 24 மணி நேரம்' : 'Rolling 24-hour window'}
            </span>
          </div>

          <div className="w-full h-[230px] min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 12, right: 12, left: -10, bottom: 2 }}
              >
                <defs>
                  <linearGradient id="batteryUsageGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(148, 163, 184, 0.22)"
                />
                <XAxis
                  dataKey="ts"
                  type="number"
                  scale="time"
                  domain={[windowStart, windowEnd]}
                  ticks={ticks}
                  tickFormatter={(val: number) => formatAxisHour(val, windowEnd, language)}
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(val: number) => `${val}%`}
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                  width={38}
                />
                <ReferenceLine
                  y={lowBatteryThreshold}
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                  strokeOpacity={0.7}
                />
                <Tooltip
                  cursor={{ stroke: 'rgba(14, 165, 233, 0.4)', strokeWidth: 1 }}
                  content={<BatteryTooltip language={language} />}
                />
                <Area
                  type="monotone"
                  dataKey="level"
                  stroke="#0EA5E9"
                  strokeWidth={2.2}
                  fill="url(#batteryUsageGrad)"
                  isAnimationActive={false}
                  dot={(dotProps) => {
                    const { cx, cy, payload, index } = dotProps as {
                      cx?: number;
                      cy?: number;
                      payload?: BatteryChartPoint;
                      index?: number;
                    };
                    if (typeof cx !== 'number' || typeof cy !== 'number' || !payload) {
                      return <g key={`empty-${index ?? 0}`} />;
                    }
                    const fill = payload.charging
                      ? '#16A34A'
                      : payload.level <= lowBatteryThreshold
                      ? '#DC2626'
                      : payload.level <= 30
                      ? '#D97706'
                      : '#0EA5E9';
                    return (
                      <circle
                        key={`bat-dot-${payload.ts}-${index ?? 0}`}
                        cx={cx}
                        cy={cy}
                        r={payload.isLive ? 4.5 : 3.2}
                        fill={fill}
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                    );
                  }}
                  activeDot={{ r: 5.5, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {chartData.length === 1 && (
            <p className="text-[11px] text-[#64748B] dark:text-slate-400">
              {isTa
                ? 'முதல் மின்கலப் பதிவு சேமிக்கப்பட்டது. அடுத்தடுத்த அளவீடுகள் சேரும்போது 24 மணி நேரச் சரிவு வளைவு முழுமையாகத் தெரியும்.'
                : 'Initial reading captured. The 24-hour drain slope will expand as TrustSphere logs periodic 15-minute and 2%-delta checkpoints.'}
            </p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmClearOpen}
        title={isTa ? 'மின்கல வரலாற்றை அழிக்கவா?' : 'Clear Battery Usage History?'}
        description={
          isTa
            ? 'கடந்த 24 மணி நேரத்தில் பதிவு செய்யப்பட்ட அனைத்து மின்கல அளவுகளும் நீக்கப்படும்.'
            : 'This will remove all recorded device battery level snapshots from your history.'
        }
        confirmLabel={isTa ? 'வரலாற்றை அழி' : 'Clear History'}
        tone="danger"
        onConfirm={() => void handleConfirmClear()}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </section>
  );
};
