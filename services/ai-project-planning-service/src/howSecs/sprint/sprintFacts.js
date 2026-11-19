/**
 * Sprint facts — read stored planning fields and group ids.
 * Does not sum hours, walk the calendar, or run CPM.
 */

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function idOf(row) {
  return String(row?.id || row?.taskId || '').trim();
}

function dateKey(value) {
  const match = String(value || '').trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function isStory(task) {
  return String(task?.level || '').toLowerCase() === 'story';
}

function isLeaf(task) {
  const level = String(task?.level || 'task').toLowerCase();
  return level === 'task' || level === 'subtask';
}

function isQaTask(task) {
  if (String(task?.effortPhase || '').toLowerCase() === 'qa') return true;
  const role = String(task?.suggestedRoleKey || '').toLowerCase();
  return role === 'qa_engineer' || role.includes('qa');
}

function cpmByWorkId(theoreticalCpm) {
  const map = new Map();
  if (!theoreticalCpm || typeof theoreticalCpm !== 'object') return map;
  for (const node of asArray(theoreticalCpm.nodes)) {
    const id = String(node?.workId || node?.id || '').trim();
    if (id) map.set(id, node);
  }
  for (const row of asArray(theoreticalCpm.tasks)) {
    const id = String(row?.id || row?.workId || '').trim();
    if (id && !map.has(id)) map.set(id, row);
  }
  return map;
}

function indexByParent(tasks) {
  const byParent = new Map();
  for (const task of tasks) {
    const parentId = task?.parentId == null || task.parentId === '' ? '' : String(task.parentId);
    if (!byParent.has(parentId)) byParent.set(parentId, []);
    byParent.get(parentId).push(task);
  }
  return byParent;
}

function leavesUnder(storyId, byParent) {
  const leaves = [];
  const stack = [String(storyId)];
  const seen = new Set();
  while (stack.length) {
    const parentId = stack.pop();
    for (const child of byParent.get(parentId) || []) {
      const childId = idOf(child);
      if (!childId || seen.has(childId)) continue;
      seen.add(childId);
      if (isLeaf(child)) leaves.push(child);
      else stack.push(childId);
    }
  }
  return leaves;
}

function businessGoalsOf(pack) {
  return asArray(pack?.businessGoals)
    .map((goal, index) => {
      const id = String(goal?.id || goal?.externalId || goal?.bgId || '').trim();
      const name = String(goal?.name || goal?.title || '').trim();
      if (!name) return null;
      return { id: id || `BG-${index + 1}`, name };
    })
    .filter(Boolean);
}

function collectWorkItems(tasks, storyById) {
  const items = [];
  for (const task of tasks) {
    if (!isLeaf(task)) continue;
    const id = idOf(task);
    if (!id) continue;
    const parentId = String(task.parentId || task.parentStoryId || '').trim();
    const story = parentId ? storyById.get(parentId) : null;
    const fromTask = asArray(task.sourceBgIds).map(String).filter(Boolean);
    const fromStory = asArray(story?.sourceBgIds).map(String).filter(Boolean);
    const hours = task?.effortHours;
    items.push({
      id,
      name: String(task.name || task.title || id).trim(),
      storyId: story ? idOf(story) : parentId || null,
      sourceFrIds: asArray(task.sourceFrIds).map(String).filter(Boolean),
      sourceBgIds: fromTask.length ? fromTask : fromStory,
      effortHours:
        hours == null || hours === '' || !Number.isFinite(Number(hours)) ? null : Number(hours),
    });
  }
  return items;
}

function storiesOf(container) {
  const backlog = asArray(container?.planning?.backlog?.stories);
  if (backlog.length) return backlog.filter((row) => row && idOf(row));
  return asArray(container?.planning?.tasks).filter((task) => isStory(task) && idOf(task));
}

function frPriority(pack, sourceFrIds) {
  const wanted = new Set(asArray(sourceFrIds).map((id) => String(id)));
  if (!wanted.size) return null;
  const frs = asArray(pack?.functionalRequirements || pack?.frs || pack?.srs?.functionalRequirements);
  for (const fr of frs) {
    const id = String(fr?.id || fr?.externalId || fr?.frId || '').trim();
    if (wanted.has(id) && fr?.priority) return String(fr.priority);
  }
  return null;
}

function readEdges(container) {
  const analysis = container?.analyses?.dependency || {};
  const deps = asArray(analysis.dependencies);
  if (deps.length) {
    return deps
      .map((row) => ({
        predecessorTaskId: String(row?.predecessorTaskId || '').trim(),
        successorTaskId: String(row?.successorTaskId || '').trim(),
        depType: String(row?.depType || row?.type || 'FS').toUpperCase(),
        lagHours: row?.lagHours ?? row?.lag ?? null,
      }))
      .filter((row) => row.predecessorTaskId && row.successorTaskId);
  }
  return asArray(analysis.edges)
    .map((edge) => ({
      predecessorTaskId: String(edge?.to || edge?.predecessorTaskId || '').trim(),
      successorTaskId: String(edge?.from || edge?.successorTaskId || '').trim(),
      depType: String(edge?.depType || edge?.type || 'FS').toUpperCase(),
      lagHours: edge?.lagHours ?? edge?.lag ?? null,
    }))
    .filter((row) => row.predecessorTaskId && row.successorTaskId);
}

/**
 * Distinguish analyzed-empty vs never analyzed — edges:[] alone is not enough.
 * Schedulable edges optional: PARTIAL / FAILED / SKIPPED with executionTerminal
 * still counts as analyzed so Sprint is not hard-blocked.
 * @returns {'has_edges'|'analyzed_empty'|'not_analyzed'}
 */
function resolveDependencyEvidence(container) {
  const analysis = container?.analyses?.dependency || {};
  const edges = readEdges(container);
  if (edges.length) return 'has_edges';

  const statusToken = String(
    analysis.analysisStatus || analysis.meta?.analysisStatus || analysis.meta?.conclusion || ''
  ).toUpperCase();
  if (/COMPLETE_NO_EDGES|NO_SUPPORTED|DEPENDENCIES_FOUND|ANALYZED_EMPTY/.test(statusToken)) {
    return 'analyzed_empty';
  }
  // Terminal analysis without schedulable edges (proposal-only INTEGRATION, LLM skip, …).
  if (
    /PARTIAL|FAILED|INVALID|INCOMPLETE|SEMANTIC_INCOMPLETE|SKIPPED/.test(statusToken) ||
    analysis.executionTerminal === true ||
    analysis.meta?.executionTerminal === true
  ) {
    return 'analyzed_empty';
  }
  const proposalCount = Array.isArray(analysis.proposalEdges)
    ? analysis.proposalEdges.length
    : 0;
  if (proposalCount > 0) return 'analyzed_empty';

  const meta = analysis.meta || {};
  if (meta.analysisComplete === true || meta.coverageVerified === true) {
    return 'analyzed_empty';
  }
  try {
    const { assessDependencyResult } = require('../dependencies/dependencyValidation');
    const assessed = assessDependencyResult(analysis);
    const conclusion = String(assessed?.assessment?.conclusion || assessed?.analysisStatus || '');
    if (
      assessed?.analysisComplete === true ||
      assessed?.executionTerminal === true ||
      /COMPLETE_NO_EDGES|NO_SUPPORTED|ANALYZED|PARTIAL|FAILED|SKIPPED/i.test(conclusion)
    ) {
      return 'analyzed_empty';
    }
    if (assessed?.status === 'ok' && assessed?.analysisComplete !== false) {
      return 'analyzed_empty';
    }
  } catch {
    /* optional */
  }
  return 'not_analyzed';
}

/**
 * Capacity evidence for Sprint HOW.
 * - present: team/role supply or sprint capacityHours known
 * - unverified: schedule ran but no confirmed team capacity (soft — do not block prepare)
 * - missing: no capacity signal at all (also soft for prepare; validate → insufficient_data)
 */
function resolveCapacityEvidence(capacityPlan, sprints, planMeta = {}) {
  const hasSprintCap = asArray(sprints).some(
    (s) => s.capacityHours != null && Number(s.capacityHours) > 0
  );
  const metaCap =
    planMeta?.teamCapacityHoursPerSprint != null &&
    Number(planMeta.teamCapacityHoursPerSprint) > 0;
  if (capacityPlan && typeof capacityPlan === 'object') {
    const hasTeam =
      capacityPlan.totalSupplyHours != null && Number(capacityPlan.totalSupplyHours) > 0;
    const hasRole = asArray(capacityPlan.byRole).some(
      (row) => Number(row?.supplyHours) > 0
    );
    if (hasTeam || hasRole || hasSprintCap || metaCap) return 'present';
    // Empty / soft capacityPlan object after Schedule engine — not a hard gate.
    return 'unverified';
  }
  if (hasSprintCap || metaCap) return 'present';
  if (planMeta?.capacityUnverified) return 'unverified';
  return 'missing';
}

function feasibilityFromStoredDates(sprint, taskIds, taskById, cpmPresent) {
  if (!cpmPresent) return 'unverified';
  const end = dateKey(sprint?.endDate);
  if (!end) return 'unverified';
  const dueDates = [];
  for (const taskId of taskIds) {
    const due = dateKey(taskById.get(taskId)?.dueDate);
    if (due) dueDates.push(due);
  }
  if (!dueDates.length) return 'unverified';
  const latest = dueDates.sort().at(-1);
  if (latest > end) return 'time_infeasible';
  if (latest === end) return 'time_tight';
  return 'time_slack';
}

function confirmationFor(feasibility, { hardGate, capacityConflictCount, dodGap }) {
  if (feasibility === 'time_infeasible') return 'not_feasible';
  if (
    feasibility === 'time_tight' ||
    feasibility === 'unverified' ||
    hardGate ||
    capacityConflictCount > 0 ||
    dodGap
  ) {
    return 'at_risk';
  }
  return 'pending_confirmation';
}

function buildSprintFacts({ container = {}, pack = {} } = {}) {
  const tasks = asArray(container?.planning?.tasks);
  const taskById = new Map(tasks.map((task) => [idOf(task), task]).filter(([id]) => id));
  const byParent = indexByParent(tasks);
  const cpm = container?.planning?.theoreticalCpm;
  const cpmPresent = Boolean(cpm && typeof cpm === 'object');
  const cpmNodes = cpmByWorkId(cpmPresent ? cpm : null);
  const schedulePlan = container?.planning?.schedulePlan || {};
  const sprints = asArray(schedulePlan.sprints).filter((sprint) => idOf(sprint));
  const capacityPlan =
    container?.resource?.capacityPlan && typeof container.resource.capacityPlan === 'object'
      ? container.resource.capacityPlan
      : null;
  const capacityConflicts = asArray(container?.resource?.capacityConflicts);
  const sprintOfTask = new Map();
  sprints.forEach((sprint, index) => {
    for (const taskId of asArray(sprint.taskIds).map(String)) {
      if (!sprintOfTask.has(taskId)) sprintOfTask.set(taskId, { sprintId: idOf(sprint), index });
    }
  });

  const placed = new Set(sprintOfTask.keys());
  const qaOutsideSprint = tasks
    .filter((task) => isLeaf(task) && isQaTask(task) && idOf(task) && !placed.has(idOf(task)))
    .map((task) => idOf(task));

  const pbis = storiesOf(container).map((story) => {
    const storyId = idOf(story);
    const leaves = leavesUnder(storyId, byParent);
    const tasksBrief = leaves.map((task) => {
      const taskId = idOf(task);
      const node = cpmNodes.get(taskId) || {};
      const hours = task?.effortHours;
      return {
        id: taskId,
        effortHours: hours == null || hours === '' || !Number.isFinite(Number(hours)) ? null : Number(hours),
        startDate: dateKey(task?.startDate),
        dueDate: dateKey(task?.dueDate),
        es: node.es ?? null,
        ef: node.ef ?? null,
        durationHours: node.durationHours ?? null,
        isCritical: Boolean(node.isCritical || node.critical),
        sprintId: sprintOfTask.get(taskId)?.sprintId || null,
      };
    });
    const engineSprintIndexes = [
      ...new Set(
        tasksBrief
          .map((row) => sprintOfTask.get(row.id)?.index)
          .filter((index) => index != null)
      ),
    ];
    return {
      id: storyId,
      title: String(story.name || story.title || storyId),
      priority: story.priority ? String(story.priority) : frPriority(pack, story.sourceFrIds),
      assignable: tasksBrief.length > 0,
      blockedReason: !tasksBrief.length ? 'not_ready' : null,
      tasks: tasksBrief,
      engineSprintIndexes,
    };
  });

  const hardGate = Boolean(capacityPlan?.hardGate);
  const sprintFacts = sprints.map((sprint) => {
    const taskIds = asArray(sprint.taskIds).map(String).filter(Boolean);
    const feasibility = feasibilityFromStoredDates(sprint, taskIds, taskById, cpmPresent);
    const capacityHours =
      sprint.capacityHours == null && schedulePlan?.meta?.teamCapacityHoursPerSprint == null
        ? null
        : Number(sprint.capacityHours ?? schedulePlan.meta.teamCapacityHoursPerSprint);
    return {
      id: idOf(sprint),
      name: sprint.name || idOf(sprint),
      startDate: dateKey(sprint.startDate),
      endDate: dateKey(sprint.endDate),
      sprintLengthDays: schedulePlan?.meta?.sprintLengthDays ?? null,
      taskIds,
      pbiIds: asArray(sprint.pbiIds).map(String).filter(Boolean),
      effortHours: sprint.effortHours == null ? null : sprint.effortHours,
      capacityHours: Number.isFinite(capacityHours) ? capacityHours : null,
      utilizationPct: sprint.utilizationPct == null ? null : sprint.utilizationPct,
      goal: sprint.goal ? String(sprint.goal) : null,
      feasibility,
      confirmation: confirmationFor(feasibility, {
        hardGate,
        capacityConflictCount: capacityConflicts.length,
        dodGap: qaOutsideSprint.length > 0,
      }),
    };
  });

  const storyById = new Map();
  for (const story of storiesOf(container)) {
    const sid = idOf(story);
    if (sid) storyById.set(sid, story);
  }
  for (const task of tasks) {
    if (!isStory(task)) continue;
    const sid = idOf(task);
    if (sid && !storyById.has(sid)) storyById.set(sid, task);
  }
  const workItems = collectWorkItems(tasks, storyById);
  const businessGoals = businessGoalsOf(pack);
  const releases = asArray(schedulePlan.releases)
    .map((release) => ({
      id: idOf(release),
      name: release.name || idOf(release),
      sprintIds: asArray(release.sprintIds).map(String).filter(Boolean),
    }))
    .filter((release) => release.id);

  const missingSlots = [];
  if (!sprintFacts.some((sprint) => sprint.startDate && sprint.endDate)) {
    missingSlots.push('upstream.scheduleWindows');
  }
  if (!workItems.length) missingSlots.push('upstream.tasks');

  // Capacity is soft for prepare: LLM still proposes; validate may return insufficient_data.
  const capacityEvidence = resolveCapacityEvidence(
    capacityPlan,
    sprintFacts,
    schedulePlan?.meta || {}
  );

  const dependencyEvidence = resolveDependencyEvidence(container);
  const edges = readEdges(container);

  const openQuestions = [];
  if (!cpmPresent) {
    openQuestions.push({
      code: 'unverified_sprint_cpm',
      message: 'Chưa có theoreticalCpm. Timebox giữ nguyên. Chưa kết luận ngày hoàn thành Sprint.',
    });
  }
  if (capacityEvidence === 'missing' || capacityEvidence === 'unverified') {
    openQuestions.push({
      code: 'capacity_unverified',
      message:
        'Thiếu capacity đội đã xác nhận (resource.capacityPlan). LLM vẫn đề xuất; validate capacity có thể insufficient_data.',
    });
  }
  if (qaOutsideSprint.length) {
    openQuestions.push({
      code: 'dod_work_not_in_sprint',
      message: 'Có task kiểm thử trên WBS chưa nằm trong sprint.',
      taskIds: qaOutsideSprint,
    });
  }
  if (dependencyEvidence === 'not_analyzed') {
    openQuestions.push({
      code: 'insufficient_dependency_evidence',
      message: 'Chưa có kết quả phân tích dependency đã xác nhận. Task vẫn được xếp; thứ tự chưa kiểm được.',
    });
  }
  const missingEffortIds = workItems.filter((item) => item.effortHours == null).map((item) => item.id);
  if (missingEffortIds.length) {
    openQuestions.push({
      code: 'missing_effort',
      message: 'Một số task chưa có effortHours. Vẫn xếp vào sprint; công sức của task đó tính 0.',
      taskIds: missingEffortIds.slice(0, 20),
    });
  }

  return {
    ok: missingSlots.length === 0,
    missingSlots,
    openQuestions,
    cpmPresent,
    capacityEvidence,
    dependencyEvidence,
    projectDurationHours: cpmPresent ? cpm.projectDurationHours ?? null : null,
    criticalPath: cpmPresent ? asArray(cpm.criticalPath) : [],
    allowLists: {
      sprintIds: sprintFacts.map((sprint) => sprint.id),
      pbiIds: pbis.filter((pbi) => pbi.assignable).map((pbi) => pbi.id),
      taskIds: workItems.map((item) => item.id),
    },
    pbis,
    workItems,
    businessGoals,
    releases,
    sprints: sprintFacts,
    edges,
    capacity: capacityPlan
      ? {
          hardGate,
          totalSupplyHours: capacityPlan.totalSupplyHours ?? null,
          totalDemandHours: capacityPlan.totalDemandHours ?? null,
          totalGapHours: capacityPlan.totalGapHours ?? null,
          byRole: asArray(capacityPlan.byRole),
          conflicts: capacityConflicts.map((row) => ({ ...row })),
        }
      : null,
    qaOutsideSprint,
  };
}

/**
 * Slim FACTS for LLM propose / repair — no invent capacity numbers to rewrite.
 */
function buildLlmSprintFacts(facts = {}) {
  const releaseOfSprint = new Map();
  for (const release of asArray(facts.releases)) {
    for (const sprintId of asArray(release.sprintIds)) {
      releaseOfSprint.set(String(sprintId), release.id);
    }
  }
  return {
    note: 'Business goals, sprint windows, and tasks already exist. Assign task ids only. Do not rewrite goals.',
    capacityEvidence: facts.capacityEvidence || null,
    dependencyEvidence: facts.dependencyEvidence || null,
    businessGoals: asArray(facts.businessGoals).map((goal) => ({
      id: goal.id,
      name: goal.name,
    })),
    releases: asArray(facts.releases).map((release) => ({
      id: release.id,
      sprintIds: release.sprintIds,
    })),
    sprints: asArray(facts.sprints).map((sprint) => ({
      id: sprint.id,
      startDate: sprint.startDate,
      endDate: sprint.endDate,
      releaseId: releaseOfSprint.get(String(sprint.id)) || null,
      sprintLengthDays: sprint.sprintLengthDays,
      capacityHours: sprint.capacityHours,
    })),
    tasks: asArray(facts.workItems).map((task) => ({
      id: task.id,
      name: task.name,
      storyId: task.storyId,
      sourceBgIds: task.sourceBgIds,
      sourceFrIds: task.sourceFrIds,
      effortHours: task.effortHours,
    })),
    edges: asArray(facts.edges).slice(0, 80).map((edge) => ({
      predecessorTaskId: edge.predecessorTaskId,
      successorTaskId: edge.successorTaskId,
      depType: edge.depType || 'FS',
    })),
    capacitySummary: facts.capacity
      ? {
          hardGate: facts.capacity.hardGate,
          totalSupplyHours: facts.capacity.totalSupplyHours,
          totalDemandHours: facts.capacity.totalDemandHours,
          byRole: asArray(facts.capacity.byRole).map((row) => ({
            roleKey: row.roleKey,
            supplyHours: row.supplyHours,
            demandHours: row.demandHours,
          })),
        }
      : null,
    openQuestions: facts.openQuestions || [],
  };
}

module.exports = {
  buildSprintFacts,
  buildLlmSprintFacts,
  feasibilityFromStoredDates,
  confirmationFor,
  resolveDependencyEvidence,
  resolveCapacityEvidence,
};
