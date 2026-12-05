import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import MotionProvider from '../../../../motion/MotionProvider';
import MotionPresence from '../../../../motion/primitives/MotionPresence';
import { motionBackdrop, motionModalPanel } from '../../../../motion/overlayMotion';
import useOverlayScrollLock from '../../../../motion/useOverlayScrollLock';
import MonitorRunLoadingCard from './MonitorRunLoadingCard';
import MonitorActivityLog from './MonitorActivityLog';

/** Wall clock from run start; otherwise the longer of server elapsed and time since the modal opened. */
function resolveOverlayElapsedMs({ elapsedMs, startedAt, localNow, openedAt }) {
  const started = Number(startedAt);
  if (Number.isFinite(started) && started > 0) {
    return Math.max(0, localNow - started);
  }
  const parent = Number(elapsedMs);
  const local = openedAt > 0 ? Math.max(0, localNow - openedAt) : 0;
  if (Number.isFinite(parent) && parent > local) return parent;
  return local;
}

/**
 * Blocking progress while WHAT/HOW AI run is in-flight.
 * Portal + Motion enter/exit — z-[10050] above shell nav rail.
 */
export default function AiRunProgressOverlay({
  open,
  phaseLabel,
  done = 0,
  total = 0,
  heroText,
  currentIds = [],
  showSpinner = true,
  elapsedMs = null,
  startedAt = null,
  activityLog = [],
  executionEvents = [],
  t,
}) {
  const isOpen = Boolean(open);
  const { release } = useOverlayScrollLock(isOpen);
  const openedAtRef = useRef(0);
  const [localNow, setLocalNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen) {
      openedAtRef.current = 0;
      return undefined;
    }
    const started = Date.now();
    openedAtRef.current = started;
    setLocalNow(started);
    const id = window.setInterval(() => setLocalNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  if (typeof document === 'undefined') return null;

  const shownElapsedMs = resolveOverlayElapsedMs({
    elapsedMs,
    startedAt,
    localNow: isOpen ? Date.now() : localNow,
    openedAt: openedAtRef.current,
  });

  const ariaLabel = String(heroText || phaseLabel || '').trim() || 'AI';

  return createPortal(
    <MotionProvider>
    <MotionPresence open={isOpen} onExitComplete={release}>
      <motion.div
        key="ai-run-progress"
        className="fixed inset-0 z-[10050] flex items-center justify-center p-4 vh-motion-respect"
        data-testid="ai-run-progress-overlay"
        role="alertdialog"
        aria-modal="true"
        aria-busy="true"
        aria-label={ariaLabel}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <motion.div
          className="absolute inset-0 bg-background/80 backdrop-blur-sm"
          aria-hidden
          {...motionBackdrop}
        />
        <motion.div
          className="relative mx-auto flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-lg"
          {...motionModalPanel}
        >
          <MonitorRunLoadingCard
            phaseLabel={phaseLabel}
            done={done}
            total={total}
            heroText={heroText}
            currentIds={currentIds}
            showSpinner={showSpinner}
            elapsedMs={isOpen ? shownElapsedMs : null}
            t={t}
            variant="overlay"
          />
          <MonitorActivityLog
            entries={activityLog}
            executionEvents={executionEvents}
            t={t}
            active={isOpen}
          />
        </motion.div>
      </motion.div>
    </MotionPresence>
    </MotionProvider>,
    document.body
  );
}
