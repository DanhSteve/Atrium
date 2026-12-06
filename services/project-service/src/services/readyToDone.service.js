const mongoose = require('../db');
const TestCase = require('../models/TestCase');
const Task = require('../models/Task');
const TaskBoard = require('../models/TaskBoard');
const TaskBoardList = require('../models/TaskBoardList');
const { assertUserProjectPermission } = require('./projectAccess.service');
const { evaluateReadyToDone, readyToDoneNotReady } = require('../utils/work/evaluateReadyToDone');
const {
  isDoneList,
  assertProjectRbacForDone,
  assertBoardProjectForDone,
  assertCanMoveCard,
} = require('./boardCapabilities');
const { assertProjectWritable } = require('../utils/project/projectCloseGate');
const boardService = require('./taskBoard.service');
const { appendFieldChanges } = require('./workHistory.service');

function validOid(value) {
  return mongoose.isValidObjectId(String(value || ''));
}

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function notFound(message) {
  const err = new Error(message);
  err.statusCode = 404;
  return err;
}

async function loadOpenBugsForTestCases(projectId, testCases) {
  const list = Array.isArray(testCases) ? testCases : [];
  const tcIds = list
    .map((tc) => tc._id || tc.id)
    .filter((id) => validOid(id))
    .map((id) => String(id));
  if (!tcIds.length) return [];

  const bugs = await Task.find({
    projectId,
    issueType: 'bug',
    isActive: true,
    sourceTestCaseId: { $in: tcIds },
  })
    .select('_id listId boardId title sourceTestCaseId')
    .lean();

  if (!bugs.length) return [];

  const listIds = [...new Set(bugs.map((b) => String(b.listId || '')).filter(Boolean))];
  const lists = listIds.length
    ? await TaskBoardList.find({ _id: { $in: listIds } }).select('_id title statusKey').lean()
    : [];
  const doneListIds = new Set(
    lists.filter(isDoneList).map((l) => String(l._id))
  );

  // Retest Pass → bug no longer blocks Confirm Done (even if still on To Do).
  const passedTcIds = new Set(
    list
      .filter((tc) => String(tc.lastResult || '').trim().toLowerCase() === 'pass')
      .map((tc) => String(tc._id || tc.id))
      .filter(Boolean)
  );

  return bugs.filter((b) => {
    if (doneListIds.has(String(b.listId || ''))) return false;
    if (passedTcIds.has(String(b.sourceTestCaseId || ''))) return false;
    return true;
  });
}

async function evaluateForWorkItem(projectId, workItemId) {
  const pendingTask = await Task.findOne({ _id: workItemId, projectId, isActive: true })
    .select('autoTestCase').lean();
  if (['pending', 'processing', 'failed'].includes(pendingTask?.autoTestCase?.status)) {
    return { ready: false, reason: 'auto_test_case_pending', passCount: 0, totalActive: 0, openBugCount: 0, workItemId: String(workItemId) };
  }
  const testCases = await TestCase.find({
    projectId,
    workItemId,
    isActive: true,
  }).lean();
  const openBugs = await loadOpenBugsForTestCases(projectId, testCases);
  const evaluation = evaluateReadyToDone({ testCases, openBugs });

  // Already in Done → không còn đề xuất Confirm Done.
  const task = await Task.findOne({ _id: workItemId, projectId, isActive: true })
    .select('_id listId status')
    .lean();
  if (task?.listId) {
    const list = await TaskBoardList.findById(task.listId).select('title statusKey').lean();
    if (isDoneList(list || { statusKey: task.status })) {
      return {
        ...evaluation,
        ready: false,
        reason: 'already_done',
        workItemId: String(workItemId),
      };
    }
  }

  return {
    ...evaluation,
    workItemId: String(workItemId),
  };
}

async function getReadyToDone({ userId, projectId, taskId }) {
  await assertUserProjectPermission({
    userId,
    projectId,
    permission: 'task:view',
    message: 'Không có quyền xem task',
  });
  if (!validOid(taskId)) throw badRequest('taskId không hợp lệ');
  const task = await Task.findOne({ _id: taskId, projectId, isActive: true }).select('_id').lean();
  if (!task) throw notFound('Task không tồn tại');
  return evaluateForWorkItem(projectId, taskId);
}

/**
 * Map workItemId → readiness for all linked cards in project (board FE one-shot).
 */
