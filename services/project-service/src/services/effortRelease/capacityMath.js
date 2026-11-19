/**
 * Pure effort-release math — no I/O.
 * Available_w = Allocation_w − Actual_w − RemainingCommitted_w
 * (do not subtract Planned + Actual; that double-counts work already done.)
 */

const TERMINAL_STATUSES = new Set(['done', 'completed', 'closed', 'cancelled', 'canceled']);
const CANCEL_STATUSES = new Set(['cancelled', 'canceled']);

function round2(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.round(x * 100) / 100;
}

function normalizeStatus(status) {
  return String(status || '')
    .trim()
    .toLowerCase();
}

function isTerminalStatus(status) {
  return TERMINAL_STATUSES.has(normalizeStatus(status));
}

function isCancelStatus(status) {
  return CANCEL_STATUSES.has(normalizeStatus(status));
}

/**
 * Review / QA / in_progress / todo — no release (RULE-02).
 * Terminal statuses are handled separately.
 */
function isNonReleasingStatus(status) {
  const s = normalizeStatus(status);
  if (!s || TERMINAL_STATUSES.has(s)) return false;
  if (/review|ready.?for.?qa|\bqa\b/.test(s)) return true;
  if (
    s === 'todo' ||
    s === 'to_do' ||
    s === 'to-do' ||
    s === 'backlog' ||
    s === 'open' ||
    s === 'new' ||
    s === 'planned' ||
    s === 'in_progress' ||
    s === 'in-progress' ||
    s === 'doing' ||
    s === 'blocked'
  ) {
    return true;
  }
  return true;
}

/**
 * Available capacity for a person-week.
 * Negative means overload (do not clamp to hide overrun consumption).
 */
function availableCapacityHours({ allocationHours, actualHours, remainingCommittedHours } = {}) {
  const allocation = round2(Number(allocationHours) || 0);
  const actual = round2(Math.max(0, Number(actualHours) || 0));
  const remaining = round2(Math.max(0, Number(remainingCommittedHours) || 0));
  return round2(allocation - actual - remaining);
}

/**
 * Project staffing slice from % × person-week ceiling (read model only).
 */
function projectAllocationSliceHours(allocationPct, weekGrossHours) {
  const pct = Math.max(0, Math.min(100, Number(allocationPct) || 0));
  const gross = Math.max(0, Number(weekGrossHours) || 0);
  return round2((pct / 100) * gross);
}

/**
 * Person-week ceiling is shared across projects — slices must not invent 40h per project.
 */
function personWeekCeilingCheck({ weekGrossHours, projectSliceHoursList = [] } = {}) {
  const ceiling = round2(Math.max(0, Number(weekGrossHours) || 0));
  const totalSlices = round2(
    (projectSliceHoursList || []).reduce((sum, h) => sum + Math.max(0, Number(h) || 0), 0)
  );
  return {
    ceilingHours: ceiling,
    totalSliceHours: totalSlices,
    overCeilingHours: round2(Math.max(0, totalSlices - ceiling)),
    withinCeiling: totalSlices <= ceiling + 1e-9,
  };
}

function emptyCommitment(base = {}) {
  return {
    taskId: String(base.taskId || ''),
    userId: String(base.userId || ''),
    projectId: String(base.projectId || ''),
    weekStart: String(base.weekStart || ''),
    plannedHours: round2(Math.max(0, Number(base.plannedHours) || 0)),
    actualHours: round2(Math.max(0, Number(base.actualHours) || 0)),
    remainingHours: round2(Math.max(0, Number(base.remainingHours) || 0)),
    releasedHours: round2(Math.max(0, Number(base.releasedHours) || 0)),
    overrunHours: round2(Math.max(0, Number(base.overrunHours) || 0)),
  };
}

function cloneCommitments(rows) {
  return (rows || []).map((r) => emptyCommitment(r));
}

function rowKey(row) {
  return `${row.taskId}|${row.userId}|${row.projectId}|${row.weekStart}`;
}

function findRowIndex(rows, match) {
  const k = rowKey(emptyCommitment(match));
  return rows.findIndex((r) => rowKey(r) === k);
}

