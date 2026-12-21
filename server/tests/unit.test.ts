import { describe, expect, it } from 'vitest';
import { computeInningsScoreboard, formatOvers, calcRunRate } from '../src/cricket/scoreboard.js';
import { bucketForRuns, isOverLocked, scorePrediction } from '../src/cricket/predictions.js';
import { ChatRateLimiter } from '../src/chat/rateLimit.js';
import { ruleModerateChat } from '../src/ai/moderation.js';
import { answerFromFacts, buildMatchFactSheet, verifyGroundedNumbers } from '../src/ai/ask.js';
import type { BallRecord, MatchScoreboard } from '../src/types.js';

function makeBall(overrides: Partial<BallRecord>): BallRecord {
  return {
    id: overrides.seq ?? 1,
    matchId: 'demo',
    round: 1,
    seq: 1,
    innings: 1,
    overNumber: 1,
    ballInOver: 1,
    runsOffBat: 0,
    extras: 0,
    totalRuns: 0,
    extraType: null,
    isLegal: true,
    isWicket: false,
    dismissalType: null,
    batter: 'Aarav Sharma',
    nonStriker: 'Yash Kulkarni',
    bowler: 'Mitchell Starc',
    commentary: 'Dot ball.',
    commentarySource: 'instant',
    battingTeam: 'India XI',
    bowlingTeam: 'Australia XI',
    displayLabel: '0',
    overDisplay: '0.1',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Scoreboard & cricket math (M2)', () => {
  it('formats overs using legal balls only', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(14)).toBe('2.2');
  });

  it('calculates run rate correctly', () => {
    expect(calcRunRate(0, 0)).toBe(0);
    expect(calcRunRate(12, 6)).toBe(12);
    expect(calcRunRate(15, 10)).toBe(9);
  });

  it('does not count wides and no-balls as legal balls in overs', () => {
    const balls: BallRecord[] = [
      makeBall({ seq: 1, runsOffBat: 4, totalRuns: 4, displayLabel: '4', overDisplay: '0.1' }),
      makeBall({ seq: 2, runsOffBat: 0, extras: 1, totalRuns: 1, extraType: 'wide', isLegal: false, ballInOver: 1, displayLabel: 'WD', overDisplay: '0.1' }),
      makeBall({ seq: 3, runsOffBat: 1, extras: 1, totalRuns: 2, extraType: 'no-ball', isLegal: false, ballInOver: 1, displayLabel: 'NB+1', overDisplay: '0.1' }),
      makeBall({ seq: 4, runsOffBat: 0, totalRuns: 0, isWicket: true, dismissalType: 'bowled', ballInOver: 2, displayLabel: 'W', overDisplay: '0.2' }),
    ];

    const sb = computeInningsScoreboard(balls, {
      innings: 1,
      battingTeam: 'India XI',
      battingShort: 'IND',
      bowlingTeam: 'Australia XI',
      bowlingShort: 'AUS',
      oversPerInnings: 5,
      target: null,
    });

    expect(sb.runs).toBe(7); // 4 + 1 + 2 + 0
    expect(sb.wickets).toBe(1);
    expect(sb.legalBalls).toBe(2); // only seq 1 and seq 4
    expect(sb.overs).toBe('0.2');
    expect(sb.extras).toBe(2);
    expect(sb.wides).toBe(1);
    expect(sb.noBalls).toBe(1);
    expect(sb.runRate).toBe(21); // 7 runs in 0.333 overs
    expect(sb.batters[0].balls).toBe(3); // wide does not count as ball faced
    expect(sb.bowlers[0].wickets).toBe(1);
  });
});

