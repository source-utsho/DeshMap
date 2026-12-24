import type { APIRequestContext, Browser, BrowserContext } from '@playwright/test';
import sharp from 'sharp';
import { adminSignIn, cleanUp, closeE2eDb, e2eDb, identityOf, sameOrigin, sampleWork, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { expect, OWN_PAGE, PREVIEW_KEY, test } from './fixtures';

// The security rules of contributions, through the HTTP API the pages use (docs/SPEC.md §8):
// same-origin only, sizes and types checked by the server, no EXIF ever served, pending items
// invisible to others, rate limits, the moderator session, blocking. The browser does not change
// any of this, so these run once, in the desktop project.

test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'API rules: one browser is enough');

async function newVisitor(browser: Browser, baseURL: string): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL });
  await context.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
  return context;
}

const created: { identities: (string | null)[]; moderators: string[] } = { identities: [], moderators: [] };
const contexts: BrowserContext[] = [];

test.afterAll(async () => {
  for (const c of contexts) {
    created.identities.push(await identityOf(c).catch(() => null));
    await c.close().catch(() => {});
  }
  await cleanUp(created);
  await closeE2eDb();
});

async function visitor(browser: Browser, baseURL: string) {
  const context = await newVisitor(browser, baseURL);
  contexts.push(context);
  const ip = testIp();
  const headers = sameOrigin(baseURL, ip);
  const req = context.request;
  const post = (url: string, data: unknown, extra: Record<string, string> = {}) => req.post(url, { data, headers: { ...headers, ...extra } });
  const upload = (body: Buffer, type = 'image/jpeg', extra: Record<string, string> = {}) => req.post('/api/media', { data: body, headers: { ...headers, 'content-type': type, ...extra } });
  return { context, req, headers, ip, post, upload };
}

async function moderator(browser: Browser, baseURL: string) {
  const context = await newVisitor(browser, baseURL);
  contexts.push(context);
  const label = await adminSignIn(context.request, baseURL);
  created.moderators.push(label);
  const headers = sameOrigin(baseURL, testIp());
  return { req: context.request, label, act: (url: string, data: unknown) => context.request.post(url, { data, headers }) };
}

test('changes are refused unless they come from DeshMap’s own pages', async ({ browser, baseURL }) => {
  const v = await visitor(browser, baseURL!);
  const { recordId } = await sampleWork();
  const report = { kind: 'report', recordId, category: 'stopped', text: 'x' };
  const evil = { origin: 'https://evil.example', 'x-real-ip': v.ip };
  for (const [url, data] of [
    ['/api/contrib', report],
    ['/api/auth/login/options', {}],
    ['/api/auth/register/options', { displayName: 'x' }],
    ['/api/admin/login', { key: 'x' }],
    ['/api/admin/moderate', { contributionId: '1', action: 'approve' }],
  ] as const) {
    expect((await v.req.post(url, { data, headers: evil })).status(), `${url} from another site`).toBe(403);
    // Neither Origin nor Sec-Fetch-Site: a script, not a page of ours.
    expect((await v.req.post(url, { data, headers: { 'x-real-ip': v.ip } })).status(), `${url} with no origin`).toBe(403);
    expect((await v.req.post(url, { data, headers: { 'sec-fetch-site': 'cross-site', 'x-real-ip': v.ip } })).status(), `${url} cross-site`).toBe(403);
  }
  expect((await v.req.post('/api/media', { data: Buffer.from('x'), headers: evil })).status()).toBe(403);
  expect((await v.req.delete('/api/contrib/1', { headers: evil })).status()).toBe(403);
  // Nothing was created by any of that.
  expect(await identityOf(v.context)).toBeNull();
});

