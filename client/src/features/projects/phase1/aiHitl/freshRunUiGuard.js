/**
 * Guard Monitor UI during WHAT/HOW re-run start: poll may still return the previous
 * ready pack before the new run is visible.
 *
 * Also survives AiHitlWorkspace remount when navigate /ai-hitl/review → /ai-hitl
 * (awaitingFreshRun held in sessionStorage).
 */

export const PHASE_IN_FLIGHT = new Set([
  'pending',
  'running',
  'queued',
  'waiting_human',
  'waiting_external',
]);

const PHASE_TERMINAL = new Set([
  'ready',
  'completed',
  'confirmed',
  'failed',
  'error',
  'stopped',
  'incomplete',
  'cancelled',
]);

const AWAITING_STORAGE_PREFIX = 'atrium:aiHitl:awaitingFresh:';

/** Survives React remount even when packId is not yet on the URL. */
let memoryAwaitingFreshRun = null;
/** remoteRunId of the phase at the moment a re-run was requested. */
let memoryAwaitingBaselineRunId = '';

export function isPhaseInFlightStatus(status) {
  return PHASE_IN_FLIGHT.has(String(status || '').trim().toLowerCase());
}

/**
 * Statuses for which attachLiveRun omits liveRun on purpose.
 * `stopped` still fetches a live run, so a null liveRun there stays a soft miss.
 */
const LIVE_RUN_OMITTED_WHEN = new Set([
  'ready',
  'completed',
  'confirmed',
  'failed',
  'error',
  'incomplete',
  'cancelled',
]);

/**
 * Poll returned no liveRun while the local snapshot is still in-flight.
 * Drop it when the owning phase is already terminal for this run — otherwise
 * Monitor keeps the last spinner (meta gate / tool) after results are saved.
 * A phase that is still pending/running is a transient getRun miss: keep the snapshot.
 *
 * @param {object|null} pack
 * @param {object|null} prevLive
 */
function phaseStillRequestsLiveRun(meta) {
  if (!meta || typeof meta !== 'object') return false;
  const runId = String(meta.remoteRunId || meta.runId || '').trim();
  if (!runId) return false;
  const status = norm(meta.status);
  return (
    status === 'pending' ||
    status === 'running' ||
    status === 'stopped' ||
    status === 'waiting_human'
  );
}

export function shouldDropStickyLiveRun(pack, prevLive) {
  if (!prevLive || !isPhaseInFlightStatus(prevLive.status)) return false;
  const job = String(prevLive.job || '').trim();
  const runs = pack?.aiAnalysis?.phaseRuns || {};
  const metas = [];
  if (job === 'phase_what' || job === 'phase_how') {
    if (!runs[job]) return false;
    metas.push(runs[job]);
  } else {
    if (runs.phase_what) metas.push(runs.phase_what);
    if (runs.phase_how) metas.push(runs.phase_how);
    if (!metas.length) return false;
  }
  // Omission is authoritative whenever that phase is no longer in-flight,
  // including when the sticky snapshot still holds an older run id.
  return metas.every((meta) => !phaseStillRequestsLiveRun(meta));
}

