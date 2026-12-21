export type UserRole = 'fan' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface BallRecord {
  id: number;
  matchId: string;
  round: number;
  seq: number;
  innings: number;
  overNumber: number;
  ballInOver: number;
  runsOffBat: number;
  extras: number;
  totalRuns: number;
  extraType: 'wide' | 'no-ball' | null;
  isLegal: boolean;
  isWicket: boolean;
  dismissalType: string | null;
  batter: string;
  nonStriker: string;
  bowler: string;
  commentary: string;
  commentarySource: 'instant' | 'ai';
  battingTeam: string;
  bowlingTeam: string;
  displayLabel: string;
  overDisplay: string;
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
  currentOverNumber: number;
  nextOpenOver: number;
}

export interface MatchView {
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

export interface ChatMessage {
  id: number;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  moderationSource: 'rules' | 'ai';
  createdAt: string;
}

export interface InningsSummary {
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

export interface HubStatus {
  status: string;
  aiProvider: string;
  simulatorRunning: boolean;
  instanceId: string;
  connectedClients: number;
  redisConnected: boolean;
  matchRooms: Record<string, number>;
}
