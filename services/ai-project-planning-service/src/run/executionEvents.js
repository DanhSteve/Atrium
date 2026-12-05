/**
 * Structured Execution Events for AI run Monitor (Wave 1).
 * execution_id = PlanningRun._id (runId). No LLM body / proposal in metadata.
 */

const EXECUTION_EVENTS_CAP = 64;

const EVENT_TYPES = Object.freeze({
  EXECUTION_STARTED: 'EXECUTION_STARTED',
  EXECUTION_COMPLETED: 'EXECUTION_COMPLETED',
  EXECUTION_CANCELLED: 'EXECUTION_CANCELLED',
  EXECUTION_FAILED: 'EXECUTION_FAILED',
  AGENT_DISPATCHED: 'AGENT_DISPATCHED',
  AGENT_STARTED: 'AGENT_STARTED',
  AGENT_WATCH: 'AGENT_WATCH',
  AGENT_COMPLETED: 'AGENT_COMPLETED',
  AGENT_FAILED: 'AGENT_FAILED',
  AGENT_NEEDS_REVIEW: 'AGENT_NEEDS_REVIEW',
  AGENT_RETRYING: 'AGENT_RETRYING',
  AGENT_BLOCKED: 'AGENT_BLOCKED',
  LLM_REQUEST_STARTED: 'LLM_REQUEST_STARTED',
  LLM_RESPONSE_RECEIVED: 'LLM_RESPONSE_RECEIVED',
  LLM_TIMEOUT: 'LLM_TIMEOUT',
  LLM_WAITING: 'LLM_WAITING',
  TOOL_EXECUTION_STARTED: 'TOOL_EXECUTION_STARTED',
  TOOL_EXECUTION_COMPLETED: 'TOOL_EXECUTION_COMPLETED',
  PIPELINE_TRANSITION: 'PIPELINE_TRANSITION',
});

const EVENT_TYPE_SET = new Set(Object.values(EVENT_TYPES));

/** Map legacy UI activity kinds → execution event types (dual-write bridge). */
const ACTIVITY_KIND_TO_EVENT = Object.freeze({
  receive_command: EVENT_TYPES.EXECUTION_STARTED,
  select_domain: EVENT_TYPES.AGENT_DISPATCHED,
  prepare_dossier: EVENT_TYPES.AGENT_STARTED,
  select_layer: EVENT_TYPES.AGENT_STARTED,
  assign: EVENT_TYPES.AGENT_DISPATCHED,
  watch: EVENT_TYPES.AGENT_WATCH,
  analyzing: EVENT_TYPES.TOOL_EXECUTION_STARTED,
  confirm_origin: EVENT_TYPES.AGENT_STARTED,
  // merge/assemble is in-progress join — not "agent completed"
  merge: EVENT_TYPES.AGENT_STARTED,
  evaluate: EVENT_TYPES.AGENT_STARTED,
  record: EVENT_TYPES.AGENT_COMPLETED,
  check: EVENT_TYPES.AGENT_STARTED,
  open_review: EVENT_TYPES.AGENT_NEEDS_REVIEW,
});

const FORBIDDEN_META_RE =
  /không viết hộ|không tự chốt|does not write on behalf|does not finalize/i;

function toolNameList(value, max = 8) {
  if (!Array.isArray(value)) return [];
  const names = [];
  for (const item of value) {
    const name = String(item || '').trim();
    if (!name || names.includes(name)) continue;
    names.push(name);
    if (names.length >= max) break;
  }
  return names;
}

function requirementIdList(value, max = 24) {
  if (!Array.isArray(value)) return [];
  const ids = [];
  for (const item of value) {
    const id = String(item || '').trim().slice(0, 64);
    if (!id || ids.includes(id)) continue;
    ids.push(id);
    if (ids.length >= max) break;
  }
  return ids;
}

function normalizeEventType(raw) {
  const type = String(raw || '').trim().toUpperCase();
  return EVENT_TYPE_SET.has(type) ? type : null;
}

function eventSignature(entry) {
  if (!entry || typeof entry !== 'object') return '';
  return [
    entry.eventType || entry.event_type || '',
    entry.agentId || '',
    toolNameList(entry.agents).join(','),
    requirementIdList(entry.requirementIds).join(','),
    entry.textKey || '',
    String(entry.label || '').trim().slice(0, 80),
    entry.node || '',
    entry.tool || '',
  ].join('|');
}

