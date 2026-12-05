/**
 * Normalize Quality LLM JSON.
 * qwen-flash-character often returns a bare test-case array, or one case object,
 * instead of `{ testCases }`.
 */

function isQualityCase(row) {
  return Boolean(
    row &&
      typeof row === 'object' &&
      !Array.isArray(row) &&
      (row.title || row.objective || Array.isArray(row.steps) || Array.isArray(row.sourceRefs))
  );
}

function casesOf(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return [];
  if (Array.isArray(row.testCases)) return row.testCases;
  if (Array.isArray(row.test_cases)) return row.test_cases;
  if (isQualityCase(row)) return [row];
  return [];
}

/**
 * @returns {object[]|null} cases when the payload is a known shape, including an intentional empty list.
 */
function readQualityLlmCases(data) {
  if (data == null || typeof data !== 'object') return null;
  if (Array.isArray(data)) {
    if (!data.length) return [];
    const cases = data.flatMap((item) => casesOf(item));
    return cases.length ? cases : null;
  }
  if (Array.isArray(data.testCases)) return data.testCases;
  if (Array.isArray(data.test_cases)) return data.test_cases;
  if (isQualityCase(data)) return [data];
  return null;
}

module.exports = {
  readQualityLlmCases,
};
