import type {
  BallRecord,
  BatterStats,
  BowlerStats,
  InningsScoreboard,
  MatchRecord,
  MatchScoreboard,
} from '../types.js';

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

export function calcRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function computeInningsScoreboard(
  balls: BallRecord[],
  options: {
    innings: number;
    battingTeam: string;
    battingShort: string;
    bowlingTeam: string;
    bowlingShort: string;
    oversPerInnings: number;
    target: number | null;
    maxWickets?: number;
  }
): InningsScoreboard {
  const maxWickets = options.maxWickets ?? 10;
  const innBalls = balls.filter((b) => b.innings === options.innings).sort((a, b) => a.seq - b.seq);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let wides = 0;
  let noBalls = 0;
  let fours = 0;
  let sixes = 0;

  const batterMap = new Map<string, BatterStats>();
  const bowlerMap = new Map<string, BowlerStats>();
  const overMap = new Map<number, { over: number; runs: number; wickets: number; legalBalls: number }>();
  const fallOfWickets: InningsScoreboard['fallOfWickets'] = [];

  const getBatter = (name: string): BatterStats => {
    let entry = batterMap.get(name);
    if (!entry) {
      entry = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, out: false, dismissal: null };
      batterMap.set(name, entry);
    }
    return entry;
  };

  const getBowler = (name: string): BowlerStats => {
    let entry = bowlerMap.get(name);
    if (!entry) {
      entry = { name, legalBalls: 0, overs: '0.0', runs: 0, wickets: 0, economy: 0, wides: 0, noBalls: 0 };
      bowlerMap.set(name, entry);
    }
    return entry;
  };

  for (const ball of innBalls) {
    runs += ball.totalRuns;
    extras += ball.extras;
    if (ball.extraType === 'wide') wides += ball.extras;
    if (ball.extraType === 'no-ball') noBalls += ball.extras;
    if (ball.isLegal) legalBalls += 1;
    if (ball.runsOffBat === 4) fours += 1;
    if (ball.runsOffBat === 6) sixes += 1;

    const batter = getBatter(ball.batter);
    getBatter(ball.nonStriker);
    batter.runs += ball.runsOffBat;
    if (ball.extraType !== 'wide') {
      batter.balls += 1;
    }
    if (ball.runsOffBat === 4) batter.fours += 1;
    if (ball.runsOffBat === 6) batter.sixes += 1;

    const bowler = getBowler(ball.bowler);
    bowler.runs += ball.totalRuns;
    if (ball.isLegal) bowler.legalBalls += 1;
    if (ball.extraType === 'wide') bowler.wides += 1;
    if (ball.extraType === 'no-ball') bowler.noBalls += 1;

    if (ball.isWicket) {
      wickets += 1;
      batter.out = true;
      const dismissalText = ball.dismissalType
        ? `${ball.dismissalType} b ${ball.bowler}`
        : `b ${ball.bowler}`;
      batter.dismissal = dismissalText;
      if (ball.dismissalType !== 'run out') {
        bowler.wickets += 1;
      }
      fallOfWickets.push({
        wicketNumber: wickets,
        runs,
        overDisplay: formatOvers(legalBalls),
        batter: ball.batter,
        dismissal: dismissalText,
      });
    }

    const overEntry = overMap.get(ball.overNumber) ?? {
      over: ball.overNumber,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
    };
    overEntry.runs += ball.totalRuns;
    if (ball.isWicket) overEntry.wickets += 1;
    if (ball.isLegal) overEntry.legalBalls += 1;
    overMap.set(ball.overNumber, overEntry);
  }

  for (const b of batterMap.values()) {
    b.strikeRate = b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(1)) : 0;
  }

  for (const bw of bowlerMap.values()) {
    bw.overs = formatOvers(bw.legalBalls);
    bw.economy = bw.legalBalls > 0 ? Number(((bw.runs * 6) / bw.legalBalls).toFixed(2)) : 0;
  }

  const maxLegalBalls = options.oversPerInnings * 6;
  const reachedTarget = options.target !== null && runs >= options.target;
  const completed = wickets >= maxWickets || legalBalls >= maxLegalBalls || reachedTarget;

  const overTotals = Array.from(overMap.values())
    .sort((a, b) => a.over - b.over)
    .map((o) => ({
      ...o,
      completed: o.legalBalls >= 6 || (completed && o.over === Math.max(...Array.from(overMap.keys()))),
    }));

  const requiredRuns = options.target !== null ? Math.max(0, options.target - runs) : null;
  const requiredBalls = options.target !== null ? Math.max(0, maxLegalBalls - legalBalls) : null;
  const requiredRunRate =
    requiredRuns !== null && requiredBalls !== null && requiredBalls > 0
      ? Number(((requiredRuns * 6) / requiredBalls).toFixed(2))
      : null;

  const lastBall = innBalls[innBalls.length - 1] ?? null;
  const recentBalls = innBalls.slice(-12).map((b) => ({
    seq: b.seq,
    displayLabel: b.displayLabel,
    isWicket: b.isWicket,
    totalRuns: b.totalRuns,
    isLegal: b.isLegal,
    overDisplay: b.overDisplay,
  }));

  return {
    innings: options.innings,
    battingTeam: options.battingTeam,
    battingShort: options.battingShort,
    bowlingTeam: options.bowlingTeam,
    bowlingShort: options.bowlingShort,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calcRunRate(runs, legalBalls),
    extras,
    wides,
    noBalls,
    fours,
    sixes,
    target: options.target,
    requiredRuns,
    requiredBalls,
    requiredRunRate,
    batters: Array.from(batterMap.values()),
    bowlers: Array.from(bowlerMap.values()),
    overTotals,
    recentBalls,
    fallOfWickets,
    completed,
    striker: lastBall ? lastBall.batter : null,
    nonStriker: lastBall ? lastBall.nonStriker : null,
    currentBowler: lastBall ? lastBall.bowler : null,
  };
}

