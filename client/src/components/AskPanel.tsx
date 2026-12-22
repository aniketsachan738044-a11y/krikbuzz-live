import { useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, ShieldCheck, ShieldOff, Sparkles, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { api, ApiError } from '../lib/api';

interface AskPanelProps {
  matchId: string;
}

interface QaTurn {
  id: number;
  question: string;
  answer: string;
  grounded: boolean;
  refused: boolean;
  source: 'ai' | 'grounded-engine';
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who is the top bowler?',
  'What is the current run rate?',
  'How many extras so far?',
  'What is the weather tomorrow?',
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function AskPanel({ matchId }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<QaTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setTurns((prev) => [
        {
          id: Date.now(),
          question: trimmed,
          answer: res.answer,
          grounded: res.grounded,
          refused: res.refused,
          source: res.source,
        },
        ...prev,
      ]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reach match analyst.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  // Bonus: Voice "Ask the match" via Web Speech API
  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    setError(null);
    const recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuestion(transcript);
        void ask(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setError('Could not capture voice. Check microphone permission.');
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  return (
    <section
      aria-label="Ask the match AI"
      className="card-3d border-beam flex flex-col overflow-hidden rounded-2xl !border-sky-500/25"
    >
      <div className="flex items-center justify-between border-b border-sky-500/15 bg-sky-500/5 px-4 py-2.5">
        <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-200">
          <Sparkles className="h-4 w-4 text-sky-400" />
          Ask the Match
        </h2>
        <div className="flex items-center gap-2">
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setTurns([])}
              className="text-[10px] font-medium text-zinc-400 transition hover:text-white"
            >
              Clear
            </button>
          )}
          <span className="text-[10px] font-medium text-sky-300/80">Grounded · Voice</span>
        </div>
      </div>

      {/* Prompt composer */}
      <form onSubmit={handleSubmit} className="border-b border-white/10 p-3">
        <div className="flex items-center gap-2">
          <label htmlFor="ask-input" className="sr-only">
            Ask a question about this match
          </label>
          <input
            id="ask-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Who is the top scorer?"
            className="flex-1 rounded-xl border border-sky-500/20 bg-black/45 px-3 py-2 text-xs text-white placeholder-zinc-500/35 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
          />
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? 'Stop voice input' : 'Ask using voice'}
            title={listening ? 'Stop listening' : 'Ask using voice'}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition focus:outline-none focus:ring-2 focus:ring-sky-400 ${
              listening
                ? 'border-red-400 bg-red-500/25 text-red-200 animate-pulse'
                : 'border-sky-400/25 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <button
            type="submit"
            disabled={loading || question.trim().length < 2}
            aria-label="Submit question"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-400 text-slate-950 transition hover:bg-sky-300 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-sky-300"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>

        {/* Suggested prompts */}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void ask(s)}
              disabled={loading}
              className="rounded-full border border-sky-400/20 bg-sky-500/5 px-2.5 py-1 text-[10px] font-medium text-sky-100/85 transition hover:border-sky-300/45 hover:bg-sky-500/15"
            >
              {s}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-2 rounded-lg border border-red-400/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-200">
            {error}
          </p>
        )}
      </form>

      {/* Answer History */}
      <div className="max-h-72 space-y-2.5 overflow-y-auto p-3" aria-live="polite">
        {turns.length === 0 ? (
          <p className="py-5 text-center text-xs text-zinc-400">
            Every answer is strictly verified against stored ball-by-ball stats — unanswerable questions are politely refused.
          </p>
        ) : (
          <AnimatePresence initial={false}>
            {turns.map((turn) => (
              <motion.article
                key={turn.id}
                layout
                initial={{ opacity: 0, y: -10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                className="rounded-xl border border-white/15 bg-black/35 p-3 text-xs"
              >
              <p className="font-semibold text-sky-200">Q: {turn.question}</p>
              <p className="mt-1.5 leading-relaxed text-zinc-100">{turn.answer}</p>
              <div className="mt-2 flex items-center gap-2 text-[10px]">
                {turn.refused ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-200">
                    <ShieldOff className="h-3 w-3" />
                    Refused (not in match data)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-white/10 px-2 py-0.5 font-semibold text-zinc-400">
                    <ShieldCheck className="h-3 w-3" />
                    Verified · {turn.source === 'ai' ? 'AI + Guardrail' : 'Match DB'}
                  </span>
                )}
              </div>
              </motion.article>
            ))}
          </AnimatePresence>
        )}
      </div>
    </section>
  );
}
