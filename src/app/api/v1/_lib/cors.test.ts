import { afterEach, describe, expect, it, vi } from 'vitest';
import { cachePolicy, corsHeaders, isRebuildError, linkNext, preflight, rateHeaders } from './cors';

describe('CORS', () => {
  it('lets any page read, and nothing more', () => {
    const h = corsHeaders();
    expect(h['access-control-allow-origin']).toBe('*');
    expect(h['access-control-allow-methods']).toBe('GET, HEAD, OPTIONS');
    // No credentials: the API never reads cookies, so "*" is safe.
    expect(Object.keys(h)).not.toContain('access-control-allow-credentials');
    expect(h['access-control-expose-headers']).toContain('RateLimit-Remaining');
  });

  it('answers a preflight with no body', async () => {
    const r = preflight();
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(await r.text()).toBe('');
  });
});

describe('cachePolicy', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('lets shared caches keep public data, but not while the site is private', () => {
    // No key in the settings, whatever the shell running the tests has loaded.
    vi.stubEnv('DESHMAP_PREVIEW_KEY', '');
    expect(cachePolicy(undefined)).toMatch(/^public, max-age=\d+/);
    expect(cachePolicy('')).toMatch(/^public/);
    expect(cachePolicy('a-key')).toBe('private, max-age=60');
  });
});

describe('headers', () => {
  it('links the next page (RFC 8288) only when there is one', () => {
    expect(linkNext('https://x.example/api/v1/works?cursor=a')).toEqual({ link: '<https://x.example/api/v1/works?cursor=a>; rel="next"' });
    expect(linkNext(null)).toEqual({});
  });

  it('says how much of the rate limit is left and when it resets', () => {
    const now = new Date('2026-12-09T06:00:00Z');
    expect(rateHeaders(42, new Date('2026-12-09T06:04:30.2Z'), now)).toEqual({ 'ratelimit-limit': '600', 'ratelimit-remaining': '42', 'ratelimit-reset': '271' });
    expect(rateHeaders(-3, now, now)['ratelimit-remaining']).toBe('0');
  });

  it('tells the nightly swap (a missing table) from a real failure', () => {
    expect(isRebuildError({ code: '42P01' })).toBe(true);
    expect(isRebuildError(new Error('boom'))).toBe(false);
    expect(isRebuildError(null)).toBe(false);
  });
});
