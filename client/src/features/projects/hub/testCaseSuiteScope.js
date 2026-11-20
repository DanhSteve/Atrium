/**
 * Separate Phase 2 board QA vs Phase 3 output (planning catalog) test cases.
 */

/**
 * TC đầu ra từ kế hoạch (qualityPlan.catalogPlan) — Phase 3 UAT.
 * Không gồm TC gắn thẻ ad-hoc / TC-SIM trong lúc phát triển.
 */
export function isOutputSuiteTestCase(row) {
  if (!row || typeof row !== 'object') return false;
  const meta = row.meta && typeof row.meta === 'object' ? row.meta : {};
  if (meta.outputSuite === true) return true;
  if (String(meta.seedSource || '').trim() === 'qualityPlan.catalogPlan') return true;
  const code = String(row.code || '').trim();
  if (/^TC-SIM-/i.test(code)) return false;
  const ek = String(row.externalKey || '').trim();
  // Catalog keys: TC-001, TC-016…
  if (/^TC-\d{3,}$/i.test(ek)) return true;
  return false;
}

/**
 * @param {'board_qa'|'output'|string|null|undefined} forcedMode — tab/module chọn tường minh
 * @param {'development'|'qa_uat'|'release_handover'|string} deliveryPhase — fallback legacy
 * @returns {'board_qa'|'output'}
 */
export function resolveTestCaseSuiteMode(forcedMode, deliveryPhase = '') {
  const forced = String(forcedMode || '')
    .trim()
    .toLowerCase();
  if (forced === 'board_qa' || forced === 'output') return forced;
  // Legacy: không truyền forced → suy từ phase (tránh mất board QA khi chỉ còn 1 menu)
  const phase = String(deliveryPhase || '')
    .trim()
    .toLowerCase();
  if (phase === 'qa_uat' || phase === 'release_handover') return 'output';
  return 'board_qa';
}

export function filterTestCasesForSuiteMode(items, suiteMode) {
  const list = Array.isArray(items) ? items : [];
  if (suiteMode === 'output') {
    return list.filter((row) => isOutputSuiteTestCase(row));
  }
  // Board QA: exclude pure output-catalog orphans that are never for card queue
  // Keep linked + unlinked (catalog attach) — UI scopes by Ready-for-QA card.
  return list;
}
