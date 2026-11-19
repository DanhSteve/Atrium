/**
 * Kho tài liệu / lịch trong dự án: không gate files:view hay meeting:view.
 * Người xem chỉ thấy phần của mình, hoặc phần trên task / cuộc họp mình tham gia.
 */

function actorId(userId) {
  return String(userId || '').trim();
}

/**
 * Task mà user là người tạo, assignee, hoặc một slot assignment (kể cả collaborator).
 * @param {string} userId
 */
function buildParticipantTaskClause(userId) {
  const uid = actorId(userId);
  if (!uid) return { _id: null };
  return {
    $or: [{ assigneeId: uid }, { 'assignments.userId': uid }, { createdBy: uid }],
  };
}

/**
 * Cuộc họp do user tạo, hoặc user nằm trong participants.
 * @param {string} projectId
 * @param {string} userId
 */
function buildRelatedMeetingFilter(projectId, userId) {
  const uid = actorId(userId);
  if (!uid) return { projectId, _id: null };
  return {
    projectId,
    $or: [{ createdBy: uid }, { 'participants.userId': uid }],
  };
}

module.exports = {
  buildParticipantTaskClause,
  buildRelatedMeetingFilter,
};
