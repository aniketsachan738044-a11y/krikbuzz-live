import { useEffect, useState, type MouseEvent } from 'react';
import { RotateCcw, Eye, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { CelebrationBurst } from './CelebrationBurst';
import type { BallRecord, MatchScoreboard } from '../types';

type CameraMode = 'broadcast' | 'topdown' | 'stump';

interface StadiumStage3DProps {
  latestBall: BallRecord | null;
  scoreboard: MatchScoreboard | null;
}

const CAMERA_PRESETS: Record<CameraMode, { label: string; rx: number; ry: number; scale: number; tz: number }> = {
  broadcast: { label: 'Broadcast', rx: 56, ry: 0, scale: 0.98, tz: 0 },
  topdown: { label: 'Top-Down', rx: 8, ry: 0, scale: 0.92, tz: 0 },
  stump: { label: 'Stump Cam', rx: 68, ry: -6, scale: 1.08, tz: 12 },
};

function getTrajectory(ball: BallRecord | null): {
  path: string;
  color: string;
  glow: string;
  badge: string | null;
  badgeStyle: string;
  duration: string;
  kind: 'six' | 'four' | 'wicket' | 'extra' | 'run';
} {
  if (!ball) {
    return {
      path: 'M 200 185 Q 200 110 200 62',
      color: '#e4e4e7',
      glow: 'rgba(244,244,245,0.8)',
      badge: null,
      badgeStyle: '',
      duration: '1.1s',
      kind: 'run',
    };
  }
  if (ball.isWicket) {
    return {
      path: 'M 200 186 Q 194 128 200 66',
      color: '#ef4444',
      glow: 'rgba(239,68,68,0.9)',
      badge: 'WICKET!',
      badgeStyle: 'from-red-500 to-rose-700 border-red-300 shadow-red-500/60',
      duration: '0.68s',
      kind: 'wicket',
    };
  }
  if (ball.runsOffBat === 6) {
    const dir = ball.seq % 2 === 0 ? 355 : 45;
    return {
      path: `M 200 185 Q 200 120 200 72 Q ${(200 + dir) / 2} -24 ${dir} 22`,
      color: '#38bdf8',
      glow: 'rgba(56,189,248,0.95)',
      badge: 'MASSIVE SIX!',
      badgeStyle: 'from-sky-400 to-blue-600 border-sky-200 shadow-sky-400/60 text-slate-950',
      duration: '1.35s',
      kind: 'six',
    };
  }
  if (ball.runsOffBat === 4) {
    const dir = ball.seq % 2 === 0 ? 365 : 35;
    return {
      path: `M 200 185 Q 200 125 200 72 Q ${(200 + dir) / 2} 54 ${dir} 118`,
      color: '#facc15',
      glow: 'rgba(250,204,21,0.95)',
      badge: 'FOUR!',
      badgeStyle: 'from-amber-300 to-orange-500 border-amber-100 shadow-amber-400/60 text-slate-950',
      duration: '1.0s',
      kind: 'four',
    };
  }
  if (ball.extraType) {
    const wideX = ball.extraType === 'wide' ? (ball.seq % 2 === 0 ? 236 : 164) : 200;
    return {
      path: `M 200 186 Q ${wideX} 125 ${wideX} 58`,
      color: '#c084fc',
      glow: 'rgba(192,132,252,0.85)',
      badge: ball.extraType === 'wide' ? 'WIDE BALL' : 'NO BALL',
      badgeStyle: 'from-violet-500 to-purple-700 border-violet-300 shadow-violet-500/50',
      duration: '0.85s',
      kind: 'extra',
    };
  }
  const offset = ((ball.seq * 37) % 140) - 70;
  return {
    path: `M 200 185 Q 200 126 200 74 Q ${200 + offset / 2} 72 ${200 + offset} ${ball.runsOffBat === 0 ? 60 : 122}`,
    color: '#e4e4e7',
    glow: 'rgba(244,244,245,0.85)',
    badge: ball.runsOffBat >= 2 ? `${ball.runsOffBat} RUNS` : null,
    badgeStyle: 'from-zinc-100 to-zinc-300 border-white/70 shadow-white/30 text-zinc-950',
    duration: '0.9s',
    kind: 'run',
  };
}

export function StadiumStage3D({ latestBall, scoreboard }: StadiumStage3DProps) {
  const [camera, setCamera] = useState<CameraMode>('broadcast');
  const [dragTilt, setDragTilt] = useState({ rx: 0, ry: 0 });
  const [animKey, setAnimKey] = useState(0);
  const [showBurst, setShowBurst] = useState(false);

  const preset = CAMERA_PRESETS[camera];
  const traj = getTrajectory(latestBall);
  const active = scoreboard?.activeInnings;
  const maxOverRuns = Math.max(12, ...(active?.overTotals.map((o) => o.runs) ?? [12]));

  // Re-trigger 3D trajectory + celebration banner on every new live ball
  useEffect(() => {
    if (!latestBall) return;
    setAnimKey((k) => k + 1);
    if (traj.badge) {
      setShowBurst(true);
      const t = window.setTimeout(() => setShowBurst(false), 1950);
      return () => window.clearTimeout(t);
    }
    setShowBurst(false);
  }, [latestBall?.seq]);

  const onPointerMove = (e: MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setDragTilt({ rx: -py * 12, ry: px * 16 });
  };

  const resetTilt = () => setDragTilt({ rx: 0, ry: 0 });

  const replayBall = () => {
    setAnimKey((k) => k + 1);
    if (traj.badge) {
      setShowBurst(false);
      window.setTimeout(() => setShowBurst(true), 20);
      window.setTimeout(() => setShowBurst(false), 1950);
    }
  };

  const accentGlow =
    traj.kind === 'wicket' && showBurst
      ? 'rgba(239, 68, 68, 0.35)'
      : traj.kind === 'six' && showBurst
        ? 'rgba(56, 189, 248, 0.35)'
        : traj.kind === 'four' && showBurst
          ? 'rgba(250, 204, 21, 0.32)'
          : 'rgba(255, 255, 255, 0.14)';

  return (
    <section
      aria-label="Interactive 3D stadium ball tracker"
      className="card-3d rounded-3xl p-3 sm:p-4"
    >
      {/* Top control strip */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-white/15 text-zinc-100 border border-white/30">
            <Eye className="h-3.5 w-3.5" />
          </span>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-white">
              3D Live Pitch Tracker
            </h2>
            <p className="text-[10px] text-zinc-400">Move cursor to orbit · Reacts live to every ball</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-xl border border-white/20 bg-black/45 p-0.5">
            {(Object.keys(CAMERA_PRESETS) as CameraMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setCamera(mode)}
                className={`relative rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors ${
                  camera === mode ? 'text-zinc-950' : 'text-zinc-300 hover:text-white'
                }`}
              >
                {camera === mode && (
                  <motion.span
                    layoutId="camera-preset-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-zinc-100 shadow-sm"
                  />
                )}
                <span className="relative z-10">{CAMERA_PRESETS[mode].label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={replayBall}
            title="Replay last delivery animation"
            aria-label="Replay last delivery animation"
            className="inline-flex items-center gap-1 rounded-xl border border-white/25 bg-white/[0.08] px-2.5 py-1.5 text-[10px] font-semibold text-zinc-100 transition hover:bg-white/15"
          >
            <RotateCcw className="h-3 w-3" />
            Replay
          </button>
        </div>
      </div>

      {/* 3D Stadium Viewport */}
      <div
        onMouseMove={onPointerMove}
        onMouseLeave={resetTilt}
        className="stadium-perspective relative h-52 w-full overflow-hidden rounded-2xl border border-white/20 bg-gradient-to-b from-[#141417] via-[#0f0f12] to-[#08080a] sm:h-60 cursor-grab active:cursor-grabbing"
        style={{
          boxShadow: `inset 0 0 65px ${accentGlow}`,
          transition: 'box-shadow 0.45s ease',
        }}
      >
        {/* Atmospheric stadium floodlight towers */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 left-[12%] h-36 w-36 rounded-full blur-3xl transition-colors duration-500"
          style={{ background: accentGlow }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 right-[12%] h-36 w-36 rounded-full blur-3xl transition-colors duration-500"
          style={{ background: accentGlow }}
        />
        {/* Subtle crowd tier light ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/60 to-transparent"
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(255,255,255,0.16) 1px, transparent 1px)',
            backgroundSize: '14px 10px',
            maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.45), transparent)',
            WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.45), transparent)',
          }}
        />

        {/* Rotating 3D Stadium Field Plane */}
        <div
          className="preserve-3d absolute inset-0 flex items-center justify-center"
          style={{
            transform: `rotateX(${preset.rx + dragTilt.rx}deg) rotateY(${preset.ry + dragTilt.ry}deg) scale(${preset.scale}) translateZ(${preset.tz}px)`,
            transition: dragTilt.rx === 0 && dragTilt.ry === 0 ? 'transform 520ms cubic-bezier(0.16, 1, 0.3, 1)' : 'transform 80ms ease-out',
          }}
        >
          {/* Oval field + boundary rope */}
          <div className="field-mow relative h-[220px] w-[380px] max-w-[96%] rounded-[50%] border-[3px] border-white/65 shadow-[0_30px_60px_rgba(0,0,0,0.85)]">
            {/* Outer glowing turf rim */}
            <div className="absolute -inset-2 rounded-[50%] border border-white/20" />
            {/* 30-yard inner circle */}
            <div className="absolute inset-x-[21%] inset-y-[18%] rounded-[50%] border border-dashed border-white/35" />

            {/* Central 22-yard cricket pitch */}
            <div className="pitch-surface absolute left-1/2 top-1/2 h-[126px] w-[36px] -translate-x-1/2 -translate-y-1/2 rounded-sm">
              {/* Popping creases */}
              <div className="absolute inset-x-[-6px] top-[16px] h-[1.5px] bg-white/85" />
              <div className="absolute inset-x-[-6px] bottom-[16px] h-[1.5px] bg-white/85" />

              {/* Batter-end 3D stumps */}
              <div className="absolute left-1/2 top-[11px] flex -translate-x-1/2 gap-[3px]">
                <span className="h-3.5 w-[2px] rounded-full bg-amber-100 shadow" />
                <span className="h-3.5 w-[2px] rounded-full bg-amber-100 shadow" />
                <span className="h-3.5 w-[2px] rounded-full bg-amber-100 shadow" />
                {traj.kind === 'wicket' && showBurst && (
                  <>
                    <span
                      key={`bl-${animKey}`}
                      className="animate-bail-left absolute -top-0.5 left-0 h-[2px] w-2.5 rounded bg-red-300"
                    />
                    <span
                      key={`br-${animKey}`}
                      className="animate-bail-right absolute -top-0.5 right-0 h-[2px] w-2.5 rounded bg-red-300"
                    />
                  </>
                )}
              </div>

              {/* Bowler-end stumps */}
              <div className="absolute bottom-[11px] left-1/2 flex -translate-x-1/2 gap-[3px]">
                <span className="h-3 w-[2px] rounded-full bg-amber-100/90" />
                <span className="h-3 w-[2px] rounded-full bg-amber-100/90" />
                <span className="h-3 w-[2px] rounded-full bg-amber-100/90" />
              </div>

              {/* Fielder dots around 30-yard circle */}
              <span className="absolute -left-24 top-4 h-2 w-2 rounded-full bg-sky-300/80 shadow-[0_0_6px_rgba(125,211,252,0.8)]" />
              <span className="absolute -right-24 top-6 h-2 w-2 rounded-full bg-sky-300/80 shadow-[0_0_6px_rgba(125,211,252,0.8)]" />
              <span className="absolute -left-28 bottom-5 h-2 w-2 rounded-full bg-sky-300/80 shadow-[0_0_6px_rgba(125,211,252,0.8)]" />
              <span className="absolute -right-24 bottom-3 h-2 w-2 rounded-full bg-sky-300/80 shadow-[0_0_6px_rgba(125,211,252,0.8)]" />
            </div>

            {/* Live animated shockwave ring on 4 / 6 / W */}
            {showBurst && (traj.kind === 'wicket' || traj.kind === 'six' || traj.kind === 'four') && (
              <div
                key={`sw-${animKey}`}
                className="animate-shockwave pointer-events-none absolute left-1/2 top-[34%] h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                style={{ borderColor: traj.color }}
              />
            )}

            {/* Animated SVG 3D Ball Trajectory Overlay */}
            <svg
              key={`traj-${animKey}`}
              viewBox="0 0 400 220"
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              <defs>
                <filter id="ballGlow" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              <path
                d={traj.path}
                fill="none"
                stroke={traj.color}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="6 6"
                opacity="0.88"
                filter="url(#ballGlow)"
              >
                <animate
                  attributeName="stroke-dashoffset"
                  from="60"
                  to="0"
                  dur={traj.duration}
                  repeatCount="1"
                />
              </path>

              <circle r="6" fill={traj.color} filter="url(#ballGlow)">
                <animateMotion dur={traj.duration} repeatCount="1" fill="freeze" path={traj.path} />
              </circle>
              <circle r="2.2" fill="#ffffff">
                <animateMotion dur={traj.duration} repeatCount="1" fill="freeze" path={traj.path} />
              </circle>
            </svg>
          </div>
        </div>

        {/* Celebration sparks canvas overlay on 4 / 6 / W */}
        <CelebrationBurst
          kind={showBurst && (traj.kind === 'six' || traj.kind === 'four' || traj.kind === 'wicket') ? traj.kind : null}
          triggerKey={animKey}
        />

        {/* Floating 3D celebration impact badge */}
        {showBurst && traj.badge && (
          <div
            key={`badge-${animKey}`}
            className={`animate-banner-pop pointer-events-none absolute left-1/2 top-5 z-20 inline-flex items-center gap-1.5 rounded-full border bg-gradient-to-r px-4 py-1 text-xs font-extrabold tracking-widest text-white shadow-2xl ${traj.badgeStyle}`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {traj.badge}
          </div>
        )}

        {/* Floating HUD player tags */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 z-10 flex items-end justify-between gap-2 text-[10px]">
          <div className="rounded-xl border border-white/15 bg-black/60 px-2.5 py-1 backdrop-blur-md">
            <span className="text-zinc-200">BAT: </span>
            <strong className="text-white">{latestBall?.batter ?? active?.striker ?? '—'}</strong>
          </div>
          {latestBall && (
            <div className="hidden rounded-xl border border-white/15 bg-black/60 px-2.5 py-1 backdrop-blur-md sm:block tabular-nums">
              <span className="text-zinc-200">{latestBall.overDisplay} · </span>
              <strong className="text-white">{latestBall.displayLabel}</strong>
            </div>
          )}
          <div className="rounded-xl border border-white/15 bg-black/60 px-2.5 py-1 backdrop-blur-md">
            <span className="text-sky-300/80">BOWL: </span>
            <strong className="text-white">{latestBall?.bowler ?? active?.currentBowler ?? '—'}</strong>
          </div>
        </div>
      </div>

      {/* Live Over-by-Over Momentum Bar Chart */}
      {active && active.overTotals.length > 0 && (
        <div className="mt-3 rounded-2xl border border-white/15 bg-black/35 px-3 py-2.5">
          <div className="mb-2 flex items-center justify-between text-[10px]">
            <span className="font-semibold uppercase tracking-wider text-zinc-400">
              Innings {active.innings} Momentum (runs/over)
            </span>
            <span className="text-zinc-200 tabular-nums">
              {active.overs} / {scoreboard?.oversPerInnings} ov
            </span>
          </div>
          <div className="flex items-end gap-2">
            {active.overTotals.map((ot) => {
              const pct = Math.max(12, Math.round((ot.runs / maxOverRuns) * 100));
              const hasWicket = ot.wickets > 0;
              return (
                <div key={ot.over} className="group flex flex-1 flex-col items-center gap-1">
                  <span className="text-[10px] font-bold leading-none text-zinc-100 tabular-nums">
                    {ot.runs}
                    {hasWicket && <span className="ml-0.5 text-red-400">•</span>}
                  </span>
                  <div className="relative h-8 w-full overflow-hidden rounded-t-lg bg-white/5">
                    <div
                      className={`absolute inset-x-0 bottom-0 rounded-t-lg transition-all duration-500 ${
                        hasWicket
                          ? 'bg-gradient-to-t from-red-600/80 to-amber-400'
                          : ot.runs >= 11
                            ? 'bg-gradient-to-t from-sky-600 to-cyan-300'
                            : 'bg-gradient-to-t from-zinc-500 to-zinc-200'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[9px] leading-none text-zinc-400 tabular-nums">Ov {ot.over}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
