// What this device has saved for offline reading (public/sw.js), seen from the page. Browser only.

import { useEffect, useState } from 'react';
import { hasServiceWorker } from './register';

/** The service worker's cache of pages (public/sw.js CACHES.pages). */
export const PAGES_CACHE = 'dm-pages-v1';

/** Pages under these paths are never saved (public/sw.js UNSAVED_PAGES). */
const UNSAVED_PAGES = /^\/(me|admin|contribute|api)(\/|$)/;

function withoutHash(href: string): string {
  const url = new URL(href);
  url.hash = '';
  return url.href;
}

/**
 * Asks the service worker to save this page: one opened inside the app, whose HTML never passed
 * through the worker (the router fetched only its data). The worker skips a page it saved a
 * moment ago.
 */
export function savePage(href: string = window.location.href): void {
  if (!hasServiceWorker()) return;
  const url = new URL(href);
  if (url.origin !== window.location.origin || UNSAVED_PAGES.test(url.pathname)) return;
  navigator.serviceWorker.controller?.postMessage({ type: 'dm-save-page', url: withoutHash(href) });
}

/** When the saved copy of a page was saved (ISO), or null when there is none. */
export async function savedCopyAt(href: string): Promise<string | null> {
  if (typeof caches === 'undefined') return null;
  try {
    if (!(await caches.has(PAGES_CACHE))) return null;
    const copy = await (await caches.open(PAGES_CACHE)).match(withoutHash(href), { ignoreVary: true });
    if (!copy) return null;
    const stamp = copy.headers.get('x-dm-saved-at') ?? copy.headers.get('date');
    const ms = stamp ? Date.parse(stamp) : NaN;
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  } catch {
    return null;
  }
}

/**
 * While `active` (offline): when the page on screen was saved, so the notice can say how old what
 * it shows is. Null when this page has no saved copy (then only "no internet" is true).
 * `key` (the path) makes it look again after a navigation inside the app.
 */
export function useSavedAt(active: boolean, key: string): string | null {
  const [found, setFound] = useState<{ key: string; at: string | null } | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    savedCopyAt(window.location.href).then((at) => {
      if (live) setFound({ key, at });
    });
    return () => {
      live = false;
    };
  }, [active, key]);
  return active && found?.key === key ? found.at : null;
}

/** The time now, again every minute while `active`: for "saved 3 minutes ago" that stays true. */
export function useMinuteClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
