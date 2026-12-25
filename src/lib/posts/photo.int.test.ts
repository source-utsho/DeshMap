// The photos of posts (docs/specs/network-3-posts, C11 to C14, C16, C17) in the test database; places
// and works are read from the live `pub`, as in production. Every position is made up: a point on an
// outline's surface, or a work's own pin, found when the test runs. Every picture is drawn here. The
// clock is given, in a year long past (2003), because the daily count is one row for everybody.

import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspect } from 'node:util';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { testSql } from '../../test/db';
import { contactKeys, unlock } from '../auth/contact';
import { columnsHolding } from '../auth/testing/in-clear';
import { PhotoError } from '../contrib/image';
import { LIMITS } from '../contrib/limits';
import { MAX_PENDING_PER_IDENTITY } from '../contrib/rules';
import { writePhotoFiles } from '../contrib/storage';
import { createContribution } from '../contrib/store';
import { makeJpeg } from '../contrib/testing/images';
import { sql as live, type Sql } from '../db';
import { rateLimit } from '../http/rate-limit';
import { createIdentity } from '../identity';
import { newIdentityId } from '../identity/token';
import { blurRegions } from './blur';
import { blurOwnPhoto, countUnsent, storePostPhoto, type NewPhoto } from './photos';
import { createPost, deletePost, type CreatePost, type NewPost } from './store';
import { tally } from './tally';
import { cleanPosts, seedMember, seedPost } from './testing';

vi.mock('./blur', async (importOriginal) => {
  const blur = await importOriginal<typeof import('./blur')>();
  return { ...blur, blurRegions: vi.fn(blur.blurRegions) };
});
vi.mock('../contrib/store', async (importOriginal) => {
  const store = await importOriginal<typeof import('../contrib/store')>();
  return { ...store, createContribution: vi.fn(store.createContribution) };
});

vi.mock('../contrib/storage', async (importOriginal) => {
  const storage = await importOriginal<typeof import('../contrib/storage')>();
  return { ...storage, writePhotoFiles: vi.fn(storage.writePhotoFiles) };
});

vi.mock('./tally', async (importOriginal) => {
  const { tally: real } = await importOriginal<typeof import('./tally')>();
  return { tally: vi.fn(real) };
});

interface Point {
  lat: number;
  lng: number;
}

const db = testSql() as unknown as Sql;
const KEY = randomBytes(32).toString('hex');
const keys = contactKeys(KEY);
const HOUR = 3600_000;
/** Each test has a day of its own. */
let noon = Date.parse('2003-02-01T06:00:00Z');
const at = (seconds = 0) => new Date(noon + seconds * 1000);

let dir: string;
let picture: Buffer;
let inland: Point & { unionId: string; upazilaId: string };
/** A work with a pin of its own, one with no known site, one that is a purchase. */
let pinned: Point & { rid: string };
let unplaced: string;
let purchase: string;

const accounts: string[] = [];
const identities: string[] = [];
let me: string;
async function member(): Promise<string> {
  const id = await seedMember({ displayName: 'e2e photos' }, db);
  accounts.push(id);
  return id;
}
async function device(): Promise<{ identityId: string; address: string }> {
  const { identityId } = await createIdentity(db);
  identities.push(identityId);
  return { identityId, address: `e2e ${identityId}` };
}

