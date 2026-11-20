/**
 * Gate2 Assignments — WBS DFS order, owner-hour fallback, container date rollup.
 * Pure helpers (no DOM); used by assignmentRows + schedule enrich.
 */

export const WBS_LEVEL_ORDER = Object.freeze({
  epic: 0,
  feature: 1,
  story: 2,
  work_package: 3,
  task: 4,
});

export const WBS_CONTAINER_LEVELS = new Set(['epic', 'feature', 'story', 'work_package', 'module']);

const STORY_LEAF_PCT = 0.15;
const EPIC_LEAF_PCT = 0.1;
const STORY_HOURS_MIN = 4;
const STORY_HOURS_MAX = 40;
const EPIC_HOURS_MIN = 8;
const EPIC_HOURS_MAX = 80;

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export function taskIdOf(task) {
  return String(task?.id || task?.taskId || '').trim();
}

export function parentIdOf(task) {
  return String(task?.parentId || task?.parentStoryId || '').trim();
}

export function levelOf(task) {
  return String(task?.level || 'task').toLowerCase();
}

export function isContainerLevel(level) {
  return WBS_CONTAINER_LEVELS.has(String(level || '').toLowerCase());
}

export function isLeafLevel(level) {
  const l = String(level || 'task').toLowerCase();
  return !isContainerLevel(l);
}

/** Leaf effort: prefer effortHours > 0, else effortSeedHours > 0. */
export function resolveLeafEffortHours(task) {
  const primary = Number(task?.effortHours);
  if (Number.isFinite(primary) && primary > 0) return primary;
  const seed = Number(task?.effortSeedHours);
  if (Number.isFinite(seed) && seed > 0) return seed;
  if (Number.isFinite(primary) && primary === 0 && !(Number.isFinite(seed) && seed > 0)) {
    return 0;
  }
  return null;
}

export function buildChildrenByParent(tasks = []) {
  const byParent = new Map();
  for (const task of tasks || []) {
    const id = taskIdOf(task);
    if (!id) continue;
    const parent = parentIdOf(task);
    if (!parent) continue;
    if (!byParent.has(parent)) byParent.set(parent, []);
    byParent.get(parent).push(task);
  }
  return byParent;
}

export function buildTaskByIdMap(tasks = []) {
  const map = new Map();
  for (const task of tasks || []) {
    const id = taskIdOf(task);
    if (id) map.set(id, task);
  }
  return map;
}

/**
 * Depth-first WBS order index (Epic → Feature → Story → … → Task).
 * @returns {Map<string, number>}
 */
export function wbsDfsOrderIndex(tasks = []) {
  const list = Array.isArray(tasks) ? tasks : [];
  const byId = buildTaskByIdMap(list);
  const childrenOf = new Map();
  const roots = [];

  for (const n of byId.values()) {
    const id = taskIdOf(n);
    const pid = parentIdOf(n);
    if (pid && byId.has(pid)) {
      if (!childrenOf.has(pid)) childrenOf.set(pid, []);
      childrenOf.get(pid).push(n);
    } else {
      roots.push(n);
    }
  }

  const sortSiblings = (arr) =>
    arr.sort((a, b) => {
      const la = WBS_LEVEL_ORDER[levelOf(a)] ?? 50;
      const lb = WBS_LEVEL_ORDER[levelOf(b)] ?? 50;
      if (la !== lb) return la - lb;
      const sa = Number(a.sortOrder);
      const sb = Number(b.sortOrder);
      if (Number.isFinite(sa) && Number.isFinite(sb) && sa !== sb) return sa - sb;
      return taskIdOf(a).localeCompare(taskIdOf(b));
    });

  sortSiblings(roots);
  for (const kids of childrenOf.values()) sortSiblings(kids);

  const index = new Map();
  let i = 0;
  const visit = (node) => {
    const id = taskIdOf(node);
    if (!id || index.has(id)) return;
    index.set(id, i);
    i += 1;
    for (const kid of childrenOf.get(id) || []) visit(kid);
  };
  for (const root of roots) visit(root);

  for (const n of list) {
    const id = taskIdOf(n);
    if (id && !index.has(id)) {
      index.set(id, i);
      i += 1;
    }
  }
  return index;
}

