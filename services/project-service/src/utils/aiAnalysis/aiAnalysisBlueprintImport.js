/**
 * W9 — map Blueprint planning.tasks → import plan (not FR→Task).
 */

const { ensureAiAnalysisContainer } = require('./aiAnalysisContainer');
const { toDateKey, taskDatesFromSchedule } = require('./scheduleDateKeys');
const {
  primaryFrKey,
  primaryUcKey,
  textOf,
  buildFrToUcMap,
  deriveUcFromFrIds,
} = require('./fieldMapCanon');

function assertBlueprintReadyForProjectCreate(pack) {
  const { assertGate2ProjectPlanConfirmed } = require('../tools/assertGate2ProjectPlanConfirmed');
  assertGate2ProjectPlanConfirmed(pack);
  const container = ensureAiAnalysisContainer(pack?.aiAnalysis);
  const tasks = container.planning?.tasks || [];
  if (!tasks.length) {
    const err = new Error('Blueprint planning.tasks is empty');
    err.statusCode = 422;
    err.errorCode = 'AI_ANALYSIS_BLUEPRINT_EMPTY_TASKS';
    throw err;
  }
  return container;
}

const CONTAINER_LEVELS = new Set(['epic', 'feature', 'story', 'work_package', 'module']);

function isContainerLevel(level) {
  return CONTAINER_LEVELS.has(String(level || '').toLowerCase());
}

function isLeafLevel(level) {
  return !isContainerLevel(level);
}

/** Nội dung epic/story/task — không dùng mã blueprint làm mô tả. */
function blueprintWorkDescription(task) {
  const desc = String(task?.description || '').trim();
  const summary = String(task?.summary || '').trim();
  const acText = String(task?.acceptanceCriteria || '').trim();
  const acRefs = Array.isArray(task?.acRefs)
    ? task.acRefs.map((id) => String(id || '').trim()).filter(Boolean)
    : [];
  const frIds = Array.isArray(task?.sourceFrIds)
    ? task.sourceFrIds.map((id) => String(id || '').trim()).filter(Boolean)
    : [];
  const parts = [];
  if (desc) parts.push(desc);
  else if (summary) parts.push(summary);
  if (acText) parts.push(acText);
  else if (acRefs.length) parts.push(`Acceptance: ${acRefs.join(', ')}`);
  if (frIds.length) parts.push(`Source FR: ${frIds.join(', ')}`);
  return parts.join('\n\n').slice(0, 4000);
}

/**
 * Prefer task.startDate/dueDate from scheduleCapacity; fallback to schedule rows.
 */
function resolveBlueprintTaskDates(task, scheduleDatesByTask) {
  const fromTaskStart = toDateKey(task?.startDate);
  const fromTaskDue = toDateKey(task?.dueDate);
  if (fromTaskStart && fromTaskDue) {
    return { startDate: fromTaskStart, dueDate: fromTaskDue };
  }
  const fromSchedule = scheduleDatesByTask?.[String(task?.id || '')] || null;
  if (fromSchedule?.startDate && fromSchedule?.dueDate) {
    return {
      startDate: fromSchedule.startDate,
      dueDate: fromSchedule.dueDate,
    };
  }
  if (fromTaskStart || fromTaskDue || fromSchedule?.startDate || fromSchedule?.dueDate) {
    return {
      startDate: fromTaskStart || fromSchedule?.startDate || null,
      dueDate: fromTaskDue || fromSchedule?.dueDate || null,
    };
  }
  return { startDate: null, dueDate: null };
}