const upload = async (by = me) => (await storePostPhoto(picture, by, { db, dir })).photoId;
const files = async () => (await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.webp')).sort();
/** A photo as the phone sends it with the post: taken five seconds ago, the position three seconds older. */
const taken = (photoId: string, point: Point = inland, { accuracy = 12, ...over }: Partial<NewPhoto> & { accuracy?: number } = {}): NewPhoto => ({
  photoId,
  position: { lat: point.lat, lng: point.lng, accuracy, at: +at(-8) },
  takenAt: +at(-5),
  ...over,
});
const post = (over: Partial<NewPost> = {}, env: Record<string, string> = {}): Promise<CreatePost> =>
  createPost({ accountId: me, key: newIdentityId(), page: { kind: 'place', id: 'U-166' }, body: '', ...over }, { db, now: at(), env: { DESHMAP_CONTACT_KEY: KEY, ...env } });

interface Row {
  photo_id: string;
  account_id: string | null;
  post_id: string | null;
  seq: number | null;
  tag: string | null;
  stored_name: string;
  clear_name: string | null;
  width: number;
  height: number;
  bytes: number;
  thumb_bytes: number;
  taken_at: Date | null;
  place_id: string | null;
  rough: boolean;
  at_site: boolean;
  spot: Buffer | null;
}
const rowOf = async (photoId: string) => (await db<Row[]>`select * from app.post_photo where photo_id = ${photoId}`)[0];
async function made(over: Partial<NewPost>, env?: Record<string, string>): Promise<{ postId: string; pinOffered?: boolean; photos: Row[] }> {
  const result = await post(over, env);
  if (!result.ok || !result.made) throw new Error(`not made: ${JSON.stringify(result)}`);
  return { ...result, photos: await db<Row[]>`select * from app.post_photo where post_id = ${result.postId} order by seq` };
}
const trash = async (names: (string | null)[]) => (await db<{ stored_name: string }[]>`select stored_name from app.photo_trash where stored_name = any(${names.filter((n) => n !== null)})`).map((r) => r.stored_name);
const pinsOf = (accountId: string) => db`select kind, record_id, identity_id, status, lng, lat, zoom, accuracy_m from app.contribution where account_id = ${accountId}`;
/** The first seven digits of each number: enough to find it, in whatever it stands. */
const digits = (point: Point) => [point.lat, point.lng].flatMap((n) => [String(n).slice(0, 8), String(n).slice(3, 11)]);

const forget = async () => {
  await db`delete from app.post_tally where day between '2003-01-01' and '2003-12-31'`;
  await db`delete from app.rate_limit where window_start between '2003-01-01' and '2004-01-01'`;
};
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'e2e-photos-'));
  picture = await makeJpeg(800, 600, { make: 'SecretPhoneMaker', lat: 23.7654321, lng: 90.3456789, dateTimeOriginal: '2003:02:01 12:00:00' });
  // A point in exactly one union and its upazila, as src/lib/auth/position.int.test.ts finds one.
  [inland] = await live<(typeof inland)[]>`
    select st_x(x.pt) as lng, st_y(x.pt) as lat, u.place_id as "unionId", z.place_id as "upazilaId"
      from pub.place u join pub.place z on z.place_id = u.parent_id
      cross join lateral (select st_pointonsurface(st_intersection(u.geom, z.geom)) as pt) x
     where u.tier = 'union' and u.status = 'current' and u.geom is not null and z.tier = 'upazila' and z.status = 'current' and z.geom is not null
       and (select count(*) from pub.place o where o.status = 'current' and o.geom is not null
               and o.tier in ('union', 'pourashava', 'upazila', 'city_corporation') and st_intersects(o.geom, x.pt)) = 2
     order by u.place_id desc limit 1`;
  [pinned] = await live<(typeof pinned)[]>`
    select w.anchor_record_id as rid, st_x(wp.geom) as lng, st_y(wp.geom) as lat
      from pub.work w join pub.work_place wp using (work_id)
     where w.best_precision = 1 and wp.precision = 1 and wp.role = 'site' and w.site_kind = 'site' order by w.work_id limit 1`;
  const none = async (kind: string) =>
    (await live<{ rid: string }[]>`
      select w.anchor_record_id as rid from pub.work w
       where w.site_kind = ${kind} and w.best_precision between 3 and 5
         and not exists (select 1 from app.citizen_place c join pub.record r on r.record_id = c.record_id where r.work_id = w.work_id)
       order by w.work_id limit 1`)[0].rid;
  [unplaced, purchase] = [await none('site'), await none('purchase')];
  await forget();
});
beforeEach(async () => {
  noon += 48 * HOUR;
  me = await member();
});
afterAll(async () => {
  await cleanPosts({ accounts }, db);
  await db`delete from app.contribution where account_id = any(${accounts}) or identity_id = any(${identities})`;
  await db`delete from app.account where account_id = any(${accounts})`;
  await db`delete from app.identity where identity_id = any(${identities})`;
  await forget();
  await rm(dir, { recursive: true, force: true });
  await Promise.all([db, live].map((client) => client.end({ timeout: 5 })));
});

