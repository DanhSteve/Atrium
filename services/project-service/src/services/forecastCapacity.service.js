const mongoose = require('../db');
const ProjectMember = require('../models/ProjectMember');
const Task = require('../models/Task');
const MeetingEvent = require('../models/MeetingEvent');
const {
  computeForecastDemandByWeek,
  buildAvailableHoursByWeek,
  projectForecastWithDelta,
} = require('../engines/allocation/forecastDemand');
const {
  availableCapacityHours,
  weekKeyFromDate,
  workloadPct,
} = require('../engines/allocation/capacity');
const {
  flattenSegments,
  allocatedPctOnDay,
  toDayMs,
} = require('../utils/staffing/allocationOverlap');
const { loadActiveBudgetsForUsers } = require('./roleEffortBudget.service');
const { isForecastCapacityV1Enabled } = require('../constants/roleEffortBudgetDefaults');
const { spreadHoursAcrossWeeks } = require('../engines/allocation/weekSpread');

function asOid(id) {
  const s = String(id || '').trim();
  return mongoose.isValidObjectId(s) ? s : '';
}

async function loadCalendarPack(organizationId) {
  try {
    const { fetchOrgWorkingCalendar } = require('../clients/orgStructure.client');
    const pack = await fetchOrgWorkingCalendar(String(organizationId));
    return {
      calendar: pack?.workingCalendar || { hoursPerDay: 8, workingDayIndexes: [1, 2, 3, 4, 5] },
      holidays: Array.isArray(pack?.holidays) ? pack.holidays : [],
      hasCalendar: Boolean(pack?.workingCalendar),
    };
  } catch {
    return {
      calendar: { hoursPerDay: 8, workingDayIndexes: [1, 2, 3, 4, 5] },
      holidays: [],
      hasCalendar: false,
    };
  }
}

function commitmentPctForUser(memberRows, asOfMs, availableHours) {
  const flat = flattenSegments(memberRows || []);
  const allocatedPct = allocatedPctOnDay(flat, asOfMs);
  if (!Number.isFinite(availableHours) || availableHours <= 0) {
    return { commitmentPct: allocatedPct, committedHours: null };
  }
  const committedHours = Math.round((allocatedPct / 100) * availableHours * 100) / 100;
  return { commitmentPct: allocatedPct, committedHours };
}

async function loadTaskPlannedForUser(userId, { fromMs, toMs, projectId = null } = {}) {
  const uid = asOid(userId);
  if (!uid) return [];
  const filter = {
    isActive: { $ne: false },
    $or: [{ assigneeId: uid }, { 'assignees.userId': uid }],
  };
  const pid = asOid(projectId);
  if (pid) {
    filter.projectId = pid;
  }
  if (fromMs != null && toMs != null) {
    filter.$and = [
      {
        $or: [
          { dueDate: { $gte: new Date(fromMs), $lte: new Date(toMs) } },
          { startDate: { $gte: new Date(fromMs), $lte: new Date(toMs) } },
          { startDate: null, dueDate: null },
        ],
      },
    ];
  }
  const tasks = await Task.find(filter)
    .select('estimateHours startDate dueDate assigneeId assignees projectId')
    .lean()
    .catch(() => []);
  return (tasks || []).map((t) => ({
    effortHours: Number(t.estimateHours) || 0,
    startDate: t.startDate,
    dueDate: t.dueDate || t.startDate,
    projectId: t.projectId ? String(t.projectId) : null,
  }));
}

