/**
 * Org-wide utilization — Planned = Allocation_w (calendar gross per week in range);
 * Actual = Worklog (same as ledger Actual).
 */
const mongoose = require('../db');
const ProjectMember = require('../models/ProjectMember');
const Worklog = require('../models/Worklog');
const {
  assertTimeTrackingEnabled,
  DEFAULT_HOURS_PER_DAY,
} = require('../utils/task/timeTracking');
const { toDayMs } = require('../utils/staffing/allocationOverlap');
const { utilizationPct, DAY_MS } = require('../utils/staffing/utilizationMath');
const { assertCanViewOrgCapacity } = require('./resourceCapacity.service');
const { weekKeyFromDate, grossHoursForWeek } = require('../engines/allocation/capacity');
const { round2 } = require('./effortRelease/capacityMath');

function listWeekStartsInclusive(fromMs, toMs) {
  const keys = [];
  let cur = weekKeyFromDate(new Date(fromMs));
  const endKey = weekKeyFromDate(new Date(toMs));
  if (!cur || !endKey) return keys;
  let guard = 0;
  while (cur <= endKey && guard < 60) {
    keys.push(cur);
    const start = new Date(`${cur}T00:00:00.000Z`);
    cur = weekKeyFromDate(new Date(start.getTime() + 8 * DAY_MS));
    guard += 1;
  }
  return keys;
}

async function getUtilizationReport({
  organizationId,
  from,
  to,
  userId,
  projectId,
  actorUserId,
  hoursPerDay = DEFAULT_HOURS_PER_DAY,
} = {}) {
  assertTimeTrackingEnabled();
  const orgId = String(organizationId || '').trim();
  if (!mongoose.isValidObjectId(orgId)) {
    const err = new Error('organizationId không hợp lệ');
    err.statusCode = 400;
    throw err;
  }

  await assertCanViewOrgCapacity(actorUserId, orgId);

  const { fetchOrgWorkingCalendar } = require('./governance.service');
  const { workingCalendar, holidays } = await fetchOrgWorkingCalendar(orgId).catch(() => ({
    workingCalendar: null,
    holidays: [],
  }));
  const calendar = workingCalendar || {
    hoursPerDay: Number(hoursPerDay) || DEFAULT_HOURS_PER_DAY,
    workingDayIndexes: [1, 2, 3, 4, 5],
  };
  const effectiveHoursPerDay =
    Number(calendar?.hoursPerDay) > 0
      ? Number(calendar.hoursPerDay)
      : Number(hoursPerDay) || DEFAULT_HOURS_PER_DAY;

  const fromMs = toDayMs(from);
  const toMs = toDayMs(to);
  if (fromMs == null || toMs == null || toMs < fromMs) {
    const err = new Error('from/to (YYYY-MM-DD) không hợp lệ');
    err.statusCode = 400;
    throw err;
  }

  const filterUserId = userId && mongoose.isValidObjectId(String(userId)) ? String(userId) : '';
  const filterProjectId =
    projectId && mongoose.isValidObjectId(String(projectId)) ? String(projectId) : '';

  const memberQuery = {
    organizationId: orgId,
    status: 'active',
  };
  if (filterUserId) memberQuery.userId = filterUserId;
  if (filterProjectId) memberQuery.projectId = filterProjectId;

  const members = await ProjectMember.find(memberQuery).select('userId projectId').lean();

  const byUser = new Map();
  for (const row of members) {
    const uid = String(row.userId || '');
    if (!uid) continue;
    const list = byUser.get(uid) || [];
    list.push(row);
    byUser.set(uid, list);
  }

  const userIds = filterUserId ? [filterUserId] : [...byUser.keys()];

  const weekKeys = listWeekStartsInclusive(fromMs, toMs);
  let allocationPerPerson = 0;
  for (const wk of weekKeys) {
    const gross = grossHoursForWeek({
      weekKey: wk,
      calendar,
      holidays: holidays || [],
      requireCalendar: false,
    });
    allocationPerPerson +=
      gross.grossHours != null && Number.isFinite(gross.grossHours) ? Number(gross.grossHours) : 40;
  }
  allocationPerPerson = round2(allocationPerPerson);

  const worklogQuery = {
    organizationId: orgId,
    userId: { $in: userIds },
    workDate: {
      $gte: new Date(fromMs),
      $lte: new Date(toMs + DAY_MS - 1),
    },
  };
  if (filterProjectId) worklogQuery.projectId = filterProjectId;

  const logs = userIds.length
    ? await Worklog.find(worklogQuery).select('userId hours').lean()
    : [];

  const actualByUser = new Map();
  for (const row of logs) {
    const uid = String(row.userId);
    actualByUser.set(uid, (actualByUser.get(uid) || 0) + (Number(row.hours) || 0));
  }

  const items = [];
  for (const uid of userIds) {
    const rows = byUser.get(uid) || [];
    const plannedAvailableHours = allocationPerPerson;
    const actualHours = round2(actualByUser.get(uid) || 0);
    const util = utilizationPct(actualHours, plannedAvailableHours);
    items.push({
      userId: uid,
      plannedAvailableHours,
      actualHours,
      utilizationPct: util,
      projectCount: rows.length,
      metric: 'execution_capacity',
    });
  }

  items.sort((a, b) => (b.utilizationPct ?? -1) - (a.utilizationPct ?? -1));

  return {
    organizationId: orgId,
    from: new Date(fromMs).toISOString().slice(0, 10),
    to: new Date(toMs).toISOString().slice(0, 10),
    hoursPerDay: effectiveHoursPerDay,
    calendarApplied: Boolean(workingCalendar),
    approx: false,
    metric: 'execution_capacity',
    items,
    totals: {
      plannedAvailableHours: round2(
        items.reduce((s, r) => s + r.plannedAvailableHours, 0)
      ),
      actualHours: round2(items.reduce((s, r) => s + r.actualHours, 0)),
      people: items.length,
    },
  };
}

module.exports = {
  getUtilizationReport,
  utilizationPct,
  DEFAULT_HOURS_PER_DAY,
  listWeekStartsInclusive,
};