export function collectDescendantLeafIds(rootId, byParent, taskById, depth = 0) {
  if (!rootId || depth > 24) return [];
  const kids = byParent.get(rootId) || [];
  const leaves = [];
  for (const child of kids) {
    const id = taskIdOf(child);
    const level = levelOf(child || taskById.get(id));
    if (isLeafLevel(level)) {
      leaves.push(id);
      continue;
    }
    leaves.push(...collectDescendantLeafIds(id, byParent, taskById, depth + 1));
  }
  return leaves;
}

export function sumDescendantLeafHours(rootId, tasks = []) {
  const taskById = buildTaskByIdMap(tasks);
  const byParent = buildChildrenByParent(tasks);
  const leafIds = collectDescendantLeafIds(rootId, byParent, taskById);
  let sum = 0;
  for (const id of leafIds) {
    const h = resolveLeafEffortHours(taskById.get(id));
    if (h != null && h > 0) sum += h;
  }
  return sum;
}

/** Same formula as BE containerOwnerAssign. */
export function ownerHoursFallback(level, leafHoursSum) {
  const l = String(level || '').toLowerCase();
  const baseSum = Math.max(0, Number(leafHoursSum) || 0);
  if (l === 'story') {
    return clamp(Math.round(STORY_LEAF_PCT * baseSum), STORY_HOURS_MIN, STORY_HOURS_MAX);
  }
  if (l === 'epic' || l === 'module') {
    return clamp(Math.round(EPIC_LEAF_PCT * baseSum), EPIC_HOURS_MIN, EPIC_HOURS_MAX);
  }
  return null;
}

export function resolveOwnerEffortHours(owner, task, tasks = []) {
  const fromOwner = Number(owner?.effortHours);
  if (Number.isFinite(fromOwner) && fromOwner > 0) return fromOwner;
  const level = String(owner?.level || task?.level || '').toLowerCase();
  const wbsId = String(owner?.wbsId || owner?.taskId || taskIdOf(task) || '').trim();
  if (!wbsId) return null;
  const leafSum = sumDescendantLeafHours(wbsId, tasks);
  return ownerHoursFallback(level, leafSum);
}

export function isContainerOwnerRow(row) {
  if (String(row?.assignmentKind || '') === 'container_owner') return true;
  if (String(row?.logicalId || '').startsWith('asg-owner:')) return true;
  if (String(row?.provenance || '') === 'container_owner') return true;
  return false;
}

/**
 * Sort key for an assignment row: [dfsIndex, ownerFirst].
 * Owner rows sort before siblings/children at same node.
 */
export function assignmentRowSortKey(row, orderIndex) {
  const ids =
    Array.isArray(row?.taskIds) && row.taskIds.length
      ? row.taskIds.map(String)
      : [String(row?.id || '').trim()].filter(Boolean);
  let minIdx = Number.POSITIVE_INFINITY;
  for (const id of ids) {
    if (!id) continue;
    const idx = orderIndex.get(id);
    if (idx != null && idx < minIdx) minIdx = idx;
  }
  if (!Number.isFinite(minIdx)) minIdx = 9_999_999;
  const isOwner = isContainerOwnerRow(row);
  return [minIdx, isOwner ? 0 : 1, String(row?.logicalId || row?.id || '')];
}

export function sortAssignmentRowsByWbs(rows, tasks = []) {
  const orderIndex = wbsDfsOrderIndex(tasks);
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => {
    const ka = assignmentRowSortKey(a, orderIndex);
    const kb = assignmentRowSortKey(b, orderIndex);
    for (let i = 0; i < 3; i += 1) {
      if (ka[i] < kb[i]) return -1;
      if (ka[i] > kb[i]) return 1;
    }
    return 0;
  });
}

export function isContainerOwnerRecommendation(rec, task) {
  if (String(rec?.kind || '') === 'container_owner') return true;
  const level = String(rec?.level || task?.level || '').toLowerCase();
  return isContainerLevel(level);
}
