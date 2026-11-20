/**
 * Deterministic subset ported from
 * project-service/src/utils/aiAnalysis/aiAnalysisAssignment.js.
 * Skips infeasible and overloaded candidates, then rechecks remaining hours
 * against assignments already accepted in this pass. Prefers feature owner.
 * Load-balances by hours then task count; assigns critical-path work first.
 * Open leaves without a shortlist pick are filled by role-pool rules (same
 * idea as the Gate2 display fill) so artifact.assignments carry real people.
 */
const {
  evaluateCapacityForAssignment,
  isAssignableCandidate,
  roleMatches,
} = require('./assignmentCriteria');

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

function taskHoursFromContainer(tasks, taskId) {
  const task = (tasks || []).find((t) => String(t.id || t.taskId) === String(taskId));
  return Math.max(0, Number(task?.effortHours ?? task?.effortSeedHours) || 0);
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
  const enriched = employeeForRoleMatch(item);
  const role = roleMatches(enriched, task);
  if (!role.required) return true;
  // RULE-01: need a role stamp to prove the match (unlike soft suggest-any).
  const hasStamp =
    (Array.isArray(enriched?.projectRoleKeys) && enriched.projectRoleKeys.length) ||
    (Array.isArray(enriched?.orgPositionRoleKeys) && enriched.orgPositionRoleKeys.length) ||
    (Array.isArray(enriched?.orgRoleKeys) && enriched.orgRoleKeys.length);
  if (!hasStamp) return false;
  return role.matched === true;
}

/**
 * Fill leaf tasks that greedy left empty, using role + hours rules from the
 * Gate2 pool fill. Does not replace real assignees. No max-tasks-per-user cap.
 */
function assignOpenLeavesFromRolePool({
  assignments = [],
  tasks = [],
  employees = [],
  recommendations = [],
  criticalWorkIds = [],
  container = null,
} = {}) {
  const next = [];
  const assignedTaskIds = new Set();
  const hoursUsed = new Map();

  for (const row of assignments || []) {
    const taskId = String(row?.taskId || '').trim();
    const userId = String(row?.userId || '').trim();
    if (!taskId) continue;
    if (!isRealAssigneeUserId(userId)) continue;
    next.push(row);
    assignedTaskIds.add(taskId);
    const hours = taskHoursFromContainer(tasks, taskId);
    if (hours > 0) hoursUsed.set(userId, (hoursUsed.get(userId) || 0) + hours);
  }

  const pool = (employees || []).filter(
    (item) => item && item.isActive !== false && (item.userId || item.id)
  );
  if (!pool.length) return next;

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
  const openLeaves = (tasks || [])
    .filter((task) => {
      const id = String(task?.id || task?.taskId || '').trim();
      return id && isLeafTaskForRolePool(task) && !assignedTaskIds.has(id);
    })
    .sort((a, b) => {
      const aId = String(a.id || a.taskId);
      const bId = String(b.id || b.taskId);
      const aCrit = criticalIds.has(aId) ? 0 : 1;
      const bCrit = criticalIds.has(bId) ? 0 : 1;
      if (aCrit !== bCrit) return aCrit - bCrit;
      const aH = Number(a.effortHours ?? a.effortSeedHours) || 0;
      const bH = Number(b.effortHours ?? b.effortSeedHours) || 0;
      if (bH !== aH) return bH - aH;
      return aId.localeCompare(bId);
    });

  let scorePoolItemForTask = null;
  const ensureScorer = () => {
    if (!scorePoolItemForTask) {
      ({ scorePoolItemForTask } = require('./employeeMatching'));
    }
    return scorePoolItemForTask;
  };

  const scoreCtx = container || { planning: { tasks } };

  for (const task of openLeaves) {
    const taskId = String(task.id || task.taskId);
    const taskHours = taskHoursFromContainer(tasks, taskId);
    let best = null;
    let bestScore = -Infinity;

    for (const raw of pool) {
      const userId = String(raw.userId || raw.id || '').trim();
      if (!userId) continue;
      if (!personMatchesTaskRole(raw, task)) continue;

      const known = knownPoolAvailableHours(raw);
      const used = hoursUsed.get(userId) || 0;
      if (known != null && taskHours > 0 && known - used < taskHours) continue;

      let score = scoreByTaskUser.get(`${taskId}|${userId}`);
      if (score == null || !Number.isFinite(score)) {
        score = ensureScorer()({
          item: {
            ...raw,
            userId,
            displayName: String(raw.displayName || raw.fullName || raw.name || '').trim(),
            projectRoleKeys: employeeForRoleMatch(raw).projectRoleKeys,
          },
          task,
          container: scoreCtx,
        });
      }
      score = Number(score) || 0;
      const betterScore = score > bestScore;
      const sameScoreEarlierId =
        score === bestScore && best && userId.localeCompare(String(best.userId)) < 0;
      if (!betterScore && !sameScoreEarlierId) continue;

      const label = String(raw.displayName || raw.fullName || raw.name || '').trim();
      best = {
        userId,
        displayName: label,
        score,
        remainingHours: known != null ? Math.round((known - used) * 100) / 100 : null,
      };
      bestScore = score;
    }

    if (!best) continue;
    if (taskHours > 0) {
      hoursUsed.set(best.userId, (hoursUsed.get(best.userId) || 0) + taskHours);
    }
    assignedTaskIds.add(taskId);
    next.push({
      taskId,
      userId: best.userId,
      ...(best.displayName ? { displayName: best.displayName } : {}),
      rationale: ROLE_POOL_RATIONALE,
      score: best.score,
      ...(best.remainingHours != null ? { available_capacity: best.remainingHours } : {}),
    });
  }

  return next;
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
  const taskById = new Map((tasks || []).map((t) => [String(t.id || t.taskId), t]));
  const criticalIds = buildCriticalIdSet(tasks, criticalWorkIds);
  const assignments = [];

  const ordered = [...recommendations].sort((a, b) => {
    const aCrit = criticalIds.has(String(a.taskId)) ? 0 : 1;
    const bCrit = criticalIds.has(String(b.taskId)) ? 0 : 1;
    if (aCrit !== bCrit) return aCrit - bCrit;
    const aH = taskHoursFromContainer(tasks, a.taskId);
    const bH = taskHoursFromContainer(tasks, b.taskId);
    if (bH !== aH) return bH - aH;
    return String(a.taskId).localeCompare(String(b.taskId));
  });

  for (const recommendation of ordered) {
    const task = taskById.get(String(recommendation.taskId));
    const featureId = String(task?.featureId || '').trim();
    const preferredOwner = featureId ? ownerByFeature.get(featureId) : null;
    const preferredFromRec = recommendation.preferredOwnerUserId || preferredOwner;
    const taskHours = taskHoursFromContainer(tasks, recommendation.taskId);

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
      taskId: recommendation.taskId,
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
