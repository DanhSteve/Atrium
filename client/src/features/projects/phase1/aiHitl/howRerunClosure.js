/**
 * FE preview of HOW selective re-run closure (server re-expands — SoT).
 * Mirror HOW_TOOL_DEPENDENCIES from APS howToolDag.
 */

export const HOW_REACT_CATALOG = Object.freeze([
  'WbsTool',
  'DependencyTool',
  'RiskTool',
  'QualityPlanTool',
  'EffortTool',
  'ScheduleTool',
]);

const HOW_TOOL_DEPENDENCIES = Object.freeze({
  WbsTool: Object.freeze([]),
  DependencyTool: Object.freeze(['WbsTool']),
  RiskTool: Object.freeze(['DependencyTool']),
  QualityPlanTool: Object.freeze(['RiskTool']),
  EffortTool: Object.freeze(['WbsTool', 'QualityPlanTool', 'RiskToolDependency']),
  ScheduleTool: Object.freeze(['DependencyTool', 'EffortTool']),
});

const TOOL_LABELS = Object.freeze({
  WbsTool: 'WBS',
  DependencyTool: 'Phụ thuộc',
  RiskTool: 'Rủi ro',
  QualityPlanTool: 'Chất lượng',
  EffortTool: 'Công sức',
  ScheduleTool: 'Lịch / Sprint',
});

/**
 * Result sections the user can re-run. Seeds are the tools that write that
 * section; resolveHowRerunClosure adds dependents. Mirror of
 * project-service howRerunClosure HOW_SECTION_TOOLS.
 * Phân công and Sprint/Release are both written by ScheduleTool.
 */
export const HOW_RERUN_SECTIONS = Object.freeze([
  { id: 'tasks', labelKey: 'requirements.gate2Section_tasks', fallback: 'WBS / Công việc', tools: Object.freeze(['WbsTool']) },
  { id: 'dependencies', labelKey: 'requirements.gate2Section_dependencies', fallback: 'Phụ thuộc', tools: Object.freeze(['DependencyTool']) },
  { id: 'risks', labelKey: 'requirements.gate2Section_risks', fallback: 'Rủi ro', tools: Object.freeze(['RiskTool']) },
  { id: 'quality', labelKey: 'requirements.gate2Section_quality', fallback: 'Chất lượng / Kiểm thử', tools: Object.freeze(['QualityPlanTool']) },
  { id: 'effort', labelKey: 'requirements.gate2Section_effort_roles', fallback: 'Công sức', tools: Object.freeze(['EffortTool']) },
  { id: 'assignments', labelKey: 'requirements.gate2Section_assignments', fallback: 'Phân công', tools: Object.freeze(['ScheduleTool']) },
  { id: 'releases', labelKey: 'requirements.gate2Section_releases', fallback: 'Sprint / Release', tools: Object.freeze(['ScheduleTool']) },
]);

const SECTION_TOOLS = Object.freeze(
  Object.fromEntries(HOW_RERUN_SECTIONS.map((section) => [section.id, section.tools]))
);

/**
 * @param {string[]} sectionIds
 * @returns {string[]} catalog-ordered seed tools
 */
export function toolsForHowSections(sectionIds) {
  const wanted = new Set();
  for (const raw of Array.isArray(sectionIds) ? sectionIds : []) {
    const tools = SECTION_TOOLS[String(raw || '').trim()];
    if (!tools) continue;
    for (const tool of tools) wanted.add(tool);
  }
  return HOW_REACT_CATALOG.filter((name) => wanted.has(name));
}

export function howToolLabel(toolName) {
  return TOOL_LABELS[toolName] || toolName;
}

function buildDependentIndex() {
  const index = new Map();
  for (const [toolName, prereqs] of Object.entries(HOW_TOOL_DEPENDENCIES)) {
    if (!index.has(toolName)) index.set(toolName, new Set());
    for (const dep of prereqs || []) {
      if (!index.has(dep)) index.set(dep, new Set());
      index.get(dep).add(toolName);
    }
  }
  return index;
}

/**
 * @param {string[]} seedTools
 * @returns {string[]}
 */
export function resolveHowRerunClosure(seedTools) {
  const known = new Set(HOW_REACT_CATALOG);
  const seeds = [];
  const seen = new Set();
  for (const raw of Array.isArray(seedTools) ? seedTools : []) {
    const name = String(raw || '').trim();
    if (!name || seen.has(name) || !known.has(name)) continue;
    seen.add(name);
    seeds.push(name);
  }
  if (!seeds.length) return [];

  const dependentsOf = buildDependentIndex();
  const closure = new Set(seeds);
  const queue = [...seeds];
  while (queue.length) {
    const cur = queue.shift();
    for (const child of dependentsOf.get(cur) || []) {
      if (closure.has(child)) continue;
      closure.add(child);
      queue.push(child);
    }
  }

  const orderIndex = new Map(HOW_REACT_CATALOG.map((n, i) => [n, i]));
  return [...closure].sort(
    (a, b) => (orderIndex.get(a) ?? 999) - (orderIndex.get(b) ?? 999)
  );
}
