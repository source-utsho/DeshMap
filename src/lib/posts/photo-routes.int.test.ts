// The addresses of a post's photos through their handlers (docs/specs/network-3-posts, C11, C17, C74), on
// the test database: in which order a request is refused, who gets a photo in which state of its post,
// and what an answer holds. Made as routes.int.test.ts is: a jar for the cookies, a page and a place
// that are mocked because this database has no `pub`, and a clock that stands still in a year long past.

import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NextRequest } from 'next/server';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sql } from '../db';
import type { PageRef, PostState } from './types';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined), set: (name: string, value: string) => void jar.set(name, value) }),
  headers: async () => new Headers({ 'x-real-ip': '198.51.100.250' }),
}));
vi.mock('@/lib/db', async () => ({ sql: (await import('@/test/db')).testSql() }));
vi.mock('./page', () => ({ resolvePage: async ({ kind, id }: PageRef) => ({ kind, id, titleBn: 'পরীক্ষার পাতা', titleEn: 'A test page', stage: null, planStale: false }) }));
vi.mock('../auth/position', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../auth/position')>()),
  placeOfPosition: async () => ({ unionId: 'UN-99999901', upazilaId: 'U-999901', districtId: 'D-999' }),
}));

const { sql } = await import('@/lib/db');
const db = sql as unknown as Sql;
const { ADMIN_COOKIE, createAdminSessionRow } = await import('../auth/admin');
const { createSessionRow, SESSION_COOKIE } = await import('../auth/session');
const { sessionCookieValue } = await import('../auth/tokens');
const { LIMITS } = await import('../contrib/limits');
const { MAX_UNATTACHED_UPLOADS, MAX_UPLOAD_BYTES } = await import('../contrib/rules');
const { makeJpeg } = await import('../contrib/testing/images');
const { ipKey } = await import('../http');
const { rateLimit } = await import('../http/rate-limit');
const { sessionKey, signedValue, newIdentityId } = await import('../identity/token');
const { memberTag } = await import('./mark');
const { blurOwnPhoto, storePostPhoto } = await import('./photos');
const { cleanPosts, seedMember, seedPost } = await import('./testing');
const { WRITTEN_BY } = await import('./types');
const postRoute = await import('@/app/api/posts/route');
const uploadRoute = await import('@/app/api/posts/photo/route');
const photoRoute = await import('@/app/api/posts/photo/[photoId]/route');
const blurRoute = await import('@/app/api/posts/photo/[photoId]/blur/route');

const NOW = new Date('2002-05-10T06:10:00Z');
const OURS = { origin: 'http://127.0.0.1', 'sec-fetch-site': 'same-origin' };
/** Made up; its digits are nowhere else. */
const POINT = { lat: 23.6543217, lng: 90.1928374 };
const DIGITS = ['23.65432', '6543217', '90.19283', '1928374'];
const SPOTS = [{ x: 0.1, y: 0.1, w: 0.5, h: 0.5 }];
const accounts: string[] = [];
let dir: string;
let jpeg: Buffer;
let n = 0;
const newIp = () => `203.0.113.${++n}`;

interface Ask {
  ip?: string;
  from?: Record<string, string>;
  body?: BodyInit;
}
const request = (method: string, path: string, { ip = newIp(), from = OURS, body }: Ask = {}) =>
  new Request(`http://127.0.0.1${path}`, { method, headers: { ...from, 'x-real-ip': ip }, body }) as unknown as NextRequest;
/** Status and body; every answer read here is searched for the point. */
async function answer(response: Response) {
  const text = await response.text();
  for (const digits of DIGITS) expect(text).not.toContain(digits);
  return { status: response.status, body: text ? JSON.parse(text) : null };
}
const says = async (response: Response) => {
  const { status, body } = await answer(response);
  return `${status} ${body?.type ?? 'ok'}`;
};
const upload = (body: BodyInit = new Uint8Array(jpeg), ask: Ask = {}) => uploadRoute.POST(request('POST', '/api/posts/photo', { ...ask, body }));
const get = (photoId: string, { query = '', ...ask }: Ask & { query?: string } = {}) =>
  photoRoute.GET(request('GET', `/api/posts/photo/${encodeURIComponent(photoId)}${query}`, ask), { params: Promise.resolve({ photoId }) });
