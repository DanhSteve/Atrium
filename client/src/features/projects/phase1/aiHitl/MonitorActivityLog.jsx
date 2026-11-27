/**
 * Cap-height activity / execution event log for AI run overlay.
 * Prefers executionEvents when present; falls back to activityLog kinds.
 * New rows reveal gradually so a poll burst does not dump the whole block at once.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deriveAgentStatesFromExecutionEvents,
  formatExecutionEventLine,
  labelForAgentState,
} from './executionEventUi';
import { formatActivityLogLine } from './monitorLogFormat';

function labelOf(t, key, fallback) {
  const value = typeof t === 'function' ? t(key) : '';
  return value || fallback;
}

function formatClock(at) {
  if (!at) return '';
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

const STATE_TONE = Object.freeze({
  completed: 'text-emerald-700 dark:text-emerald-300',
  failed: 'text-destructive',
  waiting_llm: 'text-amber-800 dark:text-amber-200',
  tool: 'text-sky-800 dark:text-sky-200',
  needs_review: 'text-amber-800 dark:text-amber-200',
  running: 'text-foreground',
  retrying: 'text-amber-800 dark:text-amber-200',
  blocked: 'text-destructive',
  pending: 'text-muted-foreground',
});

/** Reveal interval for burst rows (ms). */
const REVEAL_MS = 380;

/**
 * @param {{ entries?: object[], executionEvents?: object[], t: function, active?: boolean }} props
 */
export default function MonitorActivityLog({
  entries = [],
  executionEvents = [],
  t,
  active = false,
}) {
  const preferExec = Array.isArray(executionEvents) && executionEvents.length > 0;
  const streamRows = preferExec
    ? executionEvents.filter((row) => row && row.eventType)
    : (Array.isArray(entries) ? entries.filter((row) => row && row.kind) : []);
  const agentStates = useMemo(
    () => (preferExec ? deriveAgentStatesFromExecutionEvents(executionEvents) : {}),
    [preferExec, executionEvents]
  );
  const agentIds = Object.keys(agentStates);
  const scrollerRef = useRef(null);
  const stickToBottomRef = useRef(true);
  const [visibleCount, setVisibleCount] = useState(() => streamRows.length);

  useEffect(() => {
    if (streamRows.length <= visibleCount) {
      setVisibleCount(streamRows.length);
      return undefined;
    }
    // Catch-up: if more than ~8 unseen, jump closer so backlog does not take forever.
    if (streamRows.length - visibleCount > 8) {
      setVisibleCount(streamRows.length - 6);
    }
    const timer = setInterval(() => {
      setVisibleCount((prev) => {
        if (prev >= streamRows.length) return streamRows.length;
        return prev + 1;
      });
    }, REVEAL_MS);
    return () => clearInterval(timer);
  }, [streamRows.length, visibleCount]);

  const visibleRows = streamRows.slice(0, Math.max(0, visibleCount));

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [
    visibleRows.length,
    visibleRows[visibleRows.length - 1]?.at,
    visibleRows[visibleRows.length - 1]?.eventType,
    visibleRows[visibleRows.length - 1]?.kind,
  ]);

  if (!streamRows.length && !active && !agentIds.length) return null;

  return (
    <div className="mt-3 space-y-3" data-testid="monitor-activity-log">
      {agentIds.length ? (
        <div data-testid="monitor-agent-states">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {labelOf(t, 'requirements.aiHitlAgentStatesTitle', 'Trạng thái Agent')}
          </p>
          <ul className="mt-1.5 space-y-1">
            {agentIds.map((id) => {
              const state = agentStates[id];
              return (
                <li
                  key={id}
                  className="flex items-center justify-between gap-2 text-xs"
                  data-testid="monitor-agent-state-row"
                >
                  <span className="truncate font-medium text-foreground">{id}</span>
                  <span className={`shrink-0 tabular-nums ${STATE_TONE[state] || ''}`}>
                    {labelForAgentState(state, t)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {labelOf(t, 'requirements.aiHitlActivityLogTitle', 'Nhật ký SubAgent')}
        </p>
        <div
          ref={scrollerRef}
          className="mt-1.5 max-h-[min(15rem,40vh)] overflow-y-auto overscroll-contain rounded-md border border-border/70 bg-muted/20 px-2.5 py-2"
          onScroll={(event) => {
            const el = event.currentTarget;
            const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
            stickToBottomRef.current = gap < 48;
          }}
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          aria-busy={active && !streamRows.length ? 'true' : undefined}
          aria-label={labelOf(t, 'requirements.aiHitlActivityLogTitle', 'Nhật ký SubAgent')}
        >
          {visibleRows.length ? (
            <ul className="space-y-1.5">
              {visibleRows.map((row, index) => {
                const line = preferExec
                  ? formatExecutionEventLine(row, t)
                  : formatActivityLogLine(row, t);
                if (!line) return null;
                const key = preferExec
                  ? `${row.at || ''}-${row.eventType}-${row.agentId || ''}-${index}`
                  : `${row.at || ''}-${row.kind}-${(row.agents || []).join(',')}-${index}`;
                const clock = formatClock(row.at);
                return (
                  <li
                    key={key}
                    className="text-xs leading-snug text-foreground/90"
                    data-testid="monitor-activity-log-row"
                  >
                    {clock ? (
                      <span className="mr-1.5 tabular-nums text-muted-foreground">{clock}</span>
                    ) : null}
                    <span>{line}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground" data-testid="monitor-activity-log-waiting">
              {labelOf(
                t,
                'requirements.aiHitlActivityLogWaiting',
                'Đang ghi nhận từng bước Supervisor / SubAgent…'
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export { formatActivityLogLine };