function upsertRow(rows, next) {
  const row = emptyCommitment(next);
  const idx = findRowIndex(rows, row);
  if (idx < 0) {
    rows.push(row);
    return row;
  }
  rows[idx] = row;
  return rows[idx];
}

function terminalPatchForRow(row) {
  const planned = round2(Math.max(0, Number(row.plannedHours) || 0));
  const actual = round2(Math.max(0, Number(row.actualHours) || 0));
  const prevRemaining = round2(Math.max(0, Number(row.remainingHours) || 0));
  return emptyCommitment({
    ...row,
    plannedHours: planned,
    actualHours: actual,
    remainingHours: 0,
    releasedHours: round2(Math.max(0, Number(row.releasedHours) || 0) + prevRemaining),
    overrunHours: round2(Math.max(0, actual - planned)),
  });
}

/**
 * Ensure an open-task commitment exists for assignee (initial assign / seed).
 */
function ensureOpenCommitment(commitments, { taskId, userId, projectId, weekStart, plannedHours }) {
  const rows = cloneCommitments(commitments);
  const planned = round2(Math.max(0, Number(plannedHours) || 0));
  const idx = findRowIndex(rows, { taskId, userId, projectId, weekStart });
  if (idx >= 0) return { commitments: rows, created: false };
  rows.push(
    emptyCommitment({
      taskId,
      userId,
      projectId,
      weekStart,
      plannedHours: planned,
      actualHours: 0,
      remainingHours: planned,
      releasedHours: 0,
      overrunHours: 0,
    })
  );
  return { commitments: rows, created: true };
}

function applyCompleteOrCancel(rows, { taskId, userId, reason }) {
  const next = cloneCommitments(rows);
  const touched = [];
  for (let i = 0; i < next.length; i += 1) {
    const row = next[i];
    if (String(row.taskId) !== String(taskId)) continue;
    if (userId && String(row.userId) !== String(userId)) continue;
    const before = { ...row };
    const after = terminalPatchForRow(row);
    next[i] = after;
    touched.push({ before, after });
  }
  return {
    commitments: next,
    touched,
    reason: reason || 'complete',
  };
}

function applyReopen(rows, { taskId, userId }) {
  const next = cloneCommitments(rows);
  const touched = [];
  for (let i = 0; i < next.length; i += 1) {
    const row = next[i];
    if (String(row.taskId) !== String(taskId)) continue;
    if (userId && String(row.userId) !== String(userId)) continue;
    const before = { ...row };
    const planned = round2(Math.max(0, Number(row.plannedHours) || 0));
    const actual = round2(Math.max(0, Number(row.actualHours) || 0));
    const remaining = round2(Math.max(0, planned - actual));
    const after = emptyCommitment({
      ...row,
      remainingHours: remaining,
      // Keep historical released; reopen recreates remaining from unused planned.
      overrunHours: round2(Math.max(0, actual - planned)),
    });
    next[i] = after;
    touched.push({ before, after });
  }
  return { commitments: next, touched, reason: 'reopen' };
}

/**
 * Worklog SoT for Actual. Open task: remaining = max(0, planned − actual).
 * Terminal: remaining stays 0; overrun may grow; do not revive remaining.
 */
function applyWorklog(
  rows,
  { taskId, userId, projectId, weekStart, actualHoursForWeek, taskStatus }
) {
  const next = cloneCommitments(rows);
  const actual = round2(Math.max(0, Number(actualHoursForWeek) || 0));
  const terminal = isTerminalStatus(taskStatus);
  let idx = findRowIndex(next, { taskId, userId, projectId, weekStart });
  if (idx < 0) {
    next.push(
      emptyCommitment({
        taskId,
        userId,
        projectId,
        weekStart,
        plannedHours: 0,
        actualHours: actual,
        remainingHours: 0,
        releasedHours: 0,
        overrunHours: 0,
      })
    );
    idx = next.length - 1;
  }
  const before = { ...next[idx] };
  const planned = round2(Math.max(0, Number(before.plannedHours) || 0));
  let remaining;
  let released = round2(Math.max(0, Number(before.releasedHours) || 0));
  let overrun;
  if (terminal) {
    remaining = 0;
    overrun = round2(Math.max(0, actual - planned));
  } else {
    remaining = round2(Math.max(0, planned - actual));
    overrun = round2(Math.max(0, actual - planned));
  }
  const after = emptyCommitment({
    ...before,
    actualHours: actual,
    remainingHours: remaining,
    releasedHours: released,
    overrunHours: overrun,
  });
  next[idx] = after;
  return {
    commitments: next,
    touched: [{ before, after }],
    reason: 'worklog',
  };
}

