/**
 * Best-effort hooks for task/worklog writers — never throws to callers.
 * Does not change API contracts or ProjectMember allocations.
 */
const {
  applyEffortCommandBestEffort,
  resolveWeekStart,
  statusTransitionIdempotencyKey,
  worklogIdempotencyKey,
  commandTypeFromStatusTransition,
  sumWorklogHoursForWeek,
  isTerminalStatus,
} = require('./applyEffortCommand');

function taskIds(task) {
  return {
    organizationId: task?.organizationId,
    projectId: task?.projectId,
    taskId: task?._id || task?.id || task?.taskId,
  };
}

function seedFromTask(task, weekStart) {
  const assigneeId = task?.assigneeId;
  const planned = Number(task?.estimateHours);
  if (!assigneeId || !Number.isFinite(planned) || planned < 0) return null;
  return {
    userId: String(assigneeId),
    weekStart: weekStart || resolveWeekStart(task?.startDate || task?.dueDate || new Date()),
    plannedHours: planned,
    projectId: task?.projectId,
  };
}

/**
 * Status change: complete / cancel / reopen / noop (review).
 */
async function onTaskStatusChange({ beforeTask, afterTask }) {
  if (!afterTask) return { applied: false, reason: 'no_task' };
  const fromStatus = beforeTask?.status;
  const toStatus = afterTask.status;
  const type = commandTypeFromStatusTransition(fromStatus, toStatus);
  if (type === 'status_noop') {
    return { applied: false, reason: 'non_releasing_status' };
  }

  const { organizationId, projectId, taskId } = taskIds(afterTask);
  if (!taskId || !organizationId) {
    return { applied: false, reason: 'missing_ids' };
  }

  const userId = afterTask.assigneeId || beforeTask?.assigneeId;
  const weekStart = resolveWeekStart(
    afterTask.startDate || afterTask.dueDate || afterTask.completedAt || new Date()
  );
  const seed = seedFromTask(
    {
      ...afterTask,
      assigneeId: userId,
      estimateHours: afterTask.estimateHours ?? beforeTask?.estimateHours,
    },
    weekStart
  );

  let actualSource;
  if (type === 'complete' || type === 'cancel') {
    const actual = userId
      ? await sumWorklogHoursForWeek({
          taskId,
          userId,
          weekStart,
        })
      : 0;
    actualSource = actual > 0 ? 'worklog' : 'none';
    // Sync actual onto commitment via worklog command first when we have hours
    if (userId && actual > 0) {
      await applyEffortCommandBestEffort({
        organizationId,
        projectId,
        seed,
        command: {
          type: 'worklog',
          idempotencyKey: worklogIdempotencyKey({
            taskId,
            userId,
            weekStart,
            hours: actual,
            workDate: `pre-${type}`,
            revision: `${type}-${afterTask.completedAt || Date.now()}`,
          }),
          taskId: String(taskId),
          userId: String(userId),
          projectId: String(projectId || ''),
          weekStart,
          actualHoursForWeek: actual,
          taskStatus: fromStatus || 'in_progress',
          actualSource: 'worklog',
        },
      });
    }
  }

  return applyEffortCommandBestEffort({
    organizationId,
    projectId,
    seed,
    command: {
      type,
      idempotencyKey: statusTransitionIdempotencyKey({
        taskId,
        fromStatus,
        toStatus,
        completedAt: afterTask.completedAt || afterTask.updatedAt || new Date(),
      }),
      taskId: String(taskId),
      userId: userId ? String(userId) : undefined,
      projectId: projectId ? String(projectId) : undefined,
      actualSource,
    },
  });
}

/**
 * Worklog upsert → refresh actual + remaining for that week.
 */
async function onWorklogRecorded({ task, worklog }) {
  if (!task || !worklog) return { applied: false, reason: 'no_worklog' };
  const { organizationId, projectId, taskId } = taskIds(task);
  const userId = worklog.userId;
  if (!taskId || !userId || !organizationId) {
    return { applied: false, reason: 'missing_ids' };
  }
  const weekStart = resolveWeekStart(worklog.workDate);
  const actualHoursForWeek = await sumWorklogHoursForWeek({
    taskId,
    userId,
    weekStart,
  });
  const seed = seedFromTask(
    {
      ...task,
      assigneeId: task.assigneeId || userId,
    },
    weekStart
  );

  return applyEffortCommandBestEffort({
    organizationId,
    projectId,
    seed,
    command: {
      type: 'worklog',
      idempotencyKey: worklogIdempotencyKey({
        taskId,
        userId,
        weekStart,
        hours: actualHoursForWeek,
        workDate: worklog.workDate,
        revision: worklog._id || worklog.createdAt || Date.now(),
      }),
      taskId: String(taskId),
      userId: String(userId),
      projectId: String(projectId || ''),
      weekStart,
      actualHoursForWeek,
      taskStatus: task.status,
      actualSource: 'worklog',
    },
  });
}

/**
 * Estimate change on open task.
 */
