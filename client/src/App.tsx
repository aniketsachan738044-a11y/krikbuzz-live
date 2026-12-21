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
import { clearAuth, getStoredUser, saveAuth } from './lib/api';
import { disableWicketPush, enableWicketPush, getCurrentPushSubscription } from './lib/push';
import { useLiveMatch } from './lib/useLiveMatch';
import { ScoreboardHeader } from './components/ScoreboardHeader';
import { BallFeed } from './components/BallFeed';
import { StadiumStage3D } from './components/StadiumStage3D';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskPanel } from './components/AskPanel';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import type { User } from './types';

type MobileTab = 'feed' | 'predict' | 'chat' | 'ask' | 'admin';

export default function App() {
  const [matchId, setMatchId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('matchId') || 'demo';
  });
  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [authOpen, setAuthOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('feed');
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushToast, setPushToast] = useState<string | null>(null);

  const live = useLiveMatch(matchId);
  const latestBall = live.balls.length > 0 ? live.balls[live.balls.length - 1] : null;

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
    <div className="min-h-screen pb-20 lg:pb-8">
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
      />

      {/* Live Alerts (Wicket assertive + Replay sync + Push status) */}
      <div className="fixed inset-x-0 top-2 z-50 mx-auto flex max-w-md flex-col gap-2 px-4 pointer-events-none">
        {live.wicketAlert && (
          <div
            role="alert"
            aria-live="assertive"
            className="pointer-events-auto rounded-2xl border border-red-400/60 bg-red-600/95 px-4 py-3 text-center text-xs font-extrabold tracking-wide text-white shadow-2xl shadow-red-900/50 animate-ball-pop"
          >
            {live.wicketAlert}
          </div>
        )}
        {live.replayToast && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto rounded-xl border border-emerald-400/40 bg-[#0d2219]/95 px-4 py-2 text-center text-xs font-semibold text-emerald-200 shadow-xl"
          >
            {live.replayToast}
          </div>
        )}
        {pushToast && (
          <div
            role="status"
            className="pointer-events-auto rounded-xl border border-sky-400/40 bg-[#0d1e27]/95 px-4 py-2 text-center text-xs font-medium text-sky-100 shadow-xl"
          >
            {pushToast}
          </div>
        )}
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-3 pt-4 sm:px-6">
        {live.loading ? (
          <div className="grid gap-4 lg:grid-cols-12" aria-busy="true" aria-label="Loading match data">
            <div className="h-64 animate-pulse rounded-2xl bg-emerald-500/10 lg:col-span-5" />
            <div className="h-64 animate-pulse rounded-2xl bg-emerald-500/10 lg:col-span-4" />
            <div className="h-64 animate-pulse rounded-2xl bg-emerald-500/10 lg:col-span-3" />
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
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-emerald-950 hover:bg-emerald-400"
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
        className="fixed inset-x-0 bottom-0 z-40 border-t border-emerald-500/20 bg-[#07110d]/95 backdrop-blur-xl lg:hidden"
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
                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                  active ? 'text-emerald-400' : 'text-emerald-200/55 hover:text-emerald-100'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'scale-110' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
