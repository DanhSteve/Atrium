/**
 * Slim run activity log for the Monitor overlay.
 * One row per applied progress event (+ optional parallel-agents line).
 * Cap keeps the run document small. No analysis conclusions / rule slogans.
 */

const ACTIVITY_LOG_CAP = 48;

const ACTIVITY_KINDS = Object.freeze({
  receive_command: 'receive_command',
  select_domain: 'select_domain',
  prepare_dossier: 'prepare_dossier',
  select_layer: 'select_layer',
  assign: 'assign',
  watch: 'watch',
  analyzing: 'analyzing',
  confirm_origin: 'confirm_origin',
  merge: 'merge',
  evaluate: 'evaluate',
  record: 'record',
  check: 'check',
  open_review: 'open_review',
});

const KIND_SET = new Set(Object.values(ACTIVITY_KINDS));

/** Phrases that must never appear in persisted / public activity text. */
const FORBIDDEN_PHRASE_RE =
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

function normalizeKind(raw) {
  const kind = String(raw || '').trim();
  return KIND_SET.has(kind) ? kind : null;
}

function activityLogSignature(entry) {
  if (!entry || typeof entry !== 'object') return '';
  return [
    entry.kind || '',
    toolNameList(entry.agents).join(','),
    requirementIdList(entry.requirementIds).join(','),
    entry.textKey || '',
    String(entry.label || '').trim().slice(0, 120),
  ].join('|');
}

/**
 * Resolve agents from explicit activity.agents or progress tool/tools.
 * @param {object|null|undefined} activity
 * @param {object|null|undefined} event mapped pipeline event
 */
function resolveAgents(activity, event) {
  if (activity && Array.isArray(activity.agents) && activity.agents.length) {
    return toolNameList(activity.agents);
  }
  if (event && Array.isArray(event.tools) && event.tools.length) {
    return toolNameList(event.tools);
  }
  if (event && event.tool) return toolNameList([event.tool]);
  return [];
}

/**
 * Infer activity kind from node/tools when callers omit activity.kind.
 * Prefer explicit activity from orchestration.
 */
function inferKindFromEvent(event, agents) {
  if (!event) return null;
  const node = String(event.node || '')
    .trim()
    .toLowerCase();
  if (!node && agents.length) return ACTIVITY_KINDS.analyzing;
  if (node === 'selecttools' || node === 'select' || node === 'plan') {
    return ACTIVITY_KINDS.select_layer;
  }
  if (node === 'call_tool' || node === 'execute' || node === 'execute_how' || node.startsWith('context:')) {
    return ACTIVITY_KINDS.analyzing;
  }
  if (node === 'prepare' || node === 'preparewhat' || node === 'preparehowcontext') {
    return ACTIVITY_KINDS.prepare_dossier;
  }
  if (node === 'joinlayer' || node === 'assemble' || node === 'observe') {
    return ACTIVITY_KINDS.merge;
  }
  if (node === 'metagate' || node === 'scorecompleteness' || node === 'evaluatelocal') {
    return ACTIVITY_KINDS.evaluate;
  }
  if (node === 'feasibility' || node === 'emitready') {
    return ACTIVITY_KINDS.open_review;
  }
  if (node === 'injectgap') {
    return ACTIVITY_KINDS.record;
  }
  if (agents.length) return ACTIVITY_KINDS.analyzing;
  if (node) return ACTIVITY_KINDS.watch;
  return null;
}

function defaultTextKey(kind, agents) {
  if (!kind) return null;
  if (kind === ACTIVITY_KINDS.analyzing && agents.length > 1) {
    return 'requirements.aiHitlActivity_analyzing_parallel';
  }
  return `requirements.aiHitlActivity_${kind}`;
}

/**
 * @param {object|null|undefined} raw progress callback (may include activity)
 * @param {object|null|undefined} event mapped pipeline event
 * @param {Date} [now]
 * @returns {object|null}
 */
function buildActivityLogEntry(raw, event, now = new Date()) {
  const activity =
    raw && raw.activity && typeof raw.activity === 'object' && !Array.isArray(raw.activity)
      ? raw.activity
      : null;

  const agents = resolveAgents(activity, event);
  let kind = normalizeKind(activity?.kind) || inferKindFromEvent(event, agents);
  if (!kind) return null;

  const requirementIds = requirementIdList(activity?.requirementIds);
  let label = activity?.label != null ? String(activity.label).trim().slice(0, 200) : '';
  if (label && FORBIDDEN_PHRASE_RE.test(label)) {
    label = '';
  }

  const textKeyRaw = activity?.textKey != null ? String(activity.textKey).trim() : '';
  const textKey = textKeyRaw || defaultTextKey(kind, agents);
  if (textKey && FORBIDDEN_PHRASE_RE.test(textKey)) return null;

  const at = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();

  return {
    at,
    kind,
    agents,
    requirementIds,
    textKey: textKey || null,
    label: label || null,
  };
}

/**
 * When multiple agents analyze in parallel, optionally add a combined line
 * after per-agent analyzing rows (RULE-01 exception).
 * @param {object} entry primary entry
 * @returns {object|null}
 */
