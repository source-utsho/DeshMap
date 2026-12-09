// Starts the service worker (public/sw.js) that keeps what a visitor has seen readable offline
// (docs/SPEC.md §11). Browser only.

import { captureInstallPrompt } from './install';

export const SERVICE_WORKER_URL = '/sw.js';

/**
 * Registers the worker once the page has loaded, so it never competes with the first paint.
 *
 * On a first visit the page loaded its scripts before the worker existed, so nothing of it was
 * saved; the page then tells the worker what it loaded and the worker saves it (mostly from the
 * browser's cache, no download). In development that would mean every unbundled dev script a
 * second time, so it is left out there: from the second visit on, everything passes through the
 * worker and is saved as it goes, in both modes.
 */
export function registerServiceWorker(): void {
  // The browser's install offer can come at any moment from here on (src/lib/offline/install.ts).
  captureInstallPrompt();
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  const start = () => {
    const wasInCharge = navigator.serviceWorker.controller !== null;
    navigator.serviceWorker
      .register(SERVICE_WORKER_URL, { scope: '/', updateViaCache: 'none' })
      .then(async () => {
        if (wasInCharge || process.env.NODE_ENV !== 'production') return;
        const registration = await navigator.serviceWorker.ready;
        const urls = performance
          .getEntriesByType('resource')
          .map((entry) => entry.name)
          .filter((url) => url.startsWith(window.location.origin));
        registration.active?.postMessage({ type: 'dm-save-loaded', page: window.location.href, urls });
      })
      .catch((error: unknown) => {
        // The site works without it; it just cannot be read offline.
        console.warn('[offline] service worker not registered', error);
      });
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}

/** True while this page is in the hands of the service worker, i.e. what it shows can be saved. */
export function hasServiceWorker(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller !== null;
}

/** For useSyncExternalStore: tells React when the worker takes over (or lets go of) this page. */
export function subscribeServiceWorker(onChange: () => void): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => {};
  navigator.serviceWorker.addEventListener('controllerchange', onChange);
  return () => navigator.serviceWorker.removeEventListener('controllerchange', onChange);
}
