/**
 * Shared Monitor log line formatters (activityLog + executionEvents).
 */
import { formatMonitorToolActivity, resolveMonitorPartLabel } from './monitorActivityLabels';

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
    const tool = Array.isArray(row.agents) ? row.agents[0] : '';
    const work = tool ? formatMonitorToolActivity(tool, t) : '';
    const line = labelOf(
      t,
      'requirements.aiHitlActivity_analyzing',
      '{agents} đang phân tích'
    ).replace('{agents}', agents);
    const withWork = work && !line.includes(work.replace(/[….]+$/u, '')) ? `${line} · ${work}` : line;
    return reqs ? `${withWork} · ${reqs}` : withWork;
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
    const base = labelOf(t, 'requirements.aiHitlActivity_watch', 'Đang theo dõi {agents}').replace(
      '{agents}',
      agents
    );
    return row.label ? `${base} · ${row.label}` : base;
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

  if (kind === 'record' && agents) {
    const tool = Array.isArray(row.agents) ? row.agents[0] : '';
    const work = tool ? formatMonitorToolActivity(tool, t) : '';
    const done = labelOf(
      t,
      'requirements.aiHitlActivity_record_done',
      '{agents} hoàn thành'
    ).replace('{agents}', agents);
    const verb = work ? stripTrailingEllipsis(work) : '';
    const line = verb ? `${done} · ${verb}` : done;
    return row.label ? `${line} · ${row.label}` : line;
  }

  const base = labelOf(t, textKey, baseFallback);
  if (row.label) return `${base} · ${row.label}`;
  if (agents && reqs) return `${base} · ${agents} · ${reqs}`;
  if (agents) return `${base} · ${agents}`;
  if (reqs) return `${base} · ${reqs}`;
  return base;
}

function stripTrailingEllipsis(text) {
  return String(text || '')
    .replace(/\s*[….]+$/u, '')
    .trim();
}

function kindFromTextKey(textKey) {
  const match = String(textKey || '').match(/aiHitlActivity_([a-z_]+)/i);
  if (!match) return null;
  const kind = match[1];
  if (kind === 'analyzing_parallel') return 'analyzing';
  if (kind === 'record_done') return 'record';
  return kind;
}

/**
 * @param {object} row executionEvents public row
 * @param {function} t
 */
