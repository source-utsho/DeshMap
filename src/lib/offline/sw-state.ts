// Whether the service worker (public/sw.js) is in charge of this page. Its own file, small, because
// the offline notice needs it in every page's first load, while the registration
// (src/lib/offline/register.ts) loads after the page has started. Browser only.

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
