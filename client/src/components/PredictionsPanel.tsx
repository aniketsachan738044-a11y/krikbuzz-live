import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Lock, Target, Loader2 } from 'lucide-react';
import { TiltCard3D } from './TiltCard3D';
import { api, ApiError } from '../lib/api';
import type {
  LeaderboardEntry,
  MatchScoreboard,
  PredictionBucket,
  PredictionRecord,
  User,
} from '../types';

interface PredictionsPanelProps {
  matchId: string;
  scoreboard: MatchScoreboard | null;
  leaderboard: LeaderboardEntry[];
  user: User | null;
  onRequireAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: '0-5', label: '0–5', hint: 'Tight over' },
  { value: '6-10', label: '6–10', hint: 'Par over' },
  { value: '11+', label: '11+', hint: 'Big over!' },
];

export function PredictionsPanel({
  matchId,
  scoreboard,
  leaderboard,
  user,
  onRequireAuth,
}: PredictionsPanelProps) {
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const activeInnings = scoreboard?.currentInnings ?? 1;
  const maxOvers = scoreboard?.oversPerInnings ?? 5;
  const nextOpenOver = scoreboard?.nextOpenOver ?? 1;

  // Pick the earliest open over (if current innings is full, point to next innings over 1)
  const targetInnings =
    nextOpenOver <= maxOvers ? activeInnings : activeInnings === 1 ? 2 : activeInnings;
  const targetOver = nextOpenOver <= maxOvers ? nextOpenOver : 1;
  const roundEnded = scoreboard?.status === 'completed' || (activeInnings === 2 && nextOpenOver > maxOvers);

  useEffect(() => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    let cancelled = false;
    api
      .getMyPredictions(matchId)
      .then((res) => {
        if (!cancelled) setMyPredictions(res.predictions);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [matchId, user, leaderboard]);

  const currentRound = scoreboard?.round ?? 1;
  const existingForTarget = myPredictions.find(
    (p) => p.round === currentRound && p.innings === targetInnings && p.overNumber === targetOver
  );

  const submit = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.submitPrediction(matchId, {
        innings: targetInnings,
        over: targetOver,
        bucket: selectedBucket,
      });
      setMyPredictions((prev) => [res.prediction, ...prev]);
      setFeedback({
        kind: 'ok',
        text: `Locked in ${selectedBucket} runs for Inn ${targetInnings}, Over ${targetOver}!`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Could not submit prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="Over predictions and leaderboard" className="space-y-4">
      {/* Predictor Card */}
      <TiltCard3D maxTilt={4} className="card-3d rounded-2xl p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-white">
              <Target className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="truncate">Predict Next Over</span>
            </h2>
            <p className="mt-0.5 text-[11px] text-emerald-200/60">
              Exact: <strong className="text-emerald-300">10 pts</strong> · Adjacent: <strong className="text-amber-300">3 pts</strong>
            </p>
          </div>
          {!roundEnded && (
            <span className="shrink-0 whitespace-nowrap rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 tabular-nums">
              Inn {targetInnings} · Ov {targetOver}
            </span>
          )}
        </div>
        {!roundEnded && scoreboard && targetOver > scoreboard.currentOverNumber && (
          <p className="mt-2 inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] text-emerald-200/65 tabular-nums">
            <Lock className="h-2.5 w-2.5 text-amber-300" />
            Over {scoreboard.currentOverNumber} locked (in progress)
          </p>
        )}

        {roundEnded ? (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100">
            <Lock className="h-4 w-4 shrink-0 text-amber-300" />
            <span>Match finished — next match starts automatically in a few seconds!</span>
          </div>
        ) : existingForTarget ? (
          <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-100">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <p className="font-semibold text-white">
                Predicted <strong>{existingForTarget.bucket}</strong> runs for Inn {targetInnings}, Over {targetOver}
              </p>
              <p className="text-[11px] text-emerald-200/65">
                Auto-scores right when the over finishes. One prediction per over.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {BUCKETS.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setSelectedBucket(b.value)}
                  className={`rounded-xl border px-2 py-2.5 text-center transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                    selectedBucket === b.value
                      ? 'border-emerald-400 bg-emerald-500/25 text-white shadow-md shadow-emerald-950/50'
                      : 'border-emerald-500/15 bg-black/35 text-emerald-100/80 hover:border-emerald-400/40'
                  }`}
                >
                  <div className="text-sm font-extrabold tabular-nums">{b.label}</div>
                  <div className="text-[10px] text-emerald-200/60">{b.hint}</div>
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void submit()}
              className="btn-3d mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-500 py-2.5 text-xs font-extrabold text-emerald-950 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-emerald-300"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {user ? `Lock Prediction (${selectedBucket} runs)` : 'Sign in to Predict'}
            </button>
          </>
        )}

        {feedback && (
          <div
            role="alert"
            className={`mt-2.5 rounded-xl px-3 py-2 text-xs ${
              feedback.kind === 'ok'
                ? 'border border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                : 'border border-red-400/30 bg-red-500/10 text-red-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </TiltCard3D>

      {/* Live Leaderboard */}
      <div className="overflow-hidden rounded-2xl border border-emerald-500/15 bg-[#0c1a14]/90">
        <div className="flex items-center justify-between border-b border-emerald-500/15 px-4 py-2.5">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-200">
            <Award className="h-4 w-4 text-amber-400" />
            Live Leaderboard
          </h3>
          <span className="text-[10px] text-emerald-200/50">{leaderboard.length} fans</span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-emerald-200/50">
            No predictions yet — be the first to top the board!
          </p>
        ) : (
          <div className="divide-y divide-emerald-500/10">
            {leaderboard.slice(0, 10).map((entry) => (
              <div
                key={entry.userId}
                className={`flex items-center justify-between px-4 py-2.5 text-xs ${
                  user?.id === entry.userId ? 'bg-emerald-500/10' : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                      entry.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : entry.rank === 2
                          ? 'bg-slate-300 text-slate-950'
                          : entry.rank === 3
                            ? 'bg-orange-400 text-slate-950'
                            : 'bg-white/10 text-emerald-100/80'
                    }`}
                  >
                    {entry.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">
                      {entry.name}
                      {user?.id === entry.userId && (
                        <span className="ml-1 text-[10px] text-emerald-300">(you)</span>
                      )}
                    </p>
                    <p className="text-[10px] text-emerald-200/55 tabular-nums">
                      {entry.exactHits} exact · {entry.nearHits} close · {entry.scoredPredictions}/{entry.totalPredictions} scored
                    </p>
                  </div>
                </div>
                <span className="font-[family-name:var(--font-display)] text-sm font-bold text-emerald-300 tabular-nums">
                  {entry.points} <span className="text-[10px] font-normal text-emerald-200/60">pts</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* My Recent Predictions */}
      {myPredictions.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-emerald-500/15 bg-[#0c1a14]/90">
          <div className="border-b border-emerald-500/15 px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-emerald-200/55">
            Your Predictions
          </div>
          <div className="divide-y divide-emerald-500/10">
            {myPredictions.slice(0, 6).map((p) => (
              <div key={p.id} className="flex items-center justify-between px-4 py-2 text-xs tabular-nums">
                <div>
                  <span className="font-semibold text-white">
                    R{p.round} · I{p.innings} Ov {p.overNumber}
                  </span>
                  <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-emerald-100">
                    Pick: {p.bucket}
                  </span>
                </div>
                {p.status === 'scored' ? (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      p.pointsAwarded === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.pointsAwarded === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-white/10 text-emerald-200/60'
                    }`}
                  >
                    Actual {p.actualRuns} ({p.actualBucket}) · +{p.pointsAwarded} pts
                  </span>
                ) : (
                  <span className="text-[10px] text-emerald-200/50">Pending</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
