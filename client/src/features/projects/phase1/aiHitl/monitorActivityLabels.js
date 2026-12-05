/**
 * Human-readable Monitor activity labels (BA/PO-facing), not raw engine ids.
 */

const TOOL_ACTIVITY = Object.freeze({
  WbsTool: {
    key: 'requirements.aiHitlMonitorActivity_WbsTool',
    fallback: 'Đang lập WBS…',
  },
  DependencyTool: {
    key: 'requirements.aiHitlMonitorActivity_DependencyTool',
    fallback: 'Đang phân tích phụ thuộc…',
  },
  ArchitectureTool: {
    key: 'requirements.aiHitlMonitorActivity_ArchitectureTool',
    fallback: 'Đang đề xuất kiến trúc…',
  },
  RiskTool: {
    key: 'requirements.aiHitlMonitorActivity_RiskTool',
    fallback: 'Đang đánh giá rủi ro…',
  },
  QualityPlanTool: {
    key: 'requirements.aiHitlMonitorActivity_QualityPlanTool',
    fallback: 'Đang lập kế hoạch kiểm thử…',
  },
  EffortTool: {
    key: 'requirements.aiHitlMonitorActivity_EffortTool',
    fallback: 'Đang ước lượng effort…',
  },
  SequencingTool: {
    key: 'requirements.aiHitlMonitorActivity_SequencingTool',
    fallback: 'Đang sắp thứ tự công việc…',
  },
  EmployeeMatchingTool: {
    key: 'requirements.aiHitlMonitorActivity_EmployeeMatchingTool',
    fallback: 'Đang ghép nhân sự…',
  },
  ScheduleTool: {
    key: 'requirements.aiHitlMonitorActivity_ScheduleTool',
    fallback: 'Đang lập lịch…',
  },
  DeployPlanTool: {
    key: 'requirements.aiHitlMonitorActivity_DeployPlanTool',
    fallback: 'Đang lập kế hoạch deploy…',
  },
  BacklogMapTool: {
    key: 'requirements.aiHitlMonitorActivity_BacklogMapTool',
    fallback: 'Đang lập backlog…',
  },
  ProjectPlanTool: {
    key: 'requirements.aiHitlMonitorActivity_ProjectPlanTool',
    fallback: 'Đang tổng hợp project plan…',
  },
  RequirementAnalysisTool: {
    key: 'requirements.aiHitlMonitorActivity_RequirementAnalysisTool',
    fallback: 'Đang phân tích yêu cầu…',
  },
  WhatFrTool: {
    key: 'requirements.aiHitlMonitorActivity_RequirementAnalysisTool',
    fallback: 'Đang phân tích yêu cầu…',
  },
  WhatBGTool: {
    key: 'requirements.aiHitlMonitorActivity_WhatBGTool',
    fallback: 'Đang derive mục tiêu nghiệp vụ…',
  },
  WhatBRTool: {
    key: 'requirements.aiHitlMonitorActivity_WhatBRTool',
    fallback: 'Đang derive quy tắc nghiệp vụ…',
  },
  WhatUCTool: {
    key: 'requirements.aiHitlMonitorActivity_WhatUCTool',
    fallback: 'Đang derive use case…',
  },
  WhatBPMTool: {
    key: 'requirements.aiHitlMonitorActivity_WhatBPMTool',
    fallback: 'Đang derive quy trình…',
  },
  WhatDataTool: {
    key: 'requirements.aiHitlMonitorActivity_WhatDataTool',
    fallback: 'Đang derive thực thể…',
  },
  WhatNFRTool: {
    key: 'requirements.aiHitlMonitorActivity_WhatNFRTool',
    fallback: 'Đang derive NFR…',
  },
  WhatScopeTool: {
    key: 'requirements.aiHitlMonitorActivity_WhatScopeTool',
    fallback: 'Đang derive phạm vi…',
  },
  WhatActorsTool: {
    key: 'requirements.aiHitlMonitorActivity_WhatActorsTool',
    fallback: 'Đang derive tác nhân…',
  },
  // ReAct phase nodes (WHAT/HOW) — keep legacy keys for older runs
  plan: {
    key: 'requirements.aiHitlMonitorActivity_plan',
    fallback: 'Đang lập kế hoạch tool…',
  },
  select: {
    key: 'requirements.aiHitlMonitorActivity_select',
    fallback: 'Đang chọn tool…',
  },
  selectTools: {
    key: 'requirements.aiHitlMonitorActivity_selectTools',
    fallback: 'Đang chọn tools planning…',
  },
  prepareWhat: {
    key: 'requirements.aiHitlMonitorActivity_understand',
    fallback: 'Đang chuẩn bị ngữ cảnh WHAT…',
  },
  prepareHowContext: {
    key: 'requirements.aiHitlMonitorActivity_prepareHowContext',
    fallback: 'Đang chuẩn bị ngữ cảnh HOW…',
  },
  finalizePlan: {
    key: 'requirements.aiHitlMonitorActivity_finalizePlan',
    fallback: 'Đang khóa project plan…',
  },
  feasibility: {
    key: 'requirements.aiHitlMonitorActivity_feasibility',
    fallback: 'Đang kiểm tra feasibility…',
  },
  runFrUnderstanding: {
    key: 'requirements.aiHitlMonitorActivity_RequirementAnalysisTool',
    fallback: 'Đang phân tích yêu cầu…',
  },
  enterTools: {
    key: 'requirements.aiHitlMonitorActivity_enterTools',
    fallback: 'Đang chạy tool…',
  },
  call_tool: {
    key: 'requirements.aiHitlMonitorActivity_call_tool',
    fallback: 'Đang gọi tool…',
  },
  observe: {
    key: 'requirements.aiHitlMonitorActivity_observe',
    fallback: 'Đang quan sát kết quả tool…',
  },
  assemble: {
    key: 'requirements.aiHitlMonitorActivity_assemble',
    fallback: 'Đang tổng hợp kết quả…',
  },
  evaluateLocal: {
    key: 'requirements.aiHitlMonitorActivity_evaluateLocal',
    fallback: 'Đang đánh giá đủ thông tin…',
  },
  metaGate: {
    key: 'requirements.aiHitlMonitorActivity_metaGate',
    fallback: 'Đang kiểm tra sẵn sàng Gate 1…',
  },
  // Legacy node id
  finalizeMeta: {
    key: 'requirements.aiHitlMonitorActivity_metaGate',
    fallback: 'Đang kiểm tra sẵn sàng Gate 1…',
  },
  scoreCompleteness: {
    key: 'requirements.aiHitlMonitorActivity_scoreCompleteness',
    fallback: 'Đang chấm đủ artifact…',
  },
  gateTools: {
    key: 'requirements.aiHitlMonitorActivity_gateTools',
    fallback: 'Đang tổng hợp engine…',
  },
});

