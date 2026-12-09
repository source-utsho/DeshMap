'use client';

// Instant results for the overlay: one request per pause in typing, the previous one cancelled,
// answers kept for the session so going back a letter is instant. The results shown stay on screen
// while the next ones load, so the list never blinks empty between keystrokes.

import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanText } from '@/lib/search/normalize';
import { exactTarget } from '@/lib/search/query';
import type { SearchResponse } from '@/lib/search/types';

/**
 * A keystroke asks at once. Only input events that come in a burst — a phonetic keyboard replacing
 * a whole word, autocorrect, a paste — are merged: one that follows another within BURST_MS waits
 * this long. Ordinary typing (a key every 120–300 ms) never waits; a reply that is no longer wanted
 * is cancelled when the next request goes.
 */
export const TYPING_PAUSE_MS = 30;
const BURST_MS = 80;
const CACHE_MAX = 80;

export type InstantState =
  | { status: 'idle' }
  | { status: 'loading'; q: string; data: SearchResponse | null }
  | { status: 'done'; q: string; data: SearchResponse }
  | { status: 'error'; q: string; data: SearchResponse | null; offline: boolean };

/** Answers of this visit, by request key; the most recently used last. */
const cache = new Map<string, SearchResponse>();

function remember(key: string, data: SearchResponse): void {
  cache.delete(key);
  cache.set(key, data);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}

/** The query as sent: cleaned, with a final space kept (it says the last word is finished). */
export function requestKey(input: string): string {
  const text = cleanText(input);
  return /\s$/u.test(input) && text ? `${text} ` : text;
}

/** True when a query is long enough to search: two characters ("ka", "কা"), or an id. */
export function searchable(input: string): boolean {
  const text = cleanText(input);
  return text.length >= 2 || exactTarget(text) !== null;
}

export function useInstantSearch(input: string, enabled: boolean): { state: InstantState; retry: () => void } {
  const key = requestKey(input);
  const active = enabled && searchable(input);
  // The last answer that arrived (shown while the next one loads), and the request that failed.
  const [last, setLast] = useState<SearchResponse | null>(null);
  const [failed, setFailed] = useState<{ key: string; offline: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const lastKey = useRef(-Infinity);

  useEffect(() => {
    const now = performance.now();
    const pause = now - lastKey.current < BURST_MS ? TYPING_PAUSE_MS : 0;
    lastKey.current = now;
    if (!active || cache.has(key)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(key)}`, { signal: controller.signal, headers: { accept: 'application/json' } });
        if (!response.ok) throw new Error(`search answered ${response.status}`);
        const data = (await response.json()) as SearchResponse;
        remember(key, data);
        setLast(data);
      } catch {
        if (controller.signal.aborted) return;
        setFailed({ key, offline: typeof navigator !== 'undefined' && navigator.onLine === false });
      }
    }, pause);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, active, attempt]);

  const retry = useCallback(() => {
    setFailed(null);
    setAttempt((n) => n + 1);
  }, []);

  let state: InstantState;
  const hit = cache.get(key);
  if (!active) state = { status: 'idle' };
  else if (hit) state = { status: 'done', q: key, data: hit };
  else if (failed?.key === key) state = { status: 'error', q: key, data: last, offline: failed.offline };
  else state = { status: 'loading', q: key, data: last };
  return { state, retry };
}
