/**
 * In-memory handoff of a chat File into Create Project wizard.
 * One-shot take(); F5 loses the file by design (no sessionStorage).
 */

import apiClient from '../../../services/api/apiClient';
import { resolveAttachmentReadUrl } from '../../../utils/orgChatMessageUtils';
import { buildProjectsNewPath } from '../../../utils/suitePathUtils';

const store = new Map();

function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * @param {File} file
 * @param {{ source?: string }} [meta]
 * @returns {string} handoff id
 */
export function putChatIntakeFile(file, meta = {}) {
  if (!file) return '';
  const id = newId();
  store.set(id, {
    file,
    source: String(meta.source || 'chat').trim() || 'chat',
    createdAt: Date.now(),
  });
  return id;
}

/**
 * @param {string} id
 * @returns {{ file: File, source: string } | null}
 */
export function takeChatIntakeFile(id) {
  const key = String(id || '').trim();
  if (!key || !store.has(key)) return null;
  const entry = store.get(key);
  store.delete(key);
  if (!entry?.file) return null;
  return {
    file: entry.file,
    source: String(entry.source || 'chat'),
  };
}

function attachmentNameCandidates(message) {
  const names = [
    message?.fileMeta?.originalName,
    message?.content,
    message?.fileMeta?.storagePath,
  ];
  return names
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .map((raw) => {
      const noQuery = raw.split('?')[0];
      const segment = noQuery.includes('/') ? noQuery.split('/').pop() : noQuery;
      return String(segment || '').trim().toLowerCase();
    });
}

/**
 * Excel (.xlsx) attachment — name from fileMeta, content caption, storage path, or OpenXML mime.
 * @param {object|null|undefined} message
 * @returns {boolean}
 */
export function isExcelChatAttachment(message) {
  if (!message) return false;
  if (attachmentNameCandidates(message).some((n) => n.endsWith('.xlsx'))) return true;
  const mime = String(message?.fileMeta?.mimeType || '').toLowerCase();
  return mime.includes('spreadsheetml.sheet');
}

/**
 * Resolve MinIO / chat storage path from a message fileMeta.
 * @param {object|null|undefined} message
 * @returns {string}
 */
export function resolveChatAttachmentStoragePath(message) {
  const sp = String(message?.fileMeta?.storagePath || '').trim();
  if (!sp || /^https?:\/\//i.test(sp)) return '';
  const normalized = sp.replace(/^\/+/, '');
  if (!/^(temp|tasks|chat|dm)\//.test(normalized)) return '';
  return normalized;
}

/**
 * Download chat attachment bytes as a File (storage object or signed URL).
 * @param {object} message
 * @returns {Promise<File>}
 */
export async function fetchChatAttachmentAsFile(message) {
  const name =
    String(message?.fileMeta?.originalName || '').trim() || 'Customer_Requirement_Raw.xlsx';
  const mime =
    String(message?.fileMeta?.mimeType || '').trim() ||
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const storagePath = resolveChatAttachmentStoragePath(message);

  let blob;
  if (storagePath) {
    const payload = await apiClient.get('/messages/storage/object', {
      params: { storagePath },
      responseType: 'blob',
      skipGlobalErrorHandling: true,
      skipNotFoundToast: true,
    });
    blob = payload instanceof Blob ? payload : payload?.data;
  } else {
    const url = resolveAttachmentReadUrl(message);
    if (!url) {
      const err = new Error('Missing attachment URL');
      err.errorCode = 'CHAT_ATTACHMENT_URL_MISSING';
      throw err;
    }
    const res = await fetch(url);
    if (!res.ok) {
      const err = new Error(`Download failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    blob = await res.blob();
  }

  if (!(blob instanceof Blob) || blob.size <= 0) {
    const err = new Error('Empty attachment');
    err.errorCode = 'CHAT_ATTACHMENT_EMPTY';
    throw err;
  }
  return new File([blob], name, { type: blob.type || mime });
}

/**
 * Put file in handoff store and navigate to create-project wizard.
 * @param {{ message: object, navigate: Function }} args
 * @returns {Promise<string>} handoff id
 */
export async function navigateCreateProjectFromChatFile({ message, navigate }) {
  const file = await fetchChatAttachmentAsFile(message);
  const handoffId = putChatIntakeFile(file, { source: 'chat' });
  navigate(buildProjectsNewPath('', { intakeHandoff: handoffId }));
  return handoffId;
}
