/**
 * Empty FR proposal is a hard failure. Sheet rows must not stand in for the LLM list.
 * @param {object|null|undefined} frSem
 * @returns {{ code: string, message: string, retryable: false }|null}
 */
function frProposeFailure(frSem) {
  const fragmentItems = frSem?.proposalFragment?.items;
  const topItems = frSem?.items;
  const items = Array.isArray(fragmentItems)
    ? fragmentItems
    : Array.isArray(topItems)
      ? topItems
      : [];
  if (items.length) return null;

  const reason = String(
    frSem?.meta?.fallbackReason ||
      frSem?.proposalFragment?.meta?.frFromCrReason ||
      frSem?.coverage?.reason ||
      'missing_proposed_fr'
  ).trim();

  return {
    code: 'FR_PROPOSE_FAILED',
    retryable: false,
    message: `AI không đề xuất được FR (${reason}). Không dùng dòng trích xuất từ file.`,
  };
}

module.exports = { frProposeFailure };
