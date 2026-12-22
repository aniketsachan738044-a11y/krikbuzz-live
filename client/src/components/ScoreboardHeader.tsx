import { Bell, BellOff, LogOut, Radio, Shield, User as UserIcon, Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ThemeSwitcher, type UiTheme } from './ThemeSwitcher';
import { TiltCard3D } from './TiltCard3D';
import type { ConnectionState } from '../lib/useLiveMatch';
import type { MatchScoreboard, MatchView, User } from '../types';

interface ScoreboardHeaderProps {
  matches: MatchView[];
  activeMatch: MatchView | null;
  scoreboard: MatchScoreboard | null;
  matchId: string;
  onSelectMatch: (id: string) => void;
  connection: ConnectionState;
  lastSeq: number;
  offlineSnapshotAt: string | null;
  user: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  pushEnabled: boolean;
  onTogglePush: () => void;
  theme: UiTheme;
  onThemeChange: (t: UiTheme) => void;
}

function ballBadgeClass(label: string, isWicket: boolean): string {
  if (isWicket) return 'bg-red-500 text-white border-red-400 shadow-red-500/30';
  if (label === '6') return 'bg-sky-500 text-slate-950 border-sky-300 shadow-sky-500/30';
  if (label === '4') return 'bg-amber-400 text-slate-950 border-amber-200 shadow-amber-400/30';
  if (label.startsWith('WD') || label.startsWith('NB')) return 'bg-violet-500/25 text-violet-200 border-violet-400/40';
  if (label === '0') return 'bg-white/5 text-zinc-200/60 border-white/10';
  return 'bg-white/15 text-zinc-400 border-white/35';
}

