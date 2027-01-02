import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'light' | 'dark' | 'system';

const KEY = 'renthub_theme';
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function readChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system'; // storage is blocked
  }
}

let choice = readChoice();

// index.html does the same before the first paint. Keep them in step.
function apply() {
  const dark = choice === 'dark' || (choice === 'system' && systemDark.matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#18181b' : '#ffffff');
  listeners.forEach(notify => notify());
}

systemDark.addEventListener('change', apply);
window.addEventListener('storage', e => {
  if (e.key === KEY || e.key === null) {
    choice = readChoice();
    apply();
  }
});
apply();

export function setTheme(next: ThemeChoice) {
  choice = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Still applies until the page is closed.
  }
  apply();
}

export function useTheme(): ThemeChoice {
  return useSyncExternalStore(
    notify => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => choice
  );
}
