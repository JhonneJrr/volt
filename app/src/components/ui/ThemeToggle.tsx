import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { cn } from './utils';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Estado de tema compartilhável. A troca é refletida na classe `.dark` da
 * <html> (consumida pelos tokens em index.css) e persistida em
 * localStorage sob a chave "theme" — mesma chave do script anti-flash em
 * index.html.
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    window.localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  const toggleTheme = () => setTheme((current) => (current === 'dark' ? 'light' : 'dark'));

  return { theme, setTheme, toggleTheme };
}

export type ThemeToggleProps = {
  className?: string;
};

/**
 * Toggle de light/dark mode. Botão pill com "thumb" deslizante, acessível
 * como switch (role="switch" + aria-checked).
 */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
      onClick={toggleTheme}
      className={cn(
        'relative inline-flex h-9 w-[60px] shrink-0 items-center rounded-pill border border-border-glass',
        'bg-surface px-1 backdrop-blur-xl shadow-glass-sm',
        'transition-colors duration-[var(--duration-base)] ease-glass',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        className,
      )}
    >
      <span
        className={cn(
          'flex h-7 w-7 items-center justify-center rounded-pill',
          'bg-accent-strong text-accent-contrast shadow-glass-sm',
          'transition-transform duration-[var(--duration-base)] ease-glass',
          isDark ? 'translate-x-[26px]' : 'translate-x-0',
        )}
      >
        {isDark ? <Moon size={15} strokeWidth={2} aria-hidden /> : <Sun size={15} strokeWidth={2} aria-hidden />}
      </span>
    </button>
  );
}
