const Task = require('../models/Task');
const TestCase = require('../models/TestCase');
const TaskBoardList = require('../models/TaskBoardList');
const AnalysisArtifact = require('../models/AnalysisArtifact');

function shouldQueue(task, list, previousListId) {
  return Boolean(
    list?.autoCreateTestCases && task?.projectId &&
    ['task', 'story'].includes(String(task.issueType || 'task')) &&
    String(previousListId || '') !== String(list._id)
  );
}

function pendingState(listId) {
  return { status: 'pending', listId, attempts: 0, claimedAt: null, error: '' };
}

async function finish(task, status, error = '') {
  await Task.updateOne(
    { _id: task._id, 'autoTestCase.status': 'processing', 'autoTestCase.listId': task.autoTestCase.listId },
    { $set: { 'autoTestCase.status': status, 'autoTestCase.error': error, 'autoTestCase.claimedAt': null } }
  );
}

async function processTask(task) {
  const list = await TaskBoardList.findOne({ _id: task.autoTestCase.listId, boardId: task.boardId, isArchived: false }).lean();
  if (!list?.autoCreateTestCases || String(task.listId) !== String(list._id) || !task.projectId) {
    await finish(task, 'needs_input', 'Thẻ không còn ở cột được cấu hình');
    return;
  }
  if (await TestCase.exists({ projectId: task.projectId, workItemId: task._id, isActive: true, status: { $ne: 'obsolete' } })) {
    await finish(task, 'ready');
    return;
  }

  const uc = task.sourceUcKey ? await AnalysisArtifact.findOne({
    projectId: task.projectId, kind: 'UC', status: 'approved', isActive: true,
    externalKey: task.sourceUcKey,
  }).lean() : null;
  const structured = uc?.structured || {};
  const steps = String(structured.mainFlow || structured.basicFlow || '').trim();
  const expectedResult = String(structured.acceptanceCriteria || structured.postcondition || '').trim();
  const preconditions = String(structured.precondition || structured.preconditions || '').trim();
  const description = String(task.description || '');
  const manualSteps = description.match(/(?:Bước kiểm thử|Test steps)\s*:\s*([^\n]+)/i)?.[1]?.trim() || '';
  const manualExpected = description.match(/(?:Kết quả mong đợi|Expected result)\s*:\s*([^\n]+)/i)?.[1]?.trim() || '';
  const finalSteps = steps || manualSteps;
  const finalExpected = expectedResult || manualExpected;
  if (!finalSteps || !finalExpected) {
    await finish(task, 'needs_input', 'Cần bổ sung bước kiểm thử và kết quả mong đợi');
    return;
  }

  const key = `auto:${task._id}`;
  if (await TestCase.exists({ projectId: task.projectId, sourceAutoKey: key })) {
    await finish(task, 'needs_input', 'Ca tự động cũ đã bị vô hiệu. Hãy tạo ca thủ công.');
    return;
  }
  const stillOnList = await Task.exists({ _id: task._id, listId: list._id, 'autoTestCase.status': 'processing' });
  if (!stillOnList) return;
  try {
    await TestCase.create({
      organizationId: task.organizationId, projectId: task.projectId,
      workItemId: task._id, createdBy: task.createdBy,
      code: `TC-AUTO-${task._id}`,
      title: `TC: ${task.title}`.slice(0, 240),
      sourceAutoKey: key,
      sourceUcKey: String(uc?.externalKey || '').slice(0, 64),
      preconditions: preconditions.slice(0, 2000),
      steps: finalSteps.slice(0, 4000), expectedResult: finalExpected.slice(0, 2000),
      status: 'draft',
    });
  } catch (error) {
    if (error.code !== 11000 || !await TestCase.exists({ projectId: task.projectId, sourceAutoKey: key })) {
      throw error;
    }
  }
  await finish(task, 'ready');
}

async function drainAutoTestCases() {
  const now = new Date();
  const task = await Task.findOneAndUpdate(
    {
      isActive: true,
      'autoTestCase.attempts': { $lt: 4 },
      $or: [
        { 'autoTestCase.status': 'pending' },
        { 'autoTestCase.status': 'processing', 'autoTestCase.claimedAt': { $lt: new Date(now.getTime() - 60000) } },
      ],
    },
    { $set: { 'autoTestCase.status': 'processing', 'autoTestCase.claimedAt': now }, $inc: { 'autoTestCase.attempts': 1 } },
    { sort: { updatedAt: 1 }, new: true }
  );
  if (!task) return;
  try {
    await processTask(task);
  } catch (error) {
    await finish(task, task.autoTestCase.attempts >= 4 ? 'failed' : 'pending', String(error.message || error).slice(0, 500));
  }
}

module.exports = { shouldQueue, pendingState, drainAutoTestCases };