describe('an uploaded photo', () => {
  it('is stored in no post, as WebP at two sizes with nothing else in the files', async () => {
    const stored = await storePostPhoto(picture, me, { db, dir });
    expect(stored).toEqual({ photoId: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/), width: 800, height: 600 });
    const row = await rowOf(stored.photoId);
    expect(row).toMatchObject({ account_id: me, post_id: null, seq: null, clear_name: null, taken_at: null, place_id: null, spot: null, width: 800, height: 600 });
    for (const [file, width, bytes] of [['.webp', 800, row.bytes], ['.t.webp', 480, row.thumb_bytes]] as const) {
      const data = await readFile(join(dir, `${row.stored_name}${file}`));
      const meta = await sharp(data).metadata();
      expect([meta.format, meta.width, data.length]).toEqual(['webp', width, bytes]);
      expect([meta.exif, meta.xmp, meta.icc, meta.iptc]).toEqual([undefined, undefined, undefined, undefined]);
      expect(data.toString('latin1')).not.toContain('SecretPhoneMaker');
    }
    expect(await countUnsent(me, db)).toBe(1);
    expect(await countUnsent(await member(), db)).toBe(0);
  });

  it('leaves nothing behind when it is no picture, or when its row is refused, and tells nothing', async () => {
    const before = await files();
    await expect(storePostPhoto(Buffer.from('no picture'), me, { db, dir })).rejects.toThrow(PhotoError);
    const nobody = newIdentityId();
    const told = inspect(await storePostPhoto(picture, nobody, { db, dir }).catch((error: unknown) => error), { depth: 9, showHidden: true });
    expect(told).toContain('post_photo_account_id_fkey');
    expect(told).not.toContain(nobody);
    expect(await files()).toEqual(before);
  });

  it('is in the trash, due in an hour, until its row is written: a server that stops in between leaves no picture for good', async () => {
    const waiting = async () => (await db<{ name: string; due: boolean }[]>`select stored_name as name, since between now() + interval '55 minutes' and now() + interval '65 minutes' as due from app.photo_trash`).map((r) => ({ ...r }));
    await db`delete from app.photo_trash`;
    let between: Awaited<ReturnType<typeof waiting>> = [];
    let onDisk: string[] = [];
    const before = await files();
    vi.mocked(writePhotoFiles).mockImplementationOnce(async (stored, full, thumb, to) => {
      await (await vi.importActual<typeof import('../contrib/storage')>('../contrib/storage')).writePhotoFiles(stored, full, thumb, to);
      [between, onDisk] = [await waiting(), await files()];
    });
    const { photoId } = await storePostPhoto(picture, me, { db, dir });
    const { stored_name: name } = await rowOf(photoId);
    expect(between).toEqual([{ name, due: true }]);
    expect(onDisk.filter((f) => !before.includes(f)).sort()).toEqual([`${name}.t.webp`, `${name}.webp`]);
    expect(await waiting()).toEqual([]);
    // The same for a blurred one, whose name the row takes only afterwards.
    vi.mocked(writePhotoFiles).mockImplementationOnce(async (stored, full, thumb, to) => {
      await (await vi.importActual<typeof import('../contrib/storage')>('../contrib/storage')).writePhotoFiles(stored, full, thumb, to);
      between = await waiting();
    });
    const blurred = await blurOwnPhoto({ accountId: me, photoId, spots: [{ x: 0.2, y: 0.2, w: 0.2, h: 0.2 }] }, { db, dir });
    expect(between).toEqual([{ name: blurred!.storedName, due: true }]);
    expect(await waiting()).toEqual([]);
  });
});

