import type {
  BallRecord,
  ChatMessage,
  HubStatus,
  InningsSummary,
  LeaderboardEntry,
  MatchView,
  PredictionBucket,
  PredictionRecord,
  User,
} from '../types';

const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';
const SNAPSHOT_PREFIX = 'krikbuzz_snapshot_';

export class ApiError extends Error {
  status: number;
  reason?: string;
  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function saveAuth(token: string, user: User) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // ignore storage errors
  }
}

export function clearAuth() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // ignore
  }
}

export function saveOfflineSnapshot(matchId: string, data: { match: MatchView; balls: BallRecord[] }) {
  try {
    localStorage.setItem(
      `${SNAPSHOT_PREFIX}${matchId}`,
      JSON.stringify({ ...data, savedAt: new Date().toISOString() })
    );
  } catch {
    // ignore quota errors
  }
}

export function loadOfflineSnapshot(
  matchId: string
): { match: MatchView; balls: BallRecord[]; savedAt: string } | null {
  try {
    const raw = localStorage.getItem(`${SNAPSHOT_PREFIX}${matchId}`);
    return raw ? (JSON.parse(raw) as { match: MatchView; balls: BallRecord[]; savedAt: string }) : null;
  } catch {
    return null;
  }
}

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/+$/, '');

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

  if (!res.ok) {
    throw new ApiError(
      String(data.error ?? `Request failed (${res.status})`),
      res.status,
      data.reason ? String(data.reason) : undefined
    );
  }

  return data as T;
}

export const api = {
  signup: (body: { email: string; password: string; name: string }) =>
    request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  me: () => request<{ user: User }>('/api/auth/me'),

  getStatus: () => request<HubStatus>('/api/status'),

  getMatches: () => request<{ matches: MatchView[] }>('/api/matches'),

  getMatch: (id: string) =>
    request<{ match: MatchView; summaries: InningsSummary[] }>(`/api/matches/${encodeURIComponent(id)}`),

  getBalls: (id: string, since = 0) =>
    request<{ balls: BallRecord[]; since: number }>(
      `/api/matches/${encodeURIComponent(id)}/balls?since=${since}`
    ),

  getLatestBalls: (id: string, tail = 100) =>
    request<{ balls: BallRecord[]; tail: number }>(
      `/api/matches/${encodeURIComponent(id)}/balls?tail=${tail}`
    ),

  getLeaderboard: (id: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${encodeURIComponent(id)}/leaderboard`),

  getMyPredictions: (id: string) =>
    request<{ predictions: PredictionRecord[]; currentRound: number }>(
      `/api/matches/${encodeURIComponent(id)}/predictions/me`
    ),

  submitPrediction: (id: string, body: { innings: number; over: number; bucket: PredictionBucket }) =>
    request<{ prediction: PredictionRecord }>(`/api/matches/${encodeURIComponent(id)}/predictions`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getChat: (id: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(id)}/chat?limit=60`),

  sendChat: (id: string, text: string) =>
    request<{ message: ChatMessage }>(`/api/matches/${encodeURIComponent(id)}/chat`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  askMatch: (id: string, question: string) =>
    request<{ answer: string; grounded: boolean; refused: boolean; source: 'ai' | 'grounded-engine' }>(
      `/api/matches/${encodeURIComponent(id)}/ask`,
      {
        method: 'POST',
        body: JSON.stringify({ question }),
      }
    ),

  simulate: (id: string, body: { action?: 'ball' | 'start' | 'pause' | 'reset'; count?: number }) =>
    request<{ simulated?: number; status?: string; scoreboard?: MatchView['scoreboard'] }>(
      `/api/matches/${encodeURIComponent(id)}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  getVapidKey: () => request<{ publicKey: string }>('/api/push/vapid-public-key'),

  subscribePush: (matchId: string, subscription: PushSubscriptionJSON) =>
    request<{ subscribed: boolean }>('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ matchId, subscription }),
    }),

  unsubscribePush: (endpoint: string) =>
    request<{ subscribed: boolean }>('/api/push/unsubscribe', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    }),
};
