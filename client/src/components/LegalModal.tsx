import { AnimatePresence, motion } from 'motion/react';
import { X, Shield, FileText } from 'lucide-react';

export type LegalDoc = 'privacy' | 'terms' | null;

interface LegalModalProps {
  doc: LegalDoc;
  onClose: () => void;
}

/**
 * S-RACER Privacy Policy & Terms of Use dialogs.
 * Draft tailored to Krikbuzz Live's actual data usage — flag legal review and replace
 * the explicit contact placeholder before commercial/public production launch.
 */
export function LegalModal({ doc, onClose }: LegalModalProps) {
  return (
    <AnimatePresence>
      {doc && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="card-3d max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 id="legal-modal-title" className="flex items-center gap-2 font-[family-name:var(--font-display)] text-lg font-bold text-white">
                {doc === 'privacy' ? <Shield className="h-5 w-5 text-sky-400" /> : <FileText className="h-5 w-5 text-amber-400" />}
                {doc === 'privacy' ? 'Privacy Policy' : 'Terms of Use'}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close legal dialog"
                className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {doc === 'privacy' ? (
              <div className="space-y-3 text-xs leading-relaxed text-zinc-300">
                <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                  Draft template for demo/competition review. Replace contact details and have legal counsel review before commercial launch.
                </p>
                <p>
                  <strong className="text-white">Data we collect:</strong> When you create an account, we store your display name, email address, and bcrypt-hashed password. Gameplay actions (over predictions, approved chat messages, and optional Web Push wicket subscription endpoints) are stored in PostgreSQL.
                </p>
                <p>
                  <strong className="text-white">Cookies &amp; browser storage:</strong> Krikbuzz Live uses only essential <code>localStorage</code> items (your login session token, selected color theme, and offline scorecard snapshot). We do <strong>not</strong> set third-party advertising or tracking cookies.
                </p>
                <p>
                  <strong className="text-white">AI processing:</strong> When an external LLM key is enabled on the server, chat messages and match questions are sent strictly for moderation and grounded match Q&amp;A. We never send passwords or emails to AI providers.
                </p>
                <p>
                  <strong className="text-white">Contact:</strong> Open an issue on{' '}
                  <a
                    href="https://github.com/aniketsachan738044-a11y/krikbuzz-live/issues"
                    target="_blank"
                    rel="noreferrer"
                    className="text-sky-400 underline"
                  >
                    GitHub Issues
                  </a>{' '}
                  (add your support email before commercial launch).
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-xs leading-relaxed text-zinc-300">
                <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                  Draft template for demo/competition review. Have legal counsel review before commercial launch.
                </p>
                <p>
                  <strong className="text-white">Simulated live matches:</strong> Krikbuzz Live displays simulated ball-by-ball cricket matches (including the looping <code>demo</code> match) for real-time demonstration purposes. Predictions and leaderboard points carry no monetary value.
                </p>
                <p>
                  <strong className="text-white">Acceptable use:</strong> Abusive, hateful, threatening, or spam chat messages are blocked automatically by moderation (HTTP 422) and rate-limited (5 messages per 10 seconds). Do not attempt to bypass authentication, admin controls, or rate limits.
                </p>
                <p>
                  <strong className="text-white">AI disclaimers:</strong> Match commentary and Q&amp;A answers are generated from stored ball-by-ball data with deterministic verification guardrails. Questions outside match data are refused.
                </p>
                <p>
                  <strong className="text-white">Contact:</strong>{' '}
                  <a
                    href="https://github.com/aniketsachan738044-a11y/krikbuzz-live/issues"
                    target="_blank"
                    rel="noreferrer"
                    className="text-sky-400 underline"
                  >
                    GitHub Issues
                  </a>{' '}
                  (add your support email before commercial launch).
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="btn-3d mt-5 w-full rounded-xl py-2 text-xs font-bold"
            >
              Got it
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
