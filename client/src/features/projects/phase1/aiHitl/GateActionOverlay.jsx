import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';

/**
 * Blocking wait while a Gate 1 / Gate 2 approve request is in flight.
 * Portaled to document.body. Default z-[80] stays under review note dialogs
 * (z-[10050]) so a force-reason prompt stays usable.
 * `coverDialogs` lifts above ConfirmDialog — used when the phase-2 confirm
 * dialog would otherwise hide “Đang chuyển sang phase 2…”.
 */
export default function GateActionOverlay({ message, hint, coverDialogs = false }) {
  if (!message || typeof document === 'undefined') return null;

  const layer = coverDialogs ? 'z-[10060]' : 'z-[80]';

  return createPortal(
    <div
      className={`fixed inset-0 ${layer} flex items-center justify-center bg-background/80 backdrop-blur-sm`}
      role="alertdialog"
      aria-modal="true"
      aria-busy="true"
      aria-live="polite"
      aria-label={message}
    >
      <div className="mx-4 w-full max-w-sm rounded-2xl border border-border bg-card p-8 shadow-lg">
        <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" aria-hidden />
        <p className="mt-4 text-center text-base font-semibold text-foreground">{message}</p>
        {hint ? <p className="mt-1.5 text-center text-sm text-muted-foreground">{hint}</p> : null}
      </div>
    </div>,
    document.body
  );
}
