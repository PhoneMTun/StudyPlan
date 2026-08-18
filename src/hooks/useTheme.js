import { useCallback, useSyncExternalStore } from 'react';

function getTheme() {
  return document.documentElement.dataset.theme || 'light';
}

const listeners = new Set();
function subscribe(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => 'light');

  const toggleTheme = useCallback(() => {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('study-plan-theme', next);
    listeners.forEach((cb) => cb());
  }, []);

  return { theme, toggleTheme, isDark: theme === 'dark' };
}
