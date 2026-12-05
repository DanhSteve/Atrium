/**
 * Binds the HOW tool currently executing so context assembly can report
 * which part it is preparing, including overlapping parallel tools.
 */
const { AsyncLocalStorage } = require('async_hooks');

const howToolActivity = new AsyncLocalStorage();

/** Live Monitor ticks while a long tool/LLM call is in flight (ms). */
const ACTIVITY_HEARTBEAT_MS = 4000;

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

/**
 * Keep activityLog moving during long awaits so FE poll sees progress mid-tool.
 * @param {Function|null|undefined} onProgress
 * @param {{ node?: string, phase?: string, tool?: string, tools?: string[], requirementIds?: string[] }} base
 * @param {() => Promise<any>} fn
 * @param {{ intervalMs?: number }} [opts]
 */
async function runWithActivityHeartbeat(onProgress, base, fn, opts = {}) {
  if (typeof fn !== 'function') return undefined;
  if (typeof onProgress !== 'function') return fn();

  const intervalMs =
    opts.intervalMs != null
      ? Math.max(100, Number(opts.intervalMs) || ACTIVITY_HEARTBEAT_MS)
      : ACTIVITY_HEARTBEAT_MS;
  const tool = String(base?.tool || '').trim();
  const tools =
    Array.isArray(base?.tools) && base.tools.length
      ? base.tools.map((name) => String(name || '').trim()).filter(Boolean)
      : tool
        ? [tool]
        : [];
  const agents = tools.length ? tools : tool ? [tool] : [];
  const started = Date.now();
  const { ACTIVITY_KINDS, buildActivity } = require('../run/activityLog');

  const emitWatch = async () => {
    const elapsedSec = Math.max(1, Math.round((Date.now() - started) / 1000));
    try {
      await onProgress({
        node: base?.node || (tool ? 'call_tool' : 'watch'),
        phase: base?.phase || null,
        tool: tool || null,
        tools,
        executionEventType: 'LLM_WAITING',
        activity: buildActivity(ACTIVITY_KINDS.watch, {
          agents,
          requirementIds: base?.requirementIds,
          label: `${elapsedSec}s`,
        }),
      });
    } catch {
      /* presentation only */
    }
  };

  const timer = setInterval(() => {
    emitWatch().catch(() => {});
  }, intervalMs);

  try {
    return await fn();
  } finally {
    clearInterval(timer);
  }
}

module.exports = {
  ACTIVITY_HEARTBEAT_MS,
  runWithHowToolActivity,
  reportHowToolActivity,
  runWithActivityHeartbeat,
};