function applyEstimateChange(rows, { taskId, userId, weekStart, newPlannedHours, taskStatus }) {
  if (isTerminalStatus(taskStatus)) {
    return { commitments: cloneCommitments(rows), touched: [], reason: 'estimate', skipped: true };
  }
  const next = cloneCommitments(rows);
  const planned = round2(Math.max(0, Number(newPlannedHours) || 0));
  const idx = next.findIndex(
    (r) =>
      String(r.taskId) === String(taskId) &&
      String(r.userId) === String(userId) &&
      (!weekStart || String(r.weekStart) === String(weekStart))
  );
  if (idx < 0) {
    return { commitments: next, touched: [], reason: 'estimate', skipped: true };
  }
  const before = { ...next[idx] };
  const actual = round2(Math.max(0, Number(before.actualHours) || 0));
  const after = emptyCommitment({
    ...before,
    plannedHours: planned,
    remainingHours: round2(Math.max(0, planned - actual)),
    overrunHours: round2(Math.max(0, actual - planned)),
  });
  next[idx] = after;
  return { commitments: next, touched: [{ before, after }], reason: 'estimate' };
}

/**
 * Move remaining only: old week remaining → 0; new week gains that remaining as planned+remaining.
 * Actual stays on the old week (RULE-04).
 */
function applyReschedule(rows, { taskId, userId, projectId, fromWeekStart, toWeekStart }) {
  const next = cloneCommitments(rows);
  if (String(fromWeekStart) === String(toWeekStart)) {
    return { commitments: next, touched: [], reason: 'reschedule', skipped: true };
  }
  const fromIdx = findRowIndex(next, {
    taskId,
    userId,
    projectId,
    weekStart: fromWeekStart,
  });
  if (fromIdx < 0) {
    return { commitments: next, touched: [], reason: 'reschedule', skipped: true };
  }
  const beforeFrom = { ...next[fromIdx] };
  const moved = round2(Math.max(0, Number(beforeFrom.remainingHours) || 0));
  const afterFrom = emptyCommitment({
    ...beforeFrom,
    remainingHours: 0,
    releasedHours: round2(Math.max(0, Number(beforeFrom.releasedHours) || 0) + moved),
  });
  next[fromIdx] = afterFrom;

  const toIdx = findRowIndex(next, { taskId, userId, projectId, weekStart: toWeekStart });
  let beforeTo = null;
  let afterTo;
  if (toIdx < 0) {
    afterTo = emptyCommitment({
      taskId,
      userId,
      projectId,
      weekStart: toWeekStart,
      plannedHours: moved,
      actualHours: 0,
      remainingHours: moved,
      releasedHours: 0,
      overrunHours: 0,
    });
    next.push(afterTo);
  } else {
    beforeTo = { ...next[toIdx] };
    afterTo = emptyCommitment({
      ...beforeTo,
      plannedHours: round2(Math.max(0, Number(beforeTo.plannedHours) || 0) + moved),
      remainingHours: round2(Math.max(0, Number(beforeTo.remainingHours) || 0) + moved),
    });
    next[toIdx] = afterTo;
  }
  const touched = [{ before: beforeFrom, after: afterFrom }];
  if (beforeTo) touched.push({ before: beforeTo, after: afterTo });
  else touched.push({ before: null, after: afterTo });
  return { commitments: next, touched, reason: 'reschedule', movedHours: moved };
}

/**
 * Remaining moves to new assignee; Actual stays on worklog user rows (RULE-05).
 */
