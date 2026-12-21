import { useEffect, useState } from 'react';
import { Activity, Pause, Play, RotateCcw, Shield, Zap, Loader2, WifiOff } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { HubStatus, User } from '../types';

interface AdminPanelProps {
  matchId: string;
  user: User | null;
  onRequireAuth: () => void;
  onTestReplay: () => void;
}

export function AdminPanel({ matchId, user, onRequireAuth, onTestReplay }: AdminPanelProps) {
  const [hubStatus, setHubStatus] = useState<HubStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const load = () => {
      api
        .getStatus()
        .then(setHubStatus)
        .catch(() => {});
    };
    load();
    const id = window.setInterval(load, 5000);
    return () => window.clearInterval(id);
  }, []);

  const runAction = async (body: { action?: 'ball' | 'start' | 'pause' | 'reset'; count?: number }, label: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await api.simulate(matchId, body);
      setMsg({ kind: 'ok', text: `${label} succeeded for "${matchId}".` });
    } catch (err) {
      setMsg({
        kind: 'err',
        text: err instanceof ApiError ? `${err.status}: ${err.message}` : 'Simulation call failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Admin simulator and hub telemetry" className="space-y-4">
      {/* Live Hub Status */}
      <div className="rounded-2xl border border-emerald-500/20 bg-[#0c1a14]/95 p-4">
        <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-200">
          <Activity className="h-4 w-4 text-emerald-400" />
          Realtime Hub Status
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs tabular-nums">
          <div className="rounded-xl border border-emerald-500/15 bg-black/35 p-2.5">
            <div className="text-[10px] text-emerald-200/55">WS Clients</div>
            <div className="mt-0.5 text-lg font-bold text-white">{hubStatus?.connectedClients ?? '—'}</div>
          </div>
          <div className="rounded-xl border border-emerald-500/15 bg-black/35 p-2.5">
            <div className="text-[10px] text-emerald-200/55">Redis Pub/Sub</div>
            <div className={`mt-0.5 text-sm font-bold ${hubStatus?.redisConnected ? 'text-emerald-300' : 'text-amber-300'}`}>
              {hubStatus?.redisConnected ? 'Connected' : 'Single-node'}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-500/15 bg-black/35 p-2.5">
            <div className="text-[10px] text-emerald-200/55">AI Provider</div>
            <div className="mt-0.5 text-sm font-bold text-sky-300 uppercase">
              {hubStatus?.aiProvider === 'none' ? 'Grounded DB' : hubStatus?.aiProvider ?? '—'}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-500/15 bg-black/35 p-2.5">
            <div className="text-[10px] text-emerald-200/55">Instance</div>
            <div className="mt-0.5 truncate text-xs font-semibold text-emerald-100">
              {hubStatus?.instanceId ?? '—'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onTestReplay}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-200 transition hover:border-emerald-400/50 hover:bg-emerald-500/20 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <WifiOff className="h-3.5 w-3.5" />
          Test Reconnect Replay (5s drop)
        </button>
      </div>

      {/* Admin Controls */}
      <div className="rounded-2xl border border-amber-500/25 bg-[#0c1a14]/95 p-4">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
          <Shield className="h-4 w-4" />
          Admin Match Simulator ({matchId})
        </h3>

        {!user ? (
          <div className="mt-3 space-y-2 text-xs text-emerald-100/75">
            <p>
              <code>POST /api/matches/{matchId}/simulate</code> is enforced as admin-only on the server (HTTP 401/403).
            </p>
            <button
              type="button"
              onClick={onRequireAuth}
              className="rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              Sign in as Admin
            </button>
          </div>
        ) : user.role !== 'admin' ? (
          <p className="mt-2.5 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200">
            Signed in as <strong>{user.name}</strong> (role: <code>fan</code>). Admin role is required to control the simulator.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: 'ball', count: 1 }, '+1 Ball')}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2.5 text-xs font-bold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
              +1 Ball
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: 'ball', count: 6 }, '+6 Balls')}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60"
            >
              +1 Over (6 Balls)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: 'start' }, 'Auto-sim started')}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/20 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" /> Start Loop
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: 'pause' }, 'Auto-sim paused')}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-60"
            >
              <Pause className="h-3.5 w-3.5" /> Pause Loop
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: 'reset' }, 'New round started')}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-emerald-100 hover:bg-white/10 disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Start New Match Round
            </button>
          </div>
        )}

        {msg && (
          <p
            role="alert"
            className={`mt-2.5 rounded-xl px-3 py-2 text-xs ${
              msg.kind === 'ok'
                ? 'border border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                : 'border border-red-400/30 bg-red-500/10 text-red-200'
            }`}
          >
            {msg.text}
          </p>
        )}
      </div>
    </section>
  );
}