async function loadPlannedMeetingsForUser(userId, { fromMs, toMs } = {}) {
  const uid = asOid(userId);
  if (!uid) return [];
  const filter = {
    status: { $nin: ['cancelled'] },
    'participants.userId': uid,
  };
  if (fromMs != null && toMs != null) {
    filter.startAt = { $gte: new Date(fromMs), $lte: new Date(toMs) };
  }
  const events = await MeetingEvent.find(filter)
    .select('startAt endAt participants')
    .lean()
    .catch(() => []);
  return (events || []).map((e) => {
    const start = e.startAt ? new Date(e.startAt) : null;
    const end = e.endAt ? new Date(e.endAt) : null;
    const participant = (e.participants || []).find((p) => String(p.userId) === String(uid));
    let hours = null;
    if (participant?.plannedDurationMinutes != null) {
      hours = Number(participant.plannedDurationMinutes) / 60;
    } else if (start && end) {
      hours = Math.max(0, (end.getTime() - start.getTime()) / 3600000);
    }
    return {
      hours: Number.isFinite(hours) ? hours : 0,
      startAt: start,
      weekKey: start ? weekKeyFromDate(start) : null,
    };
  });
}

/**
 * Cutover: forecast-capacity reads execution ledger (Available = Allocation − Actual − Remaining).
 * Keeps alias fields for older clients; no estimate-spread SoT.
 */
async function getUserForecastCapacity({
  organizationId,
  userId,
  weekKey = null,
  projectId = null,
} = {}) {
  const { getPersonWeekCapacity } = require('./executionCapacity.service');
  const exec = await getPersonWeekCapacity({
    organizationId,
    userId,
    weekStart: weekKey,
    projectId,
    skipAuth: true,
    deprecatedView: 'forecast',
  });
  const allocation = Number(exec.allocationHours) || 0;
  const used = (Number(exec.actualHours) || 0) + (Number(exec.remainingCommittedHours) || 0);
  const workloadPctVal =
    allocation > 0 ? Math.round((used / allocation) * 10000) / 100 : null;
  const actualPct =
    allocation > 0
      ? Math.round(((Number(exec.actualHours) || 0) / allocation) * 10000) / 100
      : null;

  return {
    ...exec,
    weekKey: exec.weekStart,
    metric: 'execution_capacity',
    forecastDemandHours: used,
    forecastWorkloadPct: workloadPctVal,
    actualWorkloadPct: actualPct,
    actualStatus: 'ok',
    commitmentPct: null,
    committedHours: exec.remainingCommittedHours,
    breakdown: {
      unallocatedBudgetHours: 0,
      taskPlannedHours: exec.remainingCommittedHours,
      plannedMeetingHours: 0,
      actualHours: exec.actualHours,
      remainingCommittedHours: exec.remainingCommittedHours,
      allocationHours: exec.allocationHours,
    },
    byWeek: {
      [exec.weekStart]: {
        forecastDemandHours: used,
        taskPlannedHours: exec.remainingCommittedHours,
        unallocatedBudgetHours: 0,
        plannedMeetingHours: 0,
      },
    },
    flagEnabled: isForecastCapacityV1Enabled(),
  };
}

/**
 * Map userId → forecastDemandHours by week (for snapshot / matching).
 */
async function buildForecastDemandByUserWeek({
  organizationId,
  userIds = [],
  fromMs,
  toMs,
} = {}) {
  const orgId = asOid(organizationId);
  const ids = [...new Set((userIds || []).map(String).filter((id) => mongoose.isValidObjectId(id)))];
  if (!orgId || !ids.length) return {};

  const calPack = await loadCalendarPack(orgId);
  const budgetsAll = await loadActiveBudgetsForUsers({ organizationId: orgId, userIds: ids });
  const out = {};

  for (const uid of ids) {
    const budgets = budgetsAll.filter((b) => String(b.userId) === String(uid));
    const [tasks, meetings] = await Promise.all([
      loadTaskPlannedForUser(uid, { fromMs, toMs }),
      loadPlannedMeetingsForUser(uid, { fromMs, toMs }),
    ]);
    const forecast = computeForecastDemandByWeek({
      budgets,
      tasks,
      meetings,
      calendar: calPack.calendar,
      holidays: calPack.holidays,
    });
    for (const [wk, row] of Object.entries(forecast.byWeek)) {
      out[`${uid}|${wk}`] = row.forecastDemandHours;
    }
  }
  return out;
}