describe('a post with photos', () => {
  it('has them in the order sent, with words or without', async () => {
    const [a, b, c, d] = [await upload(), await upload(), await upload(), await upload()];
    const four = await made({ page: { kind: 'work', id: pinned.rid }, photos: [taken(c, inland, { tag: 'after' }), taken(a, inland, { tag: 'before' }), taken(d), taken(b, inland, { tag: 'during' })] });
    expect(four.photos.map((f) => [f.photo_id, f.seq, f.tag])).toEqual([[c, 1, 'after'], [a, 2, 'before'], [d, 3, null], [b, 4, 'during']]);
    expect(four.photos.map((f) => f.taken_at?.getTime())).toEqual(Array(4).fill(+at(-5)));
    expect(await db`select body, photo_count from app.post where post_id = ${four.postId}`).toEqual([{ body: '', photo_count: 4 }]);
    expect(await countUnsent(me, db)).toBe(0);
    // Before, during and after are said of a work: not of a place's page.
    const one = await made({ body: 'সেতুর কাজ চলছে', photos: [taken(await upload(), inland, { tag: 'during' })] });
    expect(one.photos.map((f) => f.tag)).toEqual([null]);
    expect(await post({ photos: [] })).toEqual({ ok: false, reason: 'empty_post' });
  });

  it('says the union at 1 km or better, and the upazila alone when it is rougher (C12)', async () => {
    const { photos } = await made({ photos: [taken(await upload(), inland, { accuracy: 1_000 }), taken(await upload(), inland, { accuracy: 1_001 })] });
    expect(photos.map((f) => [f.place_id, f.rough])).toEqual([[inland.unionId, false], [inland.upazilaId, true]]);
  });

  it('keeps the exact spot locked, for this photo alone (C14)', async () => {
    const { photos } = await made({ photos: [taken(await upload()), taken(await upload(), inland, { accuracy: 40.5 })] });
    const open = (spot: Buffer, id: string) => JSON.parse(unlock({ kind: 'photo', id }, spot, keys));
    expect(open(photos[0].spot!, photos[0].photo_id)).toEqual({ lat: inland.lat, lng: inland.lng, accuracy: 12, at: +at(-8) });
    expect(open(photos[1].spot!, photos[1].photo_id)).toMatchObject({ accuracy: 40.5 });
    expect(() => open(photos[0].spot!, photos[1].photo_id)).toThrow();
    expect(() => unlock('position', photos[0].spot!, keys)).toThrow();
    // Nowhere in the database is it in clear, as text or as bytes. The search does find what is there.
    expect(await columnsHolding(db, photos[0].photo_id)).toEqual(['post_photo.photo_id']);
    for (const needle of digits(inland)) {
      expect(await columnsHolding(db, needle), 'as text').toEqual([]);
      expect(await columnsHolding(db, Buffer.from(needle)), 'as bytes').toEqual([]);
    }
  });

  it('is refused for a photo that is not theirs, that is used, or that is not there, and nothing is left', async () => {
    const theirs = await upload(await member());
    const [mine, used] = [await upload(), await upload()];
    await made({ photos: [taken(used)] });
    const posts = async () => (await db`select 1 from app.post where account_id = ${me}`).length;
    for (const [what, ids] of Object.entries({ 'another member’s': [mine, theirs], 'in a post': [mine, used], 'the same twice': [mine, mine], unknown: [mine, newIdentityId()] })) {
      expect(await post({ body: 'সাথে লেখা', photos: ids.map((id) => taken(id)) }), what).toEqual({ ok: false, reason: 'photos_not_found' });
      expect(await rowOf(mine), what).toMatchObject({ post_id: null, seq: null, spot: null, place_id: null });
      expect(await posts(), what).toBe(1);
    }
    expect((await rowOf(theirs)).post_id).toBeNull();
    // The same photo, asked for alone, still goes: a refused post has used up nothing.
    expect((await made({ photos: [taken(mine)] }, { DESHMAP_POSTS_PER_HOUR: '2' })).photos).toHaveLength(1);
  });

  it('names the photo whose position is refused, and why, and leaves no post (C10, C11)', async () => {
    const [good, bad] = [await upload(), await upload()];
    const position = (over: object) => ({ ...taken(bad).position!, ...over });
    const cases: [string, Partial<NewPhoto>][] = [
      ['no_position', { position: null }],
      ['no_position', { position: undefined }],
      ['too_coarse', { position: position({ accuracy: 5_001 }) }],
      ['stale', { position: position({ at: +at(-66) }) }],
      ['clock', { position: position({ at: +at(3_600) }), takenAt: +at(3_600) }],
      ['old', { position: position({ at: +at(-90_000) }), takenAt: +at(-90_000) }],
      ['outside', { position: position({ lat: 22.57, lng: 80.36 }) }], // another country
      ['outside', { position: position({ lat: 21, lng: 90, accuracy: 5_000 }) }], // the open sea
      ['invalid', { position: position({ lat: '23.5' }) }],
    ];
    for (const [reason, over] of cases) {
      expect(await post({ body: 'সাথে লেখা', photos: [taken(good), { ...taken(bad), ...over }] }), reason).toEqual({ ok: false, reason, photoId: bad });
    }
    expect(await db`select 1 from app.post where account_id = ${me}`).toHaveLength(0);
    expect(await countUnsent(me, db)).toBe(2);
    // The two settings of the owner.
    expect(await post({ photos: [taken(good)] }, { DESHMAP_PHOTO_MAX_ACCURACY_M: '11' })).toMatchObject({ reason: 'too_coarse' });
    expect(await post({ photos: [taken(good)] }, { DESHMAP_PHOTO_MAX_AGE_SEC: '2' })).toMatchObject({ reason: 'stale' });
  });

  it('is taken just outside an outline, for the nearest upazila (C12)', async () => {
    const [edge] = await live<(Point & { nearest: string })[]>`
      select st_x(x.pt) as lng, st_y(x.pt) as lat,
             (select n.place_id from pub.place n where n.tier in ('upazila', 'city_corporation') and n.status = 'current' and n.geom is not null
               order by st_distance(n.geom::geography, x.pt::geography) limit 1) as nearest
        from (select geom from pub.place where tier = 'upazila' and status = 'current' and st_ymin(geom) > 20.7 order by st_ymin(geom) limit 12) z
        cross join lateral (select st_translate(d.geom, 0, -300 / 110600.0) as pt from st_dumppoints(z.geom) d order by st_y(d.geom) limit 1) x
       where not exists (select 1 from pub.place o where o.geom is not null and st_intersects(o.geom, x.pt))
       limit 1`;
    const { photos } = await made({ photos: [taken(await upload(), edge)] });
    expect(photos.map((f) => [f.place_id, f.rough])).toEqual([[edge.nearest, true]]);
    // Two kilometres further out it is still "near" for a phone that is off by three, and for no other.
    const out = { lat: edge.lat - 2_000 / 110_600, lng: edge.lng };
    expect(await post({ photos: [taken(await upload(), out)] })).toMatchObject({ ok: false, reason: 'outside' });
    expect((await made({ photos: [taken(await upload(), out, { accuracy: 3_000 })] })).photos.map((f) => f.rough)).toEqual([true]);
  });

  it('goes on the page of the place its first photo was taken in, when it is for "here" (C15)', async () => {
    const pageOf = async (postId: string) => (await db`select page_kind, page_id, title_en <> '' as named from app.post where post_id = ${postId}`)[0];
    const exact = await made({ page: { kind: 'here' }, photos: [taken(await upload()), taken(await upload(), inland, { accuracy: 3_000 })] });
    expect(await pageOf(exact.postId)).toEqual({ page_kind: 'place', page_id: inland.unionId, named: true });
    const rough = await made({ page: { kind: 'here' }, body: 'এখানে', photos: [taken(await upload(), inland, { accuracy: 3_000 }), taken(await upload())] });
    expect(await pageOf(rough.postId)).toEqual({ page_kind: 'place', page_id: inland.upazilaId, named: true });
    expect(await post({ page: { kind: 'here' }, body: 'এখানে' })).toEqual({ ok: false, reason: 'no_such_page' });
  });

  it('says whether it was taken at the work’s site (C13)', async () => {
    const far = { lat: pinned.lat + 500 / 110_600, lng: pinned.lng };
    const sent = async () => [taken(await upload(), pinned), taken(await upload(), far), taken(await upload(), pinned, { accuracy: 101 })];
    expect((await made({ page: { kind: 'work', id: pinned.rid }, photos: await sent() })).photos.map((f) => f.at_site)).toEqual([true, false, false]);
    expect((await made({ photos: await sent() })).photos.map((f) => f.at_site)).toEqual([false, false, false]);
    expect((await made({ page: { kind: 'work', id: unplaced }, photos: await sent() })).photos.map((f) => f.at_site)).toEqual([false, false, false]);
  });

  it('leaves nothing when the last of it cannot be written', async () => {
    const photo = await upload();
    vi.mocked(tally).mockRejectedValueOnce(new Error('e2e: not counted'));
    await expect(post({ body: 'নিজের কথা', photos: [taken(photo)] })).rejects.toThrow('e2e: not counted');
    expect(await rowOf(photo)).toMatchObject({ post_id: null, spot: null, place_id: null });
    expect(await db`select 1 from app.post where account_id = ${me}`).toHaveLength(0);
  });

  it('is one post for a second try, whatever that brings', async () => {
    const [photo, other] = [await upload(), await upload()];
    const key = newIdentityId();
    const first = await made({ key, photos: [taken(photo)] });
    expect(await post({ key, photos: [taken(photo)] })).toEqual({ ok: true, made: false, postId: first.postId, state: 'public' });
    expect(await post({ key, photos: [taken(other)] })).toMatchObject({ made: false, postId: first.postId });
    expect((await rowOf(other)).post_id).toBeNull();
  });

  it('takes its photos along when it is deleted, their files into the trash (C7)', async () => {
    const { postId, photos } = await made({ photos: [taken(await upload()), taken(await upload())] });
    const names = photos.map((f) => f.stored_name);
    expect(await deletePost({ accountId: me, postId }, { db })).toBe('deleted');
    expect(await rowOf(photos[0].photo_id)).toBeUndefined();
    expect((await trash(names)).sort()).toEqual([...names].sort());
    await db`delete from app.photo_trash where stored_name = any(${names})`;
  });
});