async function listReadyToDoneMap({ userId, projectId }) {
  await assertUserProjectPermission({
    userId,
    projectId,
    permission: 'task:view',
    message: 'Không có quyền xem task',
  });
  const testCases = await TestCase.find({
    projectId,
    isActive: true,
    workItemId: { $ne: null },
  }).lean();

  const byWorkItem = new Map();
  for (const tc of testCases) {
    const wid = String(tc.workItemId || '');
    if (!wid) continue;
    if (!byWorkItem.has(wid)) byWorkItem.set(wid, []);
    byWorkItem.get(wid).push(tc);
  }

  const out = {};
  for (const [workItemId, tcs] of byWorkItem.entries()) {
    const openBugs = await loadOpenBugsForTestCases(projectId, tcs);
    const evaluation = evaluateReadyToDone({ testCases: tcs, openBugs });
    out[workItemId] = evaluation;
  }

  // Mark already-Done cards as not ready (hide Confirm on Done column).
  const workItemIds = Object.keys(out);
  {
    const tasks = await Task.find({
      projectId,
      isActive: true,
      $or: [
        { _id: { $in: workItemIds } },
        { 'autoTestCase.status': { $in: ['pending', 'processing', 'failed'] } },
      ],
    })
      .select('_id listId status autoTestCase')
      .lean();
    const listIds = [...new Set(tasks.map((t) => String(t.listId || '')).filter(Boolean))];
    const lists = listIds.length
      ? await TaskBoardList.find({ _id: { $in: listIds } }).select('_id title statusKey').lean()
      : [];
    const listById = new Map(lists.map((l) => [String(l._id), l]));
    for (const task of tasks) {
      const wid = String(task._id);
      if (['pending', 'processing', 'failed'].includes(task.autoTestCase?.status)) {
        out[wid] = { ready: false, reason: 'auto_test_case_pending', passCount: 0, totalActive: 0, openBugCount: 0 };
        continue;
      }
      const list = listById.get(String(task.listId || ''));
      if (isDoneList(list || { statusKey: task.status })) {
        out[wid] = {
          ...out[wid],
          ready: false,
          reason: 'already_done',
        };
      }
    }
  }

  return out;
}

async function findDoneListId(boardId) {
  const lists = await TaskBoardList.find({ boardId, isArchived: false }).sort({ order: 1 }).lean();
  const done = lists.find(isDoneList);
  return done?._id || null;
}

async function confirmReadyToDone({ userId, projectId, taskId }) {
  if (!validOid(taskId)) throw badRequest('taskId không hợp lệ');
  assertProjectRbacForDone();
  const resolved = await assertUserProjectPermission({
    userId,
    projectId,
    permission: 'project:view',
    fresh: true,
  });
  assertProjectWritable(resolved.project);

  const task = await Task.findOne({ _id: taskId, projectId, isActive: true });
  if (!task) throw notFound('Task không tồn tại');

  const board = task.boardId
    ? await TaskBoard.findOne({ _id: task.boardId, isActive: true }).lean()
    : null;
  assertBoardProjectForDone(board, resolved.project);
  const boardId = board._id;
  assertCanMoveCard(resolved.capabilities, { toDone: true });

  const doneListId = await findDoneListId(boardId);
  if (!doneListId) throw badRequest('Board không có cột Done');

  const evaluation = await evaluateForWorkItem(projectId, taskId);
  if (String(task.listId) === String(doneListId) || evaluation.reason === 'already_done') {
    return { card: task.toObject(), evaluation, alreadyDone: true };
  }
  if (!evaluation.ready) {
    throw readyToDoneNotReady(evaluation);
  }

  const moved = await boardService.moveCard({
    userId,
    cardId: String(taskId),
    toListId: String(doneListId),
    index: 0,
  });
  if (moved.approvalPending) return { card: moved, evaluation, alreadyDone: false };

  try {
    if (task.readyToDoneNotifiedAt) {
      task.readyToDoneNotifiedAt = null;
      await task.save();
    }
  } catch {
    /* best-effort clear dedupe stamp */
  }

  try {
    await appendFieldChanges({
      organizationId: task.organizationId,
      projectId,
      boardId,
      taskId,
      actorId: userId,
      changes: [
        {
          field: 'done_confirmed_from_qa',
          from: null,
          to: {
            passCount: evaluation.passCount,
            totalActive: evaluation.totalActive,
          },
        },
      ],
    });
  } catch {
    /* best-effort audit */
  }

  // Plan C — project may become Release Ready after card Done
  try {
    const { scheduleDeliveryNotify, maybeNotifyReleaseReadyProposed } = require('../utils/work/deliveryNotify');
    scheduleDeliveryNotify(() =>
      maybeNotifyReleaseReadyProposed({ actorId: userId, projectId })
    );
  } catch {
    /* ignore */
  }

  return { card: moved, evaluation, alreadyDone: false };
}

module.exports = {
  getReadyToDone,
  listReadyToDoneMap,
  confirmReadyToDone,
  evaluateForWorkItem,
};