/** Promote fallback: container dates from descendant leaves when SoT missing. */
function rollupContainerDatesForPromote(tasks = [], scheduleDatesByTask = {}) {
  const list = Array.isArray(tasks) ? tasks : [];
  const byId = new Map(list.map((t) => [String(t.id), t]));
  const byParent = new Map();
  for (const t of list) {
    const pid = t.parentId != null ? String(t.parentId) : '';
    if (!pid) continue;
    if (!byParent.has(pid)) byParent.set(pid, []);
    byParent.get(pid).push(t);
  }

  function leafIdsUnder(rootId, depth = 0) {
    if (!rootId || depth > 24) return [];
    const kids = byParent.get(String(rootId)) || [];
    const out = [];
    for (const child of kids) {
      const id = String(child.id);
      if (isLeafLevel(child.level)) {
        out.push(id);
        continue;
      }
      out.push(...leafIdsUnder(id, depth + 1));
    }
    return out;
  }

  function datesForId(id) {
    const task = byId.get(String(id));
    return resolveBlueprintTaskDates(task, scheduleDatesByTask);
  }

  const stamped = new Map();
  for (const t of list) {
    const id = String(t.id);
    if (!isContainerLevel(t.level)) continue;
    const existing = resolveBlueprintTaskDates(t, scheduleDatesByTask);
    if (existing.startDate && existing.dueDate) {
      stamped.set(id, existing);
      continue;
    }
    let startDate = '';
    let dueDate = '';
    for (const leafId of leafIdsUnder(id)) {
      const d = datesForId(leafId);
      const s = d.startDate || '';
      const e = d.dueDate || '';
      if (s && (!startDate || s < startDate)) startDate = s;
      if (e && (!dueDate || e > dueDate)) dueDate = e;
    }
    if (startDate || dueDate) {
      stamped.set(id, {
        startDate: startDate || null,
        dueDate: dueDate || null,
      });
    }
  }
  return stamped;
}

/**
 * Story/feature/epic effort for backlog seed = Σ descendant leaf effortHours.
 * Keeps existing positive container hours when already rolled (EffortTool).
 */
function rollupContainerEffortHoursForPromote(tasks = []) {
  const list = Array.isArray(tasks) ? tasks : [];
  const byParent = new Map();
  for (const t of list) {
    const pid = t.parentId != null ? String(t.parentId) : '';
    if (!pid) continue;
    if (!byParent.has(pid)) byParent.set(pid, []);
    byParent.get(pid).push(t);
  }

  function leafHoursUnder(rootId, depth = 0) {
    if (!rootId || depth > 24) return 0;
    const kids = byParent.get(String(rootId)) || [];
    let sum = 0;
    for (const child of kids) {
      if (isLeafLevel(child.level)) {
        const h = Number(child?.effortHours ?? child?.effortSeedHours);
        if (Number.isFinite(h) && h > 0) sum += h;
        continue;
      }
      sum += leafHoursUnder(String(child.id), depth + 1);
    }
    return sum;
  }

  const byId = new Map();
  for (const t of list) {
    const id = String(t?.id || '').trim();
    if (!id) continue;
    if (!isContainerLevel(t.level)) {
      byId.set(id, t.effortHours ?? null);
      continue;
    }
    const existing = Number(t?.effortHours);
    if (Number.isFinite(existing) && existing > 0) {
      byId.set(id, existing);
      continue;
    }
    const rolled = leafHoursUnder(id);
    byId.set(id, rolled > 0 ? Math.round(rolled * 100) / 100 : t.effortHours ?? null);
  }
  return byId;
}

/** Parent-before-child by ancestor depth (epic → feature → story → task). */
function sortBlueprintTasksParentsFirst(tasks = []) {
  const byId = new Map(tasks.map((t) => [String(t.id), t]));
  const depthMemo = new Map();

  function depthOf(id, visiting = new Set()) {
    const key = String(id);
    if (depthMemo.has(key)) return depthMemo.get(key);
    if (visiting.has(key)) return 0;
    const node = byId.get(key);
    if (!node) {
      depthMemo.set(key, 0);
      return 0;
    }
    const parentId = node.parentId != null ? String(node.parentId) : '';
    if (!parentId || !byId.has(parentId)) {
      depthMemo.set(key, 0);
      return 0;
    }
    visiting.add(key);
    const d = 1 + depthOf(parentId, visiting);
    visiting.delete(key);
    depthMemo.set(key, d);
    return d;
  }

  return [...tasks].sort((a, b) => {
    const da = depthOf(a.id);
    const db = depthOf(b.id);
    if (da !== db) return da - db;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || String(a.id).localeCompare(String(b.id));
  });
}

/**
 * Build ordered import rows from blueprint tasks (parent before children).
 * Preserves WBS `level` for epic/feature → PlanningItem and story/task → cards.
 * Optional frToUcMap / useCases: derive sourceUcKey when HOW task lacks UC ids.
 */
