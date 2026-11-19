/**
 * Execution capacity read SoT — Available = Allocation − Actual − RemainingCommitted.
 * Does not write ProjectMember.allocations.
 */
const mongoose = require('../db');
const TaskWeekCommitment = require('../models/TaskWeekCommitment');
const EffortLedgerEntry = require('../models/EffortLedgerEntry');
const {
  availableCapacityHours: availableFromMath,
  summarizePersonWeek,
  round2,
  emptyCommitment,
} = require('./effortRelease/capacityMath');
const {
  weekKeyFromDate,
  availableCapacityHours: calendarAvailableHours,
  grossHoursForWeek,
} = require('../engines/allocation/capacity');
function resourceCapacity() {
  return require('./resourceCapacity.service');
}

function asOid(id) {
  const s = String(id || '').trim();
  return mongoose.isValidObjectId(s) ? s : '';
}

function resolveWeekStart(weekStart) {
  const raw = String(weekStart || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return weekKeyFromDate(new Date(`${raw}T12:00:00.000Z`)) || raw;
  }
  return weekKeyFromDate(new Date()) || new Date().toISOString().slice(0, 10);
}

/**
 * Person-week allocation ceiling from working calendar (not × project count).
 */
async function resolveAllocationHours({ organizationId, weekStart }) {
  let calendar = { hoursPerDay: 8, workingDayIndexes: [1, 2, 3, 4, 5] };
  let holidays = [];
  let hasCalendar = false;
  try {
    const { fetchOrgWorkingCalendar } = require('./governance.service');
    const pack = await fetchOrgWorkingCalendar(organizationId);
    if (pack?.workingCalendar) {
      calendar = pack.workingCalendar;
      holidays = pack.holidays || [];
      hasCalendar = true;
    }
  } catch {
    /* fallback 40h */
  }
  const cap = calendarAvailableHours({
    weekKey: weekStart,
    calendar,
    holidays,
    requireCalendar: false,
  });
  const gross = grossHoursForWeek({
    weekKey: weekStart,
    calendar,
    holidays,
    requireCalendar: false,
  });
  const allocationHours =
    cap.availableHours != null && Number.isFinite(cap.availableHours)
      ? round2(cap.availableHours)
      : gross.grossHours != null
        ? round2(gross.grossHours)
        : 40;
  return {
    allocationHours,
    capacityStatus: cap.capacityStatus || gross.capacityStatus || 'ok',
    hasCalendar,
  };
}

function aggregateCommitments(rows, { projectId = null } = {}) {
  const list = (rows || [])
    .map((r) => emptyCommitment(r))
    .filter((r) => (projectId ? String(r.projectId) === String(projectId) : true));
  const actualHours = round2(list.reduce((s, r) => s + (Number(r.actualHours) || 0), 0));
  const remainingCommittedHours = round2(
    list.reduce((s, r) => s + (Number(r.remainingHours) || 0), 0)
  );
  const releasedHours = round2(list.reduce((s, r) => s + (Number(r.releasedHours) || 0), 0));
  const overrunHours = round2(list.reduce((s, r) => s + (Number(r.overrunHours) || 0), 0));
  return {
    commitments: list.map((r) => ({
      taskId: r.taskId,
      projectId: r.projectId,
      userId: r.userId,
      weekStart: r.weekStart,
      plannedHours: r.plannedHours,
      actualHours: r.actualHours,
      remainingHours: r.remainingHours,
      releasedHours: r.releasedHours,
      overrunHours: r.overrunHours,
    })),
    actualHours,
    remainingCommittedHours,
    releasedHours,
    overrunHours,
  };
}

/**
 * Pure build of person-week payload (unit-testable).
 */
function buildPersonWeekPayload({
  userId,
  organizationId,
  weekStart,
  allocationHours,
  capacityStatus = 'ok',
  commitmentRows = [],
  projectId = null,
  ledgerRecent = [],
  deprecatedView = null,
}) {
  const agg = aggregateCommitments(commitmentRows, { projectId });
  const summary = summarizePersonWeek(agg.commitments, {
    userId,
    weekStart,
    allocationHours,
  });
  const payload = {
    metric: 'execution_capacity',
    weekStart: String(weekStart),
    userId: String(userId),
    organizationId: organizationId ? String(organizationId) : null,
    projectId: projectId ? String(projectId) : null,
    allocationHours: summary.allocationHours,
    actualHours: summary.actualHours,
    remainingCommittedHours: summary.remainingCommittedHours,
    availableHours: summary.availableHours,
    capacityStatus,
    commitments: agg.commitments,
    ledgerRecent: (ledgerRecent || []).map((e) => ({
      idempotencyKey: e.idempotencyKey,
      reason: e.reason,
      createdAt: e.createdAt,
      taskId: e.taskId ? String(e.taskId) : null,
    })),
  };
  if (deprecatedView) payload.deprecatedView = deprecatedView;
  return payload;
}

