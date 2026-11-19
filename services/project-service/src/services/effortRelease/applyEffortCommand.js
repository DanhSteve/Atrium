/**
 * Single write door for TaskWeekCommitment + EffortLedgerEntry.
 * Uses unique idempotencyKey; safe to retry. Does not write ProjectMember.
 */
const mongoose = require('../../db');
const TaskWeekCommitment = require('../../models/TaskWeekCommitment');
const EffortLedgerEntry = require('../../models/EffortLedgerEntry');
const Worklog = require('../../models/Worklog');
const logger = require('@enterprise/shared/utils/logger');
const {
  applyEffortCommand: applyPure,
  emptyCommitment,
  commandTypeFromStatusTransition,
  isTerminalStatus,
  round2,
} = require('./capacityMath');
const { weekKeyFromDate } = require('../../engines/allocation/capacity');

function asOid(id) {
  const s = String(id || '').trim();
  return mongoose.isValidObjectId(s) ? s : '';
}

function toPlainCommitment(doc) {
  if (!doc) return null;
  const o = doc.toObject ? doc.toObject() : doc;
  return emptyCommitment({
    taskId: String(o.taskId),
    userId: String(o.userId),
    projectId: String(o.projectId),
    weekStart: String(o.weekStart),
    plannedHours: o.plannedHours,
    actualHours: o.actualHours,
    remainingHours: o.remainingHours,
    releasedHours: o.releasedHours,
    overrunHours: o.overrunHours,
  });
}

function isDuplicateKeyError(err) {
  return Boolean(err && (err.code === 11000 || err.code === 11001));
}

async function loadCommitmentsForTask(taskId) {
  const tid = asOid(taskId);
  if (!tid) return [];
  const rows = await TaskWeekCommitment.find({ taskId: tid }).lean();
  return (rows || []).map(toPlainCommitment);
}