async function onEstimateChange({ beforeTask, afterTask }) {
  if (!afterTask?.assigneeId) return { applied: false, reason: 'no_assignee' };
  if (isTerminalStatus(afterTask.status)) {
    return { applied: false, reason: 'terminal' };
  }
  const { organizationId, projectId, taskId } = taskIds(afterTask);
  const weekStart = resolveWeekStart(
    afterTask.startDate || afterTask.dueDate || new Date()
  );
  const seed = seedFromTask(afterTask, weekStart);
  return applyEffortCommandBestEffort({
    organizationId,
    projectId,
    seed,
    command: {
      type: 'estimate',
      idempotencyKey: `estimate:${taskId}:${beforeTask?.estimateHours}->${afterTask.estimateHours}:${weekStart}`,
      taskId: String(taskId),
      userId: String(afterTask.assigneeId),
      weekStart,
      newPlannedHours: afterTask.estimateHours,
      taskStatus: afterTask.status,
      projectId: projectId ? String(projectId) : undefined,
    },
  });
}

/**
 * Assignee change — move remaining.
 */
async function onAssigneeChange({ beforeTask, afterTask }) {
  const fromUserId = beforeTask?.assigneeId;
  const toUserId = afterTask?.assigneeId;
  if (!fromUserId || !toUserId) return { applied: false, reason: 'missing_assignee' };
  if (String(fromUserId) === String(toUserId)) {
    return { applied: false, reason: 'same_assignee' };
  }
  if (isTerminalStatus(afterTask.status)) {
    return { applied: false, reason: 'terminal' };
  }
  const { organizationId, projectId, taskId } = taskIds(afterTask);
  const weekStart = resolveWeekStart(
    afterTask.startDate || afterTask.dueDate || new Date()
  );
  const seed = seedFromTask(
    { ...afterTask, assigneeId: fromUserId, estimateHours: afterTask.estimateHours },
    weekStart
  );
  return applyEffortCommandBestEffort({
    organizationId,
    projectId,
    seed,
    command: {
      type: 'assignee',
      idempotencyKey: `assignee:${taskId}:${fromUserId}->${toUserId}:${weekStart}`,
      taskId: String(taskId),
      projectId: projectId ? String(projectId) : undefined,
      fromUserId: String(fromUserId),
      toUserId: String(toUserId),
      weekStart,
      taskStatus: afterTask.status,
    },
  });
}

/**
 * Schedule (start/due) change → reschedule remaining across weeks.
 */
async function onScheduleChange({ beforeTask, afterTask }) {
  if (!afterTask?.assigneeId) return { applied: false, reason: 'no_assignee' };
  if (isTerminalStatus(afterTask.status)) {
    return { applied: false, reason: 'terminal' };
  }
  const fromWeek = resolveWeekStart(
    beforeTask?.startDate || beforeTask?.dueDate || new Date()
  );
  const toWeek = resolveWeekStart(
    afterTask.startDate || afterTask.dueDate || new Date()
  );
  if (fromWeek === toWeek) return { applied: false, reason: 'same_week' };

  const { organizationId, projectId, taskId } = taskIds(afterTask);
  const seed = seedFromTask(afterTask, fromWeek);
  return applyEffortCommandBestEffort({
    organizationId,
    projectId,
    seed,
    command: {
      type: 'reschedule',
      idempotencyKey: `reschedule:${taskId}:${fromWeek}->${toWeek}`,
      taskId: String(taskId),
      userId: String(afterTask.assigneeId),
      projectId: projectId ? String(projectId) : undefined,
      fromWeekStart: fromWeek,
      toWeekStart: toWeek,
    },
  });
}

/**
 * Fan-out after task update — status, estimate, assignee, schedule.
 */
async function onTaskUpdated({ beforeTask, afterTask, changedFields = [] }) {
  const fields = new Set((changedFields || []).map(String));
  const results = [];

  if (fields.has('status') || String(beforeTask?.status) !== String(afterTask?.status)) {
    results.push(await onTaskStatusChange({ beforeTask, afterTask }));
  }
  if (
    fields.has('estimateHours') &&
    Number(beforeTask?.estimateHours) !== Number(afterTask?.estimateHours)
  ) {
    results.push(await onEstimateChange({ beforeTask, afterTask }));
  }
  if (
    fields.has('assigneeId') &&
    String(beforeTask?.assigneeId || '') !== String(afterTask?.assigneeId || '')
  ) {
    results.push(await onAssigneeChange({ beforeTask, afterTask }));
  }
  if (
    (fields.has('startDate') || fields.has('dueDate')) &&
    (String(beforeTask?.startDate || '') !== String(afterTask?.startDate || '') ||
      String(beforeTask?.dueDate || '') !== String(afterTask?.dueDate || ''))
  ) {
    results.push(await onScheduleChange({ beforeTask, afterTask }));
  }

  return results;
}

module.exports = {
  onTaskStatusChange,
  onWorklogRecorded,
  onEstimateChange,
  onAssigneeChange,
  onScheduleChange,
  onTaskUpdated,
};