async function loadCommitmentRows({ organizationId, userId, weekStart, projectId = null }) {
  const filter = {
    organizationId: asOid(organizationId),
    userId: asOid(userId),
    weekStart: String(weekStart),
  };
  if (!filter.organizationId || !filter.userId) return [];
  if (projectId && asOid(projectId)) filter.projectId = asOid(projectId);
  const rows = await TaskWeekCommitment.find(filter).lean();
  return rows || [];
}

async function loadLedgerRecent({ organizationId, userId, weekStart, limit = 10 }) {
  const org = asOid(organizationId);
  if (!org) return [];
  const commitments = await TaskWeekCommitment.find({
    organizationId: org,
    userId: asOid(userId),
    weekStart: String(weekStart),
  })
    .select('taskId')
    .lean();
  const taskIds = [...new Set((commitments || []).map((c) => String(c.taskId)).filter(Boolean))];
  if (!taskIds.length) return [];
  return EffortLedgerEntry.find({
    organizationId: org,
    taskId: { $in: taskIds },
  })
    .sort({ createdAt: -1 })
    .limit(limit)
    .select('idempotencyKey reason createdAt taskId')
    .lean();
}

/**
 * GET capacity?view=execution
 */
async function getPersonWeekCapacity({
  organizationId,
  userId,
  weekStart: weekStartRaw,
  projectId = null,
  actorUserId,
  deprecatedView = null,
  skipAuth = false,
} = {}) {
  const orgId = asOid(organizationId);
  const uid = asOid(userId);
  if (!orgId || !uid) {
    const err = new Error('organizationId và userId là bắt buộc');
    err.statusCode = 400;
    throw err;
  }
  if (!skipAuth && actorUserId) {
    await resourceCapacity().assertCanViewOrgCapacity(actorUserId, orgId);
  }

  const weekStart = resolveWeekStart(weekStartRaw);
  const { allocationHours, capacityStatus } = await resolveAllocationHours({
    organizationId: orgId,
    weekStart,
  });
  const commitmentRows = await loadCommitmentRows({
    organizationId: orgId,
    userId: uid,
    weekStart,
    projectId,
  });
  const ledgerRecent = await loadLedgerRecent({
    organizationId: orgId,
    userId: uid,
    weekStart,
  });

  return buildPersonWeekPayload({
    userId: uid,
    organizationId: orgId,
    weekStart,
    allocationHours,
    capacityStatus,
    commitmentRows,
    projectId,
    ledgerRecent,
    deprecatedView,
  });
}

/**
 * Department capacity — hours from ledger (not FTE %).
 */
