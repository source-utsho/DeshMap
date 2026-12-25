// DeshMap's service worker (docs/SPEC.md §9 "Follow and alerts", §11 "App behaviour"): what was
// seen stays readable offline, and alerts for followed items arrive.
//
//   • Pages: the network first, always, so nobody is shown an old page while online. Every page
//     that arrives is saved, stamped with when (x-dm-saved-at) and its title (x-dm-title); offline,
//     the saved copy is served, and a page never saved gets /offline ("this page is not saved
//     yet"), with a list of what is saved on this device put into it.
//   • Pages reached inside the app (no page load: the router fetches their data) are saved when
//     the page asks (message "dm-save-page", src/components/offline/OfflineSaver.tsx).
//   • Scripts, styles, fonts, icons: the network first as well (the browser's own cache already
//     makes the hashed /_next/static files instant), saved as they pass, served from the save
//     offline.
//   • More cards of a feed (/api/feed), and the stories pane's first view (/api/stories, round 2):
//     the network first, saved, so a list scrolled before scrolls again offline.
//   • Basemap tiles: saved copy first. A tileset is named after its extract date and never
//     changes, and on a slow connection every tile not downloaded again is a second saved.
//   • Nothing else is touched: other API calls, React Server Component data and anything not GET
//     go straight to the network, exactly as without a service worker.
//   • Push: shows the alert the worker sent (worker/jobs/alerts.ts) and opens its page on a tap.
//
// Private pages (/me, /admin, /contribute) are never saved: a phone is often shared. Nor is the
// API opened as a page, nor any page that shows the viewer something of their own (their reports
// still waiting, the requests sent from this device): those carry `data-dm-private` (review round
// 1, 9 Dec 2026: offline, a work page showed the last owner's waiting report after sign-out).
// Everything stays on the device; this file sends nothing anywhere except to DeshMap itself.
//
// To switch it off for everyone, replace this file with one whose `activate` handler calls
// `self.registration.unregister()` and deletes the caches below.

'use strict';

const VERSION = 'v1';
const CACHES = {
  pages: `dm-pages-${VERSION}`,
  assets: `dm-assets-${VERSION}`,
  tiles: `dm-tiles-${VERSION}`,
  data: `dm-data-${VERSION}`,
};
/** Most entries kept per cache; the oldest saved go first. Tiles average ~30 KB, so ~45 MB at most. */
const LIMITS = { pages: 40, assets: 400, tiles: 1500, data: 120 };
const OFFLINE_PAGE = '/offline';
const UNSAVED_PAGES = /^\/(me|admin|contribute|api)(\/|$)/;
const ASSET_FILES = new Set(['/manifest.webmanifest', '/icon.svg', '/apple-icon.png', '/favicon.ico']);
/** A page saved this recently is not fetched again when the page asks for it to be saved. */
const FRESH_MS = 60 * 1000;
/** How many saved pages the offline page lists. */
const SAVED_LIST = 12;

/** Which cache a path of this site belongs in, if any. */
function kindOfPath(pathname) {
  if (pathname.startsWith('/basemap/')) return 'tiles';
  if (pathname.startsWith('/_next/static/') || pathname.startsWith('/icons/') || ASSET_FILES.has(pathname)) return 'assets';
  if (pathname === '/api/feed' || pathname === '/api/stories') return 'data';
  return null;
}

/**
 * How a request is handled: 'pages', 'assets', 'tiles', 'data', or null for "leave it to the
 * network". Takes anything shaped like a Request, so the rule can be tested outside a browser.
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

/**
 * The pages a saved page needs beside it: a place or a work on the map ('/?place=…') closes to the
 * bare map, and closing it offline must not end on "this page is not saved yet" (review round 2,
 * 9 Dec 2026). Takes a URL, so the rule can be tested outside a browser.
 */
function companionPages(url) {
  return url.pathname === '/' && url.search ? ['/'] : [];
}

/** Saves a page of this site once, if no copy is saved yet; never throws. */
async function ensureSaved(path) {
  try {
    const request = new Request(new URL(path, self.location.origin).href, { credentials: 'same-origin' });
    if (!(await saved('pages', request))) await fetchAndSave('pages', request);
  } catch {
    // offline or refused: the next page that is saved tries again
  }
}

/** Only a complete, same-origin, successful answer is worth keeping (never a redirect or a 404). */
function storable(response) {
  return !!response && response.ok && response.type === 'basic' && response.status !== 206;
}

