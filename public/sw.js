// DeshMap's service worker (docs/SPEC.md §11 "App behaviour"): what was seen stays readable offline.
//
//   • Pages: the network first, always, so nobody is shown an old page while online. Every page
//     that arrives is saved; offline, the saved copy is served, and a page never saved gets
//     /offline ("this page is not saved yet").
//   • Scripts, styles, fonts, icons: the network first as well (the browser's own cache already
//     makes the hashed /_next/static files instant), saved as they pass, served from the save
//     offline.
//   • Basemap tiles: saved copy first. A tileset is named after its extract date and never
//     changes, and on a slow connection every tile not downloaded again is a second saved.
//   • Nothing else is touched: API calls, React Server Component data and anything not GET go
//     straight to the network, exactly as without a service worker.
//
// Private pages (/me, /admin, /contribute) are never saved: a phone is often shared. Nor is the
// API opened as a page.
// Everything stays on the device; this file sends nothing anywhere.
//
// To switch it off for everyone, replace this file with one whose `activate` handler calls
// `self.registration.unregister()` and deletes the caches below.

'use strict';

const VERSION = 'v1';
const CACHES = {
  pages: `dm-pages-${VERSION}`,
  assets: `dm-assets-${VERSION}`,
  tiles: `dm-tiles-${VERSION}`,
};
/** Most entries kept per cache; the oldest saved go first. Tiles average ~30 KB, so ~45 MB at most. */
const LIMITS = { pages: 40, assets: 400, tiles: 1500 };
const OFFLINE_PAGE = '/offline';
const UNSAVED_PAGES = /^\/(me|admin|contribute|api)(\/|$)/;
const ASSET_FILES = new Set(['/manifest.webmanifest', '/icon.svg', '/apple-icon.png', '/favicon.ico']);

/** Which cache a path of this site belongs in, if any. */
function kindOfPath(pathname) {
  if (pathname.startsWith('/basemap/')) return 'tiles';
  if (pathname.startsWith('/_next/static/') || pathname.startsWith('/icons/') || ASSET_FILES.has(pathname)) return 'assets';
  return null;
}

/**
 * How a request is handled: 'pages', 'assets', 'tiles', or null for "leave it to the network".
 * Takes anything shaped like a Request, so the rule can be tested outside a browser.
 */
function route(request, origin) {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url);
  if (url.origin !== origin) return null;
  // React Server Component payloads (soft navigations, prefetches): the router keeps its own cache.
  if (request.headers.get('RSC') || url.searchParams.has('_rsc')) return null;
  if (request.headers.get('Range')) return null;
  if (request.mode === 'navigate') return UNSAVED_PAGES.test(url.pathname) ? null : 'pages';
  return kindOfPath(url.pathname);
}

/** Only a complete, same-origin, successful answer is worth keeping (never a redirect or a 404). */
function storable(response) {
  return !!response && response.ok && response.type === 'basic' && response.status !== 206;
}

const MATCH = { ignoreVary: true };
const unsavedSince = { pages: 0, assets: 0, tiles: 0 };

async function save(kind, request, response) {
  const cache = await caches.open(CACHES[kind]);
  // Pages change; scripts and tiles under the same address do not, so keep the first copy.
  if (kind !== 'pages' && (await cache.match(request, MATCH))) return;
  await cache.put(request, response);
  unsavedSince[kind] += 1;
  if (unsavedSince[kind] >= 25) {
    unsavedSince[kind] = 0;
    await trim(kind);
  }
}

async function trim(kind) {
  const cache = await caches.open(CACHES[kind]);
  const keys = await cache.keys();
  // The Cache API keeps the order entries were put in (a page saved again moves to the end).
  // The offline page itself is never the one to go.
  const candidates = keys.filter((key) => new URL(key.url).pathname !== OFFLINE_PAGE);
  const excess = keys.length - LIMITS[kind];
  for (let i = 0; i < excess && i < candidates.length; i++) await cache.delete(candidates[i]);
}

async function saved(kind, request) {
  return caches.match(request, { ...MATCH, cacheName: CACHES[kind] });
}

