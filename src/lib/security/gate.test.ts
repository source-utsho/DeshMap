import { describe, expect, it } from 'vitest';
import { decideGate, previewToken } from './gate';

const key = 'correct horse battery staple';
const token = previewToken(key);

describe('decideGate', () => {
  it('is open when no preview key is set', () => {
    expect(decideGate({ key: undefined, pathname: '/', search: '', cookie: undefined })).toEqual({ action: 'allow' });
    expect(decideGate({ key: '', pathname: '/w/T-1', search: '', cookie: undefined })).toEqual({ action: 'allow' });
  });

  it('answers 404 to everyone without the cookie — pages, assets and the API alike', () => {
    for (const pathname of ['/', '/w/T-1', '/_next/static/chunks/a.js', '/api/v1/works', '/basemap/bd/5/23/13.mvt', '/manifest.webmanifest']) {
      expect(decideGate({ key, pathname, search: '', cookie: undefined }), pathname).toEqual({ action: 'deny' });
    }
  });

  it('lets the health check through and nothing that merely looks like it', () => {
    expect(decideGate({ key, pathname: '/api/health', search: '', cookie: undefined })).toEqual({ action: 'allow' });
    expect(decideGate({ key, pathname: '/api/health/', search: '', cookie: undefined })).toEqual({ action: 'deny' });
    expect(decideGate({ key, pathname: '/api/healthz', search: '', cookie: undefined })).toEqual({ action: 'deny' });
  });

  it('lets a visitor with the cookie in', () => {
    expect(decideGate({ key, pathname: '/place/U-166', search: '?stage=tender_open', cookie: token })).toEqual({ action: 'allow' });
  });

  it('rejects a wrong or stale cookie', () => {
    expect(decideGate({ key, pathname: '/', search: '', cookie: 'nope' })).toEqual({ action: 'deny' });
    expect(decideGate({ key, pathname: '/', search: '', cookie: previewToken('an older key') })).toEqual({ action: 'deny' });
    // The cookie holds a digest; the key itself is not accepted as a cookie.
    expect(decideGate({ key, pathname: '/', search: '', cookie: key })).toEqual({ action: 'deny' });
  });

  it('grants the cookie for the right key and takes the key out of the address', () => {
    expect(decideGate({ key, pathname: '/', search: `?key=${encodeURIComponent(key)}`, cookie: undefined })).toEqual({
      action: 'grant',
      token,
      search: '',
    });
    expect(decideGate({ key, pathname: '/w/T-1', search: `?lang=en&key=${encodeURIComponent(key)}`, cookie: undefined })).toEqual({
      action: 'grant',
      token,
      search: '?lang=en',
    });
  });

  it('answers 404 to a wrong key, even from a visitor who already has the cookie', () => {
    expect(decideGate({ key, pathname: '/', search: '?key=guess', cookie: undefined })).toEqual({ action: 'deny' });
    expect(decideGate({ key, pathname: '/', search: '?key=', cookie: undefined })).toEqual({ action: 'deny' });
    expect(decideGate({ key, pathname: '/', search: '?key=guess', cookie: token })).toEqual({ action: 'deny' });
  });

  it('derives a token that does not contain the key', () => {
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(token).not.toContain(key);
    expect(previewToken('a')).not.toBe(previewToken('b'));
  });
});

// Review round 2 (9 Dec 2026): Next's own trailing-slash 308 answered before the gate.
describe('tidyPath', () => {
  it('drops a trailing slash and doubled slashes, leaves the rest', async () => {
    const { tidyPath } = await import('./gate');
    expect(tidyPath('/w/C-520801/')).toBe('/w/C-520801');
    expect(tidyPath('/basemap/')).toBe('/basemap');
    expect(tidyPath('//api/v1')).toBe('/api/v1');
    expect(tidyPath('/')).toBeNull();
    expect(tidyPath('/w/C-520801')).toBeNull();
    expect(tidyPath('//')).toBe('/');
  });
});

describe('privateStaticCacheControl', () => {
  it('keeps the build files out of shared caches while the site is private', async () => {
    const { privateStaticCacheControl } = await import('./gate');
    expect(privateStaticCacheControl('k', '/_next/static/chunks/a.js')).toBe('private, max-age=31536000, immutable');
    expect(privateStaticCacheControl(undefined, '/_next/static/chunks/a.js')).toBeNull();
    expect(privateStaticCacheControl('k', '/w/C-1')).toBeNull();
  });
});

// Review round 4 (10 Dec 2026): a broken escape gave a bare 500 without the site's headers.
describe('undecodablePath', () => {
  it('finds escapes that are not UTF-8, in any segment', async () => {
    const { undecodablePath } = await import('./gate');
    expect(undecodablePath('/place/%E0%A4')).toBe(true);
    expect(undecodablePath('/w/%C0%AF')).toBe(true);
    expect(undecodablePath('/api/tiles/places/6/%ED%A0%80/27')).toBe(true);
    expect(undecodablePath('/place/%E0%A6%95')).toBe(false); // ক
    expect(undecodablePath('/w/C-520801')).toBe(false);
    expect(undecodablePath('/search')).toBe(false);
  });
});