/** The address of a post its member has deleted: the copy this phone kept goes too. Other pages do not come and go. */
function deletedPost(url, status) {
  return status === 404 && url.pathname.startsWith('/p/');
}

/** A page that shows the viewer's own items (src/components/contrib/CitizenMedia.tsx, /corrections). */
function isPrivatePage(html) {
  return /\bdata-dm-private\b/.test(html);
}

/** The page's own title, without the " · দেশম্যাপ" every title ends with. */
function pageTitle(html) {
  const match = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
  if (!match) return '';
  const text = match[1]
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .trim();
  const cut = text.lastIndexOf(' · ');
  return (cut > 0 ? text.slice(0, cut) : text).slice(0, 160);
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** The items of the offline page's list: links to saved pages, newest first. */
function savedListHtml(entries) {
  return entries.map((e) => `<li><a href="${escapeHtml(e.path)}">${escapeHtml(e.title)}</a></li>`).join('');
}

/**
 * The offline page as served in place of a page never saved: the list put into its empty
 * <ul id="dm-saved-list"> (src/components/offline/SavedPages.tsx), and its scripts taken out. It
 * is plain text and links by design; without scripts nothing redraws the page from the server's
 * data and drops the list, and nothing tries to load a script that was never saved.
 */
function withSavedList(html, listHtml) {
  const plain = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*\bas="script"[^>]*>/gi, '');
  if (!listHtml) return plain;
  return plain.replace(/(<ul id="dm-saved-list"[^>]*>)(<\/ul>)/, `$1${listHtml}$2`);
}

/** What a push message shows (src/lib/push/digest.ts PushMessage); only this site's pages open. */
function notificationOf(data, origin) {
  const d = data && typeof data === 'object' ? data : {};
  let url = '/following';
  if (typeof d.url === 'string') {
    try {
      const parsed = new URL(d.url, origin);
      if (parsed.origin === origin) url = parsed.pathname + parsed.search;
    } catch {
      // keep /following
    }
  }
  return {
    title: typeof d.title === 'string' && d.title ? d.title.slice(0, 200) : 'দেশম্যাপ',
    options: {
      body: typeof d.body === 'string' ? d.body.slice(0, 500) : '',
      tag: typeof d.tag === 'string' ? d.tag.slice(0, 100) : undefined,
      lang: d.lang === 'en' ? 'en' : 'bn',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      data: { url },
    },
  };
}

const MATCH = { ignoreVary: true };
const unsavedSince = { pages: 0, assets: 0, tiles: 0, data: 0 };

/** Headers for a body this worker wrote itself: its length and encoding are no longer the network's. */
function ownBodyHeaders(source) {
  const headers = new Headers(source);
  headers.delete('content-length');
  headers.delete('content-encoding');
  return headers;
}

/** A page as it is kept: the same answer, stamped with when it was saved and its title. */
async function stamped(response) {
  const html = await response.text();
  const headers = ownBodyHeaders(response.headers);
  headers.set('x-dm-saved-at', new Date().toISOString());
  headers.set('x-dm-title', encodeURIComponent(pageTitle(html)));
  return new Response(html, { status: response.status, statusText: response.statusText, headers });
}

