/**
 * Bottom-up container dates from descendant leaf taskDates.
 * SoT stamp target: planning.tasks startDate/dueDate for epic|feature|story|work_package|module.
 */

const CONTAINER_LEVELS = new Set([
  'epic',
  'feature',
  'story',
  'work_package',
  'module',
]);

function taskIdOf(task) {
  return String(task?.id || task?.taskId || '').trim();
}

function parentIdOf(task) {
  return String(task?.parentId || task?.parentStoryId || '').trim();
}

function levelOf(task) {
  return String(task?.level || 'task').toLowerCase();
}

function isContainerLevel(level) {
  return CONTAINER_LEVELS.has(String(level || '').toLowerCase());
}

function isLeafLevel(level) {
  return !isContainerLevel(level);
}

function isoDay(value) {
  const match = String(value || '').trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function buildChildrenByParent(tasks = []) {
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

function buildTaskById(tasks = []) {
  const map = new Map();
  for (const task of tasks || []) {
    const id = taskIdOf(task);
    if (id) map.set(id, task);
  }
  return map;
}

function collectDescendantLeafIds(rootId, byParent, taskById, depth = 0) {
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

/**
 * @param {object} taskDates — { [taskId]: { startDate, dueDate } }
 * @returns {{ startDate: string|null, dueDate: string|null }}
 */
function spanFromLeafIds(leafIds, taskDates = {}) {
  let startDate = '';
  let dueDate = '';
  for (const id of leafIds || []) {
    const span = taskDates[id] || taskDates[String(id)];
    const s = isoDay(span?.startDate);
    const d = isoDay(span?.dueDate);
    if (s && (!startDate || s < startDate)) startDate = s;
    if (d && (!dueDate || d > dueDate)) dueDate = d;
  }
  return {
    startDate: startDate || null,
    dueDate: dueDate || null,
  };
}

/**
 * Merge container min/max dates into taskDates map (mutates a shallow copy).
 * @returns {Record<string, { startDate: string|null, dueDate: string|null }>}
 */
function rollupContainerDatesIntoTaskDates(tasks = [], taskDates = {}) {
  const next = { ...(taskDates && typeof taskDates === 'object' ? taskDates : {}) };
  const taskById = buildTaskById(tasks);
  const byParent = buildChildrenByParent(tasks);

  for (const task of tasks || []) {
    const id = taskIdOf(task);
    if (!id || !isContainerLevel(levelOf(task))) continue;
    const leafIds = collectDescendantLeafIds(id, byParent, taskById);
    const span = spanFromLeafIds(leafIds, next);
    if (!span.startDate && !span.dueDate) continue;
    next[id] = {
      ...(next[id] || {}),
      startDate: span.startDate,
      dueDate: span.dueDate,
      containerRolledUp: true,
    };
  }
  return next;
}

module.exports = {
  CONTAINER_LEVELS,
  isContainerLevel,
  isLeafLevel,
  collectDescendantLeafIds,
  spanFromLeafIds,
  rollupContainerDatesIntoTaskDates,
};
