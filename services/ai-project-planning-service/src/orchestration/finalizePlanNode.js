/**
 * Graph-owned finalize — not LLM-selectable. Manifest refs only (RULE-PO-05 HITL after).
 */

const {
  runProjectPlanEngine,
  applyProjectPlanToContainer,
} = require('../engines/projectPlan');
const { succeededValidatedTools, latestExecutionByTool } = require('./toolExecutionContract');
const { isHowReadyForFinalize } = require('./computeEligibleHowTools');

function sectionRef(toolName, executions) {
  const row = latestExecutionByTool(executions).get(toolName);
  if (!row || row.status !== 'succeeded' || !row.outputValidated) return null;
  return {
    resultId: row.outputRef || `${toolName}:${row.inputHash}`,
    version: Number(row.attempt) || 1,
    executionId: row.executionId,
    inputHash: row.inputHash,
  };
}

/**
 * @param {object} state
 * @returns {object} state update
 */
function joinRiskScopes(container) {
  const byScope = container?.analyses?.riskByScope;
  if (!byScope || typeof byScope !== 'object') return container;
  const items = [];
  for (const scope of ['source', 'dependency']) {
    const rows = Array.isArray(byScope[scope]?.items) ? byScope[scope].items : [];
    for (const item of rows) {
      items.push({ ...item, sourceScope: item.sourceScope || scope });
    }
  }
  items.sort((left, right) => String(left.riskId || left.title || '').localeCompare(String(right.riskId || right.title || '')));
  return {
    ...container,
    analyses: {
      ...container.analyses,
      risk: {
        ...(container.analyses?.risk || {}),
        items,
        risks: items,
        joinedFrom: ['source', 'dependency'],
      },
    },
  };
}

function finalizePlanNode(state) {
  const joined = joinRiskScopes(state.container || {});
  const current = joined === state.container ? state : { ...state, container: joined };
  const executions = Array.isArray(current.toolExecutions) ? current.toolExecutions : [];
  const done = succeededValidatedTools(current);
  if (!isHowReadyForFinalize(current)) {
    const missing = ['WbsTool', 'DependencyTool', 'EffortTool', 'ScheduleTool'].filter(
      (n) => !done.has(n)
    );
    // Still publish the joined view. Gate 2 reads analyses.risk, and a blocked
    // finalize used to drop the container so scoped risks never reached the tab.
    return {
      container: joined,
      gapReport: {
        missing,
        hint: `finalizePlan blocked — missing validated sections: ${missing.join(', ')}`,
        gapType: 'MISSING_REQUIRED_SECTIONS',
        phase: 'how',
      },
      history: ['finalizePlan:blocked'],
    };
  }

  const container = current.container && typeof current.container === 'object' ? current.container : {};
  const engineResult = runProjectPlanEngine(container);
  const updated = applyProjectPlanToContainer(container, engineResult);

  const planVersion = `pv-${String(state.runId || 'run').slice(-8)}-${Date.now().toString(36)}`;
  const baseManifest = {
    planVersion,
    snapshotId: state.snapshotId || null,
    status: 'ready_for_review',
    sections: {
      wbs: sectionRef('WbsTool', executions),
      dependency: sectionRef('DependencyTool', executions),
      risk: sectionRef('RiskTool', executions),
      quality: sectionRef('QualityPlanTool', executions),
      schedule: sectionRef('ScheduleTool', executions),
    },
    generatedAt: new Date().toISOString(),
  };
  const { enrichPlanManifestWithRevisions } = require('../planningRevision/planManifest');
  const validationRunId =
    state.feasibility?.runId ||
    state.feasibilitySignal?.runId ||
    state.runId ||
    null;
  const manifest = enrichPlanManifestWithRevisions(baseManifest, updated, {
    validationRunId,
  });

  return {
    container: updated,
    planManifest: manifest,
    completeness: {
      ...(state.completeness || {}),
      ready: true,
      readyForGate2: true,
      planManifest: manifest,
    },
    history: [`finalizePlan:${planVersion}`],
  };
}

module.exports = {
  joinRiskScopes,
  finalizePlanNode,
  sectionRef,
};
