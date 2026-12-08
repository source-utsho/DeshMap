'use client';

import { useSyncExternalStore } from 'react';
import { parseThemeChoice, resolveTheme, THEME_EVENT, themeCookie, type Theme, type ThemeChoice } from './index';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener('change', onChange);
  window.addEventListener(THEME_EVENT, onChange);
  return () => {
    media.removeEventListener('change', onChange);
    window.removeEventListener(THEME_EVENT, onChange);
  };
}

function readChoice(): ThemeChoice {
  return parseThemeChoice(document.documentElement.dataset.theme);
}

function readTheme(): Theme {
  return resolveTheme(readChoice(), window.matchMedia(DARK_QUERY).matches);
}

/** What the visitor picked ('auto' when following the device). */
export function useThemeChoice(serverChoice: ThemeChoice = 'auto'): ThemeChoice {
  return useSyncExternalStore(subscribe, readChoice, () => serverChoice);
}

/** The theme on screen right now. On the server it can only be guessed, so light (the default) is assumed. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, readTheme, () => 'light');
}

export function setThemeChoice(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === 'auto') delete root.dataset.theme;
  else root.dataset.theme = choice;
  document.cookie = themeCookie(choice);
  window.dispatchEvent(new Event(THEME_EVENT));
}