describe('"Pin it here" (C16)', () => {
  const offer = async (page: NewPost['page'], accuracies: number[], from: NewPost['device']) =>
    made({ page, device: from, photos: await Promise.all(accuracies.map(async (accuracy, i) => taken(await upload(), { lat: inland.lat + i / 1_000, lng: inland.lng }, { accuracy, pinHere: true }))) });

  it('offers the best position ticked as the work’s site, waiting for a moderator', async () => {
    const from = await device();
    const { pinOffered } = await offer({ kind: 'work', id: unplaced }, [50, 14.26], from);
    expect(pinOffered).toBe(true);
    const six = (n: number) => Math.round(n * 1e6) / 1e6;
    expect(await pinsOf(me)).toEqual([
      { kind: 'pin', record_id: unplaced, identity_id: from.identityId, status: 'pending', lng: six(inland.lng), lat: six(inland.lat + 1 / 1_000), zoom: 17, accuracy_m: 14.3 },
    ]);
    // In clear it stands in the pin and nowhere else.
    expect(await columnsHolding(db, String(six(inland.lng)))).toEqual(['contribution.lng']);
  });

  it('is not offered without a tick; the post says so when it was asked for in vain', async () => {
    const from = await device();
    const work: NewPost['page'] = { kind: 'work', id: unplaced };
    expect((await made({ page: work, device: from, photos: [taken(await upload())] })).pinOffered).toBeUndefined();
    const vain: Record<string, Promise<{ pinOffered?: boolean }>> = {
      'rougher than 50 m': offer(work, [50.1], from),
      'a work with a site': offer({ kind: 'work', id: pinned.rid }, [5], from),
      'a purchase': offer({ kind: 'work', id: purchase }, [5], from),
      'a place': offer({ kind: 'place', id: 'U-166' }, [5], from),
      'no device': offer(work, [5], null),
    };
    for (const [what, result] of Object.entries(vain)) expect((await result).pinOffered, what).toBe(false);
    expect(await pinsOf(me)).toHaveLength(0);
  });

  it('keeps to the limits of today’s pin, and the post is made all the same', async () => {
    const work: NewPost['page'] = { kind: 'work', id: unplaced };
    const spent = async (rule: (typeof LIMITS)['contribIp' | 'contribIdentity' | 'contribIdentityDay'], key: 'address' | 'identityId') => {
      const from = await device();
      await rateLimit({ ...rule, key: from[key], cost: rule.limit }, db, at());
      return from;
    };
    const waiting = await device();
    for (let i = 0; i < MAX_PENDING_PER_IDENTITY; i++) await db`insert into app.contribution (kind, record_id, identity_id, lng, lat, zoom) values ('pin', ${unplaced}, ${waiting.identityId}, 90.5, 23.5, 17)`;
    for (const from of [await spent(LIMITS.contribIp, 'address'), await spent(LIMITS.contribIdentity, 'identityId'), await spent(LIMITS.contribIdentityDay, 'identityId'), waiting]) {
      expect((await offer(work, [5], from)).pinOffered).toBe(false);
    }
    expect(await pinsOf(me)).toHaveLength(0);
  });

  it('is written with the post or not at all, and what is thrown says nothing of the place', async () => {
    const from = await device();
    const photo = await upload();
    let logged: { slow: string; failed: string } | undefined;
    // A pin the table refuses: Postgres would tell its whole row, the point with it.
    vi.mocked(createContribution).mockImplementationOnce(async ({ recordId, identityId, item }, tx) => {
      [logged] = await tx!<{ slow: string; failed: string }[]>`select current_setting('log_parameter_max_length') as slow, current_setting('log_parameter_max_length_on_error') as failed`;
      if (item.kind === 'pin') await tx!`insert into app.contribution (kind, record_id, identity_id, lng, lat, zoom, accuracy_m) values ('pin', ${recordId}, ${identityId}, ${item.lng}, ${item.lat}, 17, 9999)`;
      return '';
    });
    const told = inspect(await post({ page: { kind: 'work', id: unplaced }, device: from, photos: [taken(photo, inland, { pinHere: true })] }).catch((error: unknown) => error), { depth: 9, showHidden: true });
    expect(told).toContain('contribution_accuracy_m_check');
    expect(logged).toEqual({ slow: '0', failed: '0' }); // no value of a statement goes into the server's log
    for (const theirs of [...digits(inland), me, from.identityId]) expect(told).not.toContain(theirs);
    expect(await db`select 1 from app.post where account_id = ${me}`).toHaveLength(0);
    expect((await rowOf(photo)).post_id).toBeNull();
  });
});

