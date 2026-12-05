/**
 * Live Monitor loading — current part name + in-flight sentence (no pending checklist).
 */
import { VH_MOTION_SPINNER } from '../../../../motion/classes';
import PageLoaderBar from '../../../../motion/primitives/PageLoaderBar';
import {
  composeMonitorHeroText,
  formatMonitorLayerActivity,
  resolveMonitorCurrentPartLabel,
} from './monitorActivityLabels';
import { formatElapsed } from './whatProgressViewModel';

function labelOf(t, key, fallback) {
  const value = typeof t === 'function' ? t(key) : '';
  return value || fallback;
}

/**
 * @param {object} activity — vm.activity
 * @param {string[]} currentIds — in-flight tool/substep ids (names never shown for pending)
 * @param {function} t
 */
function resolveMonitorHeroTextBase(activity, currentIds, t) {
  const ids = Array.isArray(currentIds) ? currentIds.filter(Boolean) : [];
  if (ids.length > 0 && (activity?.kind === 'call_tool' || !activity?.labelKey)) {
    return formatMonitorLayerActivity(ids, t);
  }
  if (activity?.kind === 'call_tool') {
    const names = activity.toolNames?.length ? activity.toolNames : [activity.toolName];
    const filtered = (Array.isArray(names) ? names : [names])
      .map((n) => String(n || '').trim())
      .filter(Boolean);
    // Prefer intersection with currentIds when both present (RULE-05).
    const onlyCurrent =
      ids.length > 0 ? filtered.filter((n) => ids.includes(n)) : filtered;
    return formatMonitorLayerActivity(onlyCurrent.length ? onlyCurrent : filtered, t);
  }
  if (activity?.labelKey) {
    const fallbacks = {
      understand: 'Đang chuẩn bị ngữ cảnh…',
      plan: 'Đang chọn tools planning…',
      observe: 'Đang tổng hợp kết quả…',
      evaluate: 'Đang đánh giá…',
    };
    return labelOf(
      t,
      activity.labelKey,
      fallbacks[activity.kind] || labelOf(t, 'requirements.aiHitlMonitorProcessing', 'Đang xử lý…')
    );
  }
  if (ids.length === 1) {
    return formatMonitorLayerActivity(ids, t);
  }
  return labelOf(t, 'requirements.aiHitlMonitorProcessing', 'Đang xử lý…');
}

export function resolveMonitorHeroText(activity, currentIds, t) {
  const ids =
    activity?.kind === 'context' && Array.isArray(activity.toolNames) && activity.toolNames.length
      ? activity.toolNames
      : currentIds;
  return composeMonitorHeroText(resolveMonitorHeroTextBase(activity, ids, t), ids, t, activity);
}

/**
 * @param {{
 *   phaseLabel: string,
 *   done: number,
 *   total: number,
 *   heroText: string,
 *   currentIds?: string[],
 *   showSpinner?: boolean,
 *   elapsedMs?: number | null,
 *   t: function,
 *   variant?: 'inline' | 'overlay',
 * }} props
 */
