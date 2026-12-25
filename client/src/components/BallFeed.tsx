import { useState } from 'react';
import { Sparkles, Trophy, Flame } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { BallRecord, InningsSummary, MatchScoreboard } from '../types';

interface BallFeedProps {
  balls: BallRecord[];
  scoreboard: MatchScoreboard | null;
  summaries: InningsSummary[];
}

function outcomeStyle(ball: BallRecord): string {
  if (ball.isWicket) return 'bg-red-500 text-white border-red-400';
  if (ball.runsOffBat === 6) return 'bg-sky-500 text-slate-950 border-sky-300';
  if (ball.runsOffBat === 4) return 'bg-amber-400 text-slate-950 border-amber-200';
  if (ball.extraType) return 'bg-violet-500/25 text-violet-200 border-violet-400/40';
  if (ball.totalRuns === 0) return 'bg-white/5 text-zinc-200/60 border-white/10';
  return 'bg-white/15 text-zinc-400 border-white/35';
}

export function BallFeed({ balls, scoreboard, summaries }: BallFeedProps) {
  const [subTab, setSubTab] = useState<'feed' | 'scorecard'>('feed');
  const currentRound = scoreboard?.round ?? 1;

  // Show newest deliveries first for the live feed
  const currentRoundBalls = [...balls]
    .filter((b) => b.round === currentRound)
    .sort((a, b) => b.seq - a.seq);

  const feedBalls = currentRoundBalls.length > 0 ? currentRoundBalls : [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <section aria-label="Live commentary and scorecard" className="space-y-3">
      {/* Sub-navigation */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-white/15 bg-black/35 p-1">
          {(['feed', 'scorecard'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setSubTab(tab)}
              className={`relative rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === tab ? 'text-zinc-950' : 'text-zinc-300 hover:text-white'
              }`}
            >
              {subTab === tab && (
                <motion.span
                  initial={false}
                  layoutId="feed-subtab-pill"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-zinc-100"
                />
              )}
              <span className="relative z-10">{tab === 'feed' ? 'Ball-by-Ball' : 'Full Scorecard'}</span>
            </button>
          ))}
        </div>
        <span className="text-[11px] text-zinc-400 tabular-nums">
          {feedBalls.length} balls loaded
        </span>
      </div>

      {/* G2: AI Innings Summary Cards */}
      {summaries.length > 0 && (
        <div className="space-y-2">
          {summaries.slice(0, 2).map((sum) => (
            <article
              key={`${sum.round}-${sum.innings}`}
              className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-500/10 to-[#18181c] p-3.5 shadow-md"
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Trophy className="h-3.5 w-3.5" />
                  Innings {sum.innings} Summary · Round #{sum.round}
                </div>
                <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  {sum.source === 'ai' ? 'AI Highlights' : 'Grounded Highlights'}
                </span>
              </div>
              <p className="text-sm font-semibold text-white">{sum.headline}</p>
              <ul className="mt-2 space-y-1">
                {sum.highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-zinc-200">
                    <Flame className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}

      {subTab === 'feed' ? (
        <div className="space-y-2">
          {feedBalls.length === 0 ? (
            <div className="rounded-2xl border border-white/15 bg-[#141418] p-8 text-center">
              <p className="text-sm font-medium text-zinc-200">Waiting for the first delivery…</p>
              <p className="mt-1 text-xs text-zinc-400">
                New balls stream live here every few seconds.
              </p>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {feedBalls.map((ball, idx) => (
                <motion.article
                  key={ball.seq}
                  layout
                  initial={{ opacity: 0, y: -14, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className={`card-3d card-3d-hover rounded-2xl p-3 ${
                    idx === 0 ? '!border-white/40' : ''
                  }`}
                >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1">
                    <span
                      className={`orb-3d inline-flex h-9 min-w-9 items-center justify-center rounded-full border px-1.5 text-xs font-extrabold tabular-nums transition-transform hover:scale-110 ${outcomeStyle(ball)}`}
                    >
                      {ball.displayLabel}
                    </span>
                    <span className="text-[10px] font-semibold text-zinc-400 tabular-nums">
                      {ball.overDisplay}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <p className="text-xs font-semibold text-zinc-100">
                        {ball.bowler} <span className="font-normal text-zinc-400">to</span> {ball.batter}
                      </p>
                      <div className="flex items-center gap-1.5">
                        {ball.commentarySource === 'ai' && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sky-300">
                            <Sparkles className="h-2.5 w-2.5" />
                            AI
                          </span>
                        )}
                        <span className="text-[10px] text-zinc-500 tabular-nums">#{ball.seq}</span>
                      </div>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-200 sm:text-[13px]">
                      {ball.commentary}
                    </p>
                    {!ball.isLegal && (
                      <span className="mt-1 inline-block rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-200">
                        Extra delivery · does not count as legal ball
                      </span>
                    )}
                  </div>
                </div>
              </motion.article>
              ))}
            </AnimatePresence>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {scoreboard?.innings.map((inn) => (
            <div
              key={inn.innings}
              className="overflow-hidden rounded-2xl border border-white/15 bg-[#141418]/90"
            >
              <div className="flex items-center justify-between border-b border-white/15 bg-white/[0.04] px-4 py-2.5">
                <h3 className="text-sm font-bold text-white">
                  {inn.battingTeam}{' '}
                  <span className="ml-1 font-normal text-zinc-300">Innings {inn.innings}</span>
                </h3>
                <span className="text-sm font-bold text-zinc-100 tabular-nums">
                  {inn.runs}/{inn.wickets} ({inn.overs})
                </span>
              </div>

              {/* Batting table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-zinc-400">
                    <tr>
                      <th className="px-4 py-2">Batter</th>
                      <th className="px-2 py-2 text-right">R</th>
                      <th className="px-2 py-2 text-right">B</th>
                      <th className="px-2 py-2 text-right">4s</th>
                      <th className="px-2 py-2 text-right">6s</th>
                      <th className="px-4 py-2 text-right">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10 tabular-nums">
                    {inn.batters.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-4 text-center text-zinc-500">
                          No batters yet.
                        </td>
                      </tr>
                    ) : (
                      inn.batters.map((b) => (
                        <tr key={b.name} className="hover:bg-white/[0.04]">
                          <td className="px-4 py-2">
                            <p className="font-medium text-zinc-100">
                              {b.name}
                              {!b.out && inn.striker === b.name && (
                                <span className="ml-1 text-white">*</span>
                              )}
                            </p>
                            <p className="text-[10px] text-zinc-400">
                              {b.out ? b.dismissal : 'not out'}
                            </p>
                          </td>
                          <td className="px-2 py-2 text-right font-bold text-white">{b.runs}</td>
                          <td className="px-2 py-2 text-right text-zinc-300">{b.balls}</td>
                          <td className="px-2 py-2 text-right text-zinc-300">{b.fours}</td>
                          <td className="px-2 py-2 text-right text-zinc-300">{b.sixes}</td>
                          <td className="px-4 py-2 text-right text-zinc-300">{b.strikeRate}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Extras footer */}
              <div className="flex flex-wrap justify-between gap-2 border-t border-white/10 bg-black/20 px-4 py-2 text-[11px] text-zinc-300 tabular-nums">
                <span>
                  Extras: <strong className="text-white">{inn.extras}</strong> (wd {inn.wides}, nb {inn.noBalls})
                </span>
                <span>
                  Run Rate: <strong className="text-white">{inn.runRate.toFixed(2)}</strong>
                </span>
              </div>

              {/* Bowling table */}
              {inn.bowlers.length > 0 && (
                <div className="overflow-x-auto border-t border-white/15">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-[10px] uppercase tracking-wider text-zinc-400">
                      <tr>
                        <th className="px-4 py-2">Bowler</th>
                        <th className="px-2 py-2 text-right">O</th>
                        <th className="px-2 py-2 text-right">R</th>
                        <th className="px-2 py-2 text-right">W</th>
                        <th className="px-4 py-2 text-right">Econ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10 tabular-nums">
                      {inn.bowlers.map((bw) => (
                        <tr key={bw.name} className="hover:bg-white/[0.04]">
                          <td className="px-4 py-2 font-medium text-zinc-100">{bw.name}</td>
                          <td className="px-2 py-2 text-right text-zinc-300">{bw.overs}</td>
                          <td className="px-2 py-2 text-right text-zinc-300">{bw.runs}</td>
                          <td className="px-2 py-2 text-right font-bold text-amber-300">{bw.wickets}</td>
                          <td className="px-4 py-2 text-right text-zinc-300">{bw.economy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Over-by-over summary */}
              {inn.overTotals.length > 0 && (
                <div className="border-t border-white/15 px-4 py-2.5">
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Over Breakdown
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {inn.overTotals.map((ot) => (
                      <span
                        key={ot.over}
                        className="rounded-lg border border-white/15 bg-black/35 px-2.5 py-1 text-[11px] text-zinc-200 tabular-nums"
                      >
                        Ov {ot.over}: <strong>{ot.runs}</strong>/{ot.wickets}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
