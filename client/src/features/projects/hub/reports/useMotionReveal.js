import { useEffect, useState } from 'react';
import usePrefersReducedMotion from './usePrefersReducedMotion';

/**
 * Flip true after the first frame so a CSS transform can run from its hidden state.
 * Reduced motion starts revealed.
 */
export default function useMotionReveal() {
  const reduced = usePrefersReducedMotion();
  const [revealed, setRevealed] = useState(reduced);

  useEffect(() => {
    if (reduced) {
      setRevealed(true);
      return undefined;
    }
    const frame = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(frame);
  }, [reduced]);

  return revealed;
}
