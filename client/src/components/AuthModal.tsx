import { useState, type FormEvent } from 'react';
import { X, Shield, User as UserIcon, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { api, ApiError } from '../lib/api';
import type { User } from '../types';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (token: string, user: User) => void;
}

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) {
    return null;
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.signup({ email, password, name });
      onSuccess(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setMode('login');
    setError(null);
    setBusy(true);
    try {
      const res = await api.login({ email: demoEmail, password: demoPassword });
      onSuccess(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demo login failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="card-3d border-beam w-full max-w-md rounded-2xl p-6 shadow-2xl"
          >
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 id="auth-modal-title" className="font-[family-name:var(--font-display)] text-xl font-bold text-white">
              {mode === 'login' ? 'Sign in to Krikbuzz Live' : 'Create your fan account'}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-300">
              Predict overs, join live chat, and climb the leaderboard.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/[0.07] hover:text-white focus:outline-none focus:ring-2 focus:ring-white/60"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-black/40 p-1">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); }}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'login' ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-300 hover:text-white'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(null); }}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'signup' ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-300 hover:text-white'
            }`}
          >
            Create account
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-zinc-200">
                Display name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Virat Fan"
                className="w-full rounded-xl border border-white/20 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500/35 focus:border-white/40 focus:outline-none focus:ring-1 focus:ring-white/60"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-zinc-200">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/20 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500/35 focus:border-white/40 focus:outline-none focus:ring-1 focus:ring-white/60"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-zinc-200">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 characters"
              className="w-full rounded-xl border border-white/20 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500/35 focus:border-white/40 focus:outline-none focus:ring-1 focus:ring-white/60"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-100 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-zinc-300"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'login' ? 'Sign in' : 'Join as Fan'}
          </button>
        </form>

        <div className="mt-5 border-t border-white/15 pt-4">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Quick demo accounts
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void quickLogin('fan@krikbuzz.live', 'Fan@123')}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/40 hover:bg-white/10"
            >
              <UserIcon className="h-3.5 w-3.5 text-white" />
              Demo Fan
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void quickLogin('admin@krikbuzz.live', 'Admin@123')}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-xs font-medium text-amber-100 transition hover:border-amber-400/50 hover:bg-amber-500/15"
            >
              <Shield className="h-3.5 w-3.5 text-amber-400" />
              Match Admin
            </button>
          </div>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
