/**
 * Assign epic/story container owners after leaf assignments.
 * SoT: resource.containerOwners (never written into leaf resource.assignments).
 *
 * Hours: story 15% leaf (4–40), epic 10% leaf (8–80).
 * Pool Lead/QL: TEAM_LEAD | technical_lead | project_manager.
 */

const { canonicalizeProjectRoleKey, normalizeRoleKey } = require('./roleKey');
const {
  resolveCanonicalOrganizationRoleKey,
} = require('@enterprise/shared/config/roleTaxonomy');
const { roleKeysForMatch } = require('./assignmentCriteria');
const { knownPoolAvailableHours, HOURS_PER_FTE } = require('./assignment');

const UNASSIGNED_USER_ID = 'UNASSIGNED';
const STORY_LEAF_PCT = 0.15;
const EPIC_LEAF_PCT = 0.1;
const STORY_HOURS_MIN = 4;
const STORY_HOURS_MAX = 40;
const EPIC_HOURS_MIN = 8;
const EPIC_HOURS_MAX = 80;
const SHORTLIST_K = 5;

const PROJECT_LEAD_KEYS = new Set(['technical_lead', 'project_manager', 'tech_lead', 'team_lead']);
const ORG_LEAD_KEYS = new Set(['TEAM_LEAD']);
const MGMT_HISTORY_TOKENS = [
  'project_manager',
  'technical_lead',
  'tech_lead',
  'team_lead',
  'team_manager',
  'manager',
  'lead',
  'pm',
];

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function isLeafLevel(level) {
  const l = String(level || 'task').toLowerCase();
  return l === 'task' || l === 'subtask' || (!level && l === 'task');
}

function isStoryLevel(level) {
  return String(level || '').toLowerCase() === 'story';
}

function isEpicLevel(level) {
  const l = String(level || '').toLowerCase();
  return l === 'epic' || l === 'module';
}

function taskIdOf(task) {
  return String(task?.id || task?.taskId || '').trim();
}

function parentIdOf(task) {
  return String(task?.parentId || task?.parentStoryId || '').trim();
}

