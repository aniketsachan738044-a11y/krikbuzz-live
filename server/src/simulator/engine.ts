import { config } from '../config.js';
import { getDb } from '../db/index.js';
import {
  getLastSeq,
  getLeaderboard,
  getMatch,
  getRoundBalls,
  mapBallRow,
  pruneOldDemoBalls,
} from '../db/queries.js';
import { computeMatchScoreboard, formatOvers } from '../cricket/scoreboard.js';
import { scorePrediction } from '../cricket/predictions.js';
import { buildInstantCommentary, generateAiCommentary } from '../ai/commentary.js';
import { generateInningsSummary } from '../ai/summary.js';
import { sendWicketPushNotifications } from '../push/index.js';
import { hub } from '../ws/hub.js';
import { getRosterForMatch } from './rosters.js';
import type { BallRecord, DismissalType, ExtraType, MatchScoreboard, PredictionBucket } from '../types.js';

interface DeliveryOutcome {
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  dismissalType: DismissalType;
  displayLabel: string;
}

function rollDelivery(): DeliveryOutcome {
  const r = Math.random();
  if (r < 0.055) {
    // Wide ball (illegal delivery, +1 extra)
    return {
      runsOffBat: 0,
      extras: 1,
      extraType: 'wide',
      isLegal: false,
      isWicket: false,
      dismissalType: null,
      displayLabel: 'WD',
    };
  }
  if (r < 0.085) {
    // No-ball (illegal delivery, +1 extra, rare runs off bat)
    const bat = Math.random() < 0.35 ? (Math.random() < 0.4 ? 4 : 1) : 0;
    return {
      runsOffBat: bat,
      extras: 1,
      extraType: 'no-ball',
      isLegal: false,
      isWicket: false,
      dismissalType: null,
      displayLabel: bat > 0 ? `NB+${bat}` : 'NB',
    };
  }
  if (r < 0.145) {
    const types: DismissalType[] = ['caught', 'bowled', 'lbw', 'caught', 'run out', 'stumped'];
    const dismissalType = types[Math.floor(Math.random() * types.length)];
    return {
      runsOffBat: 0,
      extras: 0,
      extraType: null,
      isLegal: true,
      isWicket: true,
      dismissalType,
      displayLabel: 'W',
    };
  }
  if (r < 0.38) {
    return { runsOffBat: 0, extras: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null, displayLabel: '0' };
  }
  if (r < 0.66) {
    return { runsOffBat: 1, extras: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null, displayLabel: '1' };
  }
  if (r < 0.78) {
    return { runsOffBat: 2, extras: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null, displayLabel: '2' };
  }
  if (r < 0.80) {
    return { runsOffBat: 3, extras: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null, displayLabel: '3' };
  }
  if (r < 0.92) {
    return { runsOffBat: 4, extras: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null, displayLabel: '4' };
  }
  return { runsOffBat: 6, extras: 0, extraType: null, isLegal: true, isWicket: false, dismissalType: null, displayLabel: '6' };
}