export default function MonitorRunLoadingCard({
  phaseLabel,
  done = 0,
  total = 0,
  heroText,
  currentIds = [],
  showSpinner = true,
  elapsedMs = null,
  t,
  variant = 'inline',
}) {
  const safeTotal = Number(total) > 0 ? Number(total) : 0;
  const safeDone = Math.max(0, Math.min(Number(done) || 0, safeTotal || Number(done) || 0));
  const pct = safeTotal > 0 ? Math.round((safeDone / safeTotal) * 100) : 0;
  const ids = Array.isArray(currentIds) ? currentIds.filter(Boolean) : [];
  const partLabel = resolveMonitorCurrentPartLabel(ids, t);
  const onSinglePart = ids.length === 1 && safeTotal > 0 && safeDone < safeTotal;
  const partPosition = onSinglePart ? Math.min(safeTotal, safeDone + 1) : 0;
  const countLabel = onSinglePart
    ? labelOf(t, 'requirements.aiHitlMonitorPartPosition', 'Phần {current}/{total}')
        .replace('{current}', String(partPosition))
        .replace('{total}', String(safeTotal))
    : safeTotal > 0
      ? labelOf(t, 'requirements.aiHitlMonitorProgressCount', '{done}/{total}')
          .replace('{done}', String(safeDone))
          .replace('{total}', String(safeTotal))
      : '';
  const countAria = onSinglePart
    ? labelOf(
        t,
        'requirements.aiHitlMonitorPartPositionAria',
        'Đang chạy phần {current} trên {total}: {part}'
      )
        .replace('{current}', String(partPosition))
        .replace('{total}', String(safeTotal))
        .replace('{part}', partLabel || heroText || '')
    : safeTotal > 0
      ? `${labelOf(t, 'requirements.aiHitlMonitorProgressAria', 'Tiến độ')}: ${countLabel}`
      : '';
  const elapsedNumber = Number(elapsedMs);
  const showElapsed = Number.isFinite(elapsedNumber) && elapsedNumber >= 0;
  const elapsedLabel = showElapsed ? formatElapsed(elapsedNumber) : '';
  const shellClass =
    variant === 'overlay'
      ? 'px-0 py-0'
      : 'mt-3 rounded-lg border border-border/70 bg-muted/30 px-3 py-3';

  return (
    <div className={shellClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex max-w-full items-center rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground shadow-sm sm:text-xs">
          {phaseLabel}
        </p>
        {countLabel ? (
          <p className="text-xs tabular-nums text-muted-foreground">
            {countAria ? <span className="sr-only">{countAria}</span> : null}
            <span aria-hidden={countAria ? 'true' : undefined}>{countLabel}</span>
          </p>
        ) : null}
      </div>

      {showElapsed ? (
        <p
          className="mt-3 flex items-center justify-between gap-3"
          data-testid="monitor-run-elapsed"
        >
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {labelOf(t, 'requirements.aiHitlMonitorElapsed', 'Thời gian chạy')}
          </span>
          <span className="text-base font-semibold tabular-nums tracking-wide text-foreground">
            {elapsedLabel}
          </span>
        </p>
      ) : null}

      <div
        role="status"
        aria-live="polite"
        aria-atomic="false"
        aria-busy={showSpinner ? 'true' : undefined}
      >
        {showSpinner ? (
          <PageLoaderBar
            fullWidth
            className="mt-2"
            label={partLabel || heroText || phaseLabel}
          />
        ) : null}
        {safeTotal > 0 && (!showSpinner || pct > 0) ? (
          <div
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"
            aria-hidden
          >
            <div
              className="h-full rounded-full bg-primary vh-motion-respect transition-[width] duration-[var(--vh-motion-base,150ms)] ease-[var(--vh-motion-ease,cubic-bezier(0.4,0,0.2,1))]"
              style={{ width: `${pct}%` }}
            />
          </div>
        ) : null}

        {partLabel ? (
          <div className="mt-3" data-testid="monitor-run-current-part">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {labelOf(t, 'requirements.aiHitlMonitorCurrentPart', 'Phần đang chạy')}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-foreground">{partLabel}</p>
          </div>
        ) : null}

        <p
          className="mt-2.5 flex items-start gap-2 text-sm font-medium text-foreground"
          data-testid="monitor-run-hero"
        >
          {showSpinner ? (
            <span
              className={`mt-0.5 inline-block h-4 w-4 shrink-0 rounded-full border-2 border-current border-t-transparent ${VH_MOTION_SPINNER}`}
              aria-hidden
            />
          ) : null}
          <span>{heroText || labelOf(t, 'requirements.aiHitlMonitorProcessing', 'Đang xử lý…')}</span>
        </p>
      </div>
    </div>
  );
}