async function getDepartmentWeekCapacity({
  organizationId,
  departmentIds,
  weekStart: weekStartRaw,
  actorUserId,
} = {}) {
  const orgId = asOid(organizationId);
  if (!orgId) {
    const err = new Error('organizationId không hợp lệ');
    err.statusCode = 400;
    throw err;
  }
  await resourceCapacity().assertCanViewOrgCapacity(actorUserId, orgId);

  const weekStart = resolveWeekStart(weekStartRaw);
  const { allocationHours, capacityStatus } = await resolveAllocationHours({
    organizationId: orgId,
    weekStart,
  });

  const filterDeptIds = (Array.isArray(departmentIds) ? departmentIds : [])
    .map(asOid)
    .filter(Boolean);

  const { fetchDepartmentRoster } = require('../clients/orgStructure.client');
  const departments = await fetchDepartmentRoster(orgId, {
    departmentIds: filterDeptIds,
    actorUserId,
  });

  const allUserIds = [
    ...new Set(departments.flatMap((d) => (d.memberIds || []).map(String)).filter(Boolean)),
  ];

  const commitmentDocs = allUserIds.length
    ? await TaskWeekCommitment.find({
        organizationId: orgId,
        userId: { $in: allUserIds.filter((id) => mongoose.isValidObjectId(id)) },
        weekStart,
      }).lean()
    : [];

  const byUser = new Map();
  for (const row of commitmentDocs || []) {
    const uid = String(row.userId);
    const list = byUser.get(uid) || [];
    list.push(row);
    byUser.set(uid, list);
  }

  const items = departments.map((dep) => {
    const memberIds = (dep.memberIds || []).map(String);
    let actualHours = 0;
    let remainingCommittedHours = 0;
    let availableHours = 0;
    let overloadedPeople = 0;
    for (const uid of memberIds) {
      const agg = aggregateCommitments(byUser.get(uid) || []);
      const avail = availableFromMath({
        allocationHours,
        actualHours: agg.actualHours,
        remainingCommittedHours: agg.remainingCommittedHours,
      });
      actualHours += agg.actualHours;
      remainingCommittedHours += agg.remainingCommittedHours;
      availableHours += avail;
      if (avail < 0) overloadedPeople += 1;
    }
    const headcount = memberIds.length;
    const allocationTotal = round2(allocationHours * headcount);
    return {
      departmentId: dep.departmentId,
      name: dep.name,
      headcount,
      allocationHours: allocationTotal,
      actualHours: round2(actualHours),
      remainingCommittedHours: round2(remainingCommittedHours),
      availableHours: round2(availableHours),
      overloadedPeople,
      capacityStatus,
    };
  });

  items.sort((a, b) => String(a.name).localeCompare(String(b.name), 'vi'));

  return {
    organizationId: orgId,
    weekStart,
    metric: 'execution_capacity',
    capacityStatus,
    items,
    totals: {
      headcount: items.reduce((s, r) => s + r.headcount, 0),
      allocationHours: round2(items.reduce((s, r) => s + r.allocationHours, 0)),
      actualHours: round2(items.reduce((s, r) => s + r.actualHours, 0)),
      remainingCommittedHours: round2(
        items.reduce((s, r) => s + r.remainingCommittedHours, 0)
      ),
      availableHours: round2(items.reduce((s, r) => s + r.availableHours, 0)),
      overloadedPeople: items.reduce((s, r) => s + r.overloadedPeople, 0),
    },
  };
}

/**
 * List person-week rows for org (Resource Allocation UI).
 */
async function listOrgPersonWeekCapacities({
  organizationId,
  weekStart: weekStartRaw,
  actorUserId,
  userIds = null,
  limit = 100,
} = {}) {
  const orgId = asOid(organizationId);
  if (!orgId) {
    const err = new Error('organizationId không hợp lệ');
    err.statusCode = 400;
    throw err;
  }
  await resourceCapacity().assertCanViewOrgCapacity(actorUserId, orgId);

  const weekStart = resolveWeekStart(weekStartRaw);
  const { allocationHours, capacityStatus } = await resolveAllocationHours({
    organizationId: orgId,
    weekStart,
  });

  let ids = Array.isArray(userIds) ? userIds.map(String).filter(Boolean) : null;
  if (!ids || !ids.length) {
    const ProjectMember = require('../models/ProjectMember');
    const members = await ProjectMember.find({ organizationId: orgId, status: 'active' })
      .select('userId')
      .lean();
    ids = [...new Set((members || []).map((m) => String(m.userId)).filter(Boolean))];
  }
  ids = ids.slice(0, Math.max(1, Math.min(500, Number(limit) || 100)));

  const commitmentDocs = ids.length
    ? await TaskWeekCommitment.find({
        organizationId: orgId,
        userId: { $in: ids.filter((id) => mongoose.isValidObjectId(id)) },
        weekStart,
      }).lean()
    : [];

  const byUser = new Map();
  for (const row of commitmentDocs || []) {
    const uid = String(row.userId);
    const list = byUser.get(uid) || [];
    list.push(row);
    byUser.set(uid, list);
  }

  const profiles = await resourceCapacity().enrichProfiles(ids);
  const items = ids.map((uid) => {
    const payload = buildPersonWeekPayload({
      userId: uid,
      organizationId: orgId,
      weekStart,
      allocationHours,
      capacityStatus,
      commitmentRows: byUser.get(uid) || [],
    });
    const profile = profiles.get(uid) || {};
    return {
      ...payload,
      displayName: profile.displayName || uid.slice(-6),
      jobTitle: profile.jobTitle || '',
    };
  });

  items.sort((a, b) => String(a.displayName).localeCompare(String(b.displayName), 'vi'));

  return {
    organizationId: orgId,
    weekStart,
    metric: 'execution_capacity',
    allocationHoursPerPerson: allocationHours,
    capacityStatus,
    items,
  };
}

module.exports = {
  resolveWeekStart,
  resolveAllocationHours,
  aggregateCommitments,
  buildPersonWeekPayload,
  getPersonWeekCapacity,
  getDepartmentWeekCapacity,
  listOrgPersonWeekCapacities,
  availableFromMath,
};
