import { motion } from 'motion/react';

export type UiTheme = 'plasma' | 'copper' | 'aurora' | 'obsidian';

export const UI_THEMES: Array<{ id: UiTheme; label: string; swatch: string }> = [
  { id: 'plasma', label: 'Plasma Indigo', swatch: 'linear-gradient(135deg, #7c3aed 0%, #f97316 100%)' },
  { id: 'copper', label: 'Rose Copper', swatch: 'linear-gradient(135deg, #f43f5e 0%, #fdba74 100%)' },
  { id: 'aurora', label: 'Cyber Aurora', swatch: 'linear-gradient(135deg, #e879f9 0%, #38bdf8 100%)' },
  { id: 'obsidian', label: 'Obsidian', swatch: 'linear-gradient(135deg, #52525b 0%, #f4f4f5 100%)' },
];

interface ThemeSwitcherProps {
  theme: UiTheme;
  onChange: (theme: UiTheme) => void;
}

/**
 * Interactive live color theme switcher: morphs CSS variables, 3D pitch lighting,
 * rotating border beams, particles, and button accents smoothly on click.
 */
export function ThemeSwitcher({ theme, onChange }: ThemeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Color theme"
      className="hidden items-center gap-1 rounded-xl border border-white/15 bg-black/40 p-1 sm:inline-flex"
    >
      {UI_THEMES.map((item) => {
        const active = theme === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            title={`Switch theme to ${item.label}`}
            aria-label={`Switch theme to ${item.label}`}
            aria-pressed={active}
            className="relative flex h-5 w-5 items-center justify-center rounded-full transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-white/60"
          >
            {active && (
              <motion.span
                layoutId="theme-ring"
                transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                className="absolute -inset-[2px] rounded-full border-2 border-white shadow-[0_0_8px_rgba(255,255,255,0.6)]"
              />
            )}
            <span
              className="h-3.5 w-3.5 rounded-full"
              style={{ background: item.swatch }}
            />
          </button>
        );
      })}
    </div>
  );
}