function deriveNextActors(
  matchId: string,
  innings: number,
  innBalls: BallRecord[]
): {
  battingTeam: string;
  bowlingTeam: string;
  striker: string;
  nonStriker: string;
  bowler: string;
  overNumber: number;
  legalBallsSoFar: number;
} {
  const roster = getRosterForMatch(matchId);
  const batting = innings === 1 ? roster.teamA : roster.teamB;
  const bowling = innings === 1 ? roster.teamB : roster.teamA;

  let striker = batting.batters[0];
  let nonStriker = batting.batters[1];
  let nextBatterIdx = 2;
  let legalBalls = 0;

  for (const ball of innBalls) {
    striker = ball.batter;
    nonStriker = ball.nonStriker;

    if (ball.isWicket) {
      const replacement = batting.batters[nextBatterIdx] ?? `Tailender ${nextBatterIdx}`;
      nextBatterIdx += 1;
      striker = replacement;
    } else if (ball.runsOffBat % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    if (ball.isLegal) {
      legalBalls += 1;
      if (legalBalls % 6 === 0) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }
  }

  const overNumber = Math.floor(legalBalls / 6) + 1;
  const bowler = bowling.bowlers[(overNumber - 1) % bowling.bowlers.length];

  return {
    battingTeam: batting.name,
    bowlingTeam: bowling.name,
    striker,
    nonStriker,
    bowler,
    overNumber,
    legalBallsSoFar: legalBalls,
  };
}

/**
 * Scores all pending predictions for a completed over and broadcasts leaderboard update.
 */
export async function scoreOverPredictions(
  matchId: string,
  round: number,
  innings: number,
  overNumber: number,
  actualRuns: number
): Promise<void> {
  const db = getDb();
  const { rows } = await db.query<{ id: number; bucket: PredictionBucket }>(
    `SELECT id, bucket FROM predictions
     WHERE match_id = $1 AND round = $2 AND innings = $3 AND over_number = $4 AND status = 'pending'`,
    [matchId, round, innings, overNumber]
  );

  if (rows.length === 0) return;

  let actualBucket: PredictionBucket = '0-5';
  for (const row of rows) {
    const scored = scorePrediction(row.bucket, actualRuns);
    actualBucket = scored.actualBucket;
    await db.query(
      `UPDATE predictions
       SET actual_runs = $1, actual_bucket = $2, points_awarded = $3, status = 'scored'
       WHERE id = $4`,
      [actualRuns, scored.actualBucket, scored.points, row.id]
    );
  }

  const leaderboard = await getLeaderboard(matchId);
  hub.broadcast(matchId, {
    type: 'leaderboard',
    matchId,
    leaderboard,
    scoredOver: { innings, over: overNumber, actualRuns, actualBucket },
  });
}

export class MatchSimulator {
  private timers = new Map<string, NodeJS.Timeout>();
  private locks = new Map<string, Promise<unknown>>();
  private cooldownRounds = new Map<string, number>();

  private withLock<T>(matchId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(matchId) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    this.locks.set(
      matchId,
      next.finally(() => {
        if (this.locks.get(matchId) === next) {
          this.locks.delete(matchId);
        }
      })
    );
    return next;
  }

  startLoop(matchId = 'demo', intervalMs = config.simIntervalMs) {
    if (this.timers.has(matchId)) return;
    const timer = setInterval(() => {
      void this.tick(matchId).catch(() => {
        // Keep the simulator loop alive forever even after transient errors
      });
    }, intervalMs);
    timer.unref();
    this.timers.set(matchId, timer);
  }

  stopLoop(matchId = 'demo') {
    const timer = this.timers.get(matchId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(matchId);
    }
  }

  stopAll() {
    for (const timer of this.timers.values()) clearInterval(timer);
    this.timers.clear();
  }

  isRunning(matchId: string): boolean {
    return this.timers.has(matchId);
  }

  async tick(matchId: string): Promise<{ ball: BallRecord; scoreboard: MatchScoreboard } | null> {
    const ticksLeft = this.cooldownRounds.get(matchId) ?? 0;
    if (ticksLeft > 0) {
      this.cooldownRounds.set(matchId, ticksLeft - 1);
      if (ticksLeft - 1 === 0) {
        await this.startNextRound(matchId);
      }
      return null;
    }

    const match = await getMatch(matchId);
    if (!match || match.status === 'paused') return null;

    if (match.status === 'completed') {
      await this.startNextRound(matchId);
      return null;
    }

    return this.simulateBall(matchId);
  }

  async startNextRound(matchId: string): Promise<MatchScoreboard> {
    return this.withLock(matchId, async () => {
      const db = getDb();
      const match = await getMatch(matchId);
      if (!match) throw new Error(`Match not found: ${matchId}`);

      const nextRound = match.currentRound + 1;
      await db.query(
        `UPDATE matches
         SET current_round = $1, current_innings = 1, target = NULL, last_result = NULL, status = 'live', updated_at = NOW()
         WHERE id = $2`,
        [nextRound, matchId]
      );

      // Keep the forever-looping demo match lean (retain last 4 rounds) so free-tier DBs
      // stay fast for weeks while keeping seq strictly monotonically increasing.
      if (matchId === 'demo' && nextRound > 4) {
        void pruneOldDemoBalls('demo', nextRound - 3).catch(() => {});
      }

      const updated = await getMatch(matchId);
      const lastSeq = await getLastSeq(matchId);
      const scoreboard = computeMatchScoreboard(updated!, [], lastSeq);

      hub.broadcast(matchId, {
        type: 'status',
        matchId,
        status: 'live',
        round: nextRound,
        resultText: null,
        scoreboard,
      });

      return scoreboard;
    });
  }

  async setMatchStatus(matchId: string, status: 'live' | 'paused'): Promise<MatchScoreboard> {
    const db = getDb();
    await db.query('UPDATE matches SET status = $1, updated_at = NOW() WHERE id = $2', [status, matchId]);
    if (status === 'live') {
      this.startLoop(matchId);
    } else {
      this.stopLoop(matchId);
    }
    const match = await getMatch(matchId);
    if (!match) throw new Error(`Match not found: ${matchId}`);
    const roundBalls = await getRoundBalls(matchId, match.currentRound);
    const lastSeq = await getLastSeq(matchId);
    const scoreboard = computeMatchScoreboard(match, roundBalls, lastSeq);
    hub.broadcast(matchId, {
      type: 'status',
      matchId,
      status,
      round: match.currentRound,
      resultText: scoreboard.resultText,
      scoreboard,
    });
    return scoreboard;
  }

  async simulateBall(matchId: string): Promise<{ ball: BallRecord; scoreboard: MatchScoreboard }> {
    return this.withLock(matchId, async () => {
      const db = getDb();
      let match = await getMatch(matchId);
      if (!match) throw new Error(`Match not found: ${matchId}`);

      // If previous round already completed, seamlessly roll into a new round while keeping seq monotonic
      if (match.status === 'completed') {
        const nextRound = match.currentRound + 1;
        await db.query(
          `UPDATE matches
           SET current_round = $1, current_innings = 1, target = NULL, last_result = NULL, status = 'live', updated_at = NOW()
           WHERE id = $2`,
          [nextRound, matchId]
        );
        match = (await getMatch(matchId))!;
        if (matchId === 'demo' && nextRound > 4) {
          void pruneOldDemoBalls('demo', nextRound - 3).catch(() => {});
        }
      }

      const roundBalls = await getRoundBalls(matchId, match.currentRound);
      const lastSeq = await getLastSeq(matchId);
      const seq = lastSeq + 1;

      const activeInnings = match.currentInnings;
      const innBalls = roundBalls.filter((b) => b.innings === activeInnings);
      const actors = deriveNextActors(matchId, activeInnings, innBalls);
      const outcome = rollDelivery();

      const totalRuns = outcome.runsOffBat + outcome.extras;
      const newLegalBalls = actors.legalBallsSoFar + (outcome.isLegal ? 1 : 0);
      const ballInOver = outcome.isLegal ? ((actors.legalBallsSoFar % 6) + 1) : (actors.legalBallsSoFar % 6);
      const overDisplay = formatOvers(newLegalBalls);

      const instantCommentary = buildInstantCommentary({
        matchId,
        round: match.currentRound,
        seq,
        innings: activeInnings,
        overNumber: actors.overNumber,
        ballInOver,
        runsOffBat: outcome.runsOffBat,
        extras: outcome.extras,
        totalRuns,
        extraType: outcome.extraType,
        isLegal: outcome.isLegal,
        isWicket: outcome.isWicket,
        dismissalType: outcome.dismissalType,
        batter: actors.striker,
        nonStriker: actors.nonStriker,
        bowler: actors.bowler,
        battingTeam: actors.battingTeam,
        bowlingTeam: actors.bowlingTeam,
        displayLabel: outcome.displayLabel,
        overDisplay,
      });

      const insertRes = await db.query(
        `INSERT INTO balls (
           match_id, round, seq, innings, over_number, ball_in_over,
           runs_off_bat, extras, total_runs, extra_type, is_legal, is_wicket, dismissal_type,
           batter, non_striker, bowler, commentary, commentary_source,
           batting_team, bowling_team, display_label, over_display
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10, $11, $12, $13,
           $14, $15, $16, $17, 'instant',
           $18, $19, $20, $21
         ) RETURNING *`,
        [
          matchId,
          match.currentRound,
          seq,
          activeInnings,
          actors.overNumber,
          ballInOver,
          outcome.runsOffBat,
          outcome.extras,
          totalRuns,
          outcome.extraType,
          outcome.isLegal,
          outcome.isWicket,
          outcome.dismissalType,
          actors.striker,
          actors.nonStriker,
          actors.bowler,
          instantCommentary,
          actors.battingTeam,
          actors.bowlingTeam,
          outcome.displayLabel,
          overDisplay,
        ]
      );

      const savedBall = mapBallRow(insertRes.rows[0]);
      const updatedRoundBalls = [...roundBalls, savedBall];
      let scoreboard = computeMatchScoreboard(match, updatedRoundBalls, seq);

      // Update match transition state if innings or match ended
      const innState = scoreboard.innings.find((i) => i.innings === activeInnings)!;
      const justFinishedInnings = innState.completed;

      if (justFinishedInnings && activeInnings === 1) {
        const nextTarget = innState.runs + 1;
        await db.query(
          `UPDATE matches SET current_innings = 2, target = $1, updated_at = NOW() WHERE id = $2`,
          [nextTarget, matchId]
        );
        match = { ...match, currentInnings: 2, target: nextTarget };
        scoreboard = computeMatchScoreboard(match, updatedRoundBalls, seq);
      } else if (justFinishedInnings && activeInnings === 2) {
        const resultText = scoreboard.resultText ?? 'Match completed';
        await db.query(
          `UPDATE matches SET status = 'completed', last_result = $1, updated_at = NOW() WHERE id = $2`,
          [resultText, matchId]
        );
        match = { ...match, status: 'completed', lastResult: resultText };
        scoreboard = computeMatchScoreboard(match, updatedRoundBalls, seq);
        if (this.timers.has(matchId)) {
          // Pause 3 ticks (~7.5s) to let fans read the final result & summary before looping!
          this.cooldownRounds.set(matchId, 3);
        }
      }

      // 1. HOT PATH: broadcast immediately so every connected fan gets the ball in < 50ms!
      hub.broadcast(matchId, {
        type: 'ball',
        matchId,
        seq: savedBall.seq,
        ball: savedBall,
        scoreboard,
      });

      // 2. Score predictions if this over just finished (or innings ended mid-over)
      const overFinished = (outcome.isLegal && newLegalBalls % 6 === 0) || justFinishedInnings;
      if (overFinished) {
        const overRuns = updatedRoundBalls
          .filter((b) => b.innings === activeInnings && b.overNumber === actors.overNumber)
          .reduce((sum, b) => sum + b.totalRuns, 0);
        void scoreOverPredictions(matchId, match.currentRound, activeInnings, actors.overNumber, overRuns);
      }

      // 3. NON-BLOCKING AI commentary (M6a): never delays ball delivery!
      void (async () => {
        const aiLine = await generateAiCommentary(savedBall, scoreboard);
        if (!aiLine) return;
        await db.query(
          `UPDATE balls SET commentary = $1, commentary_source = 'ai' WHERE match_id = $2 AND seq = $3`,
          [aiLine, matchId, savedBall.seq]
        );
        hub.broadcast(matchId, {
          type: 'commentary',
          matchId,
          seq: savedBall.seq,
          commentary: aiLine,
          source: 'ai',
        });
      })().catch(() => {});

      // 4. NON-BLOCKING G2 AI innings summary when an innings ends
      if (justFinishedInnings) {
        const finishedInnings = innState;
        const roundSnapshot = match.currentRound;
        void (async () => {
          const gen = await generateInningsSummary(finishedInnings);
          const { rows } = await db.query(
            `INSERT INTO innings_summaries (
               match_id, round, innings, batting_team, runs, wickets, overs, headline, highlights_json, source
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             ON CONFLICT (match_id, round, innings) DO NOTHING
             RETURNING *`,
            [
              matchId,
              roundSnapshot,
              finishedInnings.innings,
              finishedInnings.battingTeam,
              finishedInnings.runs,
              finishedInnings.wickets,
              finishedInnings.overs,
              gen.headline,
              JSON.stringify(gen.highlights),
              gen.source,
            ]
          );
          if (rows.length > 0) {
            const r = rows[0];
            hub.broadcast(matchId, {
              type: 'innings_summary',
              matchId,
              summary: {
                id: Number(r.id),
                matchId,
                round: Number(r.round),
                innings: Number(r.innings),
                battingTeam: String(r.batting_team),
                runs: Number(r.runs),
                wickets: Number(r.wickets),
                overs: String(r.overs),
                headline: String(r.headline),
                highlights: JSON.parse(String(r.highlights_json)) as string[],
                source: r.source === 'ai' ? 'ai' : 'grounded-engine',
                createdAt: new Date(String(r.created_at)).toISOString(),
              },
            });
          }
        })().catch(() => {});
      }

      // 5. NON-BLOCKING Bonus Web Push notifications for wickets
      if (outcome.isWicket) {
        void sendWicketPushNotifications(matchId, {
          title: `WICKET! ${match.teamAShort} vs ${match.teamBShort}`,
          body: `${savedBall.overDisplay}: ${savedBall.batter} out (${savedBall.dismissalType ?? 'out'}) b ${savedBall.bowler}. Score: ${innState.runs}/${innState.wickets}`,
          url: `/?matchId=${matchId}`,
        });
      }

      return { ball: savedBall, scoreboard };
    });
  }
}

export const simulator = new MatchSimulator();