/**
 * Remaining capacity % for matching pool (100 - forecastWorkloadPct), clamped.
 */
async function enrichPoolItemsWithForecast(poolItems = [], { organizationId, weekKey = null } = {}) {
  if (!isForecastCapacityV1Enabled()) return poolItems;
  const orgId = asOid(organizationId);
  if (!orgId) return poolItems;
  const focusWeek = weekKey || weekKeyFromDate(new Date());
  const enriched = [];
  for (const item of poolItems) {
    const uid = String(item.userId || item.id || '');
    if (!mongoose.isValidObjectId(uid)) {
      enriched.push(item);
      continue;
    }
    try {
      const row = await getUserForecastCapacity({
        organizationId: orgId,
        userId: uid,
        weekKey: focusWeek,
      });
      const forecastPct = Number(row.forecastWorkloadPct);
      const remaining =
        Number.isFinite(forecastPct) ? Math.max(0, Math.min(100, 100 - forecastPct)) : null;
      enriched.push({
        ...item,
        forecastWorkloadPct: row.forecastWorkloadPct,
        forecastDemandHours: row.forecastDemandHours,
        forecastBreakdown: row.breakdown,
        availablePct: remaining != null ? remaining : item.availablePct,
        capacityRemaining: remaining != null ? remaining / 100 : item.capacityRemaining,
        capacityStatus: row.capacityStatus,
        actualStatus: row.actualStatus,
      });
    } catch {
      enriched.push(item);
    }
  }
  return enriched;
}

/**
 * Hard-gate helper: would adding effortHours for user stay ≤100%?
 */
async function evaluateAssignmentFeasibility({
  organizationId,
  userId,
  effortHours,
  startDate,
  endDate,
} = {}) {
  const row = await getUserForecastCapacity({ organizationId, userId });
  const hours = Math.max(0, Number(effortHours) || 0);
  const deltaMap = spreadHoursAcrossWeeks({
    totalHours: hours,
    startDate: startDate || new Date(),
    endDate: endDate || startDate || new Date(),
  });
  const existingByWeek = {};
  for (const [wk, data] of Object.entries(row.byWeek || {})) {
    existingByWeek[wk] = data;
  }
  const avail = {};
  for (const wk of new Set([...Object.keys(existingByWeek), ...Object.keys(deltaMap)])) {
    const cap = availableCapacityHours({
      weekKey: wk,
      calendar: { hoursPerDay: 8, workingDayIndexes: [1, 2, 3, 4, 5] },
    });
    avail[wk] = cap.availableHours;
  }
  return projectForecastWithDelta({
    existingByWeek,
    deltaHoursByWeek: deltaMap,
    availableHoursByWeek: avail,
    overloadPct: 100,
  });
}

/** Best-effort recompute marker after assignments (ledger is derived — invalidate caches later). */
async function recomputeForecastForUsers({ organizationId, userIds = [] } = {}) {
  const orgId = asOid(organizationId);
  const ids = [...new Set((userIds || []).map(String).filter(Boolean))];
  if (!orgId || !ids.length) return { recomputed: 0 };
  const rows = [];
  for (const uid of ids) {
    try {
      const row = await getUserForecastCapacity({ organizationId: orgId, userId: uid });
      rows.push({
        userId: uid,
        weekKey: row.weekKey,
        forecastWorkloadPct: row.forecastWorkloadPct,
        forecastDemandHours: row.forecastDemandHours,
      });
    } catch {
      /* skip */
    }
  }
  return { recomputed: rows.length, rows };
}

module.exports = {
  getUserForecastCapacity,
  buildForecastDemandByUserWeek,
  enrichPoolItemsWithForecast,
  evaluateAssignmentFeasibility,
  recomputeForecastForUsers,
  loadCalendarPack,
  loadTaskPlannedForUser,
  loadPlannedMeetingsForUser,
};