test('a photo must really be a photo of a sensible size; what is served has no metadata at all', async ({ browser, baseURL }) => {
  const v = await visitor(browser, baseURL!);
  const stranger = await visitor(browser, baseURL!);

  expect((await v.upload(Buffer.from('this is not a picture at all, just words'), 'image/jpeg')).status()).toBe(415);
  expect((await v.upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><script>alert(1)</script></svg>'), 'image/svg+xml')).status()).toBe(415);
  expect((await v.upload(await makeJpeg(120, 90))).status()).toBe(422);
  const tooBig = await v.upload(Buffer.alloc(10_000_000, 1));
  expect(tooBig.status()).toBe(413);

  const original = await makeJpeg(2000, 1500, { dateTimeOriginal: '2026:11:20 10:15:00', offsetTimeOriginal: '+06:00', lat: 24.1047, lng: 90.5933, make: 'E2ESecretMaker' });
  const res = await v.upload(original);
  expect(res.status()).toBe(201);
  const up = await res.json();
  expect(up).toMatchObject({ width: 1600, height: 1200, capturedAt: '2026-11-20T04:15:00.000Z', hadGps: true });

  // Before it is sent and approved: its author sees it, nobody else does, and it is never cached for others.
  const own = await v.req.get(`/api/media/${up.mediaId}`, { headers: OWN_PAGE });
  expect(own.status()).toBe(200);
  expect(own.headers()['content-type']).toBe('image/webp');
  expect(own.headers()['cache-control']).toBe('private, no-store');
  expect(own.headers()['x-content-type-options']).toBe('nosniff');
  const bytes = await own.body();
  const meta = await sharp(bytes).metadata();
  expect(meta.format).toBe('webp');
  expect(meta.exif).toBeUndefined();
  expect(meta.xmp).toBeUndefined();
  expect(bytes.toString('latin1')).not.toContain('E2ESecretMaker');
  expect(bytes.toString('latin1')).not.toContain('Exif');
  expect((await stranger.req.get(`/api/media/${up.mediaId}`, { headers: OWN_PAGE })).status()).toBe(404);
  expect((await stranger.req.get(`/api/media/${up.mediaId}?size=thumb`, { headers: OWN_PAGE })).status()).toBe(404);
  // (an escaped "/" in an API address is refused before anything reads it: 403, card ND1)
  expect((await stranger.req.get('/api/media/..%2F..%2Fetc%2Fpasswd', { headers: OWN_PAGE })).status()).toBe(403);

  // Sent as a set and approved: everyone may see it, and keep it.
  const { recordId } = await sampleWork();
  const second = await (await v.upload(await makeJpeg(900, 1200))).json();
  const sent = await v.post('/api/contrib', { kind: 'photos', recordId, photos: [{ mediaId: up.mediaId, tag: 'during' }, { mediaId: second.mediaId, tag: 'before' }] });
  expect(sent.status()).toBe(201);
  const { id } = await sent.json();
  // The original bytes are nowhere on disk: only re-encoded files with random names.
  const [row] = await e2eDb()<{ stored_name: string }[]>`select stored_name from app.media where media_id = ${up.mediaId}`;
  expect(row.stored_name).not.toContain(up.mediaId);

  const mod = await moderator(browser, baseURL!);
  expect((await mod.req.get(`/api/media/${up.mediaId}`, { headers: OWN_PAGE })).status()).toBe(200);
  expect((await mod.act('/api/admin/moderate', { contributionId: id, action: 'approve' })).status()).toBe(200);
  const shared = await stranger.req.get(`/api/media/${up.mediaId}?size=thumb`, { headers: OWN_PAGE });
  expect(shared.status()).toBe(200);
  expect(shared.headers()['cache-control']).toMatch(/^(public|private), max-age=3600, must-revalidate$/);
  expect((await sharp(await shared.body()).metadata()).width).toBe(480);

  // One photo taken down: gone for everyone else; the rest of the set stays.
  expect((await mod.act('/api/admin/photo', { mediaId: up.mediaId, reason: 'shows_people' })).status()).toBe(200);
  expect((await stranger.req.get(`/api/media/${up.mediaId}`, { headers: OWN_PAGE })).status()).toBe(404);
  expect((await stranger.req.get(`/api/media/${second.mediaId}`, { headers: OWN_PAGE })).status()).toBe(200);
});

test('bad bodies are refused with a reason the page can show', async ({ browser, baseURL }) => {
  const v = await visitor(browser, baseURL!);
  const { recordId } = await sampleWork();
  const code = async (r: Awaited<ReturnType<APIRequestContext['post']>>) => [r.status(), ((await r.json()) as { type?: string }).type];

  expect((await v.req.post('/api/contrib', { data: '{not json', headers: { ...v.headers, 'content-type': 'application/json' } })).status()).toBe(400);
  expect((await v.post('/api/contrib', { kind: 'report', recordId, category: 'stopped', text: 'x'.repeat(9000) })).status()).toBe(413);
  expect(await code(await v.post('/api/contrib', { kind: 'report', recordId: 'T-1', category: 'stopped', text: 'x' }))).toEqual([404, 'no_such_work']);
  expect(await code(await v.post('/api/contrib', { kind: 'report', recordId, category: 'bribery', text: 'x' }))).toEqual([400, 'bad_request']);
  expect(await code(await v.post('/api/contrib', { kind: 'report', recordId, category: 'stopped', text: 'ক'.repeat(501) }))).toEqual([422, 'report_too_long']);
  expect(await code(await v.post('/api/contrib', { kind: 'report', recordId, category: 'stopped', text: ' ‮ ' }))).toEqual([422, 'empty_report']);
  expect(await code(await v.post('/api/contrib', { kind: 'pin', recordId, lng: 88.36, lat: 30.0, zoom: 17 }))).toEqual([422, 'outside_bangladesh']);
  expect(await code(await v.post('/api/contrib', { kind: 'pin', recordId, lng: 90.59, lat: 24.1, zoom: 11 }))).toEqual([422, 'zoom_in']);

  // Another device's upload cannot be put into my set.
  const other = await visitor(browser, baseURL!);
  const theirs = await (await other.upload(await makeJpeg(600, 600))).json();
  expect(await code(await v.post('/api/contrib', { kind: 'photos', recordId, photos: [{ mediaId: theirs.mediaId, tag: 'after' }] }))).toEqual([409, 'photos_not_found']);

  // Withdrawing: only my own, only while waiting.
  const mine = await (await v.post('/api/contrib', { kind: 'pin', recordId, lng: 90.5933, lat: 24.1047, zoom: 17 })).json();
  expect((await other.req.delete(`/api/contrib/${mine.id}`, { headers: other.headers })).status()).toBe(404);
  expect((await v.req.delete(`/api/contrib/${mine.id}`, { headers: v.headers })).status()).toBe(204);
  expect((await v.req.delete(`/api/contrib/${mine.id}`, { headers: v.headers })).status()).toBe(404);
});

test('rate limits: per device for contributions, per address for the moderation key', async ({ browser, baseURL }) => {
  const v = await visitor(browser, baseURL!);
  const { recordId } = await sampleWork();
  const statuses: number[] = [];
  for (let i = 0; i < 13; i++) statuses.push((await v.post('/api/contrib', { kind: 'report', recordId, category: 'other', text: `rate ${i}` })).status());
  expect(statuses.slice(0, 12).every((s) => s === 201)).toBe(true);
  expect(statuses[12]).toBe(429);
  const limited = await v.post('/api/contrib', { kind: 'report', recordId, category: 'other', text: 'again' });
  expect(limited.headers()['retry-after']).toMatch(/^\d+$/);

  const guesser = await newVisitor(browser, baseURL!);
  contexts.push(guesser);
  const label = `e2e-guess-${Date.now()}`;
  created.moderators.push(label);
  const headers = sameOrigin(baseURL!, testIp());
  const tries: number[] = [];
  for (let i = 0; i < 9; i++) tries.push((await guesser.request.post('/api/admin/login', { data: { key: `wrong-${i}`, label }, headers })).status());
  expect(tries.slice(0, 8)).toEqual(Array(8).fill(403));
  expect(tries[8]).toBe(429);
  // Even the right key waits now.
  expect((await guesser.request.post('/api/admin/login', { data: { key: process.env.DESHMAP_ADMIN_KEY, label }, headers })).status()).toBe(429);
  // Logged under no moderator's name: the name typed is kept apart (review round 1).
  const failed = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.moderation_log where actor = 'anonymous' and detail ->> 'label' = ${label} and action = 'sign_in_failed'`;
  expect(failed[0].n).toBe(8);
  const underName = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.moderation_log where actor = ${label}`;
  expect(underName[0].n).toBe(0);
});

test('moderation needs a moderator session; a blocked device reads but cannot send', async ({ browser, baseURL }) => {
  const v = await visitor(browser, baseURL!);
  const { recordId } = await sampleWork();
  const sent = await (await v.post('/api/contrib', { kind: 'report', recordId, category: 'stopped', text: 'work stopped in November' })).json();
  const identityId = await identityOf(v.context);

  // Not a moderator: refused, whatever the cookies say.
  expect((await v.post('/api/admin/moderate', { contributionId: sent.id, action: 'approve' })).status()).toBe(401);
  expect((await v.post('/api/admin/block', { identityId, action: 'block', reason: 'spam' })).status()).toBe(401);

  const mod = await moderator(browser, baseURL!);
  expect((await mod.act('/api/admin/moderate', { contributionId: sent.id, action: 'reject' })).status()).toBe(400);
  const block = await mod.act('/api/admin/block', { identityId, action: 'block', reason: 'spam' });
  expect(block.status()).toBe(200);
  expect((await block.json()).rejected).toBe(1);

  expect((await (await v.post('/api/contrib', { kind: 'report', recordId, category: 'other', text: 'more' })).json()).type).toBe('blocked');
  expect((await v.upload(await makeJpeg(600, 600))).status()).toBe(403);
  // Reading still works.
  expect((await v.req.get(`/w/${recordId}`)).status()).toBe(200);

  // Every step is in the log, with the moderator's name.
  const log = await e2eDb()<{ action: string; actor: string }[]>`select action, actor from app.moderation_log where identity_id = ${identityId} order by log_id`;
  expect(log.map((l) => l.action)).toEqual(['reject', 'block']);
  expect(log.every((l) => l.actor === mod.label)).toBe(true);
  expect((await mod.act('/api/admin/block', { identityId, action: 'unblock' })).status()).toBe(200);
  expect((await v.post('/api/contrib', { kind: 'report', recordId, category: 'other', text: 'after unblock' })).status()).toBe(201);
});