function applyAssigneeChange(
  rows,
  { taskId, projectId, fromUserId, toUserId, weekStart, taskStatus }
) {
  if (!toUserId || String(fromUserId) === String(toUserId)) {
    return { commitments: cloneCommitments(rows), touched: [], reason: 'assignee', skipped: true };
  }
  if (isTerminalStatus(taskStatus)) {
    return { commitments: cloneCommitments(rows), touched: [], reason: 'assignee', skipped: true };
  }
  const next = cloneCommitments(rows);
  const fromIdx = findRowIndex(next, {
    taskId,
    userId: fromUserId,
    projectId,
    weekStart,
  });
  if (fromIdx < 0) {
    return { commitments: next, touched: [], reason: 'assignee', skipped: true };
  }
  const beforeFrom = { ...next[fromIdx] };
  const moved = round2(Math.max(0, Number(beforeFrom.remainingHours) || 0));
  const afterFrom = emptyCommitment({
    ...beforeFrom,
    remainingHours: 0,
    releasedHours: round2(Math.max(0, Number(beforeFrom.releasedHours) || 0) + moved),
  });
  next[fromIdx] = afterFrom;

  const toIdx = findRowIndex(next, { taskId, userId: toUserId, projectId, weekStart });
  let beforeTo = null;
  let afterTo;
  if (toIdx < 0) {
    afterTo = emptyCommitment({
      taskId,
      userId: toUserId,
      projectId,
      weekStart,
      plannedHours: moved,
      actualHours: 0,
      remainingHours: moved,
      releasedHours: 0,
      overrunHours: 0,
    });
    next.push(afterTo);
  } else {
    beforeTo = { ...next[toIdx] };
    afterTo = emptyCommitment({
      ...beforeTo,
      plannedHours: round2(Math.max(0, Number(beforeTo.plannedHours) || 0) + moved),
      remainingHours: round2(Math.max(0, Number(beforeTo.remainingHours) || 0) + moved),
    });
    next[toIdx] = afterTo;
  }
  const touched = [{ before: beforeFrom, after: afterFrom }];
  if (beforeTo) touched.push({ before: beforeTo, after: afterTo });
  else touched.push({ before: null, after: afterTo });
  return { commitments: next, touched, reason: 'assignee', movedHours: moved };
}

function sumField(rows, field, filterFn) {
  return round2(
    (rows || [])
      .filter((r) => (filterFn ? filterFn(r) : true))
      .reduce((sum, r) => sum + Math.max(0, Number(r[field]) || 0), 0)
  );
}

function summarizePersonWeek(commitments, { userId, weekStart, allocationHours }) {
  const rows = (commitments || []).filter(
    (r) => String(r.userId) === String(userId) && String(r.weekStart) === String(weekStart)
  );
  const actualHours = sumField(rows, 'actualHours');
  const remainingCommittedHours = sumField(rows, 'remainingHours');
  const allocation = round2(Number(allocationHours) || 0);
  return {
    userId: String(userId || ''),
    weekStart: String(weekStart || ''),
    allocationHours: allocation,
    actualHours,
    remainingCommittedHours,
    availableHours: availableCapacityHours({
      allocationHours: allocation,
      actualHours,
      remainingCommittedHours,
    }),
  };
}

/**
 * Apply one effort command to an in-memory commitment snapshot.
 * Idempotent when `seenIdempotencyKeys` already contains `command.idempotencyKey`.
 *
 * @returns {{ applied: boolean, commitments: object[], ledgerEntry: object|null, reason: string, touched?: object[] }}
 */
