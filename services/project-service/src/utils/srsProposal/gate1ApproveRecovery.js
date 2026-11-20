/**
 * Pack still waiting on PO, but a previous approve already stamped the pointer
 * submission APPROVED and then threw before pack.save().
 */
function canReusePrematureApprovedSubmission(packStatus) {
  return String(packStatus || '').trim().toLowerCase() === 'under_review';
}

module.exports = {
  canReusePrematureApprovedSubmission,
};
