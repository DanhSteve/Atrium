/**
 * Deterministic subset ported from
 * project-service/src/utils/aiAnalysis/aiAnalysisAssignment.js.
 * Skips infeasible and overloaded candidates, then rechecks remaining hours
 * against assignments already accepted in this pass. Prefers feature owner.
 * Load-balances by hours then task count; assigns critical-path work first.
 * Open leaves without a shortlist pick are filled in the same walk from a
 * role index built once. No second scoring pass over the pool.
 */
const {
  evaluateCapacityForAssignment,
  isAssignableCandidate,
  roleKeysForMatch,
} = require('./assignmentCriteria');
const { canonicalizeProjectRoleKey } = require('./roleKey');

const RATIONALE_MAX = 160;
const HOURS_PER_FTE = 40;
const UNASSIGNED_USER_ID = 'UNASSIGNED';
const ROLE_POOL_RATIONALE = 'role_pool_assign';

function truncate(raw, max) {
  const value = String(raw || '').trim().replace(/\s+/g, ' ');
  return value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1))}…`;
}

function candidatesOf(recommendation) {
  if (Array.isArray(recommendation?.candidates) && recommendation.candidates.length) {
    return recommendation.candidates;
  }
  return Array.isArray(recommendation?.shortlist) ? recommendation.shortlist : [];
}

function shortlistMapFromRecommendations(recommendations = []) {
  const map = new Map();
  for (const recommendation of recommendations) {
    const taskId = String(recommendation.taskId || '').trim();
    if (!taskId) continue;
    const allowed = new Map();
    for (const candidate of candidatesOf(recommendation)) {
      const userId = String(candidate.userId || '').trim();
      if (!userId) continue;
      if (candidate.feasible === false) continue;
      allowed.set(userId, {
        score: Number(candidate.score ?? candidate.fitScore) || 0,
        displayName: String(candidate.displayName || '').trim(),
        feasible: candidate.feasible !== false,
      });
    }
    map.set(taskId, allowed);
  }
  return map;
}

function normalizeAssignment(raw, shortlistByTask, { capacityUsed = new Map() } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const taskId = String(raw.taskId || raw.id || '').trim();
  const userId = String(raw.userId || raw.pickedUserId || '').trim();
  if (!taskId || !userId) return null;
  const allowed = shortlistByTask.get(taskId);
  if (!allowed || !allowed.has(userId)) return null;
  const meta = allowed.get(userId) || {};
  const rationale = truncate(raw.rationale || raw.reason || '', RATIONALE_MAX) || undefined;
  capacityUsed.set(userId, (capacityUsed.get(userId) || 0) + 1);
  const displayName = String(raw.displayName || meta.displayName || '').trim();
  return {
    taskId,
    userId,
    ...(displayName ? { displayName } : {}),
    ...(rationale ? { rationale } : {}),
  };
}

function buildCriticalIdSet(tasks = [], criticalWorkIds = []) {
  const ids = new Set((criticalWorkIds || []).map(String).filter(Boolean));
  for (const task of tasks || []) {
    const id = String(task?.id || task?.taskId || '');
    if (!id) continue;
    if (task.critical === true || task.isCritical === true) ids.add(id);
    if (Number(task.totalFloat) === 0 && task.totalFloat != null) ids.add(id);
  }
  return ids;
}

function candidateScore(candidate) {
  return Number(candidate?.score ?? candidate?.fitScore) || 0;
}

function sortCandidatesLegacyLoadFirst(candidates, { preferredFromRec, hoursUsed, usage }) {
  return [...candidates].sort((a, b) => {
    const aOwner = preferredFromRec && String(a.userId) === String(preferredFromRec) ? 1 : 0;
    const bOwner = preferredFromRec && String(b.userId) === String(preferredFromRec) ? 1 : 0;
    if (bOwner !== aOwner) return bOwner - aOwner;
    const hoursDiff = (hoursUsed.get(a.userId) || 0) - (hoursUsed.get(b.userId) || 0);
    if (hoursDiff) return hoursDiff;
    const loadDiff = (usage.get(a.userId) || 0) - (usage.get(b.userId) || 0);
    if (loadDiff) return loadDiff;
    const availDiff =
      (Number(b.available_capacity) || 0) - (Number(a.available_capacity) || 0);
    if (availDiff) return availDiff;
    return candidateScore(b) - candidateScore(a);
  });
}

/**
 * Max rank first; among candidates within fitEpsilon of the best score that still
 * fit hour-cap, prefer lighter load (ε load-balance).
 */
function sortCandidatesMaxRankEpsilon(candidates, { preferredFromRec, hoursUsed, usage, fitEpsilon }) {
  const eps = Number.isFinite(Number(fitEpsilon)) ? Number(fitEpsilon) : 0.03;
  const bestScore = candidates.reduce((max, c) => Math.max(max, candidateScore(c)), 0);

  return [...candidates].sort((a, b) => {
    const aOwner = preferredFromRec && String(a.userId) === String(preferredFromRec) ? 1 : 0;
    const bOwner = preferredFromRec && String(b.userId) === String(preferredFromRec) ? 1 : 0;
    if (bOwner !== aOwner) return bOwner - aOwner;

    const aScore = candidateScore(a);
    const bScore = candidateScore(b);
    const aNear = Math.abs(bestScore - aScore) <= eps;
    const bNear = Math.abs(bestScore - bScore) <= eps;

    if (aNear && bNear) {
      const hoursDiff = (hoursUsed.get(a.userId) || 0) - (hoursUsed.get(b.userId) || 0);
      if (hoursDiff) return hoursDiff;
      const loadDiff = (usage.get(a.userId) || 0) - (usage.get(b.userId) || 0);
      if (loadDiff) return loadDiff;
    }

    if (bScore !== aScore) return bScore - aScore;
    const availDiff =
      (Number(b.available_capacity) || 0) - (Number(a.available_capacity) || 0);
    if (availDiff) return availDiff;
    return String(a.userId).localeCompare(String(b.userId));
  });
}

function isRealAssigneeUserId(userId) {
  const id = String(userId || '').trim();
  return Boolean(id) && id !== UNASSIGNED_USER_ID;
}

function isLeafTaskForRolePool(task) {
  const level = String(task?.level || 'task').toLowerCase();
  return (
    level !== 'epic' &&
    level !== 'feature' &&
    level !== 'story' &&
    level !== 'work_package'
  );
}

/**
 * Hours the Gate2 pool fill would treat as known. Prefer availablePct /
 * capacityRange from the HOW snapshot — do not treat matching's default
 * capacityRemaining=0 as "no hours left".
 * @returns {number|null} null = unknown → still assignable
 */
function knownPoolAvailableHours(item) {
  const availablePct = Number(item?.availablePct);
  if (Number.isFinite(availablePct)) {
    return Math.round(Math.max(0, Math.min(100, availablePct) / 100) * HOURS_PER_FTE * 100) / 100;
  }
  const rangePct = Number(
    item?.capacityRange?.avgAvailablePct ?? item?.capacityRange?.availablePctAvg
  );
  if (Number.isFinite(rangePct)) {
    return Math.round(Math.max(0, Math.min(100, rangePct) / 100) * HOURS_PER_FTE * 100) / 100;
  }
  const explicit = Number(item?.availableHours ?? item?.available_capacity);
  if (Number.isFinite(explicit)) return Math.max(0, Math.round(explicit * 100) / 100);
  return null;
}

function employeeForRoleMatch(item) {
  const inferred = Array.isArray(item?.inferredRoleKeys) ? item.inferredRoleKeys : [];
  if (!inferred.length) return item;
  const existing = Array.isArray(item?.projectRoleKeys) ? item.projectRoleKeys : [];
  return {
    ...item,
    projectRoleKeys: [...existing, ...inferred],
  };
}

function personMatchesTaskRole(item, task) {
  const keys = roleKeysForPerson(item);
  const roleKey = canonicalizeProjectRoleKey(task?.suggestedRoleKey);
  if (!roleKey) return true;
  if (!keys.length) return true;
  return keys.includes(roleKey);
}

function roleKeysForPerson(item) {
  const keys = roleKeysForMatch(employeeForRoleMatch(item));
  const canonical = [];
  for (const key of keys) {
    const canon = canonicalizeProjectRoleKey(key);
    if (canon && !canonical.includes(canon)) canonical.push(canon);
  }
  return canonical;
}

/**
 * One index for the substitute branch. Role peers are a bucket, not a scan
 * of every employee, and scores already on the shortlist are reused.
 */
function buildRolePoolIndex(employees = []) {
  const byId = new Map();
  const byRole = new Map();
  const unstamped = [];

  for (const raw of employees || []) {
    if (!raw || raw.isActive === false) continue;
    const userId = String(raw.userId || raw.id || '').trim();
    if (!isRealAssigneeUserId(userId) || byId.has(userId)) continue;
    const person = {
      userId,
      displayName: String(raw.displayName || raw.fullName || raw.name || '').trim(),
      roleKeys: roleKeysForPerson(raw),
    };
    byId.set(userId, person);
    if (!person.roleKeys.length) {
      unstamped.push(person);
      continue;
    }
    for (const roleKey of person.roleKeys) {
      const bucket = byRole.get(roleKey);
      if (bucket) bucket.push(person);
      else byRole.set(roleKey, [person]);
    }
  }

  return { byId, byRole, unstamped };
}

function hoursByTaskMap(tasks = []) {
  const hours = new Map();
  const taskById = new Map();
  for (const task of tasks || []) {
    const id = String(task?.id || task?.taskId || '').trim();
    if (!id || taskById.has(id)) continue;
    taskById.set(id, task);
    hours.set(id, Math.max(0, Number(task?.effortHours ?? task?.effortSeedHours) || 0));
  }
  return { hours, taskById };
}

function compareLeaves(a, b, criticalIds, hours) {
  const aId = String(a.id || a.taskId);
  const bId = String(b.id || b.taskId);
  const aCrit = criticalIds.has(aId) ? 0 : 1;
  const bCrit = criticalIds.has(bId) ? 0 : 1;
  if (aCrit !== bCrit) return aCrit - bCrit;
  const aH = hours.get(aId) || 0;
  const bH = hours.get(bId) || 0;
  if (bH !== aH) return bH - aH;
  return aId.localeCompare(bId);
}

function resolveAssignLimits({
  maxTasksPerUser = 8,
  maxHoursPerUser = HOURS_PER_FTE * 2,
  policy = null,
  globalAssign = null,
} = {}) {
  const ga = globalAssign || policy?.globalAssign || {};
  const mode = String(ga.mode || 'max_rank_then_epsilon_balance');
  const fitEpsilon = ga.fitEpsilon != null ? Number(ga.fitEpsilon) : 0.03;
  const hoursFactor =
    ga.maxHoursPerUserFactor != null ? Number(ga.maxHoursPerUserFactor) : null;
  const effectiveMaxHours =
    Number.isFinite(hoursFactor) && hoursFactor > 0
      ? HOURS_PER_FTE * hoursFactor
      : maxHoursPerUser;
  return { ga, mode, fitEpsilon, effectiveMaxHours, maxTasksPerUser };
}

function shortlistCandidateFits(candidate, taskHours, { usage, hoursUsed, maxTasksPerUser, effectiveMaxHours }) {
  if ((usage.get(candidate.userId) || 0) >= maxTasksPerUser) return false;
  const usedH = hoursUsed.get(candidate.userId) || 0;
  if (taskHours > 0 && usedH + taskHours > effectiveMaxHours) return false;
  return evaluateCapacityForAssignment(candidate, taskHours, usedH).feasible;
}

/**
 * Same-role peers who still have room under the planning hour cap.
 * Task-count cap stays on the score branch; this branch exists so a leaf
 * with no remaining shortlist pick still gets a person.
 */
function pickRoleSubstitute(task, taskHours, { poolIndex, hoursUsed, effectiveMaxHours, scoreByTaskUser }) {
  const roleKey = canonicalizeProjectRoleKey(task?.suggestedRoleKey);
  const peers = roleKey
    ? [...(poolIndex.byRole.get(roleKey) || []), ...poolIndex.unstamped]
    : [...poolIndex.byId.values()];
  const taskId = String(task?.id || task?.taskId || '');
  let best = null;

  for (const person of peers) {
    const used = hoursUsed.get(person.userId) || 0;
    if (taskHours > 0 && used + taskHours > effectiveMaxHours) continue;
    const knownScore = scoreByTaskUser.get(`${taskId}|${person.userId}`);
    const score = Number.isFinite(knownScore) ? knownScore : 0;
    if (!best) {
      best = { ...person, score, used };
      continue;
    }
    const loadDiff = used - best.used;
    const lighter = loadDiff < 0;
    const sameLoadBetterScore = loadDiff === 0 && score > best.score;
    const sameLoadSameScoreEarlierId =
      loadDiff === 0 && score === best.score && person.userId.localeCompare(best.userId) < 0;
    if (lighter || sameLoadBetterScore || sameLoadSameScoreEarlierId) {
      best = { ...person, score, used };
    }
  }

  return best;
}

function commitAssignment(assignments, { taskId, userId, displayName, rationale, score, usage, hoursUsed, taskHours }) {
  usage.set(userId, (usage.get(userId) || 0) + 1);
  hoursUsed.set(userId, (hoursUsed.get(userId) || 0) + taskHours);
  assignments.push({
    taskId,
    userId,
    ...(displayName ? { displayName } : {}),
    rationale,
    score,
  });
}

/**
 * Score shortlist first. A leaf with no fitting candidate falls through to
 * the role substitute in the same walk — one hour ledger, no rescore.
 */
function assignPlanningLeaves({
  recommendations = [],
  tasks = [],
  employees = [],
  featureOwners = [],
  criticalWorkIds = [],
  maxTasksPerUser = 8,
  maxHoursPerUser = HOURS_PER_FTE * 2,
  policy = null,
  globalAssign = null,
} = {}) {
  const limits = resolveAssignLimits({
    maxTasksPerUser,
    maxHoursPerUser,
    policy,
    globalAssign,
  });
  const { hours, taskById } = hoursByTaskMap(tasks);
  const criticalIds = buildCriticalIdSet(tasks, criticalWorkIds);
  const ownerByFeature = new Map(
    (featureOwners || []).map((owner) => [String(owner.featureId), String(owner.ownerUserId)])
  );
  const recByTask = new Map();
  const scoreByTaskUser = new Map();
  for (const recommendation of recommendations || []) {
    const taskId = String(recommendation?.taskId || '').trim();
    if (!taskId || !taskById.has(taskId)) continue;
    recByTask.set(taskId, recommendation);
    for (const candidate of candidatesOf(recommendation)) {
      const userId = String(candidate?.userId || '').trim();
      if (!userId) continue;
      scoreByTaskUser.set(`${taskId}|${userId}`, candidateScore(candidate));
    }
  }

  const poolIndex = buildRolePoolIndex(employees);
  const usage = new Map();
  const hoursUsed = new Map();
  const assignments = [];
  const leaves = [...taskById.values()]
    .filter((task) => isLeafTaskForRolePool(task))
    .sort((a, b) => compareLeaves(a, b, criticalIds, hours));

  for (const task of leaves) {
    const taskId = String(task.id || task.taskId);
    const taskHours = hours.get(taskId) || 0;
    const recommendation = recByTask.get(taskId);
    const featureId = String(task?.featureId || '').trim();
    const preferredFromRec =
      recommendation?.preferredOwnerUserId ||
      (featureId ? ownerByFeature.get(featureId) : null);
    const eligible = recommendation
      ? [...candidatesOf(recommendation)].filter(isAssignableCandidate)
      : [];
    const sortOpts = {
      preferredFromRec,
      hoursUsed,
      usage,
      fitEpsilon: limits.fitEpsilon,
    };
    const ranked =
      limits.mode === 'legacy_load_first'
        ? sortCandidatesLegacyLoadFirst(eligible, sortOpts)
        : sortCandidatesMaxRankEpsilon(eligible, sortOpts);
    const fromShortlist = ranked.find((candidate) =>
      shortlistCandidateFits(candidate, taskHours, {
        usage,
        hoursUsed,
        maxTasksPerUser: limits.maxTasksPerUser,
        effectiveMaxHours: limits.effectiveMaxHours,
      })
    );

    if (fromShortlist) {
      commitAssignment(assignments, {
        taskId,
        userId: fromShortlist.userId,
        displayName: fromShortlist.displayName,
        rationale: `${limits.mode} score=${candidateScore(fromShortlist)}`,
        score: candidateScore(fromShortlist),
        usage,
        hoursUsed,
        taskHours,
      });
      continue;
    }

    const substitute = pickRoleSubstitute(task, taskHours, {
      poolIndex,
      hoursUsed,
      effectiveMaxHours: limits.effectiveMaxHours,
      scoreByTaskUser,
    });
    if (!substitute) continue;
    commitAssignment(assignments, {
      taskId,
      userId: substitute.userId,
      displayName: substitute.displayName,
      rationale: ROLE_POOL_RATIONALE,
      score: substitute.score,
      usage,
      hoursUsed,
      taskHours,
    });
  }

  return assignments;
}

/**
 * Fill leaves missing from an existing assignment list. Prefer
 * assignPlanningLeaves for a HOW run so score and substitute share one ledger.
 */
function assignOpenLeavesFromRolePool({
  assignments = [],
  tasks = [],
  employees = [],
  recommendations = [],
  criticalWorkIds = [],
  maxHoursPerUser = HOURS_PER_FTE * 2,
  policy = null,
  globalAssign = null,
} = {}) {
  const limits = resolveAssignLimits({ maxHoursPerUser, policy, globalAssign });
  const { hours, taskById } = hoursByTaskMap(tasks);
  const kept = [];
  const assignedTaskIds = new Set();
  const hoursUsed = new Map();
  const usage = new Map();

  for (const row of assignments || []) {
    const taskId = String(row?.taskId || '').trim();
    const userId = String(row?.userId || '').trim();
    if (!taskId || !isRealAssigneeUserId(userId)) continue;
    kept.push(row);
    assignedTaskIds.add(taskId);
    const taskHours = hours.get(taskId) || 0;
    usage.set(userId, (usage.get(userId) || 0) + 1);
    if (taskHours > 0) hoursUsed.set(userId, (hoursUsed.get(userId) || 0) + taskHours);
  }

  const poolIndex = buildRolePoolIndex(employees);
  if (!poolIndex.byId.size) return kept;

  const scoreByTaskUser = new Map();
  for (const recommendation of recommendations || []) {
    const taskId = String(recommendation?.taskId || '').trim();
    if (!taskId) continue;
    for (const candidate of candidatesOf(recommendation)) {
      const userId = String(candidate?.userId || '').trim();
      if (!userId) continue;
      scoreByTaskUser.set(`${taskId}|${userId}`, candidateScore(candidate));
    }
  }

  const criticalIds = buildCriticalIdSet(tasks, criticalWorkIds);
  const openLeaves = [...taskById.values()]
    .filter((task) => {
      const id = String(task?.id || task?.taskId || '');
      return isLeafTaskForRolePool(task) && !assignedTaskIds.has(id);
    })
    .sort((a, b) => compareLeaves(a, b, criticalIds, hours));

  for (const task of openLeaves) {
    const taskId = String(task.id || task.taskId);
    const taskHours = hours.get(taskId) || 0;
    const substitute = pickRoleSubstitute(task, taskHours, {
      poolIndex,
      hoursUsed,
      effectiveMaxHours: limits.effectiveMaxHours,
      scoreByTaskUser,
    });
    if (!substitute) continue;
    commitAssignment(kept, {
      taskId,
      userId: substitute.userId,
      displayName: substitute.displayName,
      rationale: ROLE_POOL_RATIONALE,
      score: substitute.score,
      usage,
      hoursUsed,
      taskHours,
    });
  }

  return kept;
}

function greedyAssignFromShortlists(
  recommendations = [],
  {
    maxTasksPerUser = 8,
    tasks = [],
    featureOwners = [],
    maxHoursPerUser = HOURS_PER_FTE * 2,
    criticalWorkIds = [],
    policy = null,
    globalAssign = null,
  } = {}
) {
  const ga = globalAssign || policy?.globalAssign || {};
  const mode = String(ga.mode || 'max_rank_then_epsilon_balance');
  const fitEpsilon = ga.fitEpsilon != null ? Number(ga.fitEpsilon) : 0.03;
  const hoursFactor =
    ga.maxHoursPerUserFactor != null ? Number(ga.maxHoursPerUserFactor) : null;
  const effectiveMaxHours =
    Number.isFinite(hoursFactor) && hoursFactor > 0
      ? HOURS_PER_FTE * hoursFactor
      : maxHoursPerUser;

  const usage = new Map();
  const hoursUsed = new Map();
  const ownerByFeature = new Map(
    (featureOwners || []).map((o) => [String(o.featureId), String(o.ownerUserId)])
  );
  const { hours, taskById } = hoursByTaskMap(tasks);
  const criticalIds = buildCriticalIdSet(tasks, criticalWorkIds);
  const assignments = [];

  const ordered = [...recommendations].sort((a, b) => {
    const aId = String(a.taskId);
    const bId = String(b.taskId);
    const aCrit = criticalIds.has(aId) ? 0 : 1;
    const bCrit = criticalIds.has(bId) ? 0 : 1;
    if (aCrit !== bCrit) return aCrit - bCrit;
    const aH = hours.get(aId) || 0;
    const bH = hours.get(bId) || 0;
    if (bH !== aH) return bH - aH;
    return aId.localeCompare(bId);
  });

  for (const recommendation of ordered) {
    const taskId = String(recommendation.taskId);
    const task = taskById.get(taskId);
    if (task && !isLeafTaskForRolePool(task)) continue;
    const featureId = String(task?.featureId || '').trim();
    const preferredOwner = featureId ? ownerByFeature.get(featureId) : null;
    const preferredFromRec = recommendation.preferredOwnerUserId || preferredOwner;
    const taskHours = hours.get(taskId) || 0;

    const eligible = [...candidatesOf(recommendation)].filter(isAssignableCandidate);

    const sortOpts = { preferredFromRec, hoursUsed, usage, fitEpsilon };
    const candidates =
      mode === 'legacy_load_first'
        ? sortCandidatesLegacyLoadFirst(eligible, sortOpts)
        : sortCandidatesMaxRankEpsilon(eligible, sortOpts);

    const candidate = candidates.find((item) => {
      if ((usage.get(item.userId) || 0) >= maxTasksPerUser) return false;
      const usedH = hoursUsed.get(item.userId) || 0;
      if (taskHours > 0 && usedH + taskHours > effectiveMaxHours) return false;
      const capacity = evaluateCapacityForAssignment(item, taskHours, usedH);
      if (!capacity.feasible) return false;
      return true;
    });
    if (!candidate) continue;
    usage.set(candidate.userId, (usage.get(candidate.userId) || 0) + 1);
    hoursUsed.set(candidate.userId, (hoursUsed.get(candidate.userId) || 0) + taskHours);
    assignments.push({
      taskId,
      userId: candidate.userId,
      ...(candidate.displayName ? { displayName: candidate.displayName } : {}),
      rationale: `${mode} score=${candidateScore(candidate)}`,
      score: candidateScore(candidate),
    });
  }
  return assignments;
}

function validateAssignmentsAgainstShortlist(assignments, recommendations) {
  const shortlistByTask = shortlistMapFromRecommendations(recommendations);
  const valid = [];
  const rejected = [];
  for (const assignment of assignments || []) {
    const normalized = normalizeAssignment(assignment, shortlistByTask);
    if (normalized) valid.push(normalized);
    else {
      rejected.push({
        taskId: assignment?.taskId,
        userId: assignment?.userId,
        reason: 'not_in_shortlist',
      });
    }
  }
  return { valid, rejected };
}

function applyAssignmentToContainer(container, result) {
  return {
    ...container,
    resource: {
      ...container.resource,
      assignments: result.assignments || [],
      assignmentsMeta:
        result.meta && typeof result.meta === 'object' ? result.meta : {},
    },
  };
}

module.exports = {
  shortlistMapFromRecommendations,
  normalizeAssignment,
  greedyAssignFromShortlists,
  assignPlanningLeaves,
  assignOpenLeavesFromRolePool,
  knownPoolAvailableHours,
  personMatchesTaskRole,
  validateAssignmentsAgainstShortlist,
  applyAssignmentToContainer,
  candidatesOf,
  buildCriticalIdSet,
  sortCandidatesMaxRankEpsilon,
  sortCandidatesLegacyLoadFirst,
  candidateScore,
  ROLE_POOL_RATIONALE,
  UNASSIGNED_USER_ID,
  HOURS_PER_FTE,
};
