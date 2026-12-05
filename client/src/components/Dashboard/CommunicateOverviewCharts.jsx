import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '../../context/ThemeContext';
import { useAppStrings } from '../../locales/appStrings';
import MotionFadeIn from '../../motion/primitives/MotionFadeIn';
import SkeletonBlock from '../../motion/primitives/SkeletonBlock';
import { VH_MOTION_SLOW_MS, prefersReducedMotion, resolveMotionDuration } from '../../motion/tokens';
import { useDashCompactLayout } from './useDashCompactLayout';

function useChartReducedMotion() {
  const [reduced, setReduced] = useState(() => prefersReducedMotion());
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

function readCssVar(name, fallback) {
  if (typeof window === 'undefined' || !window.getComputedStyle) return fallback;
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return raw || fallback;
  } catch {
    return fallback;
  }
}

function useDashboardChartTheme() {
  const { isDarkMode } = useTheme();
  return useMemo(
    () => ({
      c1: readCssVar('--chart-1', '#2563eb'),
      c2: readCssVar('--chart-2', '#06b6d4'),
      c3: readCssVar('--chart-3', '#10b981'),
      c4: readCssVar('--chart-4', '#f97316'),
      c5: readCssVar('--chart-5', '#ef4444'),
      foreground: readCssVar('--foreground', '#0f172a'),
      border: readCssVar('--border', 'rgba(15,23,42,0.08)'),
      surface: readCssVar('--surface', '#ffffff'),
    }),
    [isDarkMode]
  );
}

