/** Reviewer gates must stamp a non-empty note (approve, request changes, reject). */
const REVIEWER_GATE_STATUSES = new Set([
  'ba_review',
  'tech_review',
  'pm_review',
  'po_review',
]);

export function isReviewerGateStatus(status) {
  return REVIEWER_GATE_STATUSES.has(String(status || '').trim().toLowerCase());
}
