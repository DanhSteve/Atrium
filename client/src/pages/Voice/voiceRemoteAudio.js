export function clampVolumePct(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 100;
}

export async function applyRemoteAudioElement(el, { speakerOff, speakerVolume, speakerDeviceId }) {
  if (!el) return;
  el.muted = Boolean(speakerOff);
  el.volume = clampVolumePct(speakerVolume) / 100;
  const sinkId = String(speakerDeviceId || '').trim();
  if (sinkId && typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype) {
    try {
      await el.setSinkId(sinkId);
    } catch {
      /* fallback default output */
    }
  }
}

const pendingRemoteAudio = new Set();
let remoteAudioUnlockBound = false;

function retryPendingRemoteAudio() {
  remoteAudioUnlockBound = false;
  const elements = [...pendingRemoteAudio];
  pendingRemoteAudio.clear();
  elements.forEach((el) => {
    el.play?.().catch((err) => {
      console.warn('[voice] remote audio play failed', err?.message || err);
      pendingRemoteAudio.add(el);
    });
  });
  if (pendingRemoteAudio.size > 0) {
    armRemoteAudioUnlock();
  }
}

/** HTTPS chặn autoplay audio sau chuỗi await của mediasoup. Lần tương tác kế tiếp sẽ play. */
function armRemoteAudioUnlock() {
  if (remoteAudioUnlockBound || typeof document === 'undefined') return;
  remoteAudioUnlockBound = true;
  const once = () => {
    document.removeEventListener('pointerdown', once, true);
    document.removeEventListener('keydown', once, true);
    retryPendingRemoteAudio();
  };
  document.addEventListener('pointerdown', once, true);
  document.addEventListener('keydown', once, true);
}

export async function bindAndPlayRemoteAudio(el, stream, outputOpts) {
  if (!el || !stream) return;
  await applyRemoteAudioElement(el, outputOpts);
  if (el.srcObject !== stream) {
    el.srcObject = stream;
  }
  try {
    await el.play();
    pendingRemoteAudio.delete(el);
  } catch (err) {
    console.warn('[voice] remote audio play failed', err?.message || err);
    pendingRemoteAudio.add(el);
    armRemoteAudioUnlock();
  }
}
