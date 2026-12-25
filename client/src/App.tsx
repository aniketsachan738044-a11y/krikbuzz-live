import { useEffect, useState } from 'react';
import {
  MessageSquare,
  Radio,
  RefreshCw,
  Shield,
  Sparkles,
  Target,
  AlertTriangle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { clearAuth, getStoredUser, saveAuth } from './lib/api';
import { disableWicketPush, enableWicketPush, getCurrentPushSubscription } from './lib/push';
import { useLiveMatch } from './lib/useLiveMatch';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import type { UiTheme } from './components/ThemeSwitcher';
import { ScoreboardHeader } from './components/ScoreboardHeader';
import { BallFeed } from './components/BallFeed';
import { StadiumStage3D } from './components/StadiumStage3D';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskPanel } from './components/AskPanel';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { Footer } from './components/Footer';
import { LegalModal, type LegalDoc } from './components/LegalModal';
import type { User } from './types';

type MobileTab = 'feed' | 'predict' | 'chat' | 'ask' | 'admin';

export default function App() {
  const [matchId, setMatchId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('matchId') || 'demo';
  });
  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [authOpen, setAuthOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDoc>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const isNotFound =
    typeof window !== 'undefined' &&
    window.location.pathname !== '/' &&
    window.location.pathname !== '/index.html';
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushToast, setPushToast] = useState<string | null>(null);
  const [theme, setTheme] = useState<UiTheme>(() => {
    try {
      const saved = localStorage.getItem('krikbuzz_theme');
      if (saved === 'sunrise' || saved === 'sky' || saved === 'lavender' || saved === 'plasma') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'sunrise';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-mode', theme === 'plasma' ? 'dark' : 'light');
    try {
      localStorage.setItem('krikbuzz_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const live = useLiveMatch(matchId);
  const currentRound = live.scoreboard?.round ?? 1;
  const roundBalls = live.balls.filter((b) => b.round === currentRound);
  const latestBall = roundBalls.length > 0 ? roundBalls[roundBalls.length - 1] : null;
  const ambientPulseKind: 'six' | 'four' | 'wicket' | null = !latestBall
    ? null
    : latestBall.isWicket
      ? 'wicket'
      : latestBall.runsOffBat === 6
        ? 'six'
        : latestBall.runsOffBat === 4
          ? 'four'
          : null;

  useEffect(() => {
    getCurrentPushSubscription().then((sub) => setPushEnabled(Boolean(sub)));
  }, []);

  const handleAuthSuccess = (token: string, loggedUser: User) => {
    saveAuth(token, loggedUser);
    setUser(loggedUser);
  };

  const handleLogout = () => {
    clearAuth();
    setUser(null);
  };

  const handleTogglePush = async () => {
    if (pushEnabled) {
      await disableWicketPush();
      setPushEnabled(false);
      setPushToast('Wicket push alerts disabled.');
    } else {
      const res = await enableWicketPush(matchId);
      setPushEnabled(res.ok);
      setPushToast(res.message);
    }
    window.setTimeout(() => setPushToast(null), 3500);
  };

  const navItems: Array<{ id: MobileTab; label: string; icon: typeof Radio }> = [
    { id: 'feed', label: 'Live', icon: Radio },
    { id: 'predict', label: 'Predict', icon: Target },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'ask', label: 'Ask AI', icon: Sparkles },
    { id: 'admin', label: 'Hub', icon: Shield },
  ];

  return (
    <div className="relative min-h-screen pb-20 lg:pb-8">
      <AmbientBackdrop pulseKind={ambientPulseKind} pulseKey={latestBall?.seq ?? 0} />
      <ScoreboardHeader
        matches={live.matches}
        activeMatch={live.activeMatch}
        scoreboard={live.scoreboard}
        matchId={matchId}
        onSelectMatch={setMatchId}
        connection={live.connection}
        lastSeq={live.lastSeq}
        offlineSnapshotAt={live.offlineSnapshotAt}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        pushEnabled={pushEnabled}
        onTogglePush={() => void handleTogglePush()}
        theme={theme}
        onThemeChange={setTheme}
      />

      {/* Live Alerts (Wicket assertive + Replay sync + Push status) */}
      <div className="fixed inset-x-0 top-16 z-50 mx-auto flex max-w-md flex-col gap-2 px-4 pointer-events-none sm:top-3">
        <AnimatePresence>
          {live.wicketAlert && (
            <motion.div
              key="wicket-alert"
              initial={{ opacity: 0, y: -24, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              role="alert"
              aria-live="assertive"
              className="pointer-events-auto rounded-2xl border border-red-400/60 bg-red-600/95 px-4 py-3 text-center text-xs font-extrabold tracking-wide text-white shadow-2xl shadow-red-900/50"
            >
              {live.wicketAlert}
            </motion.div>
          )}
          {live.replayToast && (
            <motion.div
              key="replay-toast"
              initial={{ opacity: 0, y: -16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 380, damping: 26 }}
              role="status"
              aria-live="polite"
              className="pointer-events-auto rounded-xl border border-white/30 bg-[#18181c]/95 px-4 py-2 text-center text-xs font-semibold text-zinc-100 shadow-xl"
            >
              {live.replayToast}
            </motion.div>
          )}
          {pushToast && (
            <motion.div
              key="push-toast"
              initial={{ opacity: 0, y: -16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.95 }}
              role="status"
              className="pointer-events-auto rounded-xl border border-sky-400/40 bg-[#18181c]/95 px-4 py-2 text-center text-xs font-medium text-sky-100 shadow-xl"
            >
              {pushToast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-3 pt-4 sm:px-6">
        {isNotFound ? (
          <section className="card-3d mx-auto my-12 max-w-md rounded-3xl p-8 text-center">
            <p className="font-[family-name:var(--font-display)] text-5xl font-bold text-white">404</p>
            <h2 className="mt-2 text-lg font-bold text-white">Bowled out — page not found</h2>
            <p className="mt-1 text-xs text-zinc-400">
              That route isn&apos;t on the scorecard. Jump right back to the live match centre!
            </p>
            <a
              href="/"
              className="btn-3d mt-5 inline-flex items-center justify-center rounded-xl px-5 py-2.5 text-xs font-extrabold"
            >
              Back to Live Match
            </a>
          </section>
        ) : live.loading ? (
          <div className="grid gap-4 lg:grid-cols-12" aria-busy="true" aria-label="Loading match data">
            <div className="h-64 animate-pulse rounded-2xl bg-white/[0.07] lg:col-span-5" />
            <div className="h-64 animate-pulse rounded-2xl bg-white/[0.07] lg:col-span-4" />
            <div className="h-64 animate-pulse rounded-2xl bg-white/[0.07] lg:col-span-3" />
          </div>
        ) : live.error ? (
          <div
            role="alert"
            className="mx-auto max-w-lg rounded-2xl border border-red-500/35 bg-red-500/10 p-6 text-center"
          >
            <AlertTriangle className="mx-auto mb-2 h-8 w-8 text-red-400" />
            <h2 className="text-sm font-bold text-white">Couldn’t load match centre</h2>
            <p className="mt-1 text-xs text-red-200/80">{live.error}</p>
            <button
              type="button"
              onClick={() => void live.refreshAll()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-white"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        ) : (
          <>
            {/* Desktop 3-column Broadcast Command Centre */}
            <div className="hidden gap-5 lg:grid lg:grid-cols-12 lg:items-start">
              <div className="space-y-4 lg:col-span-5">
                <StadiumStage3D latestBall={latestBall} scoreboard={live.scoreboard} />
                <BallFeed
                  balls={live.balls}
                  scoreboard={live.scoreboard}
                  summaries={live.summaries}
                />
              </div>

              <div className="space-y-4 lg:col-span-4">
                <AskPanel matchId={matchId} />
                <ChatPanel
                  matchId={matchId}
                  messages={live.chat}
                  user={user}
                  onRequireAuth={() => setAuthOpen(true)}
                  onMessageSent={live.appendChatOptimistic}
                />
              </div>

              <div className="space-y-4 lg:col-span-3">
                <PredictionsPanel
                  matchId={matchId}
                  scoreboard={live.scoreboard}
                  leaderboard={live.leaderboard}
                  user={user}
                  onRequireAuth={() => setAuthOpen(true)}
                />
                <AdminPanel
                  matchId={matchId}
                  user={user}
                  onRequireAuth={() => setAuthOpen(true)}
                  onTestReplay={() => live.simulateReconnect(5500)}
                />
              </div>
            </div>

            {/* Mobile single-column tabbed layout */}
            <div className="lg:hidden">
              {mobileTab === 'feed' && (
                <div className="space-y-4">
                  <StadiumStage3D latestBall={latestBall} scoreboard={live.scoreboard} />
                  <BallFeed
                    balls={live.balls}
                    scoreboard={live.scoreboard}
                    summaries={live.summaries}
                  />
                </div>
              )}
              {mobileTab === 'predict' && (
                <PredictionsPanel
                  matchId={matchId}
                  scoreboard={live.scoreboard}
                  leaderboard={live.leaderboard}
                  user={user}
                  onRequireAuth={() => setAuthOpen(true)}
                />
              )}
              {mobileTab === 'chat' && (
                <ChatPanel
                  matchId={matchId}
                  messages={live.chat}
                  user={user}
                  onRequireAuth={() => setAuthOpen(true)}
                  onMessageSent={live.appendChatOptimistic}
                />
              )}
              {mobileTab === 'ask' && <AskPanel matchId={matchId} />}
              {mobileTab === 'admin' && (
                <AdminPanel
                  matchId={matchId}
                  user={user}
                  onRequireAuth={() => setAuthOpen(true)}
                  onTestReplay={() => live.simulateReconnect(5500)}
                />
              )}
            </div>
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="header-surface fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur-xl lg:hidden"
      >
        <div className="grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMobileTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                  active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-x-3 top-0 h-[2px] rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.75)]"
                  />
                )}
                <Icon className={`h-4 w-4 ${active ? 'scale-110' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <Footer onOpenLegal={setLegalDoc} />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={handleAuthSuccess}
      />

      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
}