async function page(event) {
  try {
    const response = (await event.preloadResponse) || (await fetch(event.request));
    if (storable(response)) event.waitUntil(save('pages', event.request, response.clone()));
    return response;
  } catch (error) {
    const copy = (await saved('pages', event.request)) || (await saved('pages', new Request(OFFLINE_PAGE)));
    if (copy) return copy;
    throw error;
  }
}

async function networkFirst(event, kind) {
  try {
    const response = await fetch(event.request);
    if (storable(response)) event.waitUntil(save(kind, event.request, response.clone()));
    return response;
  } catch (error) {
    const copy = await saved(kind, event.request);
    if (copy) return copy;
    throw error;
  }
}

async function savedFirst(event, kind) {
  const copy = await saved(kind, event.request);
  if (copy) return copy;
  const response = await fetch(event.request);
  if (storable(response)) event.waitUntil(save(kind, event.request, response.clone()));
  return response;
}

/** Saves what a page loaded before this worker was in charge of it (sent once, by the page). */
async function saveLoaded(pageUrl, urls) {
  const origin = self.location.origin;
  const jobs = [];
  for (const href of urls.slice(0, 300)) {
    let url;
    try {
      url = new URL(href, origin);
    } catch {
      continue;
    }
    if (url.origin !== origin) continue;
    const kind = kindOfPath(url.pathname);
    if (kind) jobs.push(fetchAndSave(kind, new Request(url.href, { credentials: 'same-origin' })));
  }
  if (typeof pageUrl === 'string') {
    const url = new URL(pageUrl, origin);
    if (url.origin === origin && !UNSAVED_PAGES.test(url.pathname)) jobs.push(fetchAndSave('pages', new Request(url.href, { credentials: 'same-origin' })));
  }
  await Promise.allSettled(jobs);
}

async function fetchAndSave(kind, request) {
  if (kind !== 'pages' && (await saved(kind, request))) return;
  const response = await fetch(request);
  if (storable(response)) await save(kind, request, response);
}

async function saveOfflinePage() {
  const cache = await caches.open(CACHES.pages);
  let copy = await cache.match(OFFLINE_PAGE, MATCH);
  if (!copy) {
    try {
      await cache.add(new Request(OFFLINE_PAGE, { credentials: 'same-origin' }));
    } catch {
      return; // Not fatal: the next page that talks to this worker asks again.
    }
    copy = await cache.match(OFFLINE_PAGE, MATCH);
  }
  // Its stylesheets too, so it is readable even before any other page has been saved. Its scripts
  // are not needed: it is plain text and links.
  const html = copy ? await copy.text() : '';
  const sheets = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]*>/g)]
    .map((tag) => /href="([^"]+)"/.exec(tag[0])?.[1])
    .filter((href) => href && href.startsWith('/_next/static/'));
  await Promise.allSettled(sheets.map((href) => fetchAndSave('assets', new Request(href, { credentials: 'same-origin' }))));
}

if (typeof ServiceWorkerGlobalScope !== 'undefined' && self instanceof ServiceWorkerGlobalScope) {
  self.addEventListener('install', (event) => {
    event.waitUntil(saveOfflinePage().then(() => self.skipWaiting()));
  });

  self.addEventListener('activate', (event) => {
    event.waitUntil(
      (async () => {
        const current = new Set(Object.values(CACHES));
        for (const name of await caches.keys()) {
          if (name.startsWith('dm-') && !current.has(name)) await caches.delete(name);
        }
        // The page request starts while the worker is still waking up, instead of after.
        if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
        await self.clients.claim();
      })(),
    );
  });

  self.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data.type !== 'dm-save-loaded') return;
    event.waitUntil(Promise.all([saveOfflinePage(), saveLoaded(data.page, Array.isArray(data.urls) ? data.urls : [])]));
  });

  self.addEventListener('fetch', (event) => {
    const kind = route(event.request, self.location.origin);
    if (kind === 'pages') event.respondWith(page(event));
    else if (kind === 'tiles') event.respondWith(savedFirst(event, kind));
    else if (kind === 'assets') event.respondWith(networkFirst(event, kind));
  });
}