function mapBlueprintTasksToImportPlan(
  container,
  { taskIds = null, applyAssignees = true, frToUcMap = null, useCases = null } = {}
) {
  const c = ensureAiAnalysisContainer(container);
  let tasks = [...(c.planning?.tasks || [])];
  if (Array.isArray(taskIds) && taskIds.length) {
    const allow = new Set(taskIds.map(String));
    tasks = tasks.filter((t) => allow.has(String(t.id)));
  }

  const assignByTask = new Map();
  if (applyAssignees) {
    for (const a of c.resource?.assignments || []) {
      if (a?.taskId && a?.userId) assignByTask.set(String(a.taskId), String(a.userId));
    }
    // Epic/story owners live in containerOwners (never leaf assignments).
    for (const owner of c.resource?.containerOwners || []) {
      const wbsId = String(owner?.wbsId || owner?.taskId || '').trim();
      const userId = String(owner?.userId || '').trim();
      if (!wbsId || !userId || userId === 'UNASSIGNED') continue;
      const level = String(owner?.level || '').toLowerCase();
      if (level && level !== 'epic' && level !== 'story' && level !== 'module') continue;
      // Do not override an existing leaf assignment if ids collide.
      if (!assignByTask.has(wbsId)) assignByTask.set(wbsId, userId);
    }
  }

  const scheduleDatesByTask = taskDatesFromSchedule(c.resource?.schedule || []);
  const containerDateFallback = rollupContainerDatesForPromote(tasks, scheduleDatesByTask);
  const containerEffortById = rollupContainerEffortHoursForPromote(tasks);
  const byId = new Map(tasks.map((t) => [String(t.id), t]));
  const sorted = sortBlueprintTasksParentsFirst(tasks);
  const resolvedFrToUc =
    frToUcMap instanceof Map
      ? frToUcMap
      : buildFrToUcMap(Array.isArray(useCases) ? useCases : []);

  const rows = sorted.map((t, index) => {
    const tid = String(t.id);
    const fromTask = resolveBlueprintTaskDates(t, scheduleDatesByTask);
    const dates =
      fromTask.startDate && fromTask.dueDate
        ? fromTask
        : containerDateFallback.get(tid) || fromTask;
    const parentId = t.parentId != null ? String(t.parentId) : '';
    const blueprintTaskId = textOf(t.id, 120);
    const sourceFrIds = Array.isArray(t.sourceFrIds) ? t.sourceFrIds.map(String) : [];
    let sourceUcKey = primaryUcKey(t);
    if (!sourceUcKey && sourceFrIds.length) {
      sourceUcKey = deriveUcFromFrIds(sourceFrIds, resolvedFrToUc);
    }
    const rolledEffort = containerEffortById.has(tid)
      ? containerEffortById.get(tid)
      : t.effortHours ?? null;
    return {
      blueprintTaskId,
      parentBlueprintTaskId: parentId && byId.has(parentId) ? parentId : null,
      name: t.name,
      level: t.level != null ? String(t.level) : '',
      area: t.area || '',
      sourceFrIds,
      sourceFrKey: primaryFrKey(t),
      sourceUcKey,
      sourceCapabilityIds: Array.isArray(t.sourceCapabilityIds) ? t.sourceCapabilityIds : [],
      suggestedRoleKey: t.suggestedRoleKey || '',
      effortHours: rolledEffort,
      description: blueprintWorkDescription(t),
      startDate: dates.startDate,
      dueDate: dates.dueDate,
      sortOrder: t.sortOrder ?? index,
      assigneeUserId: applyAssignees ? assignByTask.get(String(t.id)) || null : null,
    };
  });

  return {
    rows,
    createdTaskCount: rows.length,
    assignedCount: rows.filter((r) => r.assigneeUserId).length,
    skippedTaskIds: [],
  };
}

module.exports = {
  assertBlueprintReadyForProjectCreate,
  mapBlueprintTasksToImportPlan,
  blueprintWorkDescription,
  resolveBlueprintTaskDates,
  sortBlueprintTasksParentsFirst,
  rollupContainerEffortHoursForPromote,
};