function labelOf(t, key, fallback) {
  const value = typeof t === 'function' ? t(key) : '';
  return value || fallback;
}

/**
 * @param {string|null|undefined} toolName
 * @param {function} t
 * @returns {string}
 */
function toolShortLabel(toolName, t) {
  const tool = String(toolName || '').trim();
  const howStepKey = `requirements.aiHitlHowStep_${tool}`;
  const howLabel = typeof t === 'function' ? t(howStepKey) : '';
  if (howLabel && howLabel !== howStepKey) return howLabel;
  return tool;
}

/**
 * Activity line for one tool, or every tool started in the current HOW layer.
 * @param {string[]|string|null|undefined} toolNames
 * @param {function} t
 */
export function formatMonitorLayerActivity(toolNames, t) {
  const names = (Array.isArray(toolNames) ? toolNames : [toolNames])
    .map((name) => String(name || '').trim())
    .filter(Boolean);
  if (names.length <= 1) return formatMonitorToolActivity(names[0], t);
  const labels = names.map((name) => toolShortLabel(name, t)).join(', ');
  return (
    labelOf(t, 'requirements.aiHitlMonitorActivityLayer', 'Đang chạy cùng lúc: {labels}').replace(
      '{labels}',
      labels
    ) || `Đang chạy cùng lúc: ${labels}`
  );
}

export function formatMonitorToolActivity(toolName, t) {
  const tool = String(toolName || '').trim();
  if (!tool) {
    return labelOf(t, 'requirements.aiHitlMonitorProcessing', 'Đang xử lý…');
  }

  const mapped = TOOL_ACTIVITY[tool];
  if (mapped) {
    return labelOf(t, mapped.key, mapped.fallback);
  }

  const howStepKey = `requirements.aiHitlHowStep_${tool}`;
  const howLabel = typeof t === 'function' ? t(howStepKey) : '';
  if (howLabel && howLabel !== howStepKey) {
    return (
      labelOf(t, 'requirements.aiHitlMonitorWorkingOn', 'Đang xử lý: {label}').replace(
        '{label}',
        howLabel
      ) || `Đang xử lý: ${howLabel}`
    );
  }

  return (
    labelOf(t, 'requirements.aiHitlMonitorCallingTool', 'Đang gọi tool: {tool}').replace(
      '{tool}',
      tool
    ) || `Đang gọi tool: ${tool}`
  );
}

