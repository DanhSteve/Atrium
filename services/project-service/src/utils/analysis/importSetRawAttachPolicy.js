/**
 * Who may attach Customer Requirement Raw to an Import Set draft.
 * BA (document_upload) always; project creator once when draft has no Raw yet.
 *
 * @param {{
 *   userId?: unknown,
 *   createdBy?: unknown,
 *   hasDocumentUpload?: boolean,
 *   hasRaw?: boolean,
 * }} input
 * @returns {{ allow: boolean, reason: 'document_upload'|'creator_first_raw'|'denied' }}
 */
function canAttachImportSetRaw(input = {}) {
  if (input.hasDocumentUpload) {
    return { allow: true, reason: 'document_upload' };
  }
  const userId = String(input.userId || '').trim();
  const createdBy = String(input.createdBy || '').trim();
  if (userId && createdBy && userId === createdBy && !input.hasRaw) {
    return { allow: true, reason: 'creator_first_raw' };
  }
  return { allow: false, reason: 'denied' };
}

module.exports = {
  canAttachImportSetRaw,
};
