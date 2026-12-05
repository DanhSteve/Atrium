const { resolveCanonicalProjectRoleKey } = require('@enterprise/shared/config/masterData');

const ANALYSIS_VIEW_PERMISSION = 'analysis:view';

function expandRoleKey(raw) {
  const key = String(raw || '').trim().toLowerCase();
  if (!key) return [];
  const canonical = resolveCanonicalProjectRoleKey(key) || key;
  return canonical === key ? [key] : [key, canonical];
}

/**
 * Vai trò đã gán cho người trong cổng phân tích yêu cầu (gate what).
 * Cổng lập kế hoạch (how) không được thêm analysis:view ở đây.
 * @param {Map<string, { keys?: Set<string> }>} roleAssignments
 * @param {{ what?: string[] }} gateRoleKeys
 * @returns {string[]} canonical role keys
 */
function analysisRoleKeysToGrantView(roleAssignments, gateRoleKeys) {
  const whatList = Array.isArray(gateRoleKeys?.what) ? gateRoleKeys.what : [];
  const what = new Set();
  for (const raw of whatList) {
    for (const key of expandRoleKey(raw)) what.add(key);
  }
  if (!what.size || !roleAssignments || typeof roleAssignments.entries !== 'function') {
    return [];
  }

  const grant = new Set();
  for (const [, row] of roleAssignments.entries()) {
    const keys = row?.keys instanceof Set ? [...row.keys] : [];
    for (const raw of keys) {
      const variants = expandRoleKey(raw);
      if (!variants.some((key) => what.has(key))) continue;
      const canonical = variants[variants.length - 1];
      if (canonical) grant.add(canonical);
    }
  }
  return [...grant];
}

module.exports = {
  ANALYSIS_VIEW_PERMISSION,
  analysisRoleKeysToGrantView,
};