function applyEffortCommand({ commitments = [], seenIdempotencyKeys = [], command } = {}) {
  if (!command || typeof command !== 'object') {
    return {
      applied: false,
      commitments: cloneCommitments(commitments),
      ledgerEntry: null,
      reason: 'invalid_command',
    };
  }
  const key = String(command.idempotencyKey || '').trim();
  if (!key) {
    return {
      applied: false,
      commitments: cloneCommitments(commitments),
      ledgerEntry: null,
      reason: 'missing_idempotency_key',
    };
  }
  const seen = new Set((seenIdempotencyKeys || []).map(String));
  if (seen.has(key)) {
    return {
      applied: false,
      commitments: cloneCommitments(commitments),
      ledgerEntry: null,
      reason: 'duplicate',
    };
  }

  const type = String(command.type || '')
    .trim()
    .toLowerCase();
  const beforeSnapshot = cloneCommitments(commitments);
  let result;

  switch (type) {
    case 'ensure':
      result = ensureOpenCommitment(commitments, command);
      result.touched = result.created
        ? [
            {
              before: null,
              after: result.commitments[result.commitments.length - 1],
            },
          ]
        : [];
      result.reason = 'ensure';
      if (!result.created) {
        return {
          applied: false,
          commitments: result.commitments,
          ledgerEntry: null,
          reason: 'ensure_exists',
        };
      }
      break;
    case 'complete':
      result = applyCompleteOrCancel(commitments, {
        taskId: command.taskId,
        userId: command.userId,
        reason: 'complete',
      });
      break;
    case 'cancel':
      result = applyCompleteOrCancel(commitments, {
        taskId: command.taskId,
        userId: command.userId,
        reason: 'cancel',
      });
      break;
    case 'reopen':
      result = applyReopen(commitments, {
        taskId: command.taskId,
        userId: command.userId,
      });
      break;
    case 'worklog':
      result = applyWorklog(commitments, command);
      break;
    case 'estimate':
      result = applyEstimateChange(commitments, command);
      if (result.skipped) {
        return {
          applied: false,
          commitments: result.commitments,
          ledgerEntry: null,
          reason: 'estimate_skipped',
        };
      }
      break;
    case 'reschedule':
      result = applyReschedule(commitments, command);
      if (result.skipped) {
        return {
          applied: false,
          commitments: result.commitments,
          ledgerEntry: null,
          reason: 'reschedule_skipped',
        };
      }
      break;
    case 'assignee':
      result = applyAssigneeChange(commitments, command);
      if (result.skipped) {
        return {
          applied: false,
          commitments: result.commitments,
          ledgerEntry: null,
          reason: 'assignee_skipped',
        };
      }
      break;
    case 'status_noop':
    case 'review':
      return {
        applied: false,
        commitments: cloneCommitments(commitments),
        ledgerEntry: null,
        reason: 'non_releasing_status',
      };
    default:
      return {
        applied: false,
        commitments: cloneCommitments(commitments),
        ledgerEntry: null,
        reason: 'unknown_type',
      };
  }

  const ledgerEntry = {
    idempotencyKey: key,
    reason: result.reason || type,
    taskId: command.taskId != null ? String(command.taskId) : null,
    before: beforeSnapshot,
    after: result.commitments,
    touched: result.touched || [],
    actualSource: command.actualSource != null ? command.actualSource : undefined,
    meta: {
      type,
      movedHours: result.movedHours,
    },
  };

  return {
    applied: true,
    commitments: result.commitments,
    ledgerEntry,
    reason: result.reason || type,
    touched: result.touched || [],
  };
}

/**
 * Derive command type from status transition (hooks use this).
 * Review / non-terminal open → status_noop. Terminal → complete|cancel. Leave terminal → reopen.
 */
function commandTypeFromStatusTransition(fromStatus, toStatus) {
  const from = normalizeStatus(fromStatus);
  const to = normalizeStatus(toStatus);
  if (from === to) return 'status_noop';
  if (isTerminalStatus(to) && !isTerminalStatus(from)) {
    return isCancelStatus(to) ? 'cancel' : 'complete';
  }
  if (isTerminalStatus(from) && !isTerminalStatus(to)) {
    return 'reopen';
  }
  if (isNonReleasingStatus(to)) {
    return 'status_noop';
  }
  return 'status_noop';
}

module.exports = {
  TERMINAL_STATUSES,
  round2,
  normalizeStatus,
  isTerminalStatus,
  isCancelStatus,
  isNonReleasingStatus,
  availableCapacityHours,
  projectAllocationSliceHours,
  personWeekCeilingCheck,
  emptyCommitment,
  cloneCommitments,
  rowKey,
  ensureOpenCommitment,
  applyEffortCommand,
  commandTypeFromStatusTransition,
  summarizePersonWeek,
  sumField,
  terminalPatchForRow,
};
