'use client';

import { useSyncExternalStore } from 'react';
import { THEME_KEY } from './themeScript';

// Light or dark. The site follows the device until the visitor presses the
// button; the choice is kept in this browser and marked on <html data-theme>,
// which globals.css reads.

const DEVICE = '(prefers-color-scheme: dark)';

function isDark(): boolean {
  const chosen = document.documentElement.dataset.theme;
  return chosen ? chosen === 'dark' : matchMedia(DEVICE).matches;
}

function subscribe(changed: () => void) {
  const device = matchMedia(DEVICE);
  device.addEventListener('change', changed);
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => {
    device.removeEventListener('change', changed);
    observer.disconnect();
  };
}

export function useDark(): boolean {
  return useSyncExternalStore(subscribe, isDark, () => false);
}

/** Mark the stored choice on <html> again, as THEME_SCRIPT does. */
export function applyTheme() {
  try {
    const chosen = localStorage.getItem(THEME_KEY);
    if (chosen === 'light' || chosen === 'dark') document.documentElement.dataset.theme = chosen;
  } catch {
    // storage is off
  }
}

/** The other theme. Back at what the device uses, the site follows the device again. */
export function toggleTheme() {
  const next = isDark() ? 'light' : 'dark';
  const follows = matchMedia(DEVICE).matches === (next === 'dark');
  if (follows) delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = next;
  try {
    if (follows) localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, next);
  } catch {
    // storage is off: the choice lasts until the page is left
  }
}
