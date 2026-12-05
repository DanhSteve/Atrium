/**
 * Execution Observer — serialize persist of structured execution events per run.
 * Dual-writes activityLog rows when an activity bridge payload is provided.
 */

const { PlanningRun } = require('./PlanningRun.model');
const {
  EXECUTION_EVENTS_CAP,
  buildExecutionEvent,
  executionEventFromActivity,
  shouldAppendExecutionEvent,
  EVENT_TYPES,
} = require('./executionEvents');
const {
  ACTIVITY_LOG_CAP,
  buildActivity,
  shouldAppendActivityLog,
  ACTIVITY_KINDS,
} = require('./activityLog');

/** @type {Map<string, Promise<void>>} */
const chains = new Map();

function enqueue(runId, work) {
  const key = String(runId || '').trim();
  if (!key) return Promise.resolve();
  const prev = chains.get(key) || Promise.resolve();
  const next = prev.then(() => work()).catch((err) => {
    console.warn('[executionObserver]', key, err?.message || err);
  });
  chains.set(
    key,
    next.finally(() => {
      if (chains.get(key) === next) chains.delete(key);
    })
  );
  return next;
}

/**
 * Persist one or more execution events (+ optional activityLog dual-write).
 * @param {string} runId
 * @param {object|object[]} events buildExecutionEvent input(s) or built rows
 * @param {{ activityRows?: object[] }} [opts]
 */
async function persistEvents(runId, events, opts = {}) {
  const id = String(runId || '').trim();
  if (!id) return;

  const candidates = (Array.isArray(events) ? events : [events])
    .map((row) => {
      if (!row) return null;
      if (row.eventType && row.executionId && row.at) return row;
      return buildExecutionEvent({ ...row, executionId: row.executionId || id, runId: id });
    })
    .filter(Boolean);

  const activityRows = Array.isArray(opts.activityRows)
    ? opts.activityRows.filter((row) => row && row.kind)
    : [];

  if (!candidates.length && !activityRows.length) return;

  const doc = await PlanningRun.findById(id)
    .select('executionEvents activityLog')
    .lean();
  if (!doc) return;

  const existingExec = Array.isArray(doc.executionEvents) ? doc.executionEvents : [];
  const lastExec = existingExec.length ? existingExec[existingExec.length - 1] : null;
  const toPushExec = [];
  let prevExec = lastExec;
  for (const row of candidates) {
    if (!shouldAppendExecutionEvent(prevExec, row)) continue;
    toPushExec.push(row);
    prevExec = row;
  }

  const existingAct = Array.isArray(doc.activityLog) ? doc.activityLog : [];
  const lastAct = existingAct.length ? existingAct[existingAct.length - 1] : null;
  const toPushAct = [];
  let prevAct = lastAct;
  for (const row of activityRows) {
    if (!shouldAppendActivityLog(prevAct, row)) continue;
    toPushAct.push(row);
    prevAct = row;
  }

  const update = {};
  if (toPushExec.length) {
    update.$push = update.$push || {};
    update.$push.executionEvents = {
      $each: toPushExec,
      $slice: -EXECUTION_EVENTS_CAP,
    };
  }
  if (toPushAct.length) {
    update.$push = update.$push || {};
    update.$push.activityLog = {
      $each: toPushAct,
      $slice: -ACTIVITY_LOG_CAP,
    };
  }
  if (!update.$push) return;
  await PlanningRun.updateOne({ _id: id }, update);
}

/**
 * Queue emit for a run (serialized).
 * @param {string} runId
 * @param {object|object[]} eventInput
 * @param {{ activityRows?: object[] }} [opts]
 */
function emit(runId, eventInput, opts = {}) {
  return enqueue(runId, () => persistEvents(runId, eventInput, opts));
}

/**
 * Emit from progress activity + mapped pipeline event (dual-write).
 * @param {string} runId
 * @param {object|null} activity built activity or activityLog row
 * @param {object|null} progressEvent
 * @param {Date} [now]
 */
function emitFromActivity(runId, activity, progressEvent, now = new Date()) {
  if (!activity && !progressEvent) return Promise.resolve();
  const execRow = executionEventFromActivity(runId, activity, progressEvent, now);
  const activityRows = activity && activity.kind ? [activity] : [];
  return emit(runId, execRow ? [execRow] : [], { activityRows });
}

function emitLifecycle(runId, eventType, extra = {}) {
  return emit(runId, {
    executionId: runId,
    eventType,
    ...extra,
    at: extra.at || new Date(),
  });
}

module.exports = {
  emit,
  emitFromActivity,
  emitLifecycle,
  persistEvents,
  EVENT_TYPES,
  ACTIVITY_KINDS,
  buildActivity,
};
