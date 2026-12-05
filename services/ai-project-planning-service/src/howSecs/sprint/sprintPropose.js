/**
 * LLM assigns existing WBS tasks into existing sprint windows.
 * Business goals and sprint goals are not authored here.
 */

const { isLlmEnabled } = require('../../runtime/ollamaGenerate');
const { invokeHowSemanticLlm } = require('../../engines/howSemanticLlm');
const { LLM_SHAPE } = require('./sprintSchema');
const { buildLlmSprintFacts } = require('./sprintFacts');

const SYSTEM_RULES = [
  'Bạn phân bổ các task đã có vào các sprint đã có. Business goal, cửa sổ sprint và cửa sổ release đã tồn tại. Không viết lại business goal, không tạo sprint goal, không tạo task, sprint hay release mới.',
  'Rules',
  '1. Mỗi task id trong ALLOW.taskIds nằm ở đúng một sprint id trong ALLOW.sprintIds.',
  '2. Chọn sprint theo dependency, thứ tự ưu tiên và business goal gắn với task (sourceBgIds). Task cùng story nên cùng sprint khi dependency và timebox cho phép.',
  '3. Release đã gom sprint bằng sprintIds. Không gán task thẳng vào release và không đổi ngày.',
  '4. Không ghi giờ, capacity, ngày, hay câu goal. Thiếu effort hoặc capacity thì vẫn xếp task và ghi openQuestions.',
  '5. Task không xếp được: đưa vào deferred với taskId, reasonCode và reason. Không bỏ im.',
  '6. Nếu VALIDATION_ERRORS có trong input: sửa phần lỗi, giữ phần đã hợp lệ.',
  '7. Trả về JSON đúng schema, không Markdown.',
  `Output ${JSON.stringify(LLM_SHAPE)}`,
].join(' ');

/**
 * Slim semantic for prompt — never include full layer.requiredData.
 */
function slimSemanticForPrompt(semantic = {}) {
  return {
    business: semantic.business || {},
    system: semantic.system || {},
    upstream: {
      sprintIds: semantic.upstream?.sprintIds || [],
      pbiIds: semantic.upstream?.pbiIds || [],
    },
  };
}

async function proposeSprintAllocation({
  semantic,
  facts,
  env,
  generateJsonFn,
  repairContext = null,
  timeoutMs = null,
} = {}) {
  if (!semantic) return { ok: false, skipped: true, meta: { fallbackReason: 'missing_SEMANTIC' } };
  if (!facts?.ok) return { ok: false, skipped: true, meta: { fallbackReason: 'semantic_incomplete' } };
  if (!isLlmEnabled(env)) return { ok: false, skipped: true, meta: { fallbackReason: 'LLM_off' } };

  const { languageInstruction } = require('../../semantic/buildSemanticDeriveContext');
  const system = [SYSTEM_RULES, languageInstruction(semantic.business?.locale || 'vi')].join(' ');
  const userParts = [
    `SEMANTIC=${JSON.stringify(slimSemanticForPrompt(semantic))}`,
    `FACTS=${JSON.stringify(buildLlmSprintFacts(facts))}`,
    `ALLOW=${JSON.stringify(facts.allowLists || {})}`,
    `SHAPE=${JSON.stringify(LLM_SHAPE)}`,
  ];
  if (repairContext) {
    userParts.push(`REPAIR=${JSON.stringify(repairContext)}`);
  }
  const llm = await invokeHowSemanticLlm({
    system,
    user: userParts.join('\n'),
    env,
    generateJsonFn,
    ...(timeoutMs != null ? { timeoutMs } : {}),
  });
  return llm.ok
    ? { ok: true, data: llm.data, meta: { llmCalls: 1, model: llm.meta?.model } }
    : { ok: false, data: null, meta: { ...llm.meta, llmCalls: 1 } };
}

/** @deprecated use proposeSprintAllocation */
async function proposeSprint(args) {
  return proposeSprintAllocation(args);
}

module.exports = {
  proposeSprintAllocation,
  proposeSprint,
  SYSTEM_RULES,
  slimSemanticForPrompt,
};
