export type UserRole = 'fan' | 'admin';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export type ExtraType = 'wide' | 'no-ball' | null;

export type DismissalType = 'bowled' | 'caught' | 'lbw' | 'run out' | 'stumped' | null;

export interface MatchRecord {
  id: string;
  title: string;
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  venue: string;
  oversPerInnings: number;
  status: 'live' | 'paused' | 'completed';
  currentRound: number;
  currentInnings: number;
  target: number | null;
  lastResult: string | null;
  updatedAt: string;
}

export interface BallRecord {
  id: number;
  matchId: string;
  round: number;
  seq: number;
  innings: number;
  overNumber: number; // 1-based over number (1..oversPerInnings)
  ballInOver: number; // 1..6 for legal balls (0 or current count for extras)
  runsOffBat: number;
  extras: number;
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  dismissalType: DismissalType;
  batter: string;
  nonStriker: string;
  bowler: string;
  commentary: string;
  commentarySource: 'instant' | 'ai';
  battingTeam: string;
  bowlingTeam: string;
  displayLabel: string; // e.g. "0", "1", "4", "6", "W", "WD", "NB"
  overDisplay: string;  // e.g. "0.3", "1.0"
  createdAt: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface InningsScoreboard {
  innings: number;
  battingTeam: string;
  battingShort: string;
  bowlingTeam: string;
  bowlingShort: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: number;
  wides: number;
  noBalls: number;
  fours: number;
  sixes: number;
  target: number | null;
  requiredRuns: number | null;
  requiredBalls: number | null;
  requiredRunRate: number | null;
  batters: BatterStats[];
  bowlers: BowlerStats[];
  overTotals: Array<{
    over: number;
    runs: number;
    wickets: number;
    legalBalls: number;
    completed: boolean;
  }>;
  recentBalls: Array<{
    seq: number;
    displayLabel: string;
    isWicket: boolean;
    totalRuns: number;
    isLegal: boolean;
    overDisplay: string;
  }>;
  fallOfWickets: Array<{
    wicketNumber: number;
    runs: number;
    overDisplay: string;
    batter: string;
    dismissal: string;
  }>;
  completed: boolean;
  striker: string | null;
  nonStriker: string | null;
  currentBowler: string | null;
}

export interface MatchScoreboard {
  matchId: string;
  round: number;
  currentInnings: number;
  oversPerInnings: number;
  lastSeq: number;
  status: 'live' | 'paused' | 'completed';
  target: number | null;
  resultText: string | null;
  innings: InningsScoreboard[];
  activeInnings: InningsScoreboard;
  currentOverNumber: number; // 1-based over currently in progress or about to start
  nextOpenOver: number;      // 1-based earliest over open for predictions
}

export interface MatchView extends MatchRecord {
  scoreboard: MatchScoreboard;
}

export interface PredictionRecord {
  id: number;
  matchId: string;
  round: number;
  userId: string;
  userName: string;
  innings: number;
  overNumber: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number | null;
  status: 'pending' | 'scored';
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  nearHits: number;
  totalPredictions: number;
  scoredPredictions: number;
  accuracy: number;
}

export interface ChatMessageRecord {
  id: number;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  moderationSource: 'rules' | 'ai';
  createdAt: string;
}

export interface InningsSummaryRecord {
  id: number;
  matchId: string;
  round: number;
  innings: number;
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  headline: string;
  highlights: string[];
  source: 'ai' | 'grounded-engine';
  createdAt: string;
}

export type WsOutgoingMessage =
  | {
      type: 'ball';
      matchId: string;
      seq: number;
      ball: BallRecord;
      scoreboard: MatchScoreboard;
      replay?: boolean;
    }
  | {
      type: 'commentary';
      matchId: string;
      seq: number;
      commentary: string;
      source: 'ai';
    }
  | {
      type: 'chat';
      matchId: string;
      message: ChatMessageRecord;
    }
  | {
      type: 'leaderboard';
      matchId: string;
      leaderboard: LeaderboardEntry[];
      scoredOver?: { innings: number; over: number; actualRuns: number; actualBucket: PredictionBucket };
    }
  | {
      type: 'innings_summary';
      matchId: string;
      summary: InningsSummaryRecord;
    }
  | {
      type: 'status';
      matchId: string;
      status: 'live' | 'paused' | 'completed';
      round: number;
      resultText: string | null;
      scoreboard: MatchScoreboard;
    }
  | {
      type: 'replay_complete';
      matchId: string;
      replayedCount: number;
      lastSeq: number;
    }
  | {
      type: 'error';
      message: string;
    };
