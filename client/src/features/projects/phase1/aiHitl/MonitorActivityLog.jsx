/**
 * Cap-height activity log for AI run overlay — scroll inside, auto-stick to bottom.
 */
import { useEffect, useRef } from 'react';

function labelOf(t, key, fallback) {
  const value = typeof t === 'function' ? t(key) : '';
  return value || fallback;
}

function joinAgents(agents, t) {
  const names = (Array.isArray(agents) ? agents : [])
    .map((name) => String(name || '').trim())
    .filter(Boolean)
    .map((name) => `SubAgent ${name}`);
  if (!names.length) return '';
  if (names.length === 1) return names[0];
  const andWord = labelOf(t, 'requirements.aiHitlMonitorPartAnd', 'và');
  if (names.length === 2) return `${names[0]} ${andWord} ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} ${andWord} ${names[names.length - 1]}`;
}

function joinRequirementIds(ids) {
  return (Array.isArray(ids) ? ids : [])
    .map((id) => String(id || '').trim())
    .filter(Boolean)
    .slice(0, 12)
    .join(', ');
}

const KIND_FALLBACKS = Object.freeze({
  receive_command: 'Nhận lệnh',
  select_domain: 'Đang chọn miền',
  prepare_dossier: 'Đang chuẩn bị hồ sơ',
  select_layer: 'Đang chọn lớp việc',
  assign: 'Đang giao việc',
  watch: 'Đang theo dõi',
  analyzing: 'Đang phân tích',
  confirm_origin: 'Đang hỏi xác nhận việc gốc',
  merge: 'Đang ghép kết quả',
  evaluate: 'Đang đánh giá',
  record: 'Đang ghi nhận',
  check: 'Đang kiểm tra',
  open_review: 'Mở duyệt',
});

/**
 * @param {object} row activityLog public row
 * @param {function} t
 */
export function formatActivityLogLine(row, t) {
  if (!row || typeof row !== 'object') return '';
  const kind = String(row.kind || '').trim();
  const agents = joinAgents(row.agents, t);
  const reqs = joinRequirementIds(row.requirementIds);
  const textKey = row.textKey || (kind ? `requirements.aiHitlActivity_${kind}` : '');
  const baseFallback = KIND_FALLBACKS[kind] || labelOf(t, 'requirements.aiHitlMonitorProcessing', 'Đang xử lý…');

  if (kind === 'analyzing' && (row.agents || []).length > 1) {
    const parallel = labelOf(
      t,
      'requirements.aiHitlActivity_analyzing_parallel',
      '{agents} đang phân tích'
    ).replace('{agents}', agents);
    return reqs ? `${parallel} · ${reqs}` : parallel;
  }

  if (kind === 'analyzing' && agents) {
    const line = labelOf(
      t,
      'requirements.aiHitlActivity_analyzing',
      '{agents} đang phân tích'
    ).replace('{agents}', agents);
    return reqs ? `${line} · ${reqs}` : line;
  }

  if (kind === 'assign' && agents) {
    const line = labelOf(
      t,
      'requirements.aiHitlActivity_assign',
      'Supervisor đang giao đến {agents}'
    ).replace('{agents}', agents);
    return reqs ? `${line} · ${reqs}` : line;
  }

  if (kind === 'watch' && agents) {
    return labelOf(t, 'requirements.aiHitlActivity_watch', 'Đang theo dõi {agents}').replace(
      '{agents}',
      agents
    );
  }

  if (kind === 'merge' && agents) {
    return labelOf(
      t,
      'requirements.aiHitlActivity_merge',
      'Supervisor đang ghép kết quả {agents}'
    ).replace('{agents}', agents);
  }

  if (kind === 'select_domain' && agents) {
    return labelOf(
      t,
      'requirements.aiHitlActivity_select_domain',
      'Supervisor đang chọn miền · {agents}'
    ).replace('{agents}', agents);
  }

  const base = labelOf(t, textKey, baseFallback);
  if (row.label) return `${base} · ${row.label}`;
  if (agents && reqs) return `${base} · ${agents} · ${reqs}`;
  if (agents) return `${base} · ${agents}`;
  if (reqs) return `${base} · ${reqs}`;
  return base;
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

/**
 * @param {{ entries?: object[], t: function }} props
 */
export default function MonitorActivityLog({ entries = [], t }) {
  const rows = Array.isArray(entries) ? entries.filter((row) => row && row.kind) : [];
  const scrollerRef = useRef(null);
  const stickToBottomRef = useRef(true);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [rows.length, rows[rows.length - 1]?.at, rows[rows.length - 1]?.kind]);

  if (!rows.length) return null;

  return (
    <div className="mt-3" data-testid="monitor-activity-log">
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
        aria-label={labelOf(t, 'requirements.aiHitlActivityLogTitle', 'Nhật ký SubAgent')}
      >
        <ul className="space-y-1.5">
          {rows.map((row, index) => {
            const line = formatActivityLogLine(row, t);
            if (!line) return null;
            const key = `${row.at || ''}-${row.kind}-${(row.agents || []).join(',')}-${index}`;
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
      </div>
    </div>
  );
}