async function save(kind, request, response) {
  const cache = await caches.open(CACHES[kind]);
  // Pages and feed cards change; scripts and tiles under the same address do not, so keep the first copy.
  if (kind !== 'pages' && kind !== 'data' && (await cache.match(request, MATCH))) return;
  let body = response;
  if (kind === 'pages') {
    body = await stamped(response);
    // Someone's own items: not kept, and an older copy of the same page goes too.
    if (isPrivatePage(await body.clone().text())) {
      await cache.delete(request, MATCH);
      return;
    }
  }
  await cache.put(request, body);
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

async function forget(kind, request) {
  const cache = await caches.open(CACHES[kind]);
  await cache.delete(request, MATCH);
}

async function saved(kind, request) {
  return caches.match(request, { ...MATCH, cacheName: CACHES[kind] });
}

/** The offline page, with the pages saved on this device listed in it. */
async function offlinePage() {
  const copy = await saved('pages', new Request(OFFLINE_PAGE));
  if (!copy) return null;
  const cache = await caches.open(CACHES.pages);
  const entries = [];
  const keys = await cache.keys();
  for (let i = keys.length - 1; i >= 0 && entries.length < SAVED_LIST; i--) {
    const url = new URL(keys[i].url);
    if (url.pathname === OFFLINE_PAGE) continue;
    const page = await cache.match(keys[i], MATCH);
    const title = page && decodeURIComponent(page.headers.get('x-dm-title') || '');
    if (title) entries.push({ path: url.pathname + url.search, title });
  }
  const html = withSavedList(await copy.text(), savedListHtml(entries));
  return new Response(html, { status: 200, headers: ownBodyHeaders(copy.headers) });
}

async function page(event) {
  try {
    const response = (await event.preloadResponse) || (await fetch(event.request));
    if (storable(response)) {
      event.waitUntil(save('pages', event.request, response.clone()));
      for (const path of companionPages(new URL(event.request.url))) event.waitUntil(ensureSaved(path));
    } else if (deletedPost(new URL(event.request.url), response.status)) event.waitUntil(forget('pages', event.request));
    return response;
  } catch (error) {
    const copy = (await saved('pages', event.request)) || (await offlinePage());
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
    if (kind && kind !== 'data') jobs.push(fetchAndSave(kind, new Request(url.href, { credentials: 'same-origin' })));
  }
  if (typeof pageUrl === 'string') jobs.push(savePage(pageUrl));
  await Promise.allSettled(jobs);
}

/** Saves one page of this site (one the person opened inside the app), unless saved a moment ago. */
async function savePage(pageUrl) {
  let url;
  try {
    url = new URL(pageUrl, self.location.origin);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin || UNSAVED_PAGES.test(url.pathname)) return;
  url.hash = '';
  const request = new Request(url.href, { credentials: 'same-origin' });
  const copy = await saved('pages', request);
  const at = copy ? Date.parse(copy.headers.get('x-dm-saved-at') || '') : NaN;
  for (const path of companionPages(url)) await ensureSaved(path);
  if (Number.isFinite(at) && Date.now() - at < FRESH_MS) return;
  await fetchAndSave('pages', request);
}

async function fetchAndSave(kind, request) {
  if (kind !== 'pages' && (await saved(kind, request))) return;
  const response = await fetch(request);
  if (storable(response)) await save(kind, request, response);
  else if (deletedPost(new URL(request.url), response.status)) await forget(kind, request);
}

async function saveOfflinePage() {
  const cache = await caches.open(CACHES.pages);
  let copy = await cache.match(OFFLINE_PAGE, MATCH);
  if (!copy) {
    try {
      const response = await fetch(new Request(OFFLINE_PAGE, { credentials: 'same-origin' }));
      if (!storable(response)) return;
      await cache.put(OFFLINE_PAGE, await stamped(response));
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

/** A push subscription the browser replaced: tell the server, carrying the old one's settings over. */
async function resubscribe(event) {
  const old = event.oldSubscription;
  const key = old && old.options && old.options.applicationServerKey;
  const fresh = event.newSubscription || (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
  if (!fresh) return;
  await fetch('/api/push', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ subscription: fresh.toJSON(), replaces: old ? old.endpoint : undefined }),
  });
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
    if (!data) return;
    if (data.type === 'dm-save-loaded') {
      event.waitUntil(Promise.all([saveOfflinePage(), saveLoaded(data.page, Array.isArray(data.urls) ? data.urls : [])]));
    } else if (data.type === 'dm-save-page' && typeof data.url === 'string') {
      event.waitUntil(savePage(data.url).catch(() => {}));
    }
  });

  self.addEventListener('fetch', (event) => {
    const kind = route(event.request, self.location.origin);
    if (kind === 'pages') event.respondWith(page(event));
    else if (kind === 'tiles') event.respondWith(savedFirst(event, kind));
    else if (kind === 'assets' || kind === 'data') event.respondWith(networkFirst(event, kind));
  });

  self.addEventListener('push', (event) => {
    let data = null;
    try {
      data = event.data ? event.data.json() : null;
    } catch {
      data = null;
    }
    const { title, options } = notificationOf(data, self.location.origin);
    event.waitUntil(self.registration.showNotification(title, options));
  });

  self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const path = (event.notification.data && event.notification.data.url) || '/following';
    const target = new URL(path, self.location.origin).href;
    event.waitUntil(
      (async () => {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const same = windows.find((w) => w.url === target);
        if (same) return same.focus();
        return self.clients.openWindow(target);
      })(),
    );
  });

  self.addEventListener('pushsubscriptionchange', (event) => {
    event.waitUntil(resubscribe(event).catch(() => {}));
  });
}
