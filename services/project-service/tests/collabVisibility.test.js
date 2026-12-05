const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildParticipantTaskClause,
  buildRelatedMeetingFilter,
} = require('../src/utils/project/collabVisibility');
const { buildCalendarTaskFilter } = require('../src/utils/task/taskCalendarQuery');

const USER = '64b0000000000000000000aa';
const OTHER = '64b0000000000000000000bb';
const PROJECT = '64b0000000000000000000cc';

describe('collab visibility', () => {
  it('task clause is the actor, not every project task', () => {
    const clause = buildParticipantTaskClause(USER);
    assert.deepEqual(clause.$or, [
      { assigneeId: USER },
      { 'assignments.userId': USER },
      { createdBy: USER },
    ]);
    assert.equal(JSON.stringify(clause).includes(OTHER), false);
  });

  it('empty actor matches nothing', () => {
    assert.deepEqual(buildParticipantTaskClause(''), { _id: null });
    assert.deepEqual(buildRelatedMeetingFilter(PROJECT, '  '), { projectId: PROJECT, _id: null });
  });

  it('meeting filter is creator or participant in this project', () => {
    assert.deepEqual(buildRelatedMeetingFilter(PROJECT, USER), {
      projectId: PROJECT,
      $or: [{ createdBy: USER }, { 'participants.userId': USER }],
    });
  });

  it('calendar in a project stays on that project and the actor', () => {
    const from = new Date('2026-11-01T00:00:00.000Z');
    const to = new Date('2026-11-30T00:00:00.000Z');
    const filter = buildCalendarTaskFilter({ userId: USER, projectId: PROJECT, from, to });
    assert.equal(filter.$and.some((part) => part.projectId === PROJECT), true);
    assert.deepEqual(filter.$and[1], {
      $or: [{ assigneeId: USER }, { 'assignments.userId': USER }],
    });
  });
});
