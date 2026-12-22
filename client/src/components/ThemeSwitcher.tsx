import { motion } from 'motion/react';

export type UiTheme = 'sunrise' | 'sky' | 'lavender' | 'plasma';

export const UI_THEMES: Array<{ id: UiTheme; label: string; mode: 'light' | 'dark'; swatch: string }> = [
  { id: 'sunrise', label: 'Sunrise Pop (Bright)', mode: 'light', swatch: 'linear-gradient(135deg, #4f46e5 0%, #ff3e6c 55%, #ff922b 100%)' },
  { id: 'sky', label: 'Electric Sky (Bright)', mode: 'light', swatch: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 60%, #fde047 100%)' },
  { id: 'lavender', label: 'Candy Violet (Bright)', mode: 'light', swatch: 'linear-gradient(135deg, #7c3aed 0%, #ec4899 100%)' },
  { id: 'plasma', label: 'Plasma Night (Dark)', mode: 'dark', swatch: 'linear-gradient(135deg, #1e1b4b 0%, #7c3aed 55%, #f97316 100%)' },
];

interface ThemeSwitcherProps {
  theme: UiTheme;
  onChange: (theme: UiTheme) => void;
}

/**
 * Interactive live color theme switcher: defaults to bright Sunrise Pop
 * and morphs the entire 3D app across 3 vivid bright themes + 1 night mode.
 */
export function ThemeSwitcher({ theme, onChange }: ThemeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-black/40 p-1"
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
                className="absolute -inset-[2px] rounded-full border-2 shadow-sm"
                style={{ borderColor: 'var(--accent)' }}
              />
            )}
            <span
              className="h-3.5 w-3.5 rounded-full shadow-inner"
              style={{ background: item.swatch }}
            />
          </button>
        );
      })}
    </div>
  );
}
