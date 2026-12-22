import { getDb } from './index.js';
import { computeMatchScoreboard } from '../cricket/scoreboard.js';
import type {
  BallRecord,
  ChatMessageRecord,
  DismissalType,
  ExtraType,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchRecord,
  MatchScoreboard,
  MatchView,
  PredictionBucket,
  PredictionRecord,
  UserRole,
} from '../types.js';

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function mapMatchRow(row: Record<string, unknown>): MatchRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    teamA: String(row.team_a),
    teamAShort: String(row.team_a_short),
    teamB: String(row.team_b),
    teamBShort: String(row.team_b_short),
    venue: String(row.venue),
    oversPerInnings: Number(row.overs_per_innings),
    status: row.status as MatchRecord['status'],
    currentRound: Number(row.current_round),
    currentInnings: Number(row.current_innings),
    target: row.target === null || row.target === undefined ? null : Number(row.target),
    lastResult: row.last_result ? String(row.last_result) : null,
    updatedAt: toIso(row.updated_at),
  };
}

export function mapBallRow(row: Record<string, unknown>): BallRecord {
  return {
    id: Number(row.id),
    matchId: String(row.match_id),
    round: Number(row.round),
    seq: Number(row.seq),
    innings: Number(row.innings),
    overNumber: Number(row.over_number),
    ballInOver: Number(row.ball_in_over),
    runsOffBat: Number(row.runs_off_bat),
    extras: Number(row.extras),
    totalRuns: Number(row.total_runs),
    extraType: (row.extra_type as ExtraType) ?? null,
    isLegal: Boolean(row.is_legal),
    isWicket: Boolean(row.is_wicket),
    dismissalType: (row.dismissal_type as DismissalType) ?? null,
    batter: String(row.batter),
    nonStriker: String(row.non_striker),
    bowler: String(row.bowler),
    commentary: String(row.commentary ?? ''),
    commentarySource: row.commentary_source === 'ai' ? 'ai' : 'instant',
    battingTeam: String(row.batting_team),
    bowlingTeam: String(row.bowling_team),
    displayLabel: String(row.display_label),
    overDisplay: String(row.over_display),
    createdAt: toIso(row.created_at),
  };
}

export async function listMatches(): Promise<MatchView[]> {
  const db = getDb();
  const { rows } = await db.query('SELECT * FROM matches ORDER BY CASE WHEN id = \'demo\' THEN 0 ELSE 1 END, id ASC');
  const matches = rows.map(mapMatchRow);
  const views: MatchView[] = [];
  for (const m of matches) {
    const scoreboard = await getMatchScoreboard(m);
    views.push({ ...m, scoreboard });
  }
  return views;
}

export async function getMatch(matchId: string): Promise<MatchRecord | null> {
  const db = getDb();
  const { rows } = await db.query('SELECT * FROM matches WHERE id = $1', [matchId]);
  if (rows.length === 0) return null;
  return mapMatchRow(rows[0]);
}

export async function getMatchBallsSince(matchId: string, sinceSeq: number, limit = 500): Promise<BallRecord[]> {
  const db = getDb();
  const { rows } = await db.query(
    `SELECT * FROM balls
     WHERE match_id = $1 AND seq > $2
     ORDER BY seq ASC
     LIMIT $3`,
    [matchId, sinceSeq, limit]
  );
  return rows.map(mapBallRow);
}

export async function getLatestMatchBalls(matchId: string, limit = 100): Promise<BallRecord[]> {
  const db = getDb();
  const { rows } = await db.query(
    `SELECT * FROM (
       SELECT * FROM balls
       WHERE match_id = $1
       ORDER BY seq DESC
       LIMIT $2
     ) sub
     ORDER BY seq ASC`,
    [matchId, limit]
  );
  return rows.map(mapBallRow);
}

export async function pruneOldDemoBalls(matchId: string, keepFromRound: number): Promise<number> {
  if (keepFromRound <= 1) return 0;
  const db = getDb();
  const res = await db.query(
    `DELETE FROM balls WHERE match_id = $1 AND round < $2`,
    [matchId, keepFromRound]
  );
  await db.query(
    `DELETE FROM innings_summaries WHERE match_id = $1 AND round < $2`,
    [matchId, keepFromRound]
  );
  return res.rowCount;
}

export async function getRoundBalls(matchId: string, round: number): Promise<BallRecord[]> {
  const db = getDb();
  const { rows } = await db.query(
    `SELECT * FROM balls
     WHERE match_id = $1 AND round = $2
     ORDER BY seq ASC`,
    [matchId, round]
  );
  return rows.map(mapBallRow);
}

export async function getLastSeq(matchId: string): Promise<number> {
  const db = getDb();
  const { rows } = await db.query<{ max_seq: number | string | null }>(
    'SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = $1',
    [matchId]
  );
  return Number(rows[0]?.max_seq ?? 0);
}

