/**
 * Binds the HOW tool currently executing so context assembly can report
 * which part it is preparing, including overlapping parallel tools.
 */
const { AsyncLocalStorage } = require('async_hooks');

const howToolActivity = new AsyncLocalStorage();

function runWithHowToolActivity(ctx, fn) {
  return howToolActivity.run(ctx, fn);
}

async function reportHowToolActivity(node) {
  const ctx = howToolActivity.getStore();
  if (!ctx || typeof ctx.onProgress !== 'function') return;
  const tool = String(ctx.tool || '').trim();
  const tools = Array.isArray(ctx.tools) && ctx.tools.length ? ctx.tools : tool ? [tool] : [];
  const activityNode = node === 'context' && tool ? `context:${tool}` : node;
  try {
    const { ACTIVITY_KINDS, buildActivity } = require('../run/activityLog');
    await ctx.onProgress({
      node: activityNode,
      phase: ctx.phase || 'how',
      tool: tool || null,
      tools,
      activity: buildActivity(ACTIVITY_KINDS.analyzing, {
        agents: tools.length ? tools : tool ? [tool] : [],
      }),
    });
  } catch {
    /* Progress is presentation; the tool still runs. */
  }
}

module.exports = {
  runWithHowToolActivity,
  reportHowToolActivity,
};
