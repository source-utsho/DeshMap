import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

// public/sw.js is a plain script for the browser. Run outside a service worker it only defines its
// functions (the event handlers are attached only inside one), so its routing rule can be read here.
const source = readFileSync(new URL('../../../public/sw.js', import.meta.url), 'utf8');
const scope: Record<string, unknown> = { URL, Request, Response, Headers, self: {} };
runInNewContext(source, scope);

type Route = (request: { method: string; url: string; mode: string; headers: Headers }, origin: string) => string | null;
const route = scope.route as Route;
const deletedPost = scope.deletedPost as (url: URL, status: number) => boolean;
const storable = scope.storable as (response: Response | { ok: boolean; type: string; status: number } | null) => boolean;

const ORIGIN = 'https://deshmap.example';
const req = (path: string, init: { method?: string; mode?: string; headers?: Record<string, string>; origin?: string } = {}) => ({
  method: init.method ?? 'GET',
  url: `${init.origin ?? ORIGIN}${path}`,
  mode: init.mode ?? 'cors',
  headers: new Headers(init.headers),
});

describe('service worker routing (public/sw.js)', () => {
  it('saves pages as they are visited', () => {
    expect(route(req('/', { mode: 'navigate' }), ORIGIN)).toBe('pages');
    expect(route(req('/place/DIS-26?lang=en', { mode: 'navigate' }), ORIGIN)).toBe('pages');
    expect(route(req('/w/e-gp-123456', { mode: 'navigate' }), ORIGIN)).toBe('pages');
  });

  it('never saves private pages: a phone is often shared', () => {
    for (const path of ['/me', '/me/reports', '/admin', '/admin/queue', '/contribute/e-gp-1', '/api/near/12/3000/1700']) {
      expect(route(req(path, { mode: 'navigate' }), ORIGIN), path).toBeNull();
    }
    expect(route(req('/media', { mode: 'navigate' }), ORIGIN)).toBe('pages');
  });

  it('saves scripts, styles, fonts and icons, and basemap tiles in their own cache', () => {
    expect(route(req('/_next/static/chunks/abc123.js'), ORIGIN)).toBe('assets');
    expect(route(req('/_next/static/media/noto.woff2'), ORIGIN)).toBe('assets');
    expect(route(req('/icons/icon-192.png'), ORIGIN)).toBe('assets');
    expect(route(req('/manifest.webmanifest'), ORIGIN)).toBe('assets');
    expect(route(req('/basemap/bd-20261208/7/95/56.mvt'), ORIGIN)).toBe('tiles');
  });

  it('leaves everything else to the network, untouched', () => {
    expect(route(req('/api/near/12/3000/1700'), ORIGIN)).toBeNull();
    expect(route(req('/api/health'), ORIGIN)).toBeNull();
    expect(route(req('/sw.js'), ORIGIN)).toBeNull();
    // React Server Component data: the router has its own cache.
    expect(route(req('/?_rsc=1x2y', { headers: { RSC: '1' } }), ORIGIN)).toBeNull();
    expect(route(req('/place/1', { headers: { RSC: '1' } }), ORIGIN)).toBeNull();
    expect(route(req('/basemap/bd/1/1/1.mvt', { headers: { Range: 'bytes=0-99' } }), ORIGIN)).toBeNull();
    expect(route(req('/api/reports', { method: 'POST' }), ORIGIN)).toBeNull();
    expect(route(req('/', { method: 'POST', mode: 'navigate' }), ORIGIN)).toBeNull();
    expect(route(req('/_next/static/x.js', { origin: 'https://elsewhere.example' }), ORIGIN)).toBeNull();
  });

  it('forgets the copy of a post its member has deleted, and of nothing else', () => {
    const at = (path: string) => new URL(path, ORIGIN);
    expect(deletedPost(at('/p/AbCdEfGhIjKlMnOpQrSt-_?lang=en'), 404)).toBe(true);
    for (const status of [200, 304, 500, 503]) expect(deletedPost(at('/p/AbCdEfGhIjKlMnOpQrSt-_'), status), String(status)).toBe(false);
    for (const path of ['/w/C-1', '/place/U-1', '/', '/privacy']) expect(deletedPost(at(path), 404), path).toBe(false);
  });

  it('keeps only complete, same-origin, successful answers: never a redirect, an error page or a part', () => {
    expect(storable({ ok: true, type: 'basic', status: 200 })).toBe(true);
    expect(storable({ ok: true, type: 'basic', status: 204 })).toBe(true);
    expect(storable({ ok: false, type: 'basic', status: 404 })).toBe(false);
    expect(storable({ ok: false, type: 'opaqueredirect', status: 0 })).toBe(false);
    expect(storable({ ok: false, type: 'opaque', status: 0 })).toBe(false);
    expect(storable({ ok: true, type: 'basic', status: 206 })).toBe(false);
    expect(storable(null)).toBe(false);
  });

  it('keeps the feed’s further pages, so a list scrolled before scrolls again offline', () => {
    expect(route(req('/api/feed?place=U-166&section=under_way&cursor=abc'), ORIGIN)).toBe('data');
    expect(route(req('/api/stories?place=U-166'), ORIGIN)).toBe('data');
    expect(route(req('/api/feed?place=U-166', { method: 'POST' }), ORIGIN)).toBeNull();
    expect(route(req('/api/follow/updates'), ORIGIN)).toBeNull();
    expect(route(req('/api/push'), ORIGIN)).toBeNull();
  });

  it('attaches no handlers outside a service worker', () => {
    expect(scope.self).toEqual({});
  });
});