function buildParallelAnalyzingEntry(entry, now = new Date()) {
  if (!entry || entry.kind !== ACTIVITY_KINDS.analyzing) return null;
  const agents = toolNameList(entry.agents);
  if (agents.length < 2) return null;
  return {
    at: now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date(),
    kind: ACTIVITY_KINDS.analyzing,
    agents,
    requirementIds: requirementIdList(entry.requirementIds),
    textKey: 'requirements.aiHitlActivity_analyzing_parallel',
    label: null,
  };
}

function shouldAppendActivityLog(previous, next) {
  if (!next) return false;
  return activityLogSignature(previous) !== activityLogSignature(next);
}

/**
 * Append entries with cap; skips duplicates vs previous last row.
 * @param {object[]} existing
 * @param {object[]} candidates
 * @returns {object[]}
 */
function appendActivityLog(existing, candidates) {
  const list = Array.isArray(existing) ? [...existing] : [];
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    if (!candidate) continue;
    const prev = list.length ? list[list.length - 1] : null;
    if (!shouldAppendActivityLog(prev, candidate)) continue;
    list.push(candidate);
  }
  if (list.length <= ACTIVITY_LOG_CAP) return list;
  return list.slice(-ACTIVITY_LOG_CAP);
}

function toIso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function toPublicActivityLog(raw) {
  if (!Array.isArray(raw)) return [];
  const rows = [];
  for (const row of raw.slice(-ACTIVITY_LOG_CAP)) {
    if (!row || typeof row !== 'object') continue;
    const kind = normalizeKind(row.kind);
    if (!kind) continue;
    const textKey = row.textKey ? String(row.textKey).slice(0, 128) : null;
    const label = row.label ? String(row.label).slice(0, 200) : null;
    if (
      (textKey && FORBIDDEN_PHRASE_RE.test(textKey)) ||
      (label && FORBIDDEN_PHRASE_RE.test(label))
    ) {
      continue;
    }
    rows.push({
      at: toIso(row.at),
      kind,
      agents: toolNameList(row.agents),
      requirementIds: requirementIdList(row.requirementIds),
      textKey,
      label,
    });
  }
  return rows;
}

/**
 * Build 1–2 entries to append for a progress apply.
 * @returns {object[]}
 */
function buildActivityLogEntriesForProgress(raw, event, now = new Date()) {
  const primary = buildActivityLogEntry(raw, event, now);
  if (!primary) return [];
  const entries = [primary];
  // RULE-01: one progress → one row, except an explicit parallel summarizing line.
  if (raw?.activity?.emitParallel && primary.agents.length > 1) {
    const parallel = buildParallelAnalyzingEntry(
      { ...primary, kind: ACTIVITY_KINDS.analyzing },
      now
    );
    if (parallel && shouldAppendActivityLog(primary, parallel)) {
      entries.push(parallel);
    }
  }
  return entries;
}

/**
 * Orchestration helper — attach as `activity` on onProgress payloads.
 * @param {string} kind
 * @param {{ agents?: string[], requirementIds?: string[], label?: string, textKey?: string, emitParallel?: boolean }} [opts]
 */
function buildActivity(kind, opts = {}) {
  const normalized = normalizeKind(kind);
  if (!normalized) return null;
  let label = opts.label != null ? String(opts.label).trim().slice(0, 200) : '';
  if (label && FORBIDDEN_PHRASE_RE.test(label)) label = '';
  return {
    kind: normalized,
    agents: toolNameList(opts.agents),
    requirementIds: requirementIdList(opts.requirementIds),
    label: label || null,
    textKey: opts.textKey != null ? String(opts.textKey).trim().slice(0, 128) : null,
    emitParallel: Boolean(opts.emitParallel),
  };
}

/**
 * Best-effort FR ids from snapshot (no invented ids beyond row identity).
 * @param {object|null|undefined} state
 * @param {number} [max]
 */
function listRequirementIdsFromState(state, max = 24) {
  const snapshot = state?.snapshot;
  if (!snapshot || typeof snapshot !== 'object') return [];
  let rows = [];
  try {
    const { listFrs } = require('../tools/requirementAnalysis');
    rows = listFrs(snapshot);
  } catch {
    rows = Array.isArray(snapshot.functionalRequirements)
      ? snapshot.functionalRequirements
      : [];
  }
  const ids = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const id = String(row?.id || row?.logicalId || row?.frId || row?.externalId || '').trim();
    if (!id || ids.includes(id)) continue;
    ids.push(id.slice(0, 64));
    if (ids.length >= max) break;
  }
  return ids;
}

module.exports = {
  ACTIVITY_LOG_CAP,
  ACTIVITY_KINDS,
  FORBIDDEN_PHRASE_RE,
  activityLogSignature,
  buildActivityLogEntry,
  buildParallelAnalyzingEntry,
  buildActivityLogEntriesForProgress,
  shouldAppendActivityLog,
  appendActivityLog,
  toPublicActivityLog,
  buildActivity,
  listRequirementIdsFromState,
};