/** Nodes whose name is the work itself, not a planning part receiving that work. */
const SELF_STEP_IDS = new Set([
  'prepareHowContext',
  'understand',
  'prepareWhat',
  'selectTools',
  'select',
  'plan',
  'assemble',
  'observe',
  'scoreCompleteness',
  'evaluateLocal',
  'finalizePlan',
  'feasibility',
]);

function stripTrailingEllipsis(text) {
  return String(text || '')
    .replace(/\s*[….]+$/u, '')
    .trim();
}

/**
 * Short name of the step/tool currently in flight (not the activity sentence).
 * @param {string|null|undefined} id
 * @param {function} t
 */
export function resolveMonitorPartLabel(id, t) {
  const raw = String(id || '').trim();
  if (!raw) return '';
  const keys = [`requirements.aiHitlHowStep_${raw}`, `requirements.phase1Substep_${raw}`];
  for (const key of keys) {
    const value = typeof t === 'function' ? t(key) : '';
    if (value && value !== key) return value;
  }
  return toolShortLabel(raw, t);
}

function uniquePartLabels(ids, t) {
  const labels = [];
  const seen = new Set();
  for (const id of ids) {
    const label = resolveMonitorPartLabel(id, t);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    labels.push(label);
  }
  return labels;
}

function joinPartLabels(labels, t) {
  if (labels.length <= 1) return labels[0] || '';
  const andWord = labelOf(t, 'requirements.aiHitlMonitorPartAnd', 'và');
  if (labels.length === 2) return `${labels[0]} ${andWord} ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')} ${andWord} ${labels[labels.length - 1]}`;
}

/**
 * Heading: which catalog step is running now.
 * @param {string[]|null|undefined} currentIds
 * @param {function} t
 */
export function resolveMonitorCurrentPartLabel(currentIds, t) {
  const ids = (Array.isArray(currentIds) ? currentIds : [])
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  return joinPartLabels(uniquePartLabels(ids, t), t);
}

function fillPartsTemplate(t, key, fallback, parts) {
  const joined = parts.filter(Boolean).join(', ');
  if (!joined) return '';
  return labelOf(t, key, fallback).replace('{parts}', joined);
}

/**
 * Sentence follows the nodes actually in flight.
 * Context work names those parts. Other work keeps that node's own verb,
 * and names the part when the verb does not already include it.
 * @param {string} baseText
 * @param {string[]|null|undefined} currentIds
 * @param {function} t
 * @param {{ kind?: string|null }} [activity]
 */
export function composeMonitorHeroText(baseText, currentIds, t, activity = null) {
  const ids = (Array.isArray(currentIds) ? currentIds : [])
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  const targetIds = ids.filter((id) => !SELF_STEP_IDS.has(id));
  const targetLabels = uniquePartLabels(targetIds, t);
  const base = String(baseText || '').trim();

  if (activity?.kind === 'context' && targetLabels.length) {
    return (
      fillPartsTemplate(
        t,
        'requirements.aiHitlMonitorPreparingForParts',
        'Đang chuẩn bị ngữ cảnh cho phần {parts}',
        [joinPartLabels(targetLabels, t)]
      ) || base
    );
  }

  if (ids.length > 1 && targetLabels.length > 1) {
    return formatMonitorLayerActivity(targetIds, t);
  }

  const part = joinPartLabels(targetLabels.length ? targetLabels : uniquePartLabels(ids, t), t);
  if (!part || !base) return base;
  if (base.toLowerCase().includes(part.toLowerCase())) return base;
  if (ids.length === 1 && SELF_STEP_IDS.has(ids[0])) return base;

  const verb = stripTrailingEllipsis(base);
  return (
    labelOf(t, 'requirements.aiHitlMonitorActivityForPart', '{activity} cho phần {part}')
      .replace('{activity}', verb)
      .replace('{part}', part) || `${verb} cho phần ${part}`
  );
}

export { TOOL_ACTIVITY };
