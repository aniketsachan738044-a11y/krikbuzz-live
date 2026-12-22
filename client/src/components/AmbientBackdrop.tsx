import { useEffect, useRef } from 'react';

interface AmbientBackdropProps {
  pulseKind?: 'six' | 'four' | 'wicket' | null;
  pulseKey?: number;
}

/**
 * Lightweight GPU-friendly interactive depth backdrop (inspired by Vanta.js / Haikei / React Bits).
 * Renders soft monochrome drifting dust particles with gentle cursor parallax and subtle layered
 * stadium wave contours — automatically pauses under prefers-reduced-motion.
 */
export function AmbientBackdrop({ pulseKind = null, pulseKey = 0 }: AmbientBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pulseRef = useRef<{ kind: string | null; alpha: number }>({ kind: null, alpha: 0 });

  useEffect(() => {
    if (!pulseKind || !pulseKey) return;
    pulseRef.current = { kind: pulseKind, alpha: 0.45 };
  }, [pulseKind, pulseKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let pointerX = 0.5;
    let pointerY = 0.35;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    const particles = Array.from({ length: 42 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      z: 0.3 + ((i * 29) % 100) / 130, // depth factor for parallax
      r: 0.8 + (i % 3) * 0.55,
      vy: 0.00004 + (i % 5) * 0.000018,
      a: 0.14 + (i % 4) * 0.07,
    }));

    const onMove = (e: PointerEvent) => {
      pointerX = e.clientX / Math.max(1, width);
      pointerY = e.clientY / Math.max(1, height);
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      // Reactive event ambient glow (6 = cyan, 4 = gold, W = crimson)
      if (pulseRef.current.alpha > 0.01) {
        const color =
          pulseRef.current.kind === 'wicket'
            ? `rgba(239, 68, 68, ${pulseRef.current.alpha})`
            : pulseRef.current.kind === 'six'
              ? `rgba(56, 189, 248, ${pulseRef.current.alpha})`
              : `rgba(250, 204, 21, ${pulseRef.current.alpha})`;

        const grad = ctx.createRadialGradient(width * 0.5, height * 0.12, 0, width * 0.5, height * 0.12, width * 0.65);
        grad.addColorStop(0, color);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
        pulseRef.current.alpha *= 0.94;
      }

      // Soft depth particles drifting upward with gentle 3D cursor parallax (theme-aware!)
      const particleRgb =
        getComputedStyle(document.documentElement).getPropertyValue('--particle-rgb').trim() || '196, 181, 253';
      for (const p of particles) {
        p.y -= p.vy;
        if (p.y < -0.02) p.y = 1.02;

        const px = p.x * width + (0.5 - pointerX) * 42 * p.z;
        const py = p.y * height + (0.5 - pointerY) * 28 * p.z;

        ctx.beginPath();
        ctx.arc(px, py, p.r * p.z, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${particleRgb}, ${p.a * p.z * 1.25})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* Haikei-inspired layered monochrome stadium wave SVG */}
      <svg
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="absolute bottom-0 left-0 h-56 w-full opacity-[0.045]"
      >
        <path
          fill="#f4f4f5"
          d="M0,192L60,181.3C120,171,240,149,360,165.3C480,181,600,235,720,234.7C840,235,960,181,1080,160C1200,139,1320,149,1380,154.7L1440,160L1440,320L0,320Z"
        />
        <path
          fill="#a1a1aa"
          d="M0,256L80,245.3C160,235,320,213,480,224C640,235,800,277,960,272C1120,267,1280,213,1360,186.7L1440,160L1440,320L0,320Z"
        />
      </svg>

      {/* Subtle architectural perspective grid vanishing under hero */}
      <div className="ambient-grid absolute inset-x-0 top-0 h-[420px] opacity-[0.16]" />

      {/* Interactive 3D particle canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
