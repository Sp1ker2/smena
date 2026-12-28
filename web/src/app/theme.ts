import { signal } from '@angular/core';

const system = matchMedia('(prefers-color-scheme: dark)');
const now = () => (document.documentElement.dataset['theme'] ?? (system.matches ? 'dark' : 'light')) === 'dark';
export const dark = signal(now());
system.addEventListener('change', () => dark.set(now()));

export function toggleTheme() {
  const next = dark() ? 'light' : 'dark';
  document.documentElement.dataset['theme'] = next;
  try {
    localStorage.setItem('smena-theme', next);
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
  dark.set(now());
}

