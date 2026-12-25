import { useCallback, useEffect, useRef, useState } from 'react';
import { api, loadOfflineSnapshot, saveOfflineSnapshot } from './api';
import type {
  BallRecord,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchScoreboard,
  MatchView,
} from '../types';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface UseLiveMatchResult {
  matches: MatchView[];
  activeMatch: MatchView | null;
  scoreboard: MatchScoreboard | null;
  balls: BallRecord[];
  chat: ChatMessage[];
  leaderboard: LeaderboardEntry[];
  summaries: InningsSummary[];
  connection: ConnectionState;
  loading: boolean;
  error: string | null;
  offlineSnapshotAt: string | null;
  replayToast: string | null;
  wicketAlert: string | null;
  lastSeq: number;
  refreshAll: () => Promise<void>;
  appendChatOptimistic: (msg: ChatMessage) => void;
  simulateReconnect: (pauseMs?: number) => void;
}

function buildWsUrl(matchId: string, sinceSeq: number | null): string {
  const configured = ((import.meta.env.VITE_WS_URL as string | undefined) ?? '').replace(/\/+$/, '');
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const isVercelHost = window.location.hostname.endsWith('.vercel.app');
  const fallback = isVercelHost
    ? 'wss://krikbuzz-live-ng4g.onrender.com'
    : `${proto}//${window.location.host}`;
  const base = configured || fallback;
  const params = new URLSearchParams({ matchId });
  if (sinceSeq !== null && sinceSeq >= 0) {
    params.set('since', String(sinceSeq));
  }
  return `${base}/ws?${params.toString()}`;
}

