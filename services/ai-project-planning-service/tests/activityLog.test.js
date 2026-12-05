const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  ACTIVITY_LOG_CAP,
  ACTIVITY_KINDS,
  FORBIDDEN_PHRASE_RE,
  activityLogSignature,
  buildActivityLogEntry,
  buildActivityLogEntriesForProgress,
  shouldAppendActivityLog,
  appendActivityLog,
  toPublicActivityLog,
} = require('../src/run/activityLog');

describe('activityLog', () => {
  it('builds analyzing entry from activity + tools', () => {
    const entry = buildActivityLogEntry(
      {
        node: 'call_tool',
        tool: 'WhatFrTool',
        tools: ['WhatFrTool'],
        activity: {
          kind: ACTIVITY_KINDS.analyzing,
          agents: ['WhatFrTool'],
          requirementIds: ['FR-01', 'FR-02'],
        },
      },
      {
        node: 'call_tool',
        tool: 'WhatFrTool',
        tools: ['WhatFrTool'],
      },
      new Date('2026-11-27T07:00:00.000Z')
    );
    assert.equal(entry.kind, 'analyzing');
    assert.deepEqual(entry.agents, ['WhatFrTool']);
    assert.deepEqual(entry.requirementIds, ['FR-01', 'FR-02']);
    assert.equal(entry.textKey, 'requirements.aiHitlActivity_analyzing');
    assert.equal(entry.at.toISOString(), '2026-11-27T07:00:00.000Z');
  });

  it('dedupes identical signatures', () => {
    const a = {
      kind: 'analyzing',
      agents: ['WhatFrTool'],
      requirementIds: ['FR-01'],
      textKey: 'requirements.aiHitlActivity_analyzing',
      label: null,
    };
    const b = { ...a };
    assert.equal(activityLogSignature(a), activityLogSignature(b));
    assert.equal(shouldAppendActivityLog(a, b), false);
  });

  it('caps append at ACTIVITY_LOG_CAP', () => {
    const seed = [];
    for (let i = 0; i < ACTIVITY_LOG_CAP + 5; i += 1) {
      seed.push({
        at: new Date(),
        kind: 'watch',
        agents: [],
        requirementIds: [],
        textKey: 'requirements.aiHitlActivity_watch',
        label: `n${i}`,
      });
    }
    const out = appendActivityLog([], seed);
    assert.equal(out.length, ACTIVITY_LOG_CAP);
    assert.equal(out[0].label, 'n5');
    assert.equal(out[out.length - 1].label, `n${ACTIVITY_LOG_CAP + 4}`);
  });

  it('strips forbidden rule slogans from label and public rows', () => {
    assert.match('Supervisor không viết hộ', FORBIDDEN_PHRASE_RE);
    const entry = buildActivityLogEntry(
      {
        node: 'selectTools',
        activity: {
          kind: ACTIVITY_KINDS.select_layer,
          label: 'Supervisor không viết hộ các miền này',
        },
      },
      { node: 'selectTools', tools: [] }
    );
    assert.equal(entry.label, null);

    const publicRows = toPublicActivityLog([
      {
        at: new Date(),
        kind: 'watch',
        agents: [],
        requirementIds: [],
        textKey: 'requirements.aiHitlActivity_watch',
        label: 'không tự chốt',
      },
      {
        at: new Date(),
        kind: 'assign',
        agents: ['WhatFrTool'],
        requirementIds: ['FR-01'],
        textKey: 'requirements.aiHitlActivity_assign',
        label: null,
      },
    ]);
    assert.equal(publicRows.length, 1);
    assert.equal(publicRows[0].kind, 'assign');
  });

  it('emits parallel analyzing line when emitParallel and 2+ agents', () => {
    const rows = buildActivityLogEntriesForProgress(
      {
        node: 'call_tool',
        tools: ['WhatFrTool', 'WhatBGTool'],
        activity: {
          kind: ACTIVITY_KINDS.watch,
          agents: ['WhatFrTool', 'WhatBGTool'],
          emitParallel: true,
        },
      },
      {
        node: 'call_tool',
        tools: ['WhatFrTool', 'WhatBGTool'],
      }
    );
    assert.equal(rows.length, 2);
    assert.equal(rows[0].kind, 'watch');
    assert.equal(rows[1].kind, 'analyzing');
    assert.equal(rows[1].textKey, 'requirements.aiHitlActivity_analyzing_parallel');
    assert.deepEqual(rows[1].agents, ['WhatFrTool', 'WhatBGTool']);
  });

  it('does not invent result-style labels', () => {
    const entry = buildActivityLogEntry(
      {
        node: 'call_tool',
        tool: 'WhatFrTool',
        activity: { kind: ACTIVITY_KINDS.analyzing, agents: ['WhatFrTool'] },
      },
      { node: 'call_tool', tool: 'WhatFrTool', tools: ['WhatFrTool'] }
    );
    assert.equal(entry.label, null);
    assert.doesNotMatch(String(entry.textKey || ''), /giữ|gộp|succeeded|failed/i);
  });
});
