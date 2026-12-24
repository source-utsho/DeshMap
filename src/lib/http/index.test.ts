import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { clientIp, ipKey, isOwnPageRequest, isOwnPagesOnlyPath, isRefusedApiPath, isSameOrigin, json, problem, readJson, readPath, requireOwnPage, siteOrigin, tooManyRequests } from './index';

const req = (method: string, headers: Record<string, string> = {}, url = 'http://127.0.0.1:3220/api/x') => new Request(url, { method, headers });

describe('responses', () => {
  it('json defaults to no-store and keeps a cache rule it is given', async () => {
    const r = json({ a: 1 });
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.json()).toEqual({ a: 1 });
    expect(json({}, { cache: 'public, max-age=60' }).headers.get('cache-control')).toBe('public, max-age=60');
  });
  it('problem is RFC 9457 JSON', async () => {
    const r = problem(404, 'not_found', 'Not found', 'No such work.');
    expect(r.status).toBe(404);
    expect(r.headers.get('content-type')).toContain('application/problem+json');
    expect(await r.json()).toEqual({ type: 'not_found', title: 'Not found', status: 404, detail: 'No such work.' });
  });
  it('429 says when to come back', async () => {
    const r = tooManyRequests(12.2);
    expect(r.status).toBe(429);
    expect(r.headers.get('retry-after')).toBe('13');
    expect((await r.json()).retryAfter).toBe(13);
  });
});

describe('same origin', () => {
  it('lets reads through', () => {
    expect(isSameOrigin(req('GET', { origin: 'https://evil.example' }), undefined)).toBe(true);
  });
  it('accepts a write from the site itself, by Origin', () => {
    // '' is "none configured" whatever the shell's settings say (undefined would read DESHMAP_ORIGIN).
    expect(isSameOrigin(req('POST', { origin: 'http://127.0.0.1:3220', host: '127.0.0.1:3220' }), '')).toBe(true);
    expect(isSameOrigin(req('POST', { origin: 'https://deshmap.example' }), 'https://deshmap.example')).toBe(true);
  });
  it('follows the proxy headers when no origin is configured', () => {
    const r = req('POST', { origin: 'https://deshmap.example', host: '127.0.0.1:3220', 'x-forwarded-host': 'deshmap.example', 'x-forwarded-proto': 'https' });
    expect(siteOrigin(r, '')).toBe('https://deshmap.example');
    expect(isSameOrigin(r, '')).toBe(true);
  });
  it('refuses writes from elsewhere, or from nowhere', () => {
    expect(isSameOrigin(req('POST', { origin: 'https://evil.example' }), 'https://deshmap.example')).toBe(false);
    expect(isSameOrigin(req('POST', { origin: 'null' }), 'https://deshmap.example')).toBe(false);
    expect(isSameOrigin(req('DELETE', {}), 'https://deshmap.example')).toBe(false);
    expect(isSameOrigin(req('POST', { 'sec-fetch-site': 'cross-site' }), 'https://deshmap.example')).toBe(false);
    expect(isSameOrigin(req('POST', { 'sec-fetch-site': 'same-origin' }), 'https://deshmap.example')).toBe(true);
  });
});

