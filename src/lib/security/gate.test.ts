import { describe, expect, it } from 'vitest';
import { ACTION_BODY_LIMIT, actionPostProblem, decideGate, httpsTarget, previewToken } from './gate';

const key = 'correct horse battery staple';
const token = previewToken(key);

describe('decideGate', () => {
  it('is open when no preview key is set', () => {
    expect(decideGate({ key: undefined, pathname: '/', search: '', cookie: undefined })).toEqual({ action: 'allow' });
    expect(decideGate({ key: '', pathname: '/w/T-1', search: '', cookie: undefined })).toEqual({ action: 'allow' });
  });

  it('answers 404 to everyone without the cookie — pages, assets and the API alike', () => {
    for (const pathname of ['/', '/w/T-1', '/_next/static/chunks/a.js', '/api/feed', '/basemap/bd/5/23/13.mvt', '/manifest.webmanifest']) {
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
    expect(tidyPath('//api/feed')).toBe('/api/feed');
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

describe('actionPostProblem (review round 6)', () => {
  const post = (headers: Record<string, string>, body: BodyInit | null) => new Request('http://127.0.0.1:3220/corrections', { method: 'POST', headers, body });
  const action = { 'next-action': '403cd269fb078ed3bded29509715ebde6eff9cdfa4' };

  it('lets a well-formed action through, and anything that is not an action', async () => {
    expect(await actionPostProblem(post({ ...action, 'content-type': 'text/plain;charset=UTF-8' }, '["x"]'))).toBeNull();
    const form = new FormData();
    form.set('$ACTION_ID_403c', '');
    form.set('message', 'short');
    expect(await actionPostProblem(new Request('http://127.0.0.1:3220/corrections', { method: 'POST', body: form }))).toBeNull();
    expect(await actionPostProblem(post({ 'content-type': 'application/json' }, '{"a":1}'))).toBeNull();
    // a browser's boundary has capitals, and must keep them (a first version lowercased the header)
    const b = '----WebKitFormBoundaryAbC123xYz';
    const body = `--${b}\r\nContent-Disposition: form-data; name="$ACTION_ID_403c"\r\n\r\n\r\n--${b}\r\nContent-Disposition: form-data; name="message"\r\n\r\nshort\r\n--${b}--\r\n`;
    expect(await actionPostProblem(post({ 'content-type': `multipart/form-data; boundary=${b}` }, body))).toBeNull();
  });

  it('refuses a body Next cannot decode with 400', async () => {
    expect(await actionPostProblem(post({ ...action, 'content-type': 'text/plain' }, '{{{{'))).toBe(400);
    expect(await actionPostProblem(post({ 'content-type': 'multipart/form-data; boundary=zz' }, '--zz\r\nContent-Disposition: form-data; name="$ACTION_ID_403c"\r\n\r\n\r\n--zz'))).toBe(400);
    expect(await actionPostProblem(post({ 'content-type': 'multipart/form-data' }, 'x'))).toBe(400);
    expect(await actionPostProblem(post({ ...action, 'content-type': 'application/json' }, '[]'))).toBe(400);
  });

  it('refuses a body over the action limit with 413', async () => {
    expect(await actionPostProblem(post({ ...action, 'content-type': 'text/plain' }, `["${'x'.repeat(ACTION_BODY_LIMIT)}"]`))).toBe(413);
  });
});

describe('httpsTarget', () => {
  const O = 'https://deshmap.example.org';
  const HTTP = '{"scheme":"http"}';
  it('sends a visit Cloudflare received over http to the https address, path and query kept', () => {
    expect(httpsTarget(HTTP, O, '/', '?key=abc')).toBe('https://deshmap.example.org/?key=abc');
    expect(httpsTarget(HTTP, O + '/', '/w/T-1', '')).toBe('https://deshmap.example.org/w/T-1');
  });
  it('leaves https visits, local requests (no cf-visitor) and a site without an https address alone', () => {
    expect(httpsTarget('{"scheme":"https"}', O, '/', '')).toBeNull();
    expect(httpsTarget(null, O, '/', '')).toBeNull();
    expect(httpsTarget(HTTP, undefined, '/', '')).toBeNull();
    expect(httpsTarget(HTTP, 'http://127.0.0.1:3220', '/', '')).toBeNull();
  });
});

// The preview sender of sign-up codes works only while this is true (network step 2, B33).
describe('previewGateOn', () => {
  it('is the same test as the gate: a key that is not empty', async () => {
    const { previewGateOn } = await import('./gate');
    expect(previewGateOn({ DESHMAP_PREVIEW_KEY: 'a key' })).toBe(true);
    expect(previewGateOn({ DESHMAP_PREVIEW_KEY: '' })).toBe(false);
    expect(previewGateOn({})).toBe(false);
  });
});