const blur = (photoId: string, body: unknown = { spots: SPOTS }, ask: Ask = {}) =>
  blurRoute.POST(request('POST', `/api/posts/photo/${encodeURIComponent(photoId)}/blur`, { ...ask, body: typeof body === 'string' ? body : JSON.stringify(body) }), { params: Promise.resolve({ photoId }) });
const post = (over: object, ask: Ask = {}) =>
  postRoute.POST(request('POST', '/api/posts', { ...ask, body: JSON.stringify({ key: newIdentityId(), page: { kind: 'place', id: 'U-166' }, body: '', ...over }) }));
const photo = (photoId: string, over: object = {}) => ({ photoId, position: { ...POINT, accuracy: 10, at: +NOW - 8_000 }, takenAt: +NOW - 5_000, ...over });

async function member(): Promise<string> {
  const id = await seedMember({ displayName: 'e2e photo routes' }, db);
  accounts.push(id);
  return id;
}
async function signIn(accountId: string): Promise<void> {
  jar.set(SESSION_COOKIE, sessionCookieValue(await createSessionRow(accountId, null, db)));
}
/** A post of this member with a photo whose files are there. */
async function posted(accountId: string, over: Partial<Parameters<typeof seedPost>[0]> = {}): Promise<{ postId: string; photoId: string }> {
  const { photoId } = await storePostPhoto(jpeg, accountId, { db });
  const { postId } = await seedPost({ accountId, ...over }, db);
  await db`update app.post_photo set post_id = ${postId}, seq = 1, taken_at = now() where photo_id = ${photoId}`;
  return { postId, photoId };
}

const forget = async () => {
  await db`delete from app.post_tally where day = '2002-05-10'`;
  await db`delete from app.rate_limit where window_start between '2002-01-01' and '2003-01-01'`;
  await db`delete from app.admin_session where label = 'e2e photo routes'`;
};
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  dir = await mkdtemp(join(tmpdir(), 'e2e-photo-routes-'));
  jpeg = await makeJpeg(640, 480, POINT);
  await forget();
});
beforeEach(() => {
  jar.clear();
  const settings = {
    DESHMAP_NET_POSTS: 'on',
    DESHMAP_NET_PAGES_FEED: 'on',
    DESHMAP_NET_SIGNUP: 'on',
    DESHMAP_CONTACT_KEY: 'ab'.repeat(32),
    DESHMAP_SMS_TRANSPORT: 'screen',
    DESHMAP_PREVIEW_KEY: 'made-up',
    DESHMAP_SESSION_KEY: 'cd'.repeat(32),
    DESHMAP_ORIGIN: 'http://127.0.0.1',
    DESHMAP_DATA_DIR: dir,
  };
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
});
afterAll(async () => {
  vi.useRealTimers();
  await cleanPosts({ accounts }, db);
  await db`delete from app.account where account_id = any(${accounts})`;
  await forget();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
  await db.end({ timeout: 5 });
});

const full = async (rule: { bucket: string; limit: number; windowSec: number }, key: string) => void (await rateLimit({ ...rule, key, cost: rule.limit }, db));

describe('POST /api/posts/photo', () => {
  it('refuses in one order: each fault is named only when those before it are gone', async () => {
    const me = await member();
    const ip = newIp();
    await full(LIMITS.postPhotoIp, ipKey(ip));
    const big = { ...OURS, 'content-length': String(MAX_UPLOAD_BYTES + 1) };
    vi.stubEnv('DESHMAP_NET_POSTS', 'off');
    expect(await says(await upload('x', { ip, from: {} }))).toBe('404 not_found');
    vi.stubEnv('DESHMAP_NET_POSTS', 'on');
    expect(await says(await upload('x', { ip, from: {} }))).toBe('403 forbidden');
    expect(await says(await upload('x', { ip }))).toBe('429 rate_limited');
    expect(await says(await upload('x', { from: big }))).toBe('413 payload_too_large');
    expect(await says(await upload('x'))).toBe('401 signed_out');
    await signIn(me);
    await db`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${me}`;
    expect(await says(await upload('x'))).toBe('403 blocked');
    await db`update app.account set blocked_at = null, block_reason = null where account_id = ${me}`;
    expect(await says(await upload('x'))).toBe('415 not_an_image');
    expect(await says(await upload(new Uint8Array(0)))).toBe('400 empty');
    expect(await says(await upload(new Uint8Array(await makeJpeg(200, 200))))).toBe('422 too_small');
    // Larger than it said it was.
    expect(await says(await upload(new Uint8Array(MAX_UPLOAD_BYTES + 1)))).toBe('413 payload_too_large');
    expect(await readdir(dir)).toEqual([]);
  });

  it('answers with the photo’s id and size, and keeps what is in no post to a number for each member', async () => {
    const me = await member();
    await signIn(me);
    const response = await upload();
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await answer(response)).toEqual({ status: 201, body: { photoId: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/), width: 640, height: 480 } });
    for (let i = 1; i < MAX_UNATTACHED_UPLOADS; i++) expect((await upload()).status).toBe(201);
    expect(await says(await upload())).toBe('429 too_many_unsent');
    const other = await member();
    await signIn(other);
    expect((await upload()).status).toBe(201);
    await full(LIMITS.postPhotoAccount, other);
    expect(await says(await upload())).toBe('429 rate_limited');
  });
});

