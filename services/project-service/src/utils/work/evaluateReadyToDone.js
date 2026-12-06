/**
 * Pure rule: card sẵn sàng đề xuất Done khi đủ TC Pass + không bug open (DEC A2/A4).
 * @param {{ testCases?: object[], openBugs?: object[] }} input
 * @returns {{ ready: boolean, reason: string|null, passCount: number, totalActive: number, openBugCount: number }}
 */
function isActiveTestCase(tc) {
  if (!tc || tc.isActive === false) return false;
  const status = String(tc.status || '')
    .trim()
    .toLowerCase();
  if (status === 'obsolete') return false;
  return true;
}

function normalizeResult(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function readyToDoneNotReady(evaluation) {
  const messages = {
    no_active_test_cases: 'Task chưa có test case đang hoạt động.',
    not_all_passed: `Test case đã Pass ${evaluation.passCount}/${evaluation.totalActive}.`,
    open_bugs: `Còn ${evaluation.openBugCount} bug đang mở.`,
    auto_test_case_pending: 'Test case tự động chưa tạo xong. Kiểm tra trạng thái tạo TC trên thẻ.',
  };
  return Object.assign(
    new Error(messages[evaluation.reason] || 'Task chưa sẵn sàng chuyển sang Done.'),
    { statusCode: 409, errorCode: 'READY_TO_DONE_NOT_READY', details: evaluation }
  );
}

function evaluateReadyToDone({ testCases = [], openBugs = [] } = {}) {
  const active = (Array.isArray(testCases) ? testCases : []).filter(isActiveTestCase);
  const totalActive = active.length;
  const passCount = active.filter((tc) => normalizeResult(tc.lastResult) === 'pass').length;
  const openBugCount = (Array.isArray(openBugs) ? openBugs : []).filter(Boolean).length;

  if (totalActive < 1) {
    return {
      ready: false,
      reason: 'no_active_test_cases',
      passCount: 0,
      totalActive: 0,
      openBugCount,
    };
  }
  if (openBugCount > 0) {
    return {
      ready: false,
      reason: 'open_bugs',
      passCount,
      totalActive,
      openBugCount,
    };
  }
  if (passCount !== totalActive) {
    return {
      ready: false,
      reason: 'not_all_passed',
      passCount,
      totalActive,
      openBugCount: 0,
    };
  }
  return {
    ready: true,
    reason: null,
    passCount,
    totalActive,
    openBugCount: 0,
  };
}

module.exports = {
  evaluateReadyToDone,
  isActiveTestCase,
  readyToDoneNotReady,
};
