/**
 * FE helpers for Wave-1 executionEvents (prefer over activityLog when present).
 */
import { formatExecutionEventLineRich } from './monitorLogFormat';

const STATE_LABELS = Object.freeze({
  pending: 'Chờ',
  running: 'Đang chạy',
  waiting_llm: 'Chờ LLM',
  tool: 'Đang chạy tool',
  retrying: 'Thử lại',
  needs_review: 'Cần duyệt',
  blocked: 'Bị chặn',
  completed: 'Xong',
  failed: 'Lỗi',
});

export function deriveAgentStatesFromExecutionEvents(events) {
  const list = Array.isArray(events) ? events : [];
  const states = {};
  for (const row of list) {
    const id = String(row?.agentId || (Array.isArray(row?.agents) && row.agents[0]) || '').trim();
    if (!id) continue;
    const type = String(row?.eventType || '').trim().toUpperCase();
    if (!type) continue;
    if (type === 'AGENT_FAILED' || (type === 'TOOL_EXECUTION_COMPLETED' && row.status === 'failed')) {
      states[id] = 'failed';
      continue;
    }
    if (type === 'AGENT_BLOCKED') {
      states[id] = 'blocked';
      continue;
    }
    if (type === 'AGENT_NEEDS_REVIEW') {
      states[id] = 'needs_review';
      continue;
    }
    if (type === 'AGENT_RETRYING') {
      states[id] = 'retrying';
      continue;
    }
    if (type === 'LLM_WAITING' || type === 'LLM_REQUEST_STARTED') {
      states[id] = 'waiting_llm';
      continue;
    }
    if (type === 'TOOL_EXECUTION_STARTED') {
      states[id] = 'tool';
      continue;
    }
    if (type === 'AGENT_COMPLETED' || type === 'TOOL_EXECUTION_COMPLETED') {
      states[id] = 'completed';
      continue;
    }
    if (
      type === 'AGENT_STARTED' ||
      type === 'AGENT_DISPATCHED' ||
      type === 'AGENT_WATCH'
    ) {
      if (states[id] !== 'completed' && states[id] !== 'failed') {
        states[id] = 'running';
      }
    }
  }
  return states;
}

export function formatExecutionEventLine(row, t) {
  return formatExecutionEventLineRich(row, t);
}

export function labelForAgentState(state, t) {
  const key = `requirements.aiHitlAgentState_${state}`;
  const fallback = STATE_LABELS[state] || state;
  return (typeof t === 'function' && t(key)) || fallback;
}

export function mergeLiveExecutionEvents(prevLog, nextLog) {
  const prev = Array.isArray(prevLog) ? prevLog : [];
  const next = Array.isArray(nextLog) ? nextLog : [];
  if (!prev.length) return next.slice();
  if (!next.length) return prev.slice();
  if (next.length >= prev.length) return next.slice();
  const prevLast = prev[prev.length - 1];
  const nextLast = next[next.length - 1];
  const prevAt = prevLast?.at ? new Date(prevLast.at).getTime() : 0;
  const nextAt = nextLast?.at ? new Date(nextLast.at).getTime() : 0;
  if (
    Number.isFinite(nextAt) &&
    Number.isFinite(prevAt) &&
    nextAt >= prevAt &&
    next.length === prev.length
  ) {
    return next.slice();
  }
  return prev.slice();
}
