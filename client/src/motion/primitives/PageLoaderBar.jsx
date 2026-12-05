import { motion } from 'motion/react';
import { motionTransitionSlow } from '../transitions.js';

/**
 * Thanh indeterminate — cùng ngôn ngữ FetchBar (translateX).
 * Reduced motion: đoạn tĩnh, không sweep (kể cả khi portal ra ngoài MotionProvider).
 */
export default function PageLoaderBar({
  className = '',
  label = 'Loading',
  fullWidth = false,
}) {
  const sizeClass = fullWidth ? 'h-1.5 w-full' : 'h-1 w-40';
  return (
    <div
      role="progressbar"
      aria-busy="true"
      aria-valuetext={label}
      data-testid="vh-page-loader-bar"
      className={`relative overflow-hidden rounded-full bg-primary/15 ${sizeClass} ${className}`.trim()}
    >
      <div
        className="absolute inset-y-0 left-0 w-2/5 rounded-full bg-primary motion-safe:hidden"
        aria-hidden
      />
      <motion.div
        className="h-full w-2/5 rounded-full bg-primary motion-reduce:hidden"
        initial={{ x: '-120%' }}
        animate={{ x: '280%' }}
        transition={{
          ...motionTransitionSlow,
          repeat: Infinity,
          ease: 'linear',
          duration: 1.15,
        }}
      />
    </div>
  );
}