function effortOf(task) {
  const n = Number(task?.effortHours ?? task?.effortSeedHours);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function isRealUserId(userId) {
  const id = String(userId || '').trim();
  return Boolean(id) && id !== UNASSIGNED_USER_ID;
}

/** H_owner_story = clamp(round(0.15 * H_leaves), 4, 40) */
function ownerHoursForStory(leafHoursSum) {
  const base = Math.round(STORY_LEAF_PCT * Math.max(0, Number(leafHoursSum) || 0));
  return clamp(base, STORY_HOURS_MIN, STORY_HOURS_MAX);
}

/** H_owner_epic = clamp(round(0.10 * H_leaves), 8, 80) */
function ownerHoursForEpic(leafHoursSum) {
  const base = Math.round(EPIC_LEAF_PCT * Math.max(0, Number(leafHoursSum) || 0));
  return clamp(base, EPIC_HOURS_MIN, EPIC_HOURS_MAX);
}

function keyLooksLeadOrManager(raw) {
  const text = String(raw || '').trim();
  if (!text) return false;
  const org = resolveCanonicalOrganizationRoleKey(text) || text.toUpperCase();
  if (ORG_LEAD_KEYS.has(org) || org === 'TEAM_LEAD') return true;
  const project = canonicalizeProjectRoleKey(text) || normalizeRoleKey(text);
  if (PROJECT_LEAD_KEYS.has(project)) return true;
  const lower = normalizeRoleKey(text);
  return PROJECT_LEAD_KEYS.has(lower) || lower === 'team_manager';
}

function personIsLeadOrManager(item) {
  if (!item) return false;
  const fromMatch = typeof roleKeysForMatch === 'function' ? roleKeysForMatch(item) : [];
  const stamped = [
    ...(Array.isArray(fromMatch) ? fromMatch : []),
    ...(Array.isArray(item.orgPositionRoleKeys) ? item.orgPositionRoleKeys : []),
    ...(Array.isArray(item.orgRoleKeys) ? item.orgRoleKeys : []),
    ...(Array.isArray(item.projectRoleKeys) ? item.projectRoleKeys : []),
    ...(Array.isArray(item.inferredRoleKeys) ? item.inferredRoleKeys : []),
  ];
  return stamped.some((key) => keyLooksLeadOrManager(key));
}

function historyRoleLooksMgmt(roleRaw) {
  const role = normalizeRoleKey(roleRaw);
  if (!role) return false;
  if (keyLooksLeadOrManager(role)) return true;
  return MGMT_HISTORY_TOKENS.some(
    (token) => role === token || role.includes(token) || token.includes(role)
  );
}

/**
 * CV / company experience: history role matches lead/PM; prefer cv_parse | closed_board | manual.
 */
function hasMgmtExperience(item) {
  const history = Array.isArray(item?.history) ? item.history : [];
  for (const row of history) {
    if (!historyRoleLooksMgmt(row?.role || row?.projectRole)) continue;
    const source = String(row?.source || '').trim();
    if (!source || source === 'cv_parse' || source === 'closed_board' || source === 'manual') {
      return true;
    }
  }
  return false;
}

function remainingCapacityHours(item, hoursUsed) {
  const userId = String(item?.userId || item?.id || '').trim();
  const known = knownPoolAvailableHours(item);
  if (known == null) return Number.POSITIVE_INFINITY;
  const used = hoursUsed.get(userId) || 0;
  return known - used;
}

function canTakeHours(item, hoursUsed, needHours) {
  const need = Math.max(0, Number(needHours) || 0);
  if (need <= 0) return true;
  return remainingCapacityHours(item, hoursUsed) >= need;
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

function collectDescendantLeaves(rootId, byParent, taskById, depth = 0) {
  if (!rootId || depth > 24) return [];
  const kids = byParent.get(rootId) || [];
  const leaves = [];
  for (const child of kids) {
    const id = taskIdOf(child);
    const level = String(child?.level || taskById.get(id)?.level || 'task').toLowerCase();
    if (isLeafLevel(level)) {
      leaves.push(child);
      continue;
    }
    leaves.push(...collectDescendantLeaves(id, byParent, taskById, depth + 1));
  }
  return leaves;
}

function sumLeafHours(leaves) {
  return (leaves || []).reduce((sum, task) => sum + effortOf(task), 0);
}

function countDirectStories(epicId, byParent, taskById) {
  const kids = byParent.get(epicId) || [];
  let n = 0;
  for (const child of kids) {
    const id = taskIdOf(child);
    const level = String(child?.level || taskById.get(id)?.level || '').toLowerCase();
    if (isStoryLevel(level)) n += 1;
    else if (level === 'feature' || level === 'work_package') {
      n += countDirectStories(id, byParent, taskById);
    }
  }
  return n;
}

function candidateScore(row) {
  return Number(row?.score ?? row?.fitScore) || 0;
}

function sortCandidatesByScore(list) {
  return [...(list || [])].sort(
    (a, b) =>
      candidateScore(b) - candidateScore(a) ||
      String(a.userId || '').localeCompare(String(b.userId || ''))
  );
}

function shortlistForWbsId(recommendations, wbsId) {
  const id = String(wbsId || '').trim();
  if (!id) return [];
  for (const rec of recommendations || []) {
    if (String(rec?.taskId || '').trim() !== id) continue;
    const list = Array.isArray(rec.candidates) && rec.candidates.length
      ? rec.candidates
      : Array.isArray(rec.shortlist)
        ? rec.shortlist
        : [];
    return list.filter((c) => isRealUserId(c?.userId));
  }
  return [];
}

function personIdOf(item) {
  return String(item?.userId || item?.id || item?.employeeId || '').trim();
}

function employeeByIdMap(employees = []) {
  const map = new Map();
  for (const item of employees || []) {
    const id = personIdOf(item);
    if (!id) continue;
    map.set(id, item);
  }
  return map;
}

function toOwnerCandidate(item, score = 0) {
  const userId = personIdOf(item);
  const displayName = String(item?.displayName || item?.fullName || item?.name || '').trim();
  return {
    userId,
    displayName,
    score: Number(score) || 0,
    hasMgmtExperience: hasMgmtExperience(item),
    item,
  };
}

/**
 * Build Lead/QL shortlist rows for a WBS container node (story/epic).
 */
function buildLeadShortlistForNode(node, employees, { scoreFn = null, shortlistK = SHORTLIST_K } = {}) {
  const leads = (employees || []).filter(
    (item) => item && item.isActive !== false && personIsLeadOrManager(item)
  );
  const scored = leads.map((item) => {
    const score =
      typeof scoreFn === 'function'
        ? Number(scoreFn(item, node)) || 0
        : Number(item?.score) || 0;
    return toOwnerCandidate(item, score);
  });
  return sortCandidatesByScore(scored).filter((c) => isRealUserId(c.userId)).slice(0, shortlistK);
}

/** When no Lead/QL is stamped, still pick someone: matching role, else any active person. */
function buildOpenShortlistForNode(node, employees, { scoreFn = null, shortlistK = SHORTLIST_K } = {}) {
  const wanted = canonicalizeProjectRoleKey(node?.suggestedRoleKey);
  const active = (employees || []).filter(
    (item) => item && item.isActive !== false && isRealUserId(personIdOf(item))
  );
  const matched = wanted
    ? active.filter((item) => {
        const keys = typeof roleKeysForMatch === 'function' ? roleKeysForMatch(item) : [];
        return keys.includes(wanted);
      })
    : [];
  const pool = matched.length ? matched : active;
  const scored = pool.map((item) => {
    const score =
      typeof scoreFn === 'function' ? Number(scoreFn(item, node)) || 0 : Number(item?.score) || 0;
    return toOwnerCandidate(item, score);
  });
  return sortCandidatesByScore(scored).filter((c) => isRealUserId(c.userId)).slice(0, shortlistK);
}

function ownerShortlistForNode(node, recommendations, employees, scoreFn) {
  const fromRec = shortlistForWbsId(recommendations, taskIdOf(node))
    .map((c) => {
      const item = c;
      return toOwnerCandidate(
        { ...item, userId: personIdOf(c), displayName: c.displayName },
        candidateScore(c)
      );
    })
    .filter((c) => isRealUserId(c.userId));
  if (fromRec.length) return fromRec;
  const leads = buildLeadShortlistForNode(node, employees, { scoreFn });
  if (leads.length) return leads;
  return buildOpenShortlistForNode(node, employees, { scoreFn });
}

function pickOwnerFromCandidates(candidates, hoursUsed, needHours, { preferMgmtFirst = true } = {}) {
  const ordered = sortCandidatesByScore(candidates).filter((c) => isRealUserId(c?.userId));
  const firstWhoFits = (list) => {
    for (const c of list) {
      if (canTakeHours(c.item || c, hoursUsed, needHours)) return c;
    }
    return null;
  };
  if (preferMgmtFirst) {
    const fitted = firstWhoFits(ordered.filter((c) => c.hasMgmtExperience));
    if (fitted) return fitted;
  }
  const fitted = firstWhoFits(ordered);
  if (fitted) return fitted;
  // Still name an owner when every lead is over the hour ledger. The card must not disappear.
  const fallback = preferMgmtFirst
    ? ordered.find((c) => c.hasMgmtExperience) || ordered[0]
    : ordered[0];
  if (!fallback) return null;
  return { ...fallback, overload: true };
}

function pushOwner(owners, {
  wbsId,
  level,
  pick,
  effortHours,
  rationale,
}) {
  if (!pick?.userId) return;
  owners.push({
    wbsId: String(wbsId),
    level: String(level),
    userId: String(pick.userId),
    ...(pick.displayName ? { displayName: pick.displayName } : {}),
    effortHours: Number(effortHours) || 0,
    score: candidateScore(pick),
    rationale: String(rationale || 'container_owner'),
    hasMgmtExperience: Boolean(pick.hasMgmtExperience),
    ...(pick.overload ? { overload: true } : {}),
  });
}

function reserveOwnerHours(hoursUsed, userId, effortHours) {
  const uid = String(userId || '').trim();
  const h = Math.max(0, Number(effortHours) || 0);
  if (!uid || h <= 0) return;
  hoursUsed.set(uid, (hoursUsed.get(uid) || 0) + h);
}

/**
 * @returns {{ containerOwners: object[], meta: object }}
 */
function assignContainerOwners({
  tasks = [],
  assignments = [],
  employees = [],
  recommendations = [],
  scoreFn = null,
} = {}) {
  const taskById = new Map();
  for (const task of tasks || []) {
    const id = taskIdOf(task);
    if (id) taskById.set(id, task);
  }
  const byParent = buildChildrenByParent(tasks);
  const byEmployee = employeeByIdMap(employees);

  const hoursUsed = new Map();
  for (const row of assignments || []) {
    const tid = String(row?.taskId || '').trim();
    const uid = String(row?.userId || '').trim();
    if (!tid || !isRealUserId(uid)) continue;
    const task = taskById.get(tid);
    const hours = task ? effortOf(task) : 0;
    if (hours > 0) hoursUsed.set(uid, (hoursUsed.get(uid) || 0) + hours);
  }

  const stories = (tasks || []).filter((t) => isStoryLevel(t?.level) && taskIdOf(t));
  const epics = (tasks || []).filter((t) => isEpicLevel(t?.level) && taskIdOf(t));
  const owners = [];

  // Stories first (independent of epic owner).
  for (const story of stories.sort((a, b) => taskIdOf(a).localeCompare(taskIdOf(b)))) {
    const storyId = taskIdOf(story);
    const leaves = collectDescendantLeaves(storyId, byParent, taskById);
    const leafSum = sumLeafHours(leaves);
    const need = ownerHoursForStory(leafSum);

    const shortlist = ownerShortlistForNode(story, recommendations, employees, scoreFn).map(
      (c) => {
        const item = byEmployee.get(String(c.userId));
        return item ? toOwnerCandidate({ ...item, userId: c.userId, displayName: c.displayName || item.displayName }, c.score) : c;
      }
    );

    const pick = pickOwnerFromCandidates(shortlist, hoursUsed, need, {
      preferMgmtFirst: true,
    });
    if (!pick) continue;
    pushOwner(owners, {
      wbsId: storyId,
      level: 'story',
      pick,
      effortHours: need,
      rationale: pick.hasMgmtExperience
        ? 'container_owner_story_mgmt'
        : 'container_owner_story_fit',
    });
    reserveOwnerHours(hoursUsed, pick.userId, need);
  }

  for (const epic of epics.sort((a, b) => taskIdOf(a).localeCompare(taskIdOf(b)))) {
    const epicId = taskIdOf(epic);
    const leaves = collectDescendantLeaves(epicId, byParent, taskById);
    const leafSum = sumLeafHours(leaves);
    const need = ownerHoursForEpic(leafSum);
    const storyCount = countDirectStories(epicId, byParent, taskById);

    let candidates = [];
    if (storyCount >= 3) {
      const shortlist = ownerShortlistForNode(epic, recommendations, employees, scoreFn);
      candidates = shortlist.filter((c) => personIsLeadOrManager(c.item || c));
      if (!candidates.length) candidates = shortlist;
    } else {
      const seen = new Set();
      for (const leaf of leaves) {
        const lid = taskIdOf(leaf);
        const assign = (assignments || []).find(
          (row) => String(row?.taskId || '') === lid && isRealUserId(row?.userId)
        );
        if (!assign) continue;
        const uid = String(assign.userId);
        if (seen.has(uid)) continue;
        seen.add(uid);
        const item = byEmployee.get(uid) || {
          userId: uid,
          displayName: assign.displayName,
        };
        candidates.push(
          toOwnerCandidate(item, Number(assign.score) || 0)
        );
      }
      candidates = sortCandidatesByScore(candidates);
      if (!candidates.length) {
        candidates = ownerShortlistForNode(epic, recommendations, employees, scoreFn);
      }
    }

    // ≥3 stories: Lead/QL by score + hours (no KN QL prefer). <3: leaf assignees, prefer KN QL.
    const pick = pickOwnerFromCandidates(candidates, hoursUsed, need, {
      preferMgmtFirst: storyCount < 3,
    });
    if (!pick) continue;
    pushOwner(owners, {
      wbsId: epicId,
      level: 'epic',
      pick,
      effortHours: need,
      rationale:
        storyCount >= 3
          ? 'container_owner_epic_lead_pool'
          : pick.hasMgmtExperience
            ? 'container_owner_epic_leaf_mgmt'
            : 'container_owner_epic_leaf_fit',
    });
    reserveOwnerHours(hoursUsed, pick.userId, need);
  }

  return {
    containerOwners: owners,
    meta: {
      storyCount: stories.length,
      epicCount: epics.length,
      ownerCount: owners.length,
    },
  };
}

/**
 * Append Lead/QL recommendations for story + epic nodes (dedicated shortlist per id).
 */
function appendContainerOwnerRecommendations(recommendations, {
  tasks = [],
  poolItems = [],
  shortlistK = SHORTLIST_K,
  scoreFn = null,
} = {}) {
  const base = Array.isArray(recommendations) ? [...recommendations] : [];
  const existing = new Set(base.map((r) => String(r?.taskId || '').trim()).filter(Boolean));
  const nodes = (tasks || []).filter((t) => {
    const id = taskIdOf(t);
    if (!id || existing.has(id)) return false;
    return isStoryLevel(t?.level) || isEpicLevel(t?.level);
  });
  for (const node of nodes) {
    const id = taskIdOf(node);
    // Same pool as assignContainerOwners: lead shortlist, else role match, else any active person.
    const shortlist = ownerShortlistForNode(node, base, poolItems, scoreFn)
      .slice(0, shortlistK)
      .map((c) => ({
        userId: c.userId,
        displayName: c.displayName,
        score: c.score,
        fitScore: c.score,
        feasible: true,
        hasMgmtExperience: c.hasMgmtExperience,
      }));
    base.push({
      taskId: id,
      shortlist,
      candidates: shortlist,
      kind: 'container_owner',
      level: String(node.level || '').toLowerCase(),
    });
  }
  return base;
}

module.exports = {
  STORY_LEAF_PCT,
  EPIC_LEAF_PCT,
  STORY_HOURS_MIN,
  STORY_HOURS_MAX,
  EPIC_HOURS_MIN,
  EPIC_HOURS_MAX,
  ownerHoursForStory,
  ownerHoursForEpic,
  personIsLeadOrManager,
  hasMgmtExperience,
  assignContainerOwners,
  appendContainerOwnerRecommendations,
  buildLeadShortlistForNode,
  collectDescendantLeaves,
  buildChildrenByParent,
  HOURS_PER_FTE,
};