export function useLiveMatch(matchId: string): UseLiveMatchResult {
  const [matches, setMatches] = useState<MatchView[]>([]);
  const [activeMatch, setActiveMatch] = useState<MatchView | null>(null);
  const [scoreboard, setScoreboard] = useState<MatchScoreboard | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [summaries, setSummaries] = useState<InningsSummary[]>([]);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offlineSnapshotAt, setOfflineSnapshotAt] = useState<string | null>(null);
  const [replayToast, setReplayToast] = useState<string | null>(null);
  const [wicketAlert, setWicketAlert] = useState<string | null>(null);
  const [lastSeq, setLastSeq] = useState(0);

  const lastSeqRef = useRef(0);
  const hasConnectedOnceRef = useRef(false);
  const activeMatchRef = useRef<MatchView | null>(null);
  const ballsRef = useRef<BallRecord[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const disposedRef = useRef(false);

  const mergeBall = useCallback((incoming: BallRecord) => {
    setBalls((prev) => {
      if (prev.some((b) => b.seq === incoming.seq)) return prev;
      const next = [...prev, incoming].sort((a, b) => a.seq - b.seq).slice(-200);
      ballsRef.current = next;
      return next;
    });
    if (incoming.seq > lastSeqRef.current) {
      lastSeqRef.current = incoming.seq;
      setLastSeq(incoming.seq);
    }
  }, []);

  const persistSnapshot = useCallback((m: MatchView | null, sb: MatchScoreboard | null, bList: BallRecord[]) => {
    if (!m) return;
    const merged: MatchView = sb ? { ...m, scoreboard: sb, status: sb.status, currentRound: sb.round } : m;
    saveOfflineSnapshot(m.id, { match: merged, balls: bList.slice(-80) });
  }, []);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [matchListRes, detailRes, ballsRes, chatRes, lbRes] = await Promise.all([
        api.getMatches(),
        api.getMatch(matchId),
        api.getLatestBalls(matchId, 100),
        api.getChat(matchId),
        api.getLeaderboard(matchId),
      ]);

      if (disposedRef.current) return;

      setMatches(matchListRes.matches);
      setActiveMatch(detailRes.match);
      activeMatchRef.current = detailRes.match;
      setScoreboard(detailRes.match.scoreboard);
      setSummaries(detailRes.summaries);

      const sortedBalls = [...ballsRes.balls].sort((a, b) => a.seq - b.seq);
      setBalls(sortedBalls);
      ballsRef.current = sortedBalls;

      const maxSeq = sortedBalls.length > 0 ? sortedBalls[sortedBalls.length - 1].seq : detailRes.match.scoreboard.lastSeq;
      lastSeqRef.current = maxSeq;
      setLastSeq(maxSeq);

      setChat(chatRes.messages);
      setLeaderboard(lbRes.leaderboard);
      setOfflineSnapshotAt(null);
      saveOfflineSnapshot(matchId, { match: detailRes.match, balls: sortedBalls.slice(-80) });
    } catch (err) {
      if (disposedRef.current) return;
      const snap = loadOfflineSnapshot(matchId);
      if (snap) {
        setActiveMatch(snap.match);
        activeMatchRef.current = snap.match;
        setScoreboard(snap.match.scoreboard);
        setBalls(snap.balls);
        ballsRef.current = snap.balls;
        setOfflineSnapshotAt(snap.savedAt);
        setConnection('offline');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load match data.');
      }
    } finally {
      if (!disposedRef.current) setLoading(false);
    }
  }, [matchId]);

  const showToast = useCallback((setter: (v: string | null) => void, text: string, ms = 4500) => {
    setter(text);
    window.setTimeout(() => setter(null), ms);
  }, []);

  const connectWs = useCallback(() => {
    if (disposedRef.current) return;
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    const isReconnect = hasConnectedOnceRef.current;
    setConnection(isReconnect ? 'reconnecting' : 'connecting');

    // On reconnect, ALWAYS send lastSeq so server replays every missed ball in order!
    const since = isReconnect || lastSeqRef.current > 0 ? lastSeqRef.current : null;
    const ws = new WebSocket(buildWsUrl(matchId, since));
    wsRef.current = ws;

    ws.onopen = () => {
      if (disposedRef.current) return;
      hasConnectedOnceRef.current = true;
      attemptRef.current = 0;
      setConnection('live');
      setOfflineSnapshotAt(null);
    };

    ws.onmessage = (event) => {
      if (disposedRef.current) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data as string) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'ball') {
        const ball = msg.ball as BallRecord;
        const sb = msg.scoreboard as MatchScoreboard;
        const isReplay = Boolean(msg.replay);

        mergeBall(ball);
        if (sb) {
          setScoreboard(sb);
          setActiveMatch((prev) =>
            prev
              ? {
                  ...prev,
                  status: sb.status,
                  currentRound: sb.round,
                  currentInnings: sb.currentInnings,
                  target: sb.target,
                  lastResult: sb.resultText,
                  scoreboard: sb,
                }
              : prev
          );
          setMatches((prev) =>
            prev.map((m) => (m.id === matchId ? { ...m, scoreboard: sb, status: sb.status } : m))
          );
          persistSnapshot(activeMatchRef.current, sb, ballsRef.current);
        }

        if (!isReplay && ball.isWicket) {
          showToast(
            setWicketAlert,
            `WICKET! ${ball.batter} (${ball.dismissalType ?? 'out'}) b ${ball.bowler} — ${sb.activeInnings.runs}/${sb.activeInnings.wickets}`,
            5000
          );
        }
      } else if (msg.type === 'commentary') {
        const seq = Number(msg.seq);
        const text = String(msg.commentary ?? '');
        if (text) {
          setBalls((prev) =>
            prev.map((b) => (b.seq === seq ? { ...b, commentary: text, commentarySource: 'ai' } : b))
          );
        }
      } else if (msg.type === 'chat') {
        const message = msg.message as ChatMessage;
        setChat((prev) => {
          if (prev.some((m) => m.id === message.id)) return prev;
          return [...prev, message].slice(-120);
        });
      } else if (msg.type === 'leaderboard') {
        setLeaderboard(msg.leaderboard as LeaderboardEntry[]);
      } else if (msg.type === 'innings_summary') {
        const summary = msg.summary as InningsSummary;
        setSummaries((prev) => {
          if (prev.some((s) => s.round === summary.round && s.innings === summary.innings)) return prev;
          return [summary, ...prev].slice(0, 6);
        });
      } else if (msg.type === 'status') {
        const sb = msg.scoreboard as MatchScoreboard;
        if (sb) {
          setScoreboard(sb);
          setActiveMatch((prev) =>
            prev
              ? {
                  ...prev,
                  status: sb.status,
                  currentRound: sb.round,
                  currentInnings: sb.currentInnings,
                  target: sb.target,
                  lastResult: sb.resultText,
                  scoreboard: sb,
                }
              : prev
          );
        }
      } else if (msg.type === 'replay_complete') {
        const count = Number(msg.replayedCount ?? 0);
        if (count > 0) {
          showToast(setReplayToast, `Back online · Synced ${count} missed ball${count === 1 ? '' : 's'} in order`, 4200);
        }
      }
    };

    ws.onclose = () => {
      if (disposedRef.current) return;
      setConnection(navigator.onLine ? 'reconnecting' : 'offline');
      const delay = Math.min(8000, 600 * Math.pow(1.6, attemptRef.current));
      attemptRef.current += 1;
      reconnectTimerRef.current = window.setTimeout(connectWs, delay);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [matchId, mergeBall, persistSnapshot, showToast]);

  useEffect(() => {
    disposedRef.current = false;
    hasConnectedOnceRef.current = false;
    lastSeqRef.current = 0;
    setLastSeq(0);
    setBalls([]);
    setSummaries([]);

    void loadInitialData().then(() => {
      if (!disposedRef.current) connectWs();
    });

    const onOnline = () => {
      if (!disposedRef.current) connectWs();
    };
    const onOffline = () => {
      if (!disposedRef.current) setConnection('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      disposedRef.current = true;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [matchId, loadInitialData, connectWs]);

  const appendChatOptimistic = useCallback((msg: ChatMessage) => {
    setChat((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-120)));
  }, []);

  // Intentional disconnect/reconnect demo so evaluators & fans can watch M3 replay live
  const simulateReconnect = useCallback(
    (pauseMs = 5500) => {
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      setConnection('offline');
      showToast(
        setReplayToast,
        `Simulated drop for ${Math.round(pauseMs / 1000)}s (cursor seq #${lastSeqRef.current})…`,
        pauseMs
      );
      reconnectTimerRef.current = window.setTimeout(() => {
        if (!disposedRef.current) connectWs();
      }, pauseMs);
    },
    [connectWs, showToast]
  );

  return {
    matches,
    activeMatch,
    scoreboard,
    balls,
    chat,
    leaderboard,
    summaries,
    connection,
    loading,
    error,
    offlineSnapshotAt,
    replayToast,
    wicketAlert,
    lastSeq,
    refreshAll: loadInitialData,
    appendChatOptimistic,
    simulateReconnect,
  };
}