const pageTitle = scope.pageTitle as (html: string) => string;
const savedListHtml = scope.savedListHtml as (entries: { path: string; title: string }[]) => string;
const withSavedList = scope.withSavedList as (html: string, list: string) => string;
const notificationOf = scope.notificationOf as (data: unknown, origin: string) => { title: string; options: Record<string, unknown> };

describe('the offline page’s list of saved pages', () => {
  it('names a saved page by its own title, without the site’s name', () => {
    expect(pageTitle('<html><head><title>কাপাসিয়া উপজেলায় সড়কের কাজ · দেশম্যাপ</title></head>')).toBe('কাপাসিয়া উপজেলায় সড়কের কাজ');
    expect(pageTitle('<title>Rahman &amp; Sons · DeshMap</title>')).toBe('Rahman & Sons');
    expect(pageTitle('<title>দেশম্যাপ — আপনার এলাকার সরকারি কাজ, এক মানচিত্রে</title>')).toBe('দেশম্যাপ — আপনার এলাকার সরকারি কাজ, এক মানচিত্রে');
    expect(pageTitle('<p>no title</p>')).toBe('');
  });

  it('writes the list safely, whatever a title holds', () => {
    expect(savedListHtml([{ path: '/w/T-1?x="1"', title: '<img src=x onerror=alert(1)> & co' }])).toBe(
      '<li><a href="/w/T-1?x=&quot;1&quot;">&lt;img src=x onerror=alert(1)&gt; &amp; co</a></li>',
    );
  });

  it('puts the list in its place and takes the scripts out (the page is plain text and links)', () => {
    const html =
      '<head><link rel="stylesheet" href="/_next/static/a.css"/><link rel="preload" as="script" href="/_next/static/b.js"/><script src="/_next/static/b.js" async=""></script></head>' +
      '<body><ul id="dm-saved-list" class="flex"></ul><script nonce="n">self.__next_f.push([1,"x"])</script></body>';
    const out = withSavedList(html, '<li><a href="/w/T-1">A</a></li>');
    expect(out).toBe('<head><link rel="stylesheet" href="/_next/static/a.css"/></head><body><ul id="dm-saved-list" class="flex"><li><a href="/w/T-1">A</a></li></ul></body>');
    expect(withSavedList(html, '')).not.toContain('<script');
  });
});

describe('alerts', () => {
  it('shows what the worker sent, and opens only this site’s pages', () => {
    const shown = notificationOf({ title: 'কাপাসিয়া উপজেলায় ৩টি নতুন টেন্ডার', body: 'নতুন', url: '/place/gazipur-kapasia?stage=tender_open', tag: 'place:U-166', lang: 'bn' }, ORIGIN);
    expect(shown.title).toBe('কাপাসিয়া উপজেলায় ৩টি নতুন টেন্ডার');
    expect(shown.options).toMatchObject({ body: 'নতুন', tag: 'place:U-166', lang: 'bn', icon: '/icons/icon-192.png', data: { url: '/place/gazipur-kapasia?stage=tender_open' } });
    expect(notificationOf({ title: 'x', url: 'https://evil.example/phish' }, ORIGIN).options.data).toEqual({ url: '/following' });
    expect(notificationOf({ title: 'x', url: `${ORIGIN}/w/T-1` }, ORIGIN).options.data).toEqual({ url: '/w/T-1' });
    expect(notificationOf(null, ORIGIN).title).toBe('দেশম্যাপ');
    expect(notificationOf({ title: 'x'.repeat(500) }, ORIGIN).title).toHaveLength(200);
  });
});

// Review round 1 (9 Dec 2026): a work page showing the viewer's own waiting report was saved and,
// offline after sign-out, shown to whoever held the phone next.
describe('pages with the viewer’s own items (public/sw.js)', () => {
  const isPrivatePage = scope.isPrivatePage as (html: string) => boolean;
  it('are recognised by their mark and never saved', () => {
    expect(isPrivatePage('<main><div data-testid="own-pending" data-dm-private="">…</div></main>')).toBe(true);
    expect(isPrivatePage('<section data-dm-private>')).toBe(true);
    expect(isPrivatePage('<main><h1>রাস্তার কাজ</h1></main>')).toBe(false);
  });
});

// Review round 2 (9 Dec 2026): closing a place offline went to '/', never saved, and the map on
// screen gave way to "this page is not saved yet".
describe('pages saved together (public/sw.js)', () => {
  const companionPages = scope.companionPages as (url: URL) => string[];
  it('a place or a work on the map saves the bare map too', () => {
    expect(companionPages(new URL(`${ORIGIN}/?place=D-20`))).toEqual(['/']);
    expect(companionPages(new URL(`${ORIGIN}/?place=U-166&work=C-1`))).toEqual(['/']);
    expect(companionPages(new URL(`${ORIGIN}/`))).toEqual([]);
    expect(companionPages(new URL(`${ORIGIN}/w/C-1`))).toEqual([]);
  });
});
