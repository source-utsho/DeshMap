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
    for (const path of ['/me', '/me/reports', '/admin', '/admin/queue', '/contribute/e-gp-1', '/api/v1/works']) {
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
    expect(route(req('/api/v1/works'), ORIGIN)).toBeNull();
    expect(route(req('/api/health'), ORIGIN)).toBeNull();
    expect(route(req('/sw.js'), ORIGIN)).toBeNull();
    // React Server Component data: the router has its own cache.
    expect(route(req('/?_rsc=1x2y', { headers: { RSC: '1' } }), ORIGIN)).toBeNull();
    expect(route(req('/place/1', { headers: { RSC: '1' } }), ORIGIN)).toBeNull();
    expect(route(req('/basemap/bd/1/1/1.mvt', { headers: { Range: 'bytes=0-99' } }), ORIGIN)).toBeNull();
    expect(route(req('/api/v1/reports', { method: 'POST' }), ORIGIN)).toBeNull();
    expect(route(req('/', { method: 'POST', mode: 'navigate' }), ORIGIN)).toBeNull();
    expect(route(req('/_next/static/x.js', { origin: 'https://elsewhere.example' }), ORIGIN)).toBeNull();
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

  it('attaches no handlers outside a service worker', () => {
    expect(scope.self).toEqual({});
  });
});
