const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { isSelfDocumentLibraryRead } = require('./permissions');

const ACTOR = '64b0000000000000000000aa';

function req(overrides = {}) {
  return {
    method: 'GET',
    originalUrl: '/api/documents',
    user: { id: ACTOR },
    query: { uploadedBy: ACTOR, projectId: '64b0000000000000000000cc' },
    ...overrides,
  };
}

describe('isSelfDocumentLibraryRead', () => {
  it('allows listing only the caller’s own documents', () => {
    assert.equal(isSelfDocumentLibraryRead(req(), 'file.file.download'), true);
  });

  it('still requires file.file.download for another owner or a single document', () => {
    assert.equal(
      isSelfDocumentLibraryRead(req({ query: { uploadedBy: '64b0000000000000000000bb' } }), 'file.file.download'),
      false
    );
    assert.equal(
      isSelfDocumentLibraryRead(req({ originalUrl: '/api/documents/doc1' }), 'file.file.download'),
      false
    );
    assert.equal(isSelfDocumentLibraryRead(req(), 'file.file.upload'), false);
  });
});