function norm(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function phaseRunId(phaseMeta) {
  return String(phaseMeta?.remoteRunId || phaseMeta?.runId || '').trim();
}

function liveRunId(liveRun) {
  return String(liveRun?.runId || '').trim();
}

function awaitingStorageKey(packId) {
  const id = String(packId || '').trim();
  return id ? `${AWAITING_STORAGE_PREFIX}${id}` : '';
}

function decodeAwaiting(raw) {
  const text = String(raw || '').trim();
  if (text === 'what' || text === 'how') return { phase: text, baselineRunId: '' };
  const splitAt = text.indexOf(':');
  if (splitAt <= 0) return null;
  const phase = text.slice(0, splitAt);
  if (phase !== 'what' && phase !== 'how') return null;
  return { phase, baselineRunId: text.slice(splitAt + 1) };
}

function rememberAwaiting(phase, baselineRunId) {
  if (phase === 'how' || phase === 'what') {
    memoryAwaitingFreshRun = phase;
    if (baselineRunId !== undefined) {
      memoryAwaitingBaselineRunId = String(baselineRunId || '');
    }
    return;
  }
  memoryAwaitingFreshRun = null;
  memoryAwaitingBaselineRunId = '';
}

/** Survive remount when goMonitorTab navigates review → monitor. */
export function readStoredAwaitingFreshRun(packId) {
  if (memoryAwaitingFreshRun === 'how' || memoryAwaitingFreshRun === 'what') {
    return memoryAwaitingFreshRun;
  }
  const key = awaitingStorageKey(packId);
  if (!key || typeof sessionStorage === 'undefined') return null;
  try {
    const decoded = decodeAwaiting(sessionStorage.getItem(key));
    if (!decoded) return null;
    rememberAwaiting(decoded.phase, decoded.baselineRunId);
    return decoded.phase;
  } catch {
    return null;
  }
}

export function writeStoredAwaitingFreshRun(packId, phase, baselineRunId = undefined) {
  rememberAwaiting(phase, baselineRunId);
  const key = awaitingStorageKey(packId);
  if (!key || typeof sessionStorage === 'undefined') return;
  try {
    if (memoryAwaitingFreshRun) {
      sessionStorage.setItem(
        key,
        `${memoryAwaitingFreshRun}:${memoryAwaitingBaselineRunId}`
      );
    } else sessionStorage.removeItem(key);
  } catch {
    /* ignore quota / private mode */
  }
}

/**
 * True when poll payload shows a *new* run epoch — not a zombie liveRun left
 * "running"/"waiting_human" after the same phase already succeeded/failed.
 *
 * @param {object|null} prev — optimistic pack after onHowStarted / WHAT start
 * @param {object|null} next — fresh pack from API
 * @param {'what'|'how'} awaiting
 */
export function isFreshRunEpochVisible(prev, next, awaiting) {
  if (!awaiting || !next) return false;
  const phaseKey = awaiting === 'how' ? 'phase_how' : 'phase_what';
  const nextPhase = next?.aiAnalysis?.phaseRuns?.[phaseKey] || null;
  const nextPhaseStatus = norm(nextPhase?.status);
  const nextLive = next?.liveRun || null;
  const nextLiveStatus = norm(nextLive?.status);

  // BE stamped the phase as in-flight → new epoch accepted.
  if (isPhaseInFlightStatus(nextPhaseStatus)) return true;

  // Re-run finished before this client observed pending: remote id moved on
  // and the phase is already terminal, so the ready pack is the new result.
  const remote = phaseRunId(nextPhase);
  const baseline = memoryAwaitingBaselineRunId;
  if (
    remote &&
    baseline &&
    remote !== baseline &&
    PHASE_TERMINAL.has(nextPhaseStatus)
  ) {
    return true;
  }

  if (!isPhaseInFlightStatus(nextLiveStatus)) return false;

  // Live looks in-flight but phase is still terminal from the previous epoch.
  // Only release when live is clearly a newer run (id / startedAt).
  if (PHASE_TERMINAL.has(nextPhaseStatus)) {
    const liveId = liveRunId(nextLive);
    const phaseId = phaseRunId(nextPhase);
    if (liveId && phaseId && liveId !== phaseId) return true;

    const liveStarted = nextLive?.startedAt ? new Date(nextLive.startedAt).getTime() : NaN;
    const phaseEndedRaw =
      nextPhase?.completedAt || nextPhase?.finishedAt || nextPhase?.endedAt || null;
    const phaseEnded = phaseEndedRaw ? new Date(phaseEndedRaw).getTime() : NaN;
    if (
      Number.isFinite(liveStarted) &&
      Number.isFinite(phaseEnded) &&
      liveStarted > phaseEnded
    ) {
      return true;
    }

    return false;
  }

  return true;
}

function stampOptimisticPhase(next, awaiting) {
  const phaseKey = awaiting === 'how' ? 'phase_how' : 'phase_what';
  const nextAi = next?.aiAnalysis || {};
  const epochStartedAt = new Date().toISOString();
  return {
    ...next,
    aiAnalysis: {
      ...nextAi,
      ...(awaiting === 'how' ? { planning: undefined } : {}),
      phaseRuns: {
        ...(nextAi.phaseRuns || {}),
        [phaseKey]: {
          ...(nextAi.phaseRuns?.[phaseKey] || {}),
          status: 'pending',
          remoteRunId: null,
          error: null,
          pipelineStep: null,
          pipelineSubstep: null,
          startedAt: epochStartedAt,
        },
      },
    },
  };
}

/**
 * @param {object|null} prev
 * @param {object|null} next
 * @param {'what'|'how'|null} awaiting
 * @returns {{ pack: object|null, release: boolean }}
 */
export function protectPackDuringFreshRunAwait(prev, next, awaiting) {
  if (!awaiting) return { pack: next, release: true };

  if (isFreshRunEpochVisible(prev, next, awaiting)) {
    return { pack: next, release: true };
  }

  // Remount mid re-run: no optimistic prev — do NOT release on stale ready pack.
  if (!prev) {
    return { pack: stampOptimisticPhase(next, awaiting), release: false };
  }

  const phaseKey = awaiting === 'how' ? 'phase_how' : 'phase_what';
  const prevAi = prev.aiAnalysis || {};
  const nextAi = next?.aiAnalysis || {};
  const mergedAi = {
    ...nextAi,
    analyses: prevAi.analyses,
    phaseRuns: {
      ...(nextAi.phaseRuns || {}),
      [phaseKey]: prevAi.phaseRuns?.[phaseKey],
    },
  };
  if (awaiting === 'what') {
    mergedAi.gate1 = prevAi.gate1;
  } else {
    mergedAi.planning = prevAi.planning;
  }

  return {
    pack: {
      ...next,
      status: awaiting === 'what' ? prev.status : next.status,
      submittedBy: awaiting === 'what' ? prev.submittedBy : next.submittedBy,
      submittedAt: awaiting === 'what' ? prev.submittedAt : next.submittedAt,
      aiAnalysis: mergedAi,
    },
    release: false,
  };
}
