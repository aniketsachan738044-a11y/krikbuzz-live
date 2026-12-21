import { useState, type ReactNode, type MouseEvent } from 'react';

interface TiltCard3DProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}

/**
 * Lightweight hardware-accelerated 3D glass card with subtle pointer-tracking
 * perspective tilt and specular radial light sheen.
 */
export function TiltCard3D({ children, className = '', maxTilt = 4.5 }: TiltCard3DProps) {
  const [style, setStyle] = useState<{ rx: number; ry: number; gx: number; gy: number; active: boolean }>({
    rx: 0,
    ry: 0,
    gx: 50,
    gy: 50,
    active: false,
  });

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setStyle({
      rx: (0.5 - py) * maxTilt * 2,
      ry: (px - 0.5) * maxTilt * 2,
      gx: px * 100,
      gy: py * 100,
      active: true,
    });
  };

  const handleLeave = () => {
    setStyle((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  return (
    <div
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`relative overflow-hidden ${className}`}
      style={{
        transform: `perspective(1000px) rotateX(${style.rx.toFixed(2)}deg) rotateY(${style.ry.toFixed(2)}deg) translateZ(0)`,
        transition: style.active ? 'transform 90ms ease-out' : 'transform 380ms cubic-bezier(0.16, 1, 0.3, 1)',
        willChange: 'transform',
      }}
    >
      {/* Dynamic specular light sheen following cursor */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
        style={{
          opacity: style.active ? 1 : 0,
          background: `radial-gradient(360px circle at ${style.gx}% ${style.gy}%, rgba(167, 243, 208, 0.14), transparent 60%)`,
        }}
      />
      {children}
    </div>
  );
}