export async function getMatchScoreboard(matchOrId: MatchRecord | string): Promise<MatchScoreboard> {
  const match = typeof matchOrId === 'string' ? await getMatch(matchOrId) : matchOrId;
  if (!match) throw new Error(`Match not found: ${matchOrId}`);
  const [roundBalls, lastSeq] = await Promise.all([
    getRoundBalls(match.id, match.currentRound),
    getLastSeq(match.id),
  ]);
  return computeMatchScoreboard(match, roundBalls, lastSeq);
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const db = getDb();
  const { rows } = await db.query<{
    user_id: string;
    name: string;
    points: string | number;
    exact_hits: string | number;
    near_hits: string | number;
    total_predictions: string | number;
    scored_predictions: string | number;
  }>(
    `SELECT
       p.user_id,
       u.name,
       COALESCE(SUM(CASE WHEN p.status = 'scored' THEN p.points_awarded ELSE 0 END), 0) AS points,
       COALESCE(SUM(CASE WHEN p.status = 'scored' AND p.points_awarded = 10 THEN 1 ELSE 0 END), 0) AS exact_hits,
       COALESCE(SUM(CASE WHEN p.status = 'scored' AND p.points_awarded = 3 THEN 1 ELSE 0 END), 0) AS near_hits,
       COUNT(*) AS total_predictions,
       COALESCE(SUM(CASE WHEN p.status = 'scored' THEN 1 ELSE 0 END), 0) AS scored_predictions
     FROM predictions p
     JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1
     GROUP BY p.user_id, u.name
     ORDER BY points DESC, exact_hits DESC, near_hits DESC, u.name ASC`,
    [matchId]
  );

  return rows.map((r, idx) => {
    const exactHits = Number(r.exact_hits);
    const scoredPredictions = Number(r.scored_predictions);
    return {
      rank: idx + 1,
      userId: r.user_id,
      name: r.name,
      points: Number(r.points),
      exactHits,
      nearHits: Number(r.near_hits),
      totalPredictions: Number(r.total_predictions),
      scoredPredictions,
      accuracy: scoredPredictions > 0 ? Math.round((exactHits * 100) / scoredPredictions) : 0,
    };
  });
}

export async function getUserPredictions(matchId: string, userId: string, round?: number): Promise<PredictionRecord[]> {
  const db = getDb();
  const params: unknown[] = [matchId, userId];
  let roundClause = '';
  if (round !== undefined) {
    params.push(round);
    roundClause = 'AND p.round = $3';
  }
  const { rows } = await db.query(
    `SELECT p.*, u.name AS user_name
     FROM predictions p
     JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 AND p.user_id = $2 ${roundClause}
     ORDER BY p.round DESC, p.innings ASC, p.over_number ASC`,
    params
  );
  return rows.map((r) => ({
    id: Number(r.id),
    matchId: String(r.match_id),
    round: Number(r.round),
    userId: String(r.user_id),
    userName: String(r.user_name),
    innings: Number(r.innings),
    overNumber: Number(r.over_number),
    bucket: r.bucket as PredictionBucket,
    actualRuns: r.actual_runs === null ? null : Number(r.actual_runs),
    actualBucket: r.actual_bucket ? (r.actual_bucket as PredictionBucket) : null,
    pointsAwarded: r.points_awarded === null ? null : Number(r.points_awarded),
    status: r.status === 'scored' ? 'scored' : 'pending',
    createdAt: toIso(r.created_at),
  }));
}

export async function getChatHistory(matchId: string, limit = 50): Promise<ChatMessageRecord[]> {
  const db = getDb();
  const { rows } = await db.query(
    `SELECT * FROM chat_messages
     WHERE match_id = $1
     ORDER BY id DESC
     LIMIT $2`,
    [matchId, limit]
  );
  return rows
    .reverse()
    .map((r) => ({
      id: Number(r.id),
      matchId: String(r.match_id),
      userId: String(r.user_id),
      userName: String(r.user_name),
      userRole: r.user_role as UserRole,
      text: String(r.text),
      moderationSource: r.moderation_source === 'ai' ? 'ai' : 'rules',
      createdAt: toIso(r.created_at),
    }));
}

export async function getInningsSummaries(matchId: string, round?: number): Promise<InningsSummaryRecord[]> {
  const db = getDb();
  const params: unknown[] = [matchId];
  let roundClause = '';
  if (round !== undefined) {
    params.push(round);
    roundClause = 'AND round = $2';
  }
  const { rows } = await db.query(
    `SELECT * FROM innings_summaries
     WHERE match_id = $1 ${roundClause}
     ORDER BY round DESC, innings DESC
     LIMIT 10`,
    params
  );
  return rows.map((r) => ({
    id: Number(r.id),
    matchId: String(r.match_id),
    round: Number(r.round),
    innings: Number(r.innings),
    battingTeam: String(r.batting_team),
    runs: Number(r.runs),
    wickets: Number(r.wickets),
    overs: String(r.overs),
    headline: String(r.headline),
    highlights: JSON.parse(String(r.highlights_json)) as string[],
    source: r.source === 'ai' ? 'ai' : 'grounded-engine',
    createdAt: toIso(r.created_at),
  }));
}