describe('Prediction buckets, locking & scoring (M4)', () => {
  it('maps runs to correct buckets', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');
    expect(bucketForRuns(24)).toBe('11+');
  });

  it('awards 10 for exact, 3 for adjacent, and 0 for opposite', () => {
    expect(scorePrediction('0-5', 4)).toEqual({ actualBucket: '0-5', points: 10, outcome: 'exact' });
    expect(scorePrediction('6-10', 8)).toEqual({ actualBucket: '6-10', points: 10, outcome: 'exact' });
    expect(scorePrediction('0-5', 7)).toEqual({ actualBucket: '6-10', points: 3, outcome: 'adjacent' });
    expect(scorePrediction('11+', 9)).toEqual({ actualBucket: '6-10', points: 3, outcome: 'adjacent' });
    expect(scorePrediction('0-5', 14)).toEqual({ actualBucket: '11+', points: 0, outcome: 'miss' });
    expect(scorePrediction('11+', 2)).toEqual({ actualBucket: '0-5', points: 0, outcome: 'miss' });
  });

  it('locks predictions once an over starts', () => {
    expect(isOverLocked(1, 1, 1, 0)).toBe(false); // before match starts
    expect(isOverLocked(1, 1, 1, 1)).toBe(true);  // over 1 has started
    expect(isOverLocked(1, 1, 2, 1)).toBe(false); // over 2 still open
    expect(isOverLocked(2, 1, 5, 5)).toBe(true);  // previous innings locked
    expect(isOverLocked(1, 2, 1, 0)).toBe(false); // next innings open
  });
});

describe('Chat rate limiter & moderation (M5)', () => {
  it('enforces max 5 messages per 10 seconds sliding window', () => {
    const limiter = new ChatRateLimiter(5, 10_000);
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i += 1) {
      expect(limiter.check('u1', t0 + i * 500).allowed).toBe(true);
    }
    const sixth = limiter.check('u1', t0 + 3000);
    expect(sixth.allowed).toBe(false);
    expect(sixth.retryAfterMs).toBeGreaterThan(0);

    // Different user unaffected
    expect(limiter.check('u2', t0 + 3000).allowed).toBe(true);

    // Allowed again once window expires
    expect(limiter.check('u1', t0 + 10_001).allowed).toBe(true);
  });

  it('blocks profanity, threats, and obfuscated abuse while allowing normal sports banter', () => {
    expect(ruleModerateChat('What a massive six by Aarav!').allowed).toBe(true);
    expect(ruleModerateChat('Horrible bowling this over, come on!').allowed).toBe(true);
    expect(ruleModerateChat('You fucking asshole').allowed).toBe(false);
    expect(ruleModerateChat('f*ck you').allowed).toBe(false);
    expect(ruleModerateChat('I will kill you').allowed).toBe(false);
    expect(ruleModerateChat('tu chutiya hai').allowed).toBe(false);
  });
});

describe('AI grounding guardrail & refusal (M6b)', () => {
  const balls = [
    makeBall({ seq: 1, runsOffBat: 6, totalRuns: 6, displayLabel: '6', batter: 'Aarav Sharma' }),
    makeBall({ seq: 2, runsOffBat: 4, totalRuns: 4, displayLabel: '4', batter: 'Aarav Sharma', overDisplay: '0.2', ballInOver: 2 }),
  ];
  const inn1 = computeInningsScoreboard(balls, {
    innings: 1,
    battingTeam: 'India XI',
    battingShort: 'IND',
    bowlingTeam: 'Australia XI',
    bowlingShort: 'AUS',
    oversPerInnings: 5,
    target: null,
  });
  const sb: MatchScoreboard = {
    matchId: 'demo',
    round: 1,
    currentInnings: 1,
    oversPerInnings: 5,
    lastSeq: 2,
    status: 'live',
    target: null,
    resultText: null,
    innings: [inn1],
    activeInnings: inn1,
    currentOverNumber: 1,
    nextOpenOver: 2,
  };
  const facts = buildMatchFactSheet(sb, balls);

  it('rejects invented numbers not present in stored match facts', () => {
    expect(verifyGroundedNumbers('Aarav Sharma has 10 runs off 2 balls.', facts)).toBe(true);
    expect(verifyGroundedNumbers('Aarav Sharma scored 47 runs with a 189 strike rate.', facts)).toBe(false);
  });

  it('answers top scorer accurately and refuses out-of-scope questions', () => {
    const top = answerFromFacts('Who is the top scorer?', facts);
    expect(top.refused).toBe(false);
    expect(top.answer).toContain('Aarav Sharma');
    expect(top.answer).toContain('10 runs');

    const refused = answerFromFacts('What is the weather forecast tomorrow?', facts);
    expect(refused.refused).toBe(true);
  });
});