describe('the member’s own blur (C17)', () => {
  const HALF = [{ x: 0, y: 0, w: 0.5, h: 1 }];
  /** How much the picture's left and right halves still differ inside themselves: fine lines, or a blur. */
  async function contrast(storedName: string, size: '.webp' | '.t.webp' = '.webp'): Promise<[number, number]> {
    const { data, info } = await sharp(join(dir, `${storedName}${size}`)).greyscale().raw().toBuffer({ resolveWithObject: true });
    const spread = (x0: number, x1: number) => {
      const y = Math.floor(info.height / 2) * info.width * info.channels;
      const line = Array.from({ length: x1 - x0 }, (_, i) => data[y + (x0 + i) * info.channels]);
      return Math.max(...line) - Math.min(...line);
    };
    const side = Math.floor(info.width / 2) - 16;
    return [spread(0, side), spread(info.width - side, info.width)];
  }
  let bars: Buffer;
  beforeAll(async () => {
    const [w, h] = [960, 720];
    const pixels = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pixels.fill(Math.floor(x / 10) % 2 ? 235 : 20, (y * w + x) * 3, (y * w + x) * 3 + 3);
    bars = await sharp(pixels, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
  });
  async function posted(): Promise<Row> {
    const { photoId } = await storePostPhoto(bars, me, { db, dir });
    return (await made({ photos: [taken(photoId)] })).photos[0];
  }
  const blur = (photoId: string, spots = HALF, accountId = me) => blurOwnPhoto({ accountId, photoId, spots }, { db, dir });

  it('puts the blurred picture in the place of the clear one, whose files are gone at once', async () => {
    const before = await posted();
    const result = await blur(before.photo_id);
    const after = await rowOf(before.photo_id);
    expect(after.stored_name).not.toBe(before.stored_name);
    expect(result).toEqual({ storedName: after.stored_name });
    expect(after).toEqual({ ...before, stored_name: after.stored_name, bytes: after.bytes, thumb_bytes: after.thumb_bytes });
    expect((await readFile(join(dir, `${after.stored_name}.webp`))).length).toBe(after.bytes);
    expect((await readFile(join(dir, `${after.stored_name}.t.webp`))).length).toBe(after.thumb_bytes);
    for (const size of ['.webp', '.t.webp'] as const) {
      const [left, right] = await contrast(after.stored_name, size);
      expect([size, left < 40, right > 60]).toEqual([size, true, true]);
    }
    expect((await files()).filter((f) => f.startsWith(before.stored_name))).toEqual([]);
    expect(await trash([before.stored_name, after.stored_name])).toEqual([]);
  });

  it('destroys the clear copy too that is kept while somebody’s request waits (C48)', async () => {
    const before = await posted();
    // As a blur somebody asked for leaves it: the blurred file is served, the clear one kept.
    const asked = (await storePostPhoto(bars, me, { db, dir })).photoId;
    const blurred = (await rowOf(asked)).stored_name;
    await db.begin(async (tx) => {
      await tx`delete from app.post_photo where photo_id = ${asked}`;
      await tx`update app.post_photo set stored_name = ${blurred}, clear_name = ${before.stored_name} where photo_id = ${before.photo_id}`;
    });
    await blur(before.photo_id);
    const after = await rowOf(before.photo_id);
    expect(after.clear_name).toBeNull();
    expect((await files()).filter((f) => f.startsWith(before.stored_name) || f.startsWith(blurred))).toEqual([]);
    expect(await trash([before.stored_name, blurred])).toEqual([]);
  });

  it('leaves no file when the photo is deleted meanwhile', async () => {
    const { photo_id, post_id, stored_name } = await posted();
    const before = await files();
    const real = vi.mocked(blurRegions).getMockImplementation()!;
    vi.mocked(blurRegions).mockImplementationOnce(async (...args) => {
      const result = await real(...args);
      await deletePost({ accountId: me, postId: post_id! }, { db });
      return result;
    });
    expect(await blur(photo_id)).toBeNull();
    // The clear one still lies there for the worker; of the blurred one there is nothing.
    expect(await files()).toEqual(before);
    expect(await trash([stored_name])).toEqual([stored_name]);
    await db`delete from app.photo_trash where stored_name = ${stored_name}`;
  });

  it('keeps both of two blurs made at one moment', async () => {
    const { photo_id } = await posted();
    const before = await files();
    expect(await Promise.all([blur(photo_id), blur(photo_id, [{ x: 0.5, y: 0, w: 0.5, h: 1 }])])).toEqual([expect.anything(), expect.anything()]);
    const { stored_name } = await rowOf(photo_id);
    const [left, right] = await contrast(stored_name);
    expect([left < 40, right < 40]).toEqual([true, true]);
    expect(await files()).toHaveLength(before.length); // two for the clear picture then, two for the blurred one now
  });

  it('is for a photo of one’s own: in no post yet, shown or hidden, but not once a moderator has removed the post', async () => {
    const { photoId } = await storePostPhoto(bars, me, { db, dir });
    expect(await blur(photoId, HALF, await member())).toBeNull();
    expect(await blur(photoId)).not.toBeNull();
    expect(await blur(newIdentityId())).toBeNull();
    const { photo_id, post_id } = await posted();
    await db`update app.post set state = 'hidden' where post_id = ${post_id}`;
    expect(await blur(photo_id)).not.toBeNull();
    await db`update app.post set state = 'removed', removed_at = now(), removed_rule = 'e2e' where post_id = ${post_id}`;
    expect(await blur(photo_id)).toBeNull();
    // A photo with a row and no file (a seeded one) is no error either.
    expect(await blur((await seedPost({ accountId: me, photos: [{}] }, db)).photos[0].photoId)).toBeNull();
  });
});