function shouldAppendExecutionEvent(previous, next) {
  if (!next) return false;
  if (!previous) return true;
  return eventSignature(previous) !== eventSignature(next);
}

function slimMetadata(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  const keys = Object.keys(raw).slice(0, 12);
  for (const key of keys) {
    const k = String(key).slice(0, 32);
    const v = raw[key];
    if (v == null) continue;
    if (typeof v === 'string') {
      const s = v.trim().slice(0, 120);
      if (!s || FORBIDDEN_META_RE.test(s)) continue;
      out[k] = s;
      continue;
    }
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
      continue;
    }
    if (typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return Object.keys(out).length ? out : null;
}

function toIso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

/**
 * @param {object} opts
 * @returns {object|null}
 */
function buildExecutionEvent(opts = {}) {
  const executionId = String(opts.executionId || opts.execution_id || opts.runId || '').trim();
  const eventType =
    normalizeEventType(opts.eventType || opts.event_type || opts.type) ||
    normalizeEventType(ACTIVITY_KIND_TO_EVENT[String(opts.activityKind || opts.kind || '').trim()]);
  if (!executionId || !eventType) return null;

  const agents = toolNameList(opts.agents);
  const agentId = String(opts.agentId || opts.agent_id || agents[0] || '').trim().slice(0, 64) || null;
  let label = opts.label != null ? String(opts.label).trim().slice(0, 200) : '';
  if (label && FORBIDDEN_META_RE.test(label)) label = '';
  const textKey = opts.textKey != null ? String(opts.textKey).trim().slice(0, 128) : null;
  if (textKey && FORBIDDEN_META_RE.test(textKey)) return null;

  const at =
    opts.at instanceof Date && Number.isFinite(opts.at.getTime())
      ? opts.at
      : opts.at
        ? new Date(opts.at)
        : new Date();
  const durationMs =
    opts.durationMs != null && Number.isFinite(Number(opts.durationMs))
      ? Math.max(0, Math.round(Number(opts.durationMs)))
      : null;

  return {
    at: Number.isFinite(at.getTime()) ? at : new Date(),
    executionId,
    eventType,
    agentId,
    agents,
    requirementIds: requirementIdList(opts.requirementIds),
    node: opts.node != null ? String(opts.node).trim().slice(0, 64) || null : null,
    tool: opts.tool != null ? String(opts.tool).trim().slice(0, 64) || null : null,
    textKey,
    label: label || null,
    durationMs,
    status: opts.status != null ? String(opts.status).trim().slice(0, 32) || null : null,
    metadata: slimMetadata(opts.metadata),
  };
}

/**
 * Bridge: activity log row / progress activity → execution event.
 * @param {string} executionId
 * @param {object|null} activityRow buildActivity / activityLog entry
 * @param {object|null} progressEvent mapped pipeline event
 * @param {Date} [now]
 */
function executionEventFromActivity(executionId, activityRow, progressEvent, now = new Date()) {
  const kind = activityRow?.kind || null;
  const agents =
    toolNameList(activityRow?.agents).length > 0
      ? toolNameList(activityRow.agents)
      : toolNameList(progressEvent?.tools).length
        ? toolNameList(progressEvent.tools)
        : progressEvent?.tool
          ? toolNameList([progressEvent.tool])
          : [];
  const explicitType =
    progressEvent?.executionEventType ||
    activityRow?.executionEventType ||
    null;
  const node = progressEvent?.node || null;
  const tool = progressEvent?.tool || agents[0] || null;
  let label = activityRow?.label || null;
  // Prefer a concrete subject when callers omit label (Monitor detail).
  if (!label && agents.length) {
    label = agents.join(', ');
  } else if (!label && tool) {
    label = String(tool);
  } else if (!label && node) {
    label = String(node);
  }

  return buildExecutionEvent({
    executionId,
    eventType: explicitType || undefined,
    activityKind: kind,
    agents,
    agentId: agents[0] || null,
    requirementIds: activityRow?.requirementIds,
    node,
    tool,
    textKey: activityRow?.textKey || (kind ? `requirements.aiHitlActivity_${kind}` : null),
    label,
    at: activityRow?.at || now,
    status: progressEvent?.status || activityRow?.status || null,
    durationMs: activityRow?.durationMs ?? progressEvent?.durationMs,
    metadata: {
      ...(kind ? { activityKind: kind } : {}),
      ...(node ? { node: String(node).slice(0, 64) } : {}),
    },
  });
}

function appendExecutionEvents(existing, candidates) {
  const list = Array.isArray(existing) ? [...existing] : [];
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    if (!candidate) continue;
    const prev = list.length ? list[list.length - 1] : null;
    if (!shouldAppendExecutionEvent(prev, candidate)) continue;
    list.push(candidate);
  }
  if (list.length <= EXECUTION_EVENTS_CAP) return list;
  return list.slice(-EXECUTION_EVENTS_CAP);
}

function toPublicExecutionEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const rows = [];
  for (const row of raw.slice(-EXECUTION_EVENTS_CAP)) {
    if (!row || typeof row !== 'object') continue;
    const eventType = normalizeEventType(row.eventType || row.event_type);
    if (!eventType) continue;
    const textKey = row.textKey ? String(row.textKey).slice(0, 128) : null;
    const label = row.label ? String(row.label).slice(0, 200) : null;
    if (
      (textKey && FORBIDDEN_META_RE.test(textKey)) ||
      (label && FORBIDDEN_META_RE.test(label))
    ) {
      continue;
    }
    rows.push({
      at: toIso(row.at),
      executionId: row.executionId ? String(row.executionId) : null,
      eventType,
      agentId: row.agentId ? String(row.agentId).slice(0, 64) : null,
      agents: toolNameList(row.agents),
      requirementIds: requirementIdList(row.requirementIds),
      node: row.node ? String(row.node).slice(0, 64) : null,
      tool: row.tool ? String(row.tool).slice(0, 64) : null,
      textKey,
      label,
      durationMs:
        row.durationMs != null && Number.isFinite(Number(row.durationMs))
          ? Math.max(0, Math.round(Number(row.durationMs)))
          : null,
      status: row.status ? String(row.status).slice(0, 32) : null,
      metadata: slimMetadata(row.metadata),
    });
  }
  return rows;
}

/**
 * Derive coarse agent UI state from the latest matching events.
 * @param {object[]} events public or stored
 * @returns {Record<string, string>} agentId → state
 */
function deriveAgentStatesFromEvents(events) {
  const list = Array.isArray(events) ? events : [];
  /** @type {Record<string, string>} */
  const states = {};
  for (const row of list) {
    const id = String(row?.agentId || (row?.agents && row.agents[0]) || '').trim();
    if (!id) continue;
    const type = normalizeEventType(row.eventType || row.event_type);
    if (!type) continue;
    if (
      type === EVENT_TYPES.AGENT_FAILED ||
      (type === EVENT_TYPES.TOOL_EXECUTION_COMPLETED && String(row.status || '') === 'failed')
    ) {
      states[id] = 'failed';
      continue;
    }
    if (type === EVENT_TYPES.AGENT_BLOCKED) {
      states[id] = 'blocked';
      continue;
    }
    if (type === EVENT_TYPES.AGENT_NEEDS_REVIEW) {
      states[id] = 'needs_review';
      continue;
    }
    if (type === EVENT_TYPES.AGENT_RETRYING) {
      states[id] = 'retrying';
      continue;
    }
    if (type === EVENT_TYPES.LLM_WAITING || type === EVENT_TYPES.LLM_REQUEST_STARTED) {
      states[id] = 'waiting_llm';
      continue;
    }
    if (type === EVENT_TYPES.TOOL_EXECUTION_STARTED) {
      states[id] = 'tool';
      continue;
    }
    if (
      type === EVENT_TYPES.AGENT_COMPLETED ||
      type === EVENT_TYPES.TOOL_EXECUTION_COMPLETED
    ) {
      states[id] = 'completed';
      continue;
    }
    if (
      type === EVENT_TYPES.AGENT_STARTED ||
      type === EVENT_TYPES.AGENT_DISPATCHED ||
      type === EVENT_TYPES.AGENT_WATCH
    ) {
      if (states[id] !== 'completed' && states[id] !== 'failed') {
        states[id] = 'running';
      }
    }
  }
  return states;
}

module.exports = {
  EXECUTION_EVENTS_CAP,
  EVENT_TYPES,
  ACTIVITY_KIND_TO_EVENT,
  buildExecutionEvent,
  executionEventFromActivity,
  shouldAppendExecutionEvent,
  appendExecutionEvents,
  toPublicExecutionEvents,
  deriveAgentStatesFromEvents,
  eventSignature,
  normalizeEventType,
};
