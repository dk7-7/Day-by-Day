import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

interface ThemeToggleProps {
  variant?: 'icon' | 'row';
}

export function ThemeToggle({ variant = 'icon' }: ThemeToggleProps) {
  const theme = useAppStore((s) => s.settings.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  useEffect(() => {
    if (theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [theme]);

  const isDark = theme === 'dark' || (theme === 'system' && systemDark);
  const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';

  const handleToggle = () => {
    setTheme(isDark ? 'light' : 'dark');
  };

  if (variant === 'row') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label="Dark mode"
        onClick={handleToggle}
        className="w-full min-h-[48px] px-3 rounded-xl flex items-center justify-between gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
      >
        <span className="flex items-center gap-3 whitespace-nowrap">
          {isDark ? (
            <Moon className="w-4 h-4 shrink-0 text-teal-400" strokeWidth={2} />
          ) : (
            <Sun className="w-4 h-4 shrink-0 text-amber-600" strokeWidth={2} />
          )}
          <span>{isDark ? 'Dark mode' : 'Light mode'}</span>
        </span>
        <span
          aria-hidden="true"
          className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors ${
            isDark ? 'bg-teal-600 justify-end' : 'bg-slate-300 justify-start'
          }`}
        >
          <span className="w-4 h-4 rounded-full bg-white shadow-sm transition-transform" />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      className="min-h-[48px] min-w-[48px] -mr-2 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors shrink-0"
    >
      {isDark ? (
        <Sun className="w-[19px] h-[19px] text-amber-400" strokeWidth={2} />
      ) : (
        <Moon className="w-[19px] h-[19px]" strokeWidth={1.9} />
      )}
    </button>
  );
}
