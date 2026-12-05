/**
 * Hub members forecastLoad — execution ledger SoT (cutover).
 * Available = Allocation − Actual − RemainingCommitted.
 */

const mongoose = require('../db');
const TaskWeekCommitment = require('../models/TaskWeekCommitment');
const { weekKeyFromDate } = require('../engines/allocation/capacity');
const {
  resolveAllocationHours,
  aggregateCommitments,
  availableFromMath,
} = require('./executionCapacity.service');
const { round2 } = require('./effortRelease/capacityMath');

function asOid(id) {
  const s = String(id || '').trim();
  return mongoose.isValidObjectId(s) ? s : '';
}

function memberUserId(row) {
  return String(row?.userId || row?.user?._id || row?.user?.id || row?.id || '').trim();
}

/**
 * @param {object} opts
 * @param {string} opts.projectId
 * @param {string} opts.organizationId
 * @param {Array} opts.members
 * @param {string} [opts.weekKey]
 */
async function enrichMembersWithForecastLoad({
  projectId,
  organizationId,
  members = [],
  weekKey = null,
} = {}) {
  const pid = asOid(projectId);
  const orgId = asOid(organizationId);
  const list = Array.isArray(members) ? members : [];
  if (!pid || !orgId || !list.length) {
    return list.map((m) => ({ ...m, forecastLoad: null }));
  }

  const focusWeek = String(weekKey || '').trim() || weekKeyFromDate(new Date());
  const { allocationHours, capacityStatus } = await resolveAllocationHours({
    organizationId: orgId,
    weekStart: focusWeek,
  });

  const userIds = [
    ...new Set(list.map(memberUserId).filter((id) => mongoose.isValidObjectId(id))),
  ];
  if (!userIds.length) {
    return list.map((m) => ({ ...m, forecastLoad: null }));
  }

  const rows = await TaskWeekCommitment.find({
    organizationId: orgId,
    userId: { $in: userIds },
    weekStart: focusWeek,
  }).lean();

  const byUser = new Map();
  for (const row of rows || []) {
    const uid = String(row.userId);
    const listRows = byUser.get(uid) || [];
    listRows.push(row);
    byUser.set(uid, listRows);
  }

  return list.map((row) => {
    const uid = memberUserId(row);
    if (!uid) return { ...row, forecastLoad: null };

    const all = byUser.get(uid) || [];
    const projectRows = all.filter((r) => String(r.projectId) === String(pid));
    const otherRows = all.filter((r) => String(r.projectId) !== String(pid));

    const projectAgg = aggregateCommitments(projectRows);
    const otherAgg = aggregateCommitments(otherRows);
    const personAgg = aggregateCommitments(all);

    const availableHours = availableFromMath({
      allocationHours,
      actualHours: personAgg.actualHours,
      remainingCommittedHours: personAgg.remainingCommittedHours,
    });
    const used = personAgg.actualHours + personAgg.remainingCommittedHours;
    const utilizationPct =
      allocationHours > 0 ? round2((used / allocationHours) * 100) : null;
    const overloadHours = round2(Math.max(0, -availableHours));

    let status = 'ok';
    if (availableHours < 0) status = 'overloaded';
    else if (availableHours < allocationHours * 0.15) status = 'tight';

    const forecastLoad = {
      weekKey: focusWeek,
      metric: 'execution_capacity',
      capacityMode: 'execution_ledger_v1',
      allocationHours,
      actualHours: personAgg.actualHours,
      remainingCommittedHours: personAgg.remainingCommittedHours,
      availableHours,
      utilizationPct,
      overloadHours,
      status,
      capacityStatus,
      breakdown: {
        workingHours: allocationHours,
        leaveHours: 0,
        meetingHours: 0,
        otherCommitmentHours: round2(
          otherAgg.actualHours + otherAgg.remainingCommittedHours
        ),
        projectWorkloadHours: round2(
          projectAgg.actualHours + projectAgg.remainingCommittedHours
        ),
        availableCapacityHours: availableHours,
        actualHours: personAgg.actualHours,
        remainingCommittedHours: personAgg.remainingCommittedHours,
      },
    };

    return { ...row, forecastLoad };
  });
}

module.exports = {
  enrichMembersWithForecastLoad,
};
