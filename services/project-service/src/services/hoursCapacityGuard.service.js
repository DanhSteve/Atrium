/**
 * Hours capacity guard — execution ledger Available SoT.
 * Assert availableHours >= additional remaining; no 8h/40h estimate-spread soft-warn.
 */

const { weekKeyFromDate } = require('../engines/allocation/capacity');
const { round2 } = require('./effortRelease/capacityMath');

function normalizeEstimateHours(raw) {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    const err = Object.assign(new Error('estimateHours phải là số >= 0'), {
      statusCode: 400,
      errorCode: 'ESTIMATE_HOURS_INVALID',
    });
    throw err;
  }
  return round2(n);
}

function toDateKey(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'string') {
    const m = String(value).trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return weekKeyFromDate(d);
}

function parseStartDate(raw) {
  if (raw == null || raw === '') return null;
  const key = toDateKey(raw);
  if (!key) {
    const err = Object.assign(new Error('startDate không hợp lệ'), {
      statusCode: 400,
      errorCode: 'VALIDATION_INVALID_DATE',
    });
    throw err;
  }
  return new Date(`${key}T12:00:00.000Z`);
}

function resolveCardWindow(card) {
  const due = toDateKey(card?.dueDate);
  const start = toDateKey(card?.startDate) || due;
  const end = due || start;
  if (!start || !end) return null;
  return { start, end };
}

function hoursFieldsTouched(patch = {}) {
  return (
    patch.assigneeId !== undefined ||
    patch.assignments !== undefined ||
    patch.estimateHours !== undefined ||
    patch.startDate !== undefined ||
    patch.dueDate !== undefined
  );
}

function throwAvailableExceeded({
  assigneeId,
  weekStart,
  allocationHours,
  actualHours,
  remainingCommittedHours,
  availableHours,
  requestedHours,
}) {
  const err = Object.assign(
    new Error('Vượt Available Capacity tuần (Allocation − Actual − Remaining)'),
    {
      statusCode: 409,
      errorCode: 'AVAILABLE_CAPACITY_EXCEEDED',
      messageUser:
        'Phân công này vượt Available Capacity của người được gán trong tuần. Dùng hoursOverride + lý do nếu cần.',
      assigneeId: assigneeId ? String(assigneeId) : null,
      weekStart,
      allocationHours,
      actualHours,
      remainingCommittedHours,
      availableHours,
      requestedHours,
      // legacy empty arrays so older FE does not crash
      daily: [],
      weekly: [
        {
          weekStart,
          hours: round2((actualHours || 0) + (remainingCommittedHours || 0) + (requestedHours || 0)),
          overBy: round2(Math.max(0, (requestedHours || 0) - (availableHours || 0))),
          limit: allocationHours,
        },
      ],
    }
  );
  throw err;
}

/**
 * Pure check — unit-testable without DB.
 */
function evaluateAvailableCapacity({
  allocationHours,
  actualHours,
  remainingCommittedHours,
  additionalRemainingHours,
}) {
  const allocation = round2(Math.max(0, Number(allocationHours) || 0));
  const actual = round2(Math.max(0, Number(actualHours) || 0));
  const remaining = round2(Math.max(0, Number(remainingCommittedHours) || 0));
  const additional = round2(Math.max(0, Number(additionalRemainingHours) || 0));
  const availableHours = round2(allocation - actual - remaining);
  return {
    allocationHours: allocation,
    actualHours: actual,
    remainingCommittedHours: remaining,
    availableHours,
    requestedHours: additional,
    shouldWarn: additional > 0 && availableHours < additional,
  };
}

/**
 * Lố Available → 409. Override + rationale → OtOverrideLog.
 */
async function assertHoursCapacityOrThrow({
  assigneeId,
  excludeCardId = null,
  proposed,
  hoursOverride = false,
  hoursRationale = '',
  organizationId,
  boardId,
  overriddenBy,
}) {
  const hours = Number(proposed?.estimateHours);
  if (!assigneeId || !Number.isFinite(hours) || hours <= 0) {
    return { skipped: true, shouldWarn: false, availableHours: null };
  }

  const window = resolveCardWindow(proposed);
  if (!window) {
    return { skipped: true, shouldWarn: false, availableHours: null };
  }
  if (window.start > window.end) {
    const err = Object.assign(new Error('startDate phải trước hoặc bằng dueDate'), {
      statusCode: 400,
      errorCode: 'VALIDATION_INVALID_DATE_RANGE',
    });
    throw err;
  }

  const weekStart =
    weekKeyFromDate(new Date(`${window.start}T12:00:00.000Z`)) || window.start;

  const { getPersonWeekCapacity } = require('./executionCapacity.service');
  let personWeek;
  try {
    personWeek = await getPersonWeekCapacity({
      organizationId,
      userId: assigneeId,
      weekStart,
      skipAuth: true,
    });
  } catch {
    personWeek = {
      allocationHours: 40,
      actualHours: 0,
      remainingCommittedHours: 0,
      availableHours: 40,
      commitments: [],
    };
  }

  // When editing an existing card, subtract its current remaining on the ledger for this week.
  let currentRemainingOnCard = 0;
  if (excludeCardId && Array.isArray(personWeek.commitments)) {
    const hit = personWeek.commitments.find(
      (c) => String(c.taskId) === String(excludeCardId)
    );
    if (hit) currentRemainingOnCard = Number(hit.remainingHours) || 0;
  }

  const remainingWithoutCard = round2(
    Math.max(0, (Number(personWeek.remainingCommittedHours) || 0) - currentRemainingOnCard)
  );
  const additional = round2(hours);

  const evaluated = evaluateAvailableCapacity({
    allocationHours: personWeek.allocationHours,
    actualHours: personWeek.actualHours,
    remainingCommittedHours: remainingWithoutCard,
    additionalRemainingHours: additional,
  });

  if (!evaluated.shouldWarn) {
    return { ...evaluated, shouldWarn: false, weekStart, daily: [], weekly: [] };
  }

  if (!hoursOverride) {
    throwAvailableExceeded({
      assigneeId,
      weekStart,
      ...evaluated,
    });
  }

  const rationale = String(hoursRationale || '').trim();
  if (!rationale) {
    const err = Object.assign(new Error('hoursRationale bắt buộc khi override giờ'), {
      statusCode: 400,
      errorCode: 'VALIDATION_REQUIRED',
    });
    throw err;
  }

  const OtOverrideLog = require('../models/OtOverrideLog');
  await OtOverrideLog.create({
    organizationId,
    boardId,
    targetUserId: assigneeId,
    overriddenBy,
    rationale,
    source: 'available_capacity_exceeded',
    hoursPayload: {
      weekStart,
      availableHours: evaluated.availableHours,
      requestedHours: evaluated.requestedHours,
      allocationHours: evaluated.allocationHours,
      actualHours: evaluated.actualHours,
      remainingCommittedHours: evaluated.remainingCommittedHours,
    },
  });

  return { ...evaluated, weekStart, overridden: true, daily: [], weekly: [] };
}

// Kept for any callers that still import spread helpers (no longer used as SoT).
function spreadCardHours() {
  return {};
}
function evaluateSchedule() {
  return { shouldWarn: false, daily: [], weekly: [], schedule: {} };
}

module.exports = {
  normalizeEstimateHours,
  toDateKey,
  parseStartDate,
  resolveCardWindow,
  hoursFieldsTouched,
  evaluateAvailableCapacity,
  assertHoursCapacityOrThrow,
  spreadCardHours,
  evaluateSchedule,
  DAILY_LIMIT: null,
  WEEKLY_LIMIT: null,
};