/** Giá trị thẻ KPI là chuỗi hiển thị (`—`, `…`, số). Null = chưa có số để vẽ. */
export function readDashboardCount(value) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text || text === '—' || text === '…' || text === '...') return null;
  const n = Number(text.replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

const KPI_SWATCH = {
  notify: 'c2',
  friends: 'c3',
  myOpen: 'c1',
  overdue: 'c5',
  dueWeek: 'c4',
  tasks: 'c4',
  open: 'c1',
  personnel: 'c3',
  org: 'c1',
};

function ChartTooltip({ active, payload, label, theme }) {
  if (!active || !payload?.length) return null;
  return (
    <div
      className="rounded-lg border border-border bg-surface px-2.5 py-2 text-xs shadow-md"
      style={{ color: theme.foreground }}
    >
      {label ? <div className="mb-1 font-medium text-foreground">{label}</div> : null}
      <ul className="space-y-0.5">
        {payload.map((entry) => (
          <li key={String(entry.dataKey)} className="flex items-center justify-between gap-4 tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-foreground">
              <span className="h-2 w-2 rounded-full" style={{ background: entry.color || entry.fill }} aria-hidden />
              {entry.name}
            </span>
            <span className="font-semibold text-foreground">{entry.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChartPanel({ title, hint, children, id, className = '' }) {
  return (
    <section
      className={`flex min-w-0 flex-col rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-5 ${className}`.trim()}
      aria-labelledby={id}
    >
      <header className="mb-3">
        <h2 id={id} className="text-sm font-semibold tracking-tight text-foreground sm:text-[0.9375rem]">
          {title}
        </h2>
        {hint ? <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-foreground-secondary">{hint}</p> : null}
      </header>
      {children}
    </section>
  );
}

function axisTick(fill) {
  return { fill, fontSize: 11 };
}

/**
 * Biểu đồ tổng quan Giao tiếp: nhịp 30 ngày, cột KPI, và so sánh mốc
 * (thay thẻ số + thanh tiến độ). Số liệu giữ nguyên nguồn dashboard.
 */
export default function CommunicateOverviewCharts({
  metricCards = [],
  productivity30d = [],
  productivityTrends,
  performanceStats = [],
  performanceMiniStats = [],
  showWorkAnalytics = false,
  metricsLoading = false,
}) {
  const { t } = useAppStrings();
  const theme = useDashboardChartTheme();
  const reduceMotion = useChartReducedMotion();
  const compact = useDashCompactLayout();
  const drawMs = resolveMotionDuration(VH_MOTION_SLOW_MS, reduceMotion);
  const animate = drawMs > 0;

  const pulse = useMemo(() => {
    const rows = Array.isArray(productivity30d) ? productivity30d : [];
    const messageTotal = rows.reduce((sum, row) => sum + (Number(row.messages) || 0), 0);
    const meetingTotal = rows.reduce((sum, row) => sum + (Number(row.meetings) || 0), 0);
    const taskTotal = rows.reduce((sum, row) => sum + (Number(row.tasks) || 0), 0);
    return { rows, messageTotal, meetingTotal, taskTotal, empty: messageTotal + meetingTotal + taskTotal === 0 };
  }, [productivity30d]);

  const kpiRows = useMemo(
    () =>
      (metricCards || []).map((card, index) => {
        const count = readDashboardCount(card.value);
        const swatch = KPI_SWATCH[card.key] || 'c1';
        return {
          key: `${card.key || 'kpi'}-${index}`,
          label: card.label,
          short: compact && String(card.label || '').length > 16
            ? `${String(card.label).slice(0, 14)}…`
            : card.label,
          value: count == null ? 0 : count,
          display: card.value,
          detail: card.detail || card.sub || '',
          fill: theme[swatch] || theme.c1,
        };
      }),
    [metricCards, theme, compact]
  );

  const loadRows = useMemo(
    () =>
      (performanceStats || []).map((stat, index) => ({
        key: `${stat.label}-${index}`,
        label: stat.label,
        short: compact && String(stat.label || '').length > 18
          ? `${String(stat.label).slice(0, 16)}…`
          : stat.label,
        value: Number(stat.value) || 0,
        target: Number(stat.target) || 0,
      })),
    [performanceStats, compact]
  );

  const miniRows = useMemo(
    () =>
      (performanceMiniStats || []).map((stat, index) => {
        const count = readDashboardCount(stat.value);
        return {
          key: `${stat.label}-${index}`,
          label: stat.label,
          short: compact && String(stat.label || '').length > 16
            ? `${String(stat.label).slice(0, 14)}…`
            : stat.label,
          value: count == null ? 0 : count,
          display: stat.value,
          fill: [theme.c1, theme.c3, theme.c5][index % 3],
        };
      }),
    [performanceMiniStats, theme, compact]
  );

  const trendBits = [];
  if (productivityTrends?.messages && productivityTrends.messages !== '0%') {
    trendBits.push(t('dashboard.communicateCharts.trendMessages', { delta: productivityTrends.messages }));
  }
  if (productivityTrends?.meetings && productivityTrends.meetings !== '0%') {
    trendBits.push(t('dashboard.communicateCharts.trendMeetings', { delta: productivityTrends.meetings }));
  }
  const pulseHint = [t('dashboard.communicateCharts.pulseHint'), trendBits.join(' · ')].filter(Boolean).join(' ');

  const tick = axisTick(theme.foreground);
  const yWidth = compact ? 92 : 128;

  return (
    <MotionFadeIn>
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1.45fr)_minmax(16rem,1fr)]">
        <ChartPanel id="communicate-pulse-title" title={t('dashboard.communicateCharts.pulseTitle')} hint={pulseHint}>
          {metricsLoading ? (
            <SkeletonBlock className="h-56 w-full rounded-lg" />
          ) : pulse.empty ? (
            <p className="flex h-56 items-center text-sm text-foreground-secondary">{t('dashboard.communicateCharts.pulseEmpty')}</p>
          ) : (
            <>
              <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground">
                <li className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: theme.c1 }} aria-hidden />
                  {t('dashboard.communicateCharts.seriesMessages')}
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: theme.c2 }} aria-hidden />
                  {t('dashboard.communicateCharts.seriesMeetings')}
                </li>
                {pulse.taskTotal > 0 ? (
                  <li className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: theme.c4 }} aria-hidden />
                    {t('dashboard.communicateCharts.seriesTasks')}
                  </li>
                ) : null}
              </ul>
              <div className="h-56 w-full sm:h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={pulse.rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="communicate-messages-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={theme.c1} stopOpacity={0.38} />
                        <stop offset="100%" stopColor={theme.c1} stopOpacity={0.04} />
                      </linearGradient>
                      <linearGradient id="communicate-meetings-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={theme.c2} stopOpacity={0.34} />
                        <stop offset="100%" stopColor={theme.c2} stopOpacity={0.04} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke={theme.border} vertical={false} />
                    <XAxis dataKey="day" tick={tick} interval={compact ? 6 : 4} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} width={32} tick={tick} axisLine={false} tickLine={false} />
                    <Tooltip content={<ChartTooltip theme={theme} />} />
                    <Area
                      type="monotone"
                      dataKey="messages"
                      name={t('dashboard.communicateCharts.seriesMessages')}
                      stroke={theme.c1}
                      fill="url(#communicate-messages-fill)"
                      strokeWidth={2}
                      isAnimationActive={animate}
                      animationDuration={drawMs}
                    />
                    <Area
                      type="monotone"
                      dataKey="meetings"
                      name={t('dashboard.communicateCharts.seriesMeetings')}
                      stroke={theme.c2}
                      fill="url(#communicate-meetings-fill)"
                      strokeWidth={2}
                      isAnimationActive={animate}
                      animationDuration={drawMs}
                    />
                    {pulse.taskTotal > 0 ? (
                      <Area
                        type="monotone"
                        dataKey="tasks"
                        name={t('dashboard.communicateCharts.seriesTasks')}
                        stroke={theme.c4}
                        fill={theme.c4}
                        fillOpacity={0.12}
                        strokeWidth={2}
                        isAnimationActive={animate}
                        animationDuration={drawMs}
                      />
                    ) : null}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <table className="sr-only">
                <caption>{t('dashboard.communicateCharts.pulseTitle')}</caption>
                <thead>
                  <tr>
                    <th>{t('dashboard.communicateCharts.dayColumn')}</th>
                    <th>{t('dashboard.communicateCharts.seriesMessages')}</th>
                    <th>{t('dashboard.communicateCharts.seriesMeetings')}</th>
                    {pulse.taskTotal > 0 ? <th>{t('dashboard.communicateCharts.seriesTasks')}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {pulse.rows.map((row) => (
                    <tr key={row.day}>
                      <td>{row.day}</td>
                      <td>{row.messages}</td>
                      <td>{row.meetings}</td>
                      {pulse.taskTotal > 0 ? <td>{row.tasks}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </ChartPanel>

        <ChartPanel
          id="communicate-kpi-title"
          title={t('dashboard.communicateCharts.kpiTitle')}
          hint={t('dashboard.communicateCharts.kpiHint')}
        >
          {metricsLoading ? (
            <SkeletonBlock className="h-56 w-full rounded-lg" />
          ) : (
            <>
              <div className="w-full" style={{ height: Math.max(168, kpiRows.length * 46) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={kpiRows}
                    layout="vertical"
                    margin={{ top: 4, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid stroke={theme.border} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
                    <YAxis
                      type="category"
                      dataKey="short"
                      width={yWidth}
                      tick={tick}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<ChartTooltip theme={theme} />} />
                    <Bar
                      dataKey="value"
                      name={t('dashboard.communicateCharts.seriesCurrent')}
                      radius={[0, 4, 4, 0]}
                      barSize={14}
                      isAnimationActive={animate}
                      animationDuration={drawMs}
                    >
                      {kpiRows.map((row) => (
                        <Cell key={row.key} fill={row.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                {kpiRows.map((row) => (
                  <div key={row.key} className="flex min-w-0 items-baseline justify-between gap-2">
                    <dt className="flex min-w-0 items-center gap-1.5 text-xs text-foreground">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: row.fill }} aria-hidden />
                      <span className="truncate">{row.label}</span>
                    </dt>
                    <dd className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{row.display}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </ChartPanel>

        {showWorkAnalytics ? (
          <ChartPanel
            id="communicate-load-title"
            title={t('dashboard.communicateCharts.loadTitle')}
            hint={t('dashboard.communicateCharts.loadHint')}
            className="lg:col-span-2"
          >
            {metricsLoading ? (
              <SkeletonBlock className="h-52 w-full rounded-lg" />
            ) : (
              <>
              <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground">
                <li className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: theme.c1 }} aria-hidden />
                  {t('dashboard.communicateCharts.seriesCurrent')}
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: theme.c4 }} aria-hidden />
                  {t('dashboard.communicateCharts.seriesTarget')}
                </li>
              </ul>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(14rem,0.8fr)]">
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={loadRows} layout="vertical" margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={theme.border} horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
                      <YAxis
                        type="category"
                        dataKey="short"
                        width={yWidth}
                        tick={tick}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ChartTooltip theme={theme} />} />
                      <Bar
                        dataKey="value"
                        name={t('dashboard.communicateCharts.seriesCurrent')}
                        fill={theme.c1}
                        radius={[0, 4, 4, 0]}
                        barSize={10}
                        isAnimationActive={animate}
                        animationDuration={drawMs}
                      />
                      <Bar
                        dataKey="target"
                        name={t('dashboard.communicateCharts.seriesTarget')}
                        fill={theme.c4}
                        radius={[0, 4, 4, 0]}
                        barSize={10}
                        isAnimationActive={animate}
                        animationDuration={drawMs}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={miniRows} layout="vertical" margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={theme.border} horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
                      <YAxis
                        type="category"
                        dataKey="short"
                        width={yWidth}
                        tick={tick}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ChartTooltip theme={theme} />} />
                      <Bar
                        dataKey="value"
                        name={t('dashboard.communicateCharts.seriesCurrent')}
                        radius={[0, 4, 4, 0]}
                        barSize={12}
                        isAnimationActive={animate}
                        animationDuration={drawMs}
                      >
                        {miniRows.map((row) => (
                          <Cell key={row.key} fill={row.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {loadRows.map((row) => (
                  <div key={row.key} className="flex min-w-0 items-baseline justify-between gap-2">
                    <dt className="truncate text-xs text-foreground">{row.label}</dt>
                    <dd className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                      {row.value}
                      <span className="font-medium text-foreground-secondary"> / {row.target}</span>
                    </dd>
                  </div>
                ))}
                {miniRows.map((row) => (
                  <div key={row.key} className="flex min-w-0 items-baseline justify-between gap-2">
                    <dt className="flex min-w-0 items-center gap-1.5 text-xs text-foreground">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: row.fill }} aria-hidden />
                      <span className="truncate">{row.label}</span>
                    </dt>
                    <dd className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{row.display}</dd>
                  </div>
                ))}
              </dl>
              </>
            )}
          </ChartPanel>
        ) : null}
      </div>
    </MotionFadeIn>
  );
}