describe('own pages only (card ND1)', () => {
  const SITE = 'https://deshmap.example';
  const get = (headers: Record<string, string>) => req('GET', headers, 'https://deshmap.example/api/feed?firm=1');
  it('lets a fetch from the site itself through, by Sec-Fetch-Site', () => {
    expect(isOwnPageRequest(get({ 'sec-fetch-site': 'same-origin' }), SITE)).toBe(true);
  });
  it('refuses another site, a sister subdomain, and an address typed into the bar', () => {
    for (const site of ['cross-site', 'same-site', 'none']) expect(isOwnPageRequest(get({ 'sec-fetch-site': site }), SITE)).toBe(false);
    // The header wins: a matching Referer does not lift a cross-site fetch.
    expect(isOwnPageRequest(get({ 'sec-fetch-site': 'cross-site', referer: `${SITE}/` }), SITE)).toBe(false);
  });
  it('falls back to Origin, then Referer, when the browser sends no Sec-Fetch-Site', () => {
    expect(isOwnPageRequest(get({ origin: SITE }), SITE)).toBe(true);
    expect(isOwnPageRequest(get({ origin: 'https://evil.example' }), SITE)).toBe(false);
    expect(isOwnPageRequest(get({ origin: 'https://evil.example', referer: `${SITE}/` }), SITE)).toBe(false);
    expect(isOwnPageRequest(get({ referer: `${SITE}/place/gazipur?x=1` }), SITE)).toBe(true);
    expect(isOwnPageRequest(get({ referer: 'https://deshmap.example.evil.example/' }), SITE)).toBe(false);
    expect(isOwnPageRequest(get({ referer: 'not a url' }), SITE)).toBe(false);
    expect(isOwnPageRequest(get({ origin: 'null' }), SITE)).toBe(false);
  });
  it('refuses a call with no headers at all (curl, a script)', () => {
    expect(isOwnPageRequest(get({}), SITE)).toBe(false);
  });
  it('compares with the host the request came to when no origin is configured (local work)', () => {
    expect(isOwnPageRequest(req('GET', { referer: 'http://127.0.0.1:3220/', host: '127.0.0.1:3220' }), '')).toBe(true);
  });
  it('answers 403 problem JSON, never cached', async () => {
    const r = requireOwnPage(new Request('https://x.example/api/feed'))!;
    expect(r.status).toBe(403);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect((await r.json()).type).toBe('forbidden');
  });
  it('guards every /api/ address but the uptime check and the share card', () => {
    for (const p of ['/api/feed', '/api/stories', '/api/search', '/api/near/12/1/2', '/api/roads/12/1/2', '/api/tiles/works/9/1/2', '/api/tiles/cards/12/1/2', '/api/tiles/outline/U-1', '/api/findit', '/api/capture/work', '/api/media/abc', '/api/follow', '/api/push', '/api/healthz', '/api/cardx']) {
      expect(isOwnPagesOnlyPath(p)).toBe(true);
    }
    for (const p of ['/api/health', '/api/card/work/T-1', '/', '/place/gazipur', '/basemap/bd/1/2/3.mvt', '/robots.txt']) expect(isOwnPagesOnlyPath(p)).toBe(false);
  });
  it('reads escaped, doubled-slash and upper-case spellings of /api/ as /api/', () => {
    for (const p of ['/%61pi/feed', '/api/%66eed', '//api/feed', '/api//feed', '/API/feed', '/%41PI/Feed', '/api%2ffeed', '/api/near/%ED%A0%80/1/2', '/api']) {
      expect(isOwnPagesOnlyPath(p), p).toBe(true);
    }
    for (const p of ['/api/%68ealth', '//api/card/work/T-1', '/place/%E0%A6%97', '/apix/feed']) expect(isOwnPagesOnlyPath(p), p).toBe(false);
    expect(readPath('/%61pi//%66eed')).toEqual({ path: '/api/feed', clean: true });
  });
  it('refuses an /api/ address with a broken escape or an escaped slash, the open ones too', () => {
    for (const p of ['/api/near/%ED%A0%80/1/2', '/api/card/work/%C0%AF', '/%61pi/%C0%AF', '/api%2ffeed', '/api/card%2Fwork/T-1', '/api/feed%5cx']) {
      expect(isRefusedApiPath(p), p).toBe(true);
    }
    for (const p of ['/api/feed', '/%61pi/feed', '/place/%E0%A4', '/w/a%2fb', '/api/card/work/T-1']) expect(isRefusedApiPath(p), p).toBe(false);
  });
});

describe('client IP', () => {
  it('prefers Cloudflare, then X-Real-IP, then the first X-Forwarded-For', () => {
    expect(clientIp(new Headers({ 'cf-connecting-ip': '103.4.5.6', 'x-forwarded-for': '1.1.1.1' }))).toBe('103.4.5.6');
    expect(clientIp(new Headers({ 'x-real-ip': '103.4.5.7' }))).toBe('103.4.5.7');
    expect(clientIp(new Headers({ 'x-forwarded-for': '103.4.5.8, 10.0.0.1' }))).toBe('103.4.5.8');
    expect(clientIp(new Headers({ 'cf-connecting-ip': '2402:3A80:1:2:3:4:5:6' }))).toBe('2402:3a80:1:2:3:4:5:6');
    expect(clientIp(new Headers({ 'x-forwarded-for': '::ffff:103.4.5.9' }))).toBe('103.4.5.9');
  });
  it('ignores what is not an address', () => {
    expect(clientIp(new Headers({ 'cf-connecting-ip': 'not an ip', 'x-real-ip': '999.1.1.1' }))).toBe('unknown');
    expect(clientIp(new Headers())).toBe('unknown');
  });
  it('keys IPv6 by its /64 and IPv4 by the address', () => {
    expect(ipKey('103.4.5.6')).toBe('103.4.5.6');
    expect(ipKey('2402:3a80:1:2:3:4:5:6')).toBe('2402:3a80:0001:0002::/64');
    expect(ipKey('2402:3a80:1:2:ffff::1')).toBe('2402:3a80:0001:0002::/64');
    expect(ipKey('2402:3a80::1')).toBe('2402:3a80:0000:0000::/64');
    expect(ipKey('unknown')).toBe('unknown');
  });
});

describe('readJson', () => {
  const schema = z.object({ text: z.string().max(10) });
  const post = (body: string, headers: Record<string, string> = {}) => new Request('http://x/api', { method: 'POST', body, headers });
  it('returns the parsed, validated body', async () => {
    expect(await readJson(post('{"text":"hi"}'), schema)).toEqual({ ok: true, data: { text: 'hi' } });
  });
  it('refuses bodies that are too big, not JSON, or the wrong shape', async () => {
    const big = await readJson(post(JSON.stringify({ text: 'x'.repeat(100) }), {}), schema, 50);
    expect(big.ok || big.response.status).toBe(413);
    const notJson = await readJson(post('{'), schema);
    expect(notJson.ok || notJson.response.status).toBe(400);
    const shape = await readJson(post('{"text":"far too long a text"}'), schema);
    expect(shape.ok).toBe(false);
    if (!shape.ok) expect((await shape.response.json()).issues[0].path).toBe('text');
  });
});
