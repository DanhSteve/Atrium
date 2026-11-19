const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { buildSprintFacts, buildLlmSprintFacts } = require('../src/howSecs/sprint/sprintFacts');
const { LLM_SHAPE } = require('../src/howSecs/sprint/sprintSchema');
const { expandSprintAssignment } = require('../src/engines/expandSprintAssignment');
const { validateSprintAllocation } = require('../src/engines/validateSprintAllocation');
const { applyAllocationToSchedulePlan } = require('../src/engines/sprintAllocateFromPbis');

function container() {
  return {
    planning: {
      tasks: [
        {
          id: 'ST-1',
          name: 'Đăng nhập',
          level: 'story',
          sourceBgIds: ['BG-1'],
        },
        {
          id: 'T-1',
          name: 'Form đăng nhập',
          level: 'task',
          parentId: 'ST-1',
          sourceFrIds: ['FR-1'],
          effortHours: 8,
        },
        {
          id: 'T-2',
          name: 'Kiểm tra phiên',
          level: 'task',
          parentId: 'ST-1',
          effortHours: null,
        },
      ],
      schedulePlan: {
        sprints: [
          { id: 'S1', name: 'Sprint 1', startDate: '2026-11-20', endDate: '2026-12-03', taskIds: [], goal: '' },
          { id: 'S2', name: 'Sprint 2', startDate: '2026-12-04', endDate: '2026-12-17', taskIds: [], goal: '' },
        ],
        releases: [
          { id: 'R1', name: 'Release 1', sprintIds: ['S1', 'S2'], taskIds: [], effortHours: 0 },
        ],
      },
    },
  };
}

describe('sprint task allocation', () => {
  it('sends existing tasks and business goals, and does not ask the model to write a goal', () => {
    const facts = buildSprintFacts({
      container: container(),
      pack: { businessGoals: [{ id: 'BG-1', name: 'Người dùng đăng nhập được' }] },
    });
    assert.equal(facts.ok, true);
    assert.deepEqual(facts.allowLists.taskIds, ['T-1', 'T-2']);
    const promptFacts = buildLlmSprintFacts(facts);
    assert.equal(promptFacts.tasks[0].name, 'Form đăng nhập');
    assert.deepEqual(promptFacts.tasks[0].sourceBgIds, ['BG-1']);
    assert.equal(promptFacts.tasks[1].effortHours, null);
    assert.equal(promptFacts.businessGoals[0].name, 'Người dùng đăng nhập được');
    assert.equal(promptFacts.sprints[0].releaseId, 'R1');
    assert.deepEqual(Object.keys(LLM_SHAPE.sprints[0]), ['id', 'taskIds']);
    assert.equal('goal' in LLM_SHAPE.sprints[0], false);
  });

  it('places tasks, copies the business goal, and rolls effort up to the release', () => {
    const facts = buildSprintFacts({
      container: container(),
      pack: { businessGoals: [{ id: 'BG-1', name: 'Người dùng đăng nhập được' }] },
    });
    const expanded = expandSprintAssignment({
      sprints: facts.sprints,
      rawProposal: {
        sprints: [
          { id: 'S1', goal: 'Câu goal mới không được dùng', taskIds: ['T-1', 'T-2'] },
          { id: 'S2', taskIds: [] },
        ],
      },
      pbis: facts.pbis,
      allowLists: facts.allowLists,
      workItems: facts.workItems,
      businessGoals: facts.businessGoals,
    });
    const sprint = expanded.sprints.find((row) => row.id === 'S1');
    assert.deepEqual(sprint.taskIds, ['T-1', 'T-2']);
    assert.equal(sprint.goal, 'Người dùng đăng nhập được');
    assert.equal(sprint.effortHours, 8);
    assert.equal(sprint.summary.includes('Form đăng nhập'), true);
    assert.equal(String(sprint.goal).includes('Câu goal mới'), false);

    const plan = applyAllocationToSchedulePlan(container().planning.schedulePlan, expanded);
    assert.deepEqual(plan.releases[0].taskIds, ['T-1', 'T-2']);
    assert.equal(plan.releases[0].effortHours, 8);
    assert.equal(plan.releases[0].name, 'Release 1');
  });

  it('keeps a valid task placement when capacity and dependency evidence are missing', () => {
    const facts = buildSprintFacts({
      container: container(),
      pack: { businessGoals: [{ id: 'BG-1', name: 'Người dùng đăng nhập được' }] },
    });
    const expanded = expandSprintAssignment({
      sprints: facts.sprints,
      rawProposal: { sprints: [{ id: 'S1', taskIds: ['T-1'] }, { id: 'S2', taskIds: ['T-2'] }] },
      allowLists: facts.allowLists,
      workItems: facts.workItems,
      businessGoals: facts.businessGoals,
    });
    const validation = validateSprintAllocation({ expanded, facts });
    assert.equal(validation.status, 'validated');
    assert.equal(facts.capacityEvidence === 'present', false);
  });
});