// Two windows of one browser share the cookie: somebody signs in in the second while the first still
// holds the photos and the words of another member.
it('what one member made does not go out under another’s name: the photo, the post and the blur say whose they are', async () => {
  const [first, second] = [await member(), await member()];
  const by = (accountId: string): Ask => ({ from: { ...OURS, [WRITTEN_BY]: memberTag(accountId) } });
  await signIn(first);
  const { photoId } = (await answer(await upload(undefined, by(first)))).body as { photoId: string };
  await signIn(second);
  const files = await readdir(dir);
  expect(await says(await upload('x', by(first))), 'before the file is looked at').toBe('409 another_member');
  expect(await says(await upload(undefined, by(first)))).toBe('409 another_member');
  expect(await says(await blur(photoId, { spots: SPOTS }, by(first)))).toBe('409 another_member');
  expect(await says(await post({ body: 'e2e কথা', photos: [photo(photoId)] }, by(first)))).toBe('409 another_member');
  expect(await readdir(dir)).toEqual(files);
  expect(await db`select 1 from app.post where account_id = any(${[first, second]})`).toHaveLength(0);
  // Back: the photo is still theirs, and its post is made.
  await signIn(first);
  expect(await says(await post({ photos: [photo(photoId)] }, by(first)))).toBe('201 ok');
  // Who says nothing of it is taken at the cookie's word, as every other request is.
  expect(await says(await upload())).toBe('201 ok');
});