export function formatExecutionEventLineRich(row, t) {
  if (!row || typeof row !== 'object') return '';
  const type = String(row.eventType || '').trim().toUpperCase();
  if (!type) return '';

  const agentsList = (Array.isArray(row.agents) ? row.agents : [])
    .map((name) => String(name || '').trim())
    .filter(Boolean);
  const agent = String(row.agentId || agentsList[0] || row.tool || '').trim();
  const agents = joinAgents(agentsList.length ? agentsList : agent ? [agent] : [], t);
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
  const duration =
    row.durationMs != null && Number.isFinite(Number(row.durationMs))
      ? `${Math.round(Number(row.durationMs) / 100) / 10}s`
      : null;

  const kindHint = kindFromTextKey(row.textKey);
  if (kindHint && kindHint !== 'analyzing_parallel') {
    const activityLine = formatActivityLogLine(
      {
        kind: kindHint === 'analyzing_parallel' ? 'analyzing' : kindHint,
        agents: agentsList.length ? agentsList : agent ? [agent] : [],
        requirementIds: row.requirementIds,
        textKey: row.textKey,
        label: row.label,
      },
      t
    );
    if (activityLine) {
      if (type === 'TOOL_EXECUTION_COMPLETED' || type === 'AGENT_COMPLETED') {
        // record kind already says hoàn thành; keep duration if present
        if (duration && !activityLine.includes(duration)) return `${activityLine} · ${duration}`;
      }
      return activityLine;
    }
  }

  if (type === 'PIPELINE_TRANSITION') {
    const fromLabel =
      resolveMonitorPartLabel(meta.fromSubstep || meta.fromStep, t) ||
      meta.fromSubstep ||
      meta.fromStep;
    const toLabel =
      resolveMonitorPartLabel(meta.toSubstep || meta.toStep, t) || meta.toSubstep || meta.toStep;
    if (fromLabel && toLabel) {
      return labelOf(
        t,
        'requirements.aiHitlExec_PIPELINE_TRANSITION_detail',
        'Chuyển bước pipeline: {from} → {to}'
      )
        .replace('{from}', String(fromLabel))
        .replace('{to}', String(toLabel));
    }
    if (row.label) {
      return labelOf(t, 'requirements.aiHitlExec_PIPELINE_TRANSITION', 'Chuyển bước pipeline') + ` · ${row.label}`;
    }
    return labelOf(t, 'requirements.aiHitlExec_PIPELINE_TRANSITION', 'Chuyển bước pipeline');
  }

  if (type === 'TOOL_EXECUTION_STARTED' || type === 'LLM_REQUEST_STARTED' || type === 'LLM_WAITING') {
    const work = agent ? formatMonitorToolActivity(agent, t) : '';
    if (type === 'LLM_WAITING') {
      const wait = labelOf(t, 'requirements.aiHitlExec_LLM_WAITING', 'Đang chờ LLM');
      const who = agents || agent;
      const base = who ? `${wait} · ${who}` : wait;
      return row.label ? `${base} · ${row.label}` : base;
    }
    if (work) return agents ? `${agents} · ${work}` : work;
  }

  if (type === 'TOOL_EXECUTION_COMPLETED' || type === 'AGENT_COMPLETED') {
    const work = agent ? stripTrailingEllipsis(formatMonitorToolActivity(agent, t)) : '';
    const done = agents
      ? labelOf(t, 'requirements.aiHitlExec_AGENT_COMPLETED_detail', '{agents} hoàn thành').replace(
          '{agents}',
          agents
        )
      : labelOf(t, 'requirements.aiHitlExec_AGENT_COMPLETED', 'Agent hoàn thành');
    const parts = [done];
    if (work) parts.push(work);
    if (duration) parts.push(duration);
    return parts.join(' · ');
  }

  if (type === 'AGENT_DISPATCHED' || type === 'AGENT_STARTED') {
    if (agents) {
      const key =
        type === 'AGENT_DISPATCHED'
          ? 'requirements.aiHitlActivity_assign'
          : 'requirements.aiHitlExec_AGENT_STARTED_detail';
      const fallback =
        type === 'AGENT_DISPATCHED'
          ? 'Supervisor đang giao đến {agents}'
          : '{agents} bắt đầu';
      return labelOf(t, key, fallback).replace('{agents}', agents);
    }
  }

  if (type === 'AGENT_WATCH' && agents) {
    const base = labelOf(t, 'requirements.aiHitlActivity_watch', 'Đang theo dõi {agents}').replace(
      '{agents}',
      agents
    );
    return row.label ? `${base} · ${row.label}` : base;
  }

  if (type === 'AGENT_FAILED') {
    const fail = agents
      ? labelOf(t, 'requirements.aiHitlExec_AGENT_FAILED_detail', '{agents} thất bại').replace(
          '{agents}',
          agents
        )
      : labelOf(t, 'requirements.aiHitlExec_AGENT_FAILED', 'Agent thất bại');
    return row.label ? `${fail} · ${row.label}` : fail;
  }

  const EVENT_FALLBACKS = {
    EXECUTION_STARTED: 'Bắt đầu thực thi',
    EXECUTION_COMPLETED: 'Hoàn thành thực thi',
    EXECUTION_CANCELLED: 'Đã hủy thực thi',
    EXECUTION_FAILED: 'Thực thi thất bại',
    AGENT_DISPATCHED: 'Đang giao việc',
    AGENT_STARTED: 'Agent bắt đầu',
    AGENT_WATCH: 'Đang chờ / theo dõi',
    AGENT_COMPLETED: 'Agent hoàn thành',
    AGENT_FAILED: 'Agent thất bại',
    AGENT_NEEDS_REVIEW: 'Cần duyệt',
    AGENT_RETRYING: 'Đang thử lại',
    AGENT_BLOCKED: 'Bị chặn',
    LLM_REQUEST_STARTED: 'Đang gọi LLM',
    LLM_RESPONSE_RECEIVED: 'Đã nhận LLM',
    LLM_TIMEOUT: 'LLM timeout',
    LLM_WAITING: 'Đang chờ LLM',
    TOOL_EXECUTION_STARTED: 'Đang chạy tool',
    TOOL_EXECUTION_COMPLETED: 'Tool hoàn thành',
    PIPELINE_TRANSITION: 'Chuyển bước pipeline',
  };

  const key = `requirements.aiHitlExec_${type}`;
  const base = labelOf(t, key, EVENT_FALLBACKS[type] || type);
  const parts = [base];
  if (agents) parts.push(agents);
  else if (agent) parts.push(agent);
  if (row.label) parts.push(String(row.label));
  if (duration) parts.push(duration);
  return parts.filter(Boolean).join(' · ');
}
