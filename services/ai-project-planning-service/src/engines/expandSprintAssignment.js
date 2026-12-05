/**
 * Expand LLM task→sprint assignments.
 * Goal text is copied from existing business goals. The model does not author it.
 */

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function roundHours(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function pbiChildIds(pbi) {
  return asArray(pbi?.tasks)
    .map((task) => String(task?.id || '').trim())
    .filter(Boolean);
}

function pbiEffortHours(pbi) {
  return roundHours(
    asArray(pbi?.tasks).reduce((sum, task) => {
      const hours = Number(task?.effortHours);
      return sum + (Number.isFinite(hours) && hours > 0 ? hours : 0);
    }, 0)
  );
}

function goalTextFromGoals(taskIds, workById, businessGoals) {
  const nameById = new Map(
    asArray(businessGoals).map((goal) => [String(goal.id), String(goal.name || '').trim()])
  );
  const names = [];
  const seen = new Set();
  for (const taskId of taskIds) {
    const item = workById.get(String(taskId));
    for (const bgId of asArray(item?.sourceBgIds)) {
      const name = nameById.get(String(bgId));
      if (!name || seen.has(name)) continue;
      seen.add(name);
      names.push(name);
    }
  }
  return names.join(' · ').slice(0, 200);
}

function summaryFromTasks(taskIds, workById) {
  const names = [];
  for (const taskId of taskIds) {
    const name = String(workById.get(String(taskId))?.name || '').trim();
    if (name) names.push(name);
  }
  return names.join(' · ').slice(0, 400);
}

function taskIdsForRow(row, pbiById) {
  const direct = asArray(row?.taskIds)
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  if (direct.length) return direct;
  const fromStories = [];
  for (const pbiId of asArray(row?.pbiIds)) {
    const pbi = pbiById.get(String(pbiId));
    if (!pbi?.assignable) continue;
    fromStories.push(...pbiChildIds(pbi));
  }
  return fromStories;
}

/**
 * @returns {{
 *   sprints: object[],
 *   unallocated: object[],
 *   inventIssues: object[],
 *   assignments: object,
 *   meta: object
 * }}
 */
function expandSprintAssignment({
  sprints = [],
  rawProposal = {},
  pbis = [],
  allowLists = {},
  workItems = [],
  businessGoals = [],
} = {}) {
  const pbiById = new Map(asArray(pbis).map((pbi) => [String(pbi.id), pbi]));
  const workById = new Map(asArray(workItems).map((item) => [String(item.id), item]));
  const allowSprint = new Set(asArray(allowLists.sprintIds).map(String));
  const allowSource = asArray(allowLists.taskIds).length
    ? allowLists.taskIds
    : workItems.map((item) => item.id);
  const allowTask = new Set(allowSource.map(String));
  const inventIssues = [];
  const claimedTask = new Map();
  const assignments = {};

  const sprintList = asArray(sprints).map((sprint) => ({
    ...sprint,
    id: String(sprint.id),
    taskIds: [],
    pbiIds: [],
    effortHours: 0,
    goal: undefined,
    summary: undefined,
    rationale: undefined,
    capacityHours:
      sprint.capacityHours != null && Number(sprint.capacityHours) > 0
        ? Number(sprint.capacityHours)
        : null,
    utilizationPct: null,
  }));
  const sprintById = new Map(sprintList.map((sprint) => [String(sprint.id), sprint]));

  for (const row of asArray(rawProposal?.sprints)) {
    const sprintId = String(row?.id || '').trim();
    if (!sprintId) continue;
    if (allowSprint.size && !allowSprint.has(sprintId)) {
      inventIssues.push({
        code: 'sprint_id_not_in_allow',
        sprintId,
        message: `Sprint id không nằm trong ALLOW: ${sprintId}`,
      });
      continue;
    }
    const sprint = sprintById.get(sprintId);
    if (!sprint) {
      inventIssues.push({
        code: 'sprint_id_not_in_allow',
        sprintId,
        message: `Sprint id không có trên schedule: ${sprintId}`,
      });
      continue;
    }

    const placed = [];
    for (const taskId of taskIdsForRow(row, pbiById)) {
      if (allowTask.size && !allowTask.has(taskId)) {
        inventIssues.push({
          code: 'task_not_in_allow',
          sprintId,
          taskId,
          message: `Task không nằm trong ALLOW: ${taskId}`,
        });
        continue;
      }
      if (claimedTask.has(taskId)) {
        inventIssues.push({
          code: 'duplicate_task',
          sprintId,
          taskId,
          message: `Task ${taskId} đã được xếp vào ${claimedTask.get(taskId)}`,
        });
        continue;
      }
      claimedTask.set(taskId, sprintId);
      placed.push(taskId);
      const item = workById.get(taskId);
      const hours = Number(item?.effortHours);
      if (Number.isFinite(hours) && hours > 0) {
        sprint.effortHours = roundHours(sprint.effortHours + hours);
      }
    }

    sprint.taskIds.push(...placed);
    const storyIds = [];
    const seenStories = new Set();
    for (const taskId of placed) {
      const storyId = String(workById.get(taskId)?.storyId || '').trim();
      if (!storyId || seenStories.has(storyId)) continue;
      seenStories.add(storyId);
      storyIds.push(storyId);
    }
    sprint.pbiIds = storyIds;
    sprint.goal = goalTextFromGoals(sprint.taskIds, workById, businessGoals) || undefined;
    sprint.summary = summaryFromTasks(sprint.taskIds, workById) || undefined;
    if (sprint.capacityHours != null && sprint.capacityHours > 0) {
      sprint.utilizationPct = Math.round((sprint.effortHours / sprint.capacityHours) * 10000) / 100;
    }
    assignments[sprintId] = { taskIds: [...sprint.taskIds], pbiIds: storyIds };
  }

  for (const sprint of sprintList) {
    if (!assignments[sprint.id]) {
      assignments[sprint.id] = { taskIds: [], pbiIds: [] };
    }
  }

  const unallocated = [];
  const deferredSeen = new Set();
  for (const row of asArray(rawProposal?.deferred)) {
    const taskId = String(row?.taskId || row?.pbiId || '').trim();
    if (!taskId || deferredSeen.has(taskId) || claimedTask.has(taskId)) continue;
    deferredSeen.add(taskId);
    unallocated.push({
      taskId,
      pbiId: workById.get(taskId)?.storyId || null,
      reasonCode: String(row?.reasonCode || 'not_ready'),
      reason: String(row?.reason || '').trim() || 'Task chưa được xếp vào sprint.',
    });
  }
  for (const item of asArray(workItems)) {
    const id = String(item.id);
    if (claimedTask.has(id) || deferredSeen.has(id)) continue;
    unallocated.push({
      taskId: id,
      pbiId: item.storyId || null,
      reasonCode: 'not_ready',
      reason: 'Task chưa được chọn vào sprint nào trong đề xuất.',
    });
  }

  const wroteGoal = sprintList.some((sprint) => String(sprint.goal || '').trim());
  return {
    sprints: sprintList,
    unallocated,
    inventIssues,
    assignments,
    deferred: asArray(rawProposal?.deferred),
    meta: {
      allocationSource: 'llm',
      goalSource: wroteGoal ? 'business_goal' : 'none',
      expandedTaskCount: claimedTask.size,
      unallocatedCount: unallocated.length,
    },
  };
}

module.exports = {
  expandSprintAssignment,
  pbiChildIds,
  pbiEffortHours,
  goalTextFromGoals,
  summaryFromTasks,
};