describe('GET /api/posts/photo/[photoId]', () => {
  /** Who gets this photo now: a visitor, another member, its member, a moderator. */
  async function whoGets(photoId: string, me: string): Promise<string> {
    const got: string[] = [];
    const as: Record<string, () => Promise<unknown>> = {
      visitor: async () => undefined,
      other: async () => signIn(await member()),
      member: () => signIn(me),
      moderator: async () => jar.set(ADMIN_COOKIE, signedValue(await createAdminSessionRow('e2e photo routes', db), sessionKey(), 'admin:v1')),
    };
    for (const [who, arrive] of Object.entries(as)) {
      jar.clear();
      await arrive();
      const response = await get(photoId);
      expect([200, 404]).toContain(response.status);
      if (response.status === 200) got.push(who);
      else expect(response.headers.get('etag')).toBeNull();
    }
    return got.join(' ');
  }

  it('is for everybody while the post is shown, and by its state after that (C74)', async () => {
    const me = await member();
    const { postId, photoId } = await posted(me);
    const state = (to: PostState, clock: Date | null = null) =>
      db`update app.post set state = ${to}, clock_due_at = ${clock}, removed_at = ${to === 'removed' ? new Date() : null}, removed_rule = ${to === 'removed' ? 'e2e' : null} where post_id = ${postId}`;
    expect(await whoGets(photoId, me)).toBe('visitor other member moderator');
    await state('hidden');
    expect(await whoGets(photoId, me)).toBe('member moderator');
    await state('waiting');
    expect(await whoGets(photoId, me)).toBe('member moderator');
    // The database's own clock decides: a request for removal has waited its 24 hours, or not yet.
    await db`update app.post set state = 'public', clock_due_at = now() - interval '1 second' where post_id = ${postId}`;
    expect(await whoGets(photoId, me)).toBe('member moderator');
    await db`update app.post set clock_due_at = now() + interval '1 hour' where post_id = ${postId}`;
    expect(await whoGets(photoId, me)).toBe('visitor other member moderator');
    await state('removed');
    expect(await whoGets(photoId, me)).toBe('moderator');
  });

  it('is for its member alone while it is in no post; for nobody by name once that member has gone', async () => {
    const me = await member();
    const { photoId } = await storePostPhoto(jpeg, me, { db });
    expect(await whoGets(photoId, me)).toBe('member');
    const left = await posted(me, { state: 'hidden' });
    await db`update app.post_photo set account_id = null where photo_id = ${left.photoId}`;
    expect(await whoGets(left.photoId, me)).toBe('moderator');
  });

  it('sends a WebP that a browser asks about again each time, at two sizes', async () => {
    const { photoId } = await posted(await member());
    const response = await get(photoId, { query: '?v=whatever' });
    const headers = Object.fromEntries(response.headers);
    expect(headers).toMatchObject({
      'content-type': 'image/webp',
      'cache-control': 'private, no-cache',
      'content-disposition': `inline; filename="deshmap-${photoId}.webp"`,
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin',
      'content-security-policy': expect.stringContaining('sandbox'),
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    expect([(await sharp(bytes).metadata()).width, headers['content-length']]).toEqual([640, String(bytes.length)]);
    const thumb = await get(photoId, { query: '?size=thumb&v=x' });
    expect(thumb.headers.get('etag')).not.toBe(headers.etag);
    expect((await sharp(Buffer.from(await thumb.arrayBuffer())).metadata()).width).toBe(480);
    // The tag is made of the file's name and does not give it away.
    const [{ stored_name: name }] = await db<{ stored_name: string }[]>`select stored_name from app.post_photo where photo_id = ${photoId}`;
    for (const part of [name, name.slice(3), name.slice(3, 11)]) expect(JSON.stringify([headers, thumb.headers.get('etag')])).not.toContain(part);
  });

  it('says "not changed" only to somebody who may have it, and another tag after a blur', async () => {
    const me = await member();
    const { postId, photoId } = await posted(me);
    const etag = (await get(photoId)).headers.get('etag')!;
    const again = (tag = etag) => get(photoId, { from: { ...OURS, 'if-none-match': tag } });
    for (const tag of [etag, `W/${etag}`, `"x", ${etag}`]) {
      const response = await again(tag);
      expect([response.status, response.headers.get('etag'), response.headers.get('cache-control'), await response.text()]).toEqual([304, etag, 'private, no-cache', '']);
    }
    await blurOwnPhoto({ accountId: me, photoId, spots: SPOTS }, { db });
    const blurred = await again();
    expect([blurred.status, blurred.headers.get('etag') === etag]).toEqual([200, false]);
    await db`update app.post set state = 'hidden' where post_id = ${postId}`;
    expect((await again(blurred.headers.get('etag')!)).status).toBe(404);
  });

  it('finds nothing for a malformed id, an unknown one, a photo with no file, or while posts are off', async () => {
    const me = await member();
    const { photoId } = await posted(me);
    const { photos } = await seedPost({ accountId: me, photos: [{}] }, db);
    for (const id of ['x', '..%2f..%2fetc', newIdentityId(), photos[0].photoId]) expect(await says(await get(id))).toBe('404 not_found');
    const ip = newIp();
    await full(LIMITS.postPhotoReadIp, ipKey(ip));
    expect(await says(await get(photoId, { ip }))).toBe('429 rate_limited');
    vi.stubEnv('DESHMAP_NET_POSTS', 'off');
    expect(await says(await get(photoId, { ip }))).toBe('404 not_found');
  });
});

describe('POST /api/posts/photo/[photoId]/blur', () => {
  it('refuses in one order, and what is no part of the photo', async () => {
    const me = await member();
    const { photoId } = await posted(me);
    const { photoId: theirs } = await posted(await member());
    const ip = newIp();
    await full(LIMITS.postPhotoBlurIp, ipKey(ip));
    vi.stubEnv('DESHMAP_NET_POSTS', 'off');
    expect(await says(await blur(theirs, '{', { ip, from: {} }))).toBe('404 not_found');
    vi.stubEnv('DESHMAP_NET_POSTS', 'on');
    expect(await says(await blur(theirs, '{', { ip, from: {} }))).toBe('403 forbidden');
    expect(await says(await blur(theirs, '{', { ip }))).toBe('429 rate_limited');
    const spot = SPOTS[0];
    for (const bad of ['{', {}, { spots: [] }, { spots: [{ ...spot, w: 0 }] }, { spots: [{ ...spot, x: 1.5 }] }, { spots: [{ ...spot, note: 1 }] }, { spots: Array(51).fill(spot) }]) {
      expect(await says(await blur(theirs, bad)), JSON.stringify(bad).slice(0, 60)).toBe('400 bad_request');
    }
    expect(await says(await blur(theirs))).toBe('401 signed_out');
    await signIn(me);
    expect(await says(await blur(theirs))).toBe('404 not_found');
    expect(await says(await blur('x'))).toBe('404 not_found');
    await full(LIMITS.postPhotoBlurAccount, me);
    expect(await says(await blur(photoId))).toBe('429 rate_limited');
  });

  it('answers with the new `v` of the address, as the post then has it', async () => {
    const me = await member();
    await signIn(me);
    const { photoId } = await posted(me);
    const before = (await get(photoId)).headers.get('etag')!;
    const { status, body } = await answer(await blur(photoId));
    expect([status, Object.keys(body), body.id]).toEqual([200, ['id', 'v'], photoId]);
    const now = (await get(photoId, { query: `?v=${body.v}` })).headers.get('etag')!;
    expect(now).toBe(`"${body.v}-full"`);
    expect(now).not.toBe(before);
  });
});

describe('POST /api/posts with photos', () => {
  it('takes up to four, with or without words, and answers with no more than the post’s address', async () => {
    const me = await member();
    await signIn(me);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await storePostPhoto(jpeg, me, { db })).photoId);
    expect(await says(await post({ photos: ids.map((id) => photo(id)) }))).toBe('400 bad_request');
    const { status, body } = await answer(await post({ photos: ids.slice(0, 4).map((id) => photo(id)) }));
    expect([status, body]).toEqual([201, { id: expect.any(String), path: `/p/${body.id}`, state: 'public' }]);
    expect(await says(await post({ photos: [] }))).toBe('422 empty_post');
    expect(await says(await post({ photos: [photo(ids[0])] }))).toBe('409 photos_not_found');
    expect((await post({ page: { kind: 'here' }, photos: [photo(ids[4])] })).status).toBe(201);
    expect(await db`select page_id from app.post where account_id = ${me} and page_id like 'UN-%'`).toEqual([{ page_id: 'UN-99999901' }]);
  });

  it('names the photo it refuses, and takes the exact shape and nothing else', async () => {
    const me = await member();
    await signIn(me);
    const { photoId } = await storePostPhoto(jpeg, me, { db });
    const at = +NOW - 8_000;
    const refused: [object, string][] = [
      [{ position: null }, 'no_position'],
      [{ position: undefined }, 'no_position'],
      [{ position: { ...POINT, accuracy: 9_000, at } }, 'too_coarse'],
      [{ position: { lat: 48.6543217, lng: 2.1928374, accuracy: 10, at } }, 'outside'],
    ];
    for (const [over, type] of refused) expect(await answer(await post({ body: 'লেখা', photos: [photo(photoId, over)] }))).toEqual({ status: 422, body: { type, title: type.replace('_', ' '), status: 422, photoId } });
    const malformed = [{ position: { ...POINT, at } }, { position: { ...POINT, accuracy: 10, at, heading: 1 } }, { position: { ...POINT, lat: String(POINT.lat), accuracy: 10, at } }, { takenAt: undefined }, { tag: 'later' }, { placeId: 'U-1' }, { photoId: 'x' }];
    for (const over of malformed) expect(await says(await post({ photos: [photo(photoId, over)] })), JSON.stringify(Object.keys(over))).toBe('400 bad_request');
    expect(await says(await post({ page: { kind: 'here' }, body: 'লেখা' }))).toBe('400 bad_request');
    expect(await says(await post({ page: { kind: 'here', id: 'U-166' }, photos: [photo(photoId)] }))).toBe('400 bad_request');
  });

  it('says whether the pin asked for was offered, on a device that had no identity yet too', async () => {
    const me = await member();
    await signIn(me);
    const { photoId } = await storePostPhoto(jpeg, me, { db });
    // A place's page has no site to offer: the post is made and says so.
    expect((await answer(await post({ photos: [photo(photoId, { pinHere: true })] }))).body.pinOffered).toBe(false);
    const id = jar.get('dm_id');
    expect(id).toBeTruthy();
    await db`delete from app.identity where identity_id = ${id!.split('.')[0]}`;
  });
});
