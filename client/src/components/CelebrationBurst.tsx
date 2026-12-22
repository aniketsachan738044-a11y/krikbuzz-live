import { useEffect, useRef } from 'react';

interface CelebrationBurstProps {
  kind: 'six' | 'four' | 'wicket' | null;
  triggerKey: number;
}

/**
 * Lightweight burst particle effect rendered over the 3D pitch on boundaries (4/6) and wickets.
 */
export function CelebrationBurst({ kind, triggerKey }: CelebrationBurstProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!kind || triggerKey === 0) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const w = Math.max(100, rect.width);
    const h = Math.max(100, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const palette =
      kind === 'wicket'
        ? ['#ef4444', '#f87171', '#ffffff', '#fb923c']
        : kind === 'six'
          ? ['#38bdf8', '#7dd3fc', '#ffffff', '#e0f2fe']
          : ['#facc15', '#fb923c', '#ffffff', '#fef08a'];

    const cx = w * 0.5;
    const cy = h * 0.42;
    const count = kind === 'six' ? 36 : 26;

    const sparks = Array.from({ length: count }, (_, i) => {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const speed = 2.0 + Math.random() * (kind === 'six' ? 4.4 : 3.2);
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.8,
        r: 1.8 + Math.random() * 2.4,
        color: palette[i % palette.length],
        life: 1,
      };
    });

    let rafId = 0;
    const frame = () => {
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      for (const s of sparks) {
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.08;
        s.vx *= 0.975;
        s.life -= 0.022;
        if (s.life > 0) {
          alive = true;
          ctx.globalAlpha = s.life;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r * s.life, 0, Math.PI * 2);
          ctx.fillStyle = s.color;
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (alive) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [kind, triggerKey]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 h-full w-full"
    />
  );
}
