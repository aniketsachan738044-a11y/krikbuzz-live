import type { BallRecord, MatchScoreboard } from '../types.js';
import { callLlm } from './provider.js';

/**
 * Generates an instant, zero-latency deterministic commentary line from the ball facts ONLY.
 * Broadcast with the ball immediately so live delivery is NEVER blocked.
 */
export function buildInstantCommentary(ball: Omit<BallRecord, 'id' | 'commentary' | 'commentarySource' | 'createdAt'>): string {
  const { bowler, batter, overDisplay, runsOffBat, isWicket, dismissalType, extraType } = ball;

  if (isWicket) {
    const how = dismissalType ?? 'out';
    return `${overDisplay} WICKET! ${bowler} gets ${batter} (${how}). Huge breakthrough!`;
  }
  if (extraType === 'wide') {
    return `${overDisplay} Wide by ${bowler} — stray line down leg, 1 extra added.`;
  }
  if (extraType === 'no-ball') {
    return runsOffBat > 0
      ? `${overDisplay} No-ball! ${batter} still takes ${runsOffBat} off ${bowler} — ${ball.totalRuns} total.`
      : `${overDisplay} No-ball from ${bowler} — oversteps the crease, 1 extra.`;
  }
  if (runsOffBat === 6) {
    return `${overDisplay} SIX! ${batter} launches ${bowler} deep into the stands!`;
  }
  if (runsOffBat === 4) {
    return `${overDisplay} FOUR! ${batter} pierces the gap cleanly off ${bowler}.`;
  }
  if (runsOffBat === 0) {
    return `${overDisplay} Dot ball — ${bowler} keeps ${batter} quiet with tight control.`;
  }
  return `${overDisplay} ${batter} nudges ${bowler} for ${runsOffBat} run${runsOffBat === 1 ? '' : 's'}.`;
}

/**
 * Generates a richer one-line AI commentary strictly grounded in the ball JSON + current score.
 * Runs asynchronously AFTER the ball has already been broadcast to clients.
 */
export async function generateAiCommentary(
  ball: BallRecord,
  scoreboard: MatchScoreboard
): Promise<string | null> {
  const facts = {
    over: ball.overDisplay,
    battingTeam: ball.battingTeam,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extras: ball.extras,
    extraType: ball.extraType,
    totalRunsOnBall: ball.totalRuns,
    isWicket: ball.isWicket,
    dismissalType: ball.dismissalType,
    scoreAfterBall: `${scoreboard.activeInnings.runs}/${scoreboard.activeInnings.wickets}`,
    oversAfterBall: scoreboard.activeInnings.overs,
  };

  const result = await callLlm(
    [
      {
        role: 'system',
        content:
          'You are a crisp T20 cricket commentator. Write EXACTLY ONE lively sentence (max 22 words) describing this delivery. Use ONLY the facts provided in JSON. Never invent shot angles, player history, bowling speeds, or stadium distances not in the JSON.',
      },
      {
        role: 'user',
        content: `Ball facts:\n${JSON.stringify(facts)}`,
      },
    ],
    { maxTokens: 60, temperature: 0.5, timeoutMs: 2500 }
  );

  if (!result) return null;
  const cleaned = result.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  if (!cleaned || cleaned.length > 220) return null;
  return cleaned;
}