export function computeMatchScoreboard(
  match: MatchRecord,
  roundBalls: BallRecord[],
  lastSeq: number
): MatchScoreboard {
  const inn1 = computeInningsScoreboard(roundBalls, {
    innings: 1,
    battingTeam: match.teamA,
    battingShort: match.teamAShort,
    bowlingTeam: match.teamB,
    bowlingShort: match.teamBShort,
    oversPerInnings: match.oversPerInnings,
    target: null,
  });

  const target = inn1.completed ? inn1.runs + 1 : match.target;

  const inn2 = computeInningsScoreboard(roundBalls, {
    innings: 2,
    battingTeam: match.teamB,
    battingShort: match.teamBShort,
    bowlingTeam: match.teamA,
    bowlingShort: match.teamAShort,
    oversPerInnings: match.oversPerInnings,
    target,
  });

  const inningsList = roundBalls.some((b) => b.innings === 2) || inn1.completed ? [inn1, inn2] : [inn1];
  const activeInnings = match.currentInnings === 2 ? inn2 : inn1;

  // Determine which over is currently in progress / next open for prediction.
  // An over is locked as soon as ANY ball (even a wide/no-ball) in that over has been bowled.
  const activeBalls = roundBalls.filter((b) => b.innings === activeInnings.innings);
  const highestOverStarted =
    activeBalls.length > 0 ? Math.max(...activeBalls.map((b) => b.overNumber)) : 0;

  const currentOverNumber =
    activeBalls.length === 0
      ? 1
      : Math.min(match.oversPerInnings, Math.floor(activeInnings.legalBalls / 6) + 1);

  const nextOpenOver = Math.min(
    match.oversPerInnings + 1,
    Math.max(highestOverStarted + 1, Math.floor(activeInnings.legalBalls / 6) + 1)
  );

  let resultText = match.lastResult;
  if (inn1.completed && inn2.completed) {
    if (inn2.runs >= (target ?? inn1.runs + 1)) {
      const wicketsLeft = 10 - inn2.wickets;
      resultText = `${match.teamB} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (inn1.runs > inn2.runs) {
      const margin = inn1.runs - inn2.runs;
      resultText = `${match.teamA} won by ${margin} run${margin === 1 ? '' : 's'}`;
    } else {
      resultText = 'Match tied!';
    }
  }

  return {
    matchId: match.id,
    round: match.currentRound,
    currentInnings: match.currentInnings,
    oversPerInnings: match.oversPerInnings,
    lastSeq,
    status: match.status,
    target,
    resultText,
    innings: inningsList,
    activeInnings,
    currentOverNumber,
    nextOpenOver,
  };
}
