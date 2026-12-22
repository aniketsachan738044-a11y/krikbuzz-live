import type { ReactNode, MouseEvent } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
} from 'motion/react';

interface TiltCard3DProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}

/**
 * Spring-physics 3D tilt glass card powered by `motion` (from GEMINI.md).
 * Tracks pointer position with smooth physical inertia and a specular spotlight sheen.
 */
export function TiltCard3D({ children, className = '', maxTilt = 4.5 }: TiltCard3DProps) {
  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);
  const sheenOpacity = useMotionValue(0);

  const smoothX = useSpring(mouseX, { stiffness: 260, damping: 24, mass: 0.4 });
  const smoothY = useSpring(mouseY, { stiffness: 260, damping: 24, mass: 0.4 });
  const smoothOpacity = useSpring(sheenOpacity, { stiffness: 220, damping: 26 });

  const rotateX = useTransform(smoothY, [0, 1], [maxTilt, -maxTilt]);
  const rotateY = useTransform(smoothX, [0, 1], [-maxTilt, maxTilt]);
  const glowX = useTransform(smoothX, (v) => `${(v * 100).toFixed(1)}%`);
  const glowY = useTransform(smoothY, (v) => `${(v * 100).toFixed(1)}%`);
  const sheenBg = useMotionTemplate`radial-gradient(380px circle at ${glowX} ${glowY}, rgba(var(--sheen-rgb), 0.18), transparent 58%)`;

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set((e.clientX - rect.left) / Math.max(1, rect.width));
    mouseY.set((e.clientY - rect.top) / Math.max(1, rect.height));
    sheenOpacity.set(1);
  };

  const handleLeave = () => {
    mouseX.set(0.5);
    mouseY.set(0.5);
    sheenOpacity.set(0);
  };

  return (
    <motion.div
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`relative overflow-hidden ${className}`}
      style={{
        rotateX,
        rotateY,
        transformPerspective: 1050,
        transformStyle: 'preserve-3d',
        willChange: 'transform',
      }}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10"
        style={{ background: sheenBg, opacity: smoothOpacity }}
      />
      {children}
    </motion.div>
  );
}
