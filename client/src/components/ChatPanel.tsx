import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, ShieldAlert, ShieldCheck, Loader2 } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { ChatMessage, User } from '../types';

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  user: User | null;
  onRequireAuth: () => void;
  onMessageSent: (msg: ChatMessage) => void;
}

const QUICK_CHEERS = ['What a shot! 🔥', 'Come on bowlers!', 'Six incoming! 🚀', 'Great cricket!'];

export function ChatPanel({
  matchId,
  messages,
  user,
  onRequireAuth,
  onMessageSent,
}: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [alert, setAlert] = useState<{ kind: 'mod' | 'rate' | 'err'; text: string } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const send = async (content: string) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    if (!user) {
      onRequireAuth();
      return;
    }

    setSending(true);
    setAlert(null);
    try {
      const res = await api.sendChat(matchId, trimmed);
      onMessageSent(res.message);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setAlert({
            kind: 'mod',
            text: `Blocked by moderation (HTTP 422): ${err.reason ?? err.message}`,
          });
        } else if (err.status === 429) {
          setAlert({ kind: 'rate', text: err.message });
        } else {
          setAlert({ kind: 'err', text: err.message });
        }
      } else {
        setAlert({ kind: 'err', text: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(text);
  };

  return (
    <section
      aria-label="Live fan chat"
      className="card-3d flex h-[520px] flex-col overflow-hidden rounded-2xl lg:h-[460px]"
    >
      <div className="flex items-center justify-between border-b border-white/15 px-4 py-2.5">
        <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-400">
          <MessageSquare className="h-4 w-4 text-white" />
          Fan Chat
        </h2>
        <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2 py-0.5 text-[10px] font-medium text-zinc-100">
          <ShieldCheck className="h-3 w-3" />
          AI Moderated · 5/10s
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3" aria-live="polite">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <MessageSquare className="mb-2 h-6 w-6 text-zinc-1000/40" />
            <p className="text-xs font-medium text-zinc-300">No messages yet</p>
            <p className="mt-0.5 text-[11px] text-zinc-500">Start the stadium buzz!</p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = user?.id === m.userId;
            return (
              <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div className="mb-0.5 flex items-center gap-1.5 px-1 text-[10px] text-zinc-400">
                  <span className={m.userRole === 'admin' ? 'font-bold text-amber-300' : 'font-semibold text-zinc-200'}>
                    {m.userName}
                  </span>
                  {m.userRole === 'admin' && (
                    <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold uppercase text-amber-300">
                      Admin
                    </span>
                  )}
                  <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <div
                  className={`max-w-[88%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                    mine
                      ? 'rounded-tr-sm bg-white/20 text-white border border-white/30'
                      : 'rounded-tl-sm bg-black/40 text-zinc-100 border border-white/15'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Moderation / Rate limit alert */}
      {alert && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
            alert.kind === 'mod'
              ? 'border-red-500/40 bg-red-500/15 text-red-100'
              : 'border-amber-400/35 bg-amber-500/15 text-amber-100'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{alert.text}</span>
        </div>
      )}

      {/* Quick reaction chips */}
      <div className="flex gap-1.5 overflow-x-auto border-t border-white/10 px-3 pt-2">
        {QUICK_CHEERS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void send(q)}
            disabled={sending}
            className="shrink-0 rounded-full border border-white/20 bg-white/[0.04] px-2.5 py-1 text-[10px] font-medium text-zinc-200 transition hover:border-white/40 hover:bg-white/10"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2 p-3">
        <label htmlFor="chat-input" className="sr-only">
          Write a chat message
        </label>
        <input
          id="chat-input"
          type="text"
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Say something to the crowd…' : 'Sign in to chat live…'}
          className="flex-1 rounded-xl border border-white/20 bg-black/45 px-3 py-2 text-xs text-white placeholder-zinc-500/35 focus:border-white/40 focus:outline-none focus:ring-1 focus:ring-white/60"
        />
        <button
          type="submit"
          disabled={sending || (Boolean(user) && !text.trim())}
          aria-label="Send chat message"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-950 transition hover:bg-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-zinc-300"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </section>
  );
}