async function persistCommitments({ organizationId, rows }) {
  const org = asOid(organizationId);
  for (const row of rows || []) {
    const taskId = asOid(row.taskId);
    const userId = asOid(row.userId);
    const projectId = asOid(row.projectId);
    if (!taskId || !userId || !projectId || !row.weekStart) continue;
    const $set = {
      plannedHours: round2(row.plannedHours),
      actualHours: round2(row.actualHours),
      remainingHours: round2(row.remainingHours),
      releasedHours: round2(row.releasedHours),
      overrunHours: round2(row.overrunHours),
    };
    if (org) $set.organizationId = org;
    await TaskWeekCommitment.findOneAndUpdate(
      {
        taskId,
        userId,
        projectId,
        weekStart: String(row.weekStart),
      },
      {
        $set,
        $setOnInsert: {
          organizationId: org,
          taskId,
          userId,
          projectId,
          weekStart: String(row.weekStart),
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
  }
}

/**
 * Sum worklog hours for (task, user) in a week [weekStart, weekStart+7d).
 */
async function sumWorklogHoursForWeek({ taskId, userId, weekStart }) {
  const tid = asOid(taskId);
  const uid = asOid(userId);
  if (!tid || !uid || !weekStart) return 0;
  const start = new Date(`${String(weekStart)}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) return 0;
  const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
  const rows = await Worklog.find({
    taskId: tid,
    userId: uid,
    workDate: { $gte: start, $lt: end },
  })
    .select('hours')
    .lean();
  return round2((rows || []).reduce((s, r) => s + (Number(r.hours) || 0), 0));
}

/**
 * If task has no commitment rows yet, seed open commitment from estimate (assignee primary).
 */
async function seedCommitmentIfEmpty({
  organizationId,
  projectId,
  taskId,
  userId,
  weekStart,
  plannedHours,
  commitments,
}) {
  if ((commitments || []).length > 0) return commitments;
  const planned = round2(Math.max(0, Number(plannedHours) || 0));
  const uid = asOid(userId);
  const tid = asOid(taskId);
  const pid = asOid(projectId);
  const wk = weekStart || resolveWeekStart(new Date());
  if (!tid || !uid || !pid || planned <= 0) return commitments || [];

  const seeded = emptyCommitment({
    taskId: tid,
    userId: uid,
    projectId: pid,
    weekStart: wk,
    plannedHours: planned,
    actualHours: 0,
    remainingHours: planned,
    releasedHours: 0,
    overrunHours: 0,
  });
  await persistCommitments({ organizationId, rows: [seeded] });
  return [seeded];
}

/**
 * Apply command with DB persistence. Idempotent on idempotencyKey.
 * @returns {Promise<{ applied: boolean, reason: string, commitments?: object[], ledgerEntry?: object|null }>}
 */
async function applyEffortCommandPersisted(input = {}) {
  const {
    organizationId,
    projectId,
    command,
    /** optional preloaded commitments; otherwise load by taskId */
    commitments: preload = null,
    /** seed when ledger empty — from task estimate / assignee */
    seed = null,
  } = input;

  if (!command || !command.idempotencyKey) {
    return { applied: false, reason: 'missing_idempotency_key' };
  }
  const key = String(command.idempotencyKey).trim();

  const existing = await EffortLedgerEntry.findOne({ idempotencyKey: key })
    .select('_id idempotencyKey reason')
    .lean();
  if (existing) {
    return { applied: false, reason: 'duplicate', ledgerEntry: existing };
  }

  const taskId = command.taskId;
  let commitments = preload;
  if (!commitments) {
    commitments = await loadCommitmentsForTask(taskId);
  }

  if (seed) {
    commitments = await seedCommitmentIfEmpty({
      organizationId,
      projectId: projectId || seed.projectId || command.projectId,
      taskId,
      userId: seed.userId || command.userId,
      weekStart: seed.weekStart,
      plannedHours: seed.plannedHours,
      commitments,
    });
  }

  const result = applyPure({
    commitments,
    seenIdempotencyKeys: [],
    command: { ...command, idempotencyKey: key },
  });

  if (!result.applied) {
    return {
      applied: false,
      reason: result.reason,
      commitments: result.commitments,
      ledgerEntry: null,
    };
  }

  try {
    await EffortLedgerEntry.create({
      organizationId: asOid(organizationId) || undefined,
      projectId: asOid(projectId || command.projectId) || null,
      taskId: asOid(taskId) || null,
      idempotencyKey: key,
      reason: result.reason,
      actualSource: command.actualSource != null ? String(command.actualSource) : null,
      before: result.ledgerEntry.before,
      after: result.ledgerEntry.after,
      touched: result.ledgerEntry.touched,
      meta: result.ledgerEntry.meta || {},
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return { applied: false, reason: 'duplicate' };
    }
    throw err;
  }

  await persistCommitments({
    organizationId,
    rows: result.commitments,
  });

  logger.info(
    '[effortRelease] applied key=%s reason=%s taskId=%s',
    key,
    result.reason,
    taskId
  );

  return {
    applied: true,
    reason: result.reason,
    commitments: result.commitments,
    ledgerEntry: result.ledgerEntry,
  };
}

/**
 * Best-effort wrapper for hooks — never throws into task/worklog save path.
 */
async function applyEffortCommandBestEffort(input) {
  try {
    return await applyEffortCommandPersisted(input);
  } catch (err) {
    logger.warn(
      '[effortRelease] bestEffort failed key=%s: %s',
      input?.command?.idempotencyKey,
      err?.message || err
    );
    return { applied: false, reason: 'error', error: err?.message || String(err) };
  }
}

function resolveWeekStart(dateLike) {
  if (dateLike == null || dateLike === '') {
    return weekKeyFromDate(new Date());
  }
  if (typeof dateLike === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateLike.trim())) {
    // If already a calendar day, normalize to Monday of that week
    return weekKeyFromDate(new Date(`${dateLike.trim()}T12:00:00.000Z`));
  }
  return weekKeyFromDate(dateLike instanceof Date ? dateLike : new Date(dateLike));
}

/**
 * Build idempotency key for status transitions.
 */
function statusTransitionIdempotencyKey({ taskId, fromStatus, toStatus, completedAt }) {
  const at =
    completedAt instanceof Date
      ? completedAt.toISOString()
      : completedAt
        ? String(completedAt)
        : '';
  return `status:${taskId}:${String(fromStatus || '')}->${String(toStatus || '')}:${at}`;
}

/**
 * Worklog keys must be unique per write attempt (absolute actual is re-applied).
 * Do not key only on hours — re-logging 2→5→2 would collide with the first :2 entry.
 */
function worklogIdempotencyKey({ taskId, userId, weekStart, hours, workDate, revision }) {
  const wd =
    workDate instanceof Date
      ? workDate.toISOString().slice(0, 10)
      : String(workDate || '').slice(0, 10);
  const rev =
    revision != null && String(revision).trim()
      ? String(revision).trim()
      : String(Date.now());
  return `worklog:${taskId}:${userId}:${weekStart}:${wd}:h${hours}:r${rev}`;
}

module.exports = {
  applyEffortCommandPersisted,
  applyEffortCommandBestEffort,
  loadCommitmentsForTask,
  sumWorklogHoursForWeek,
  persistCommitments,
  seedCommitmentIfEmpty,
  resolveWeekStart,
  statusTransitionIdempotencyKey,
  worklogIdempotencyKey,
  commandTypeFromStatusTransition,
  isTerminalStatus,
  weekKeyFromDate,
};