export function ScoreboardHeader({
  matches,
  activeMatch,
  scoreboard,
  matchId,
  onSelectMatch,
  connection,
  lastSeq,
  offlineSnapshotAt,
  user,
  onOpenAuth,
  onLogout,
  pushEnabled,
  onTogglePush,
  theme,
  onThemeChange,
}: ScoreboardHeaderProps) {
  const active = scoreboard?.activeInnings;
  const inn1 = scoreboard?.innings.find((i) => i.innings === 1);
  const strikerStats = active?.striker ? active.batters.find((b) => b.name === active.striker) : undefined;
  const nonStrikerStats = active?.nonStriker ? active.batters.find((b) => b.name === active.nonStriker) : undefined;
  const bowlerStats = active?.currentBowler ? active.bowlers.find((bw) => bw.name === active.currentBowler) : undefined;

  return (
    <header className="header-surface sticky top-0 z-30 border-b backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-3 py-2.5 sm:px-6 sm:py-3">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <img src="/icon.svg" alt="" className="h-8 w-8 shrink-0 rounded-xl shadow-md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-[family-name:var(--font-display)] text-base font-bold tracking-tight text-white sm:text-lg">
                  Krikbuzz <span className="text-zinc-400">Live</span>
                </h1>
                {connection === 'live' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-live-dot" />
                    Live
                  </span>
                )}
                {connection === 'reconnecting' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                    Syncing
                  </span>
                )}
                {connection === 'offline' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-red-400/35 bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-200">
                    <WifiOff className="h-2.5 w-2.5" />
                    Offline
                  </span>
                )}
              </div>
              <p className="hidden truncate text-[11px] text-zinc-400 sm:block">
                {activeMatch?.venue ?? 'Loading venue...'} · seq #{lastSeq}
                {scoreboard ? ` · Match #${scoreboard.round}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <ThemeSwitcher theme={theme} onChange={onThemeChange} />
            {/* Match selector */}
            {matches.length > 1 && (
              <label className="sr-only" htmlFor="match-selector">
                Select match
              </label>
            )}
            {matches.length > 1 && (
              <select
                id="match-selector"
                value={matchId}
                onChange={(e) => onSelectMatch(e.target.value)}
                className="max-w-[125px] rounded-xl border border-white/20 bg-black/40 px-2.5 py-1.5 text-xs font-medium text-zinc-100 focus:border-white/40 focus:outline-none sm:max-w-[200px]"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#141418]">
                    {m.teamAShort} vs {m.teamBShort} ({m.status})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={onTogglePush}
              title={pushEnabled ? 'Disable wicket push alerts' : 'Enable wicket push alerts'}
              aria-label={pushEnabled ? 'Disable wicket push alerts' : 'Enable wicket push alerts'}
              className={`rounded-xl border p-2 transition focus:outline-none focus:ring-2 focus:ring-white/60 ${
                pushEnabled
                  ? 'border-white/40 bg-white/15 text-zinc-100'
                  : 'border-white/20 bg-black/35 text-zinc-300 hover:text-white'
              }`}
            >
              {pushEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-1.5">
                <span className="hidden items-center gap-1.5 rounded-xl border border-white/20 bg-white/[0.07] px-2.5 py-1.5 text-xs font-medium text-zinc-200 md:inline-flex">
                  {user.role === 'admin' ? (
                    <Shield className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <UserIcon className="h-3.5 w-3.5 text-white" />
                  )}
                  {user.name}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="rounded-xl border border-white/20 bg-black/35 p-2 text-zinc-300 transition hover:border-red-400/40 hover:text-red-200 focus:outline-none focus:ring-2 focus:ring-white/60"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="btn-3d rounded-xl px-3 py-1.5 text-xs font-extrabold focus:outline-none focus:ring-2 focus:ring-white/60"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Offline PWA snapshot banner */}
        {offlineSnapshotAt && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-100">
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>
              Showing cached offline scorecard from {new Date(offlineSnapshotAt).toLocaleTimeString()}. Reconnecting automatically…
            </span>
          </div>
        )}

        {/* Broadcast Score Hero Strip (3D interactive tilt glass card + border beam) */}
        {scoreboard && active && (
          <TiltCard3D
            maxTilt={2.8}
            className="card-3d border-beam mt-2.5 rounded-2xl p-3 sm:p-4"
          >
            <div aria-live="polite" aria-atomic="false">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Primary score */}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="orb-3d rounded-md bg-gradient-to-br from-white to-zinc-200 px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-zinc-950">
                      {active.battingShort}
                    </span>
                    <div className="relative inline-flex overflow-hidden">
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.span
                          key={`${active.runs}-${active.wickets}`}
                          initial={{ y: -20, opacity: 0, scale: 0.92 }}
                          animate={{ y: 0, opacity: 1, scale: 1 }}
                          exit={{ y: 20, opacity: 0, scale: 0.92 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                          className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(255,255,255,0.22)] tabular-nums sm:text-4xl"
                        >
                          {active.runs}/{active.wickets}
                        </motion.span>
                      </AnimatePresence>
                    </div>
                    <span className="text-sm font-semibold text-zinc-200 tabular-nums sm:text-base">
                      ({active.overs} / {scoreboard.oversPerInnings} ov)
                    </span>
                  </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-zinc-200 tabular-nums">
                  <span>
                    CRR <strong className="text-white">{active.runRate.toFixed(2)}</strong>
                  </span>
                  {active.innings === 2 && inn1 && (
                    <span>
                      {inn1.battingShort} <strong className="text-white">{inn1.runs}/{inn1.wickets}</strong> ({inn1.overs})
                    </span>
                  )}
                  {scoreboard.target !== null && active.innings === 2 && active.requiredRuns !== null && !active.completed && (
                    <span className="text-amber-300">
                      Need <strong>{active.requiredRuns}</strong> off <strong>{active.requiredBalls}</strong> (RRR {active.requiredRunRate ?? 0})
                    </span>
                  )}
                  {scoreboard.resultText && (
                    <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                      {scoreboard.resultText}
                    </span>
                  )}
                </div>
              </div>

              {/* Active matchup compact chip with LIVE batter/bowler figures */}
              <div className="flex flex-col items-end gap-1 text-right text-xs">
                {active.striker && (
                  <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 text-zinc-100 tabular-nums">
                    <Radio className="h-3 w-3 shrink-0 text-red-400 animate-live-dot" />
                    <span className="font-semibold">
                      {active.striker}*{' '}
                      {strikerStats && (
                        <span className="font-normal text-zinc-300">
                          {strikerStats.runs}({strikerStats.balls})
                        </span>
                      )}
                    </span>
                    {nonStrikerStats && active.nonStriker && !nonStrikerStats.out && (
                      <span className="hidden text-zinc-400 sm:inline">
                        · {active.nonStriker} {nonStrikerStats.runs}({nonStrikerStats.balls})
                      </span>
                    )}
                    <span className="text-zinc-500">vs</span>
                    <span className="text-zinc-200">
                      {active.currentBowler}
                      {bowlerStats && (
                        <span className="ml-1 text-zinc-400">
                          {bowlerStats.wickets}/{bowlerStats.runs} ({bowlerStats.overs})
                        </span>
                      )}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 tabular-nums">
                  <Wifi className="h-3 w-3 text-white/80" />
                  <span>4s: {active.fours} · 6s: {active.sixes} · Ext: {active.extras}</span>
                </div>
                {/* Legal-ball progress dots for the current over */}
                <div
                  className="flex items-center gap-1 pt-0.5"
                  title={`${active.legalBalls % 6} of 6 legal balls bowled in current over`}
                >
                  <span className="mr-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Over {scoreboard.currentOverNumber}
                  </span>
                  {Array.from({ length: 6 }, (_, i) => {
                    const filled = i < (active.legalBalls % 6) || (active.legalBalls > 0 && active.legalBalls % 6 === 0 && active.completed);
                    return (
                      <span
                        key={i}
                        className={`h-2 w-2 rounded-full border transition-all duration-300 ${
                          filled
                            ? 'border-zinc-200 bg-white shadow-sm shadow-white/50'
                            : 'border-white/30 bg-black/40'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Recent balls ticker strip */}
            {active.recentBalls.length > 0 && (
              <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span className="mr-1 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Recent
                </span>
                {active.recentBalls.map((rb) => (
                  <span
                    key={rb.seq}
                    title={`Over ${rb.overDisplay}: ${rb.displayLabel}`}
                    className={`orb-3d inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border px-1.5 text-[11px] font-bold tabular-nums transition-transform hover:scale-110 ${ballBadgeClass(
                      rb.displayLabel,
                      rb.isWicket
                    )}`}
                  >
                    {rb.displayLabel}
                  </span>
                ))}
              </div>
            )}
            </div>
          </TiltCard3D>
        )}
      </div>
    </header>
  );
}
