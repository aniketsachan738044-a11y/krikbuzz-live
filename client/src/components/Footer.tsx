import { ShieldCheck } from 'lucide-react';
import type { LegalDoc } from './LegalModal';

interface FooterProps {
  onOpenLegal: (doc: Exclude<LegalDoc, null>) => void;
}

export function Footer({ onOpenLegal }: FooterProps) {
  return (
    <footer className="mx-auto mt-8 max-w-7xl border-t border-white/15 px-3 py-5 text-[11px] text-zinc-400 sm:px-6">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-white">Krikbuzz Live</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/35 px-2 py-0.5 text-[10px] text-zinc-300">
            <ShieldCheck className="h-3 w-3 text-sky-400" />
            Essential storage only · No tracking cookies
          </span>
        </div>

        <nav aria-label="Legal and contact" className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            className="transition hover:text-white focus:outline-none focus:underline"
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            className="transition hover:text-white focus:outline-none focus:underline"
          >
            Terms of Use
          </button>
          <a
            href="https://github.com/aniketsachan738044-a11y/krikbuzz-live"
            target="_blank"
            rel="noreferrer"
            className="transition hover:text-white focus:outline-none focus:underline"
          >
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
