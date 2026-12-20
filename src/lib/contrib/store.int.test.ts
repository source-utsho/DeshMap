// Contributions end to end in the database: writes go only to deshmap_test (src/test/db.ts);
// where a pin falls is read from the live `pub`.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { createIdentity } from '../identity';
import type { Sql } from '../db';
import { purgeMedia, storeUpload } from './media';
import { placeAtPoint, pointVersusPlace } from './places';
import { readPhotoFile } from './storage';
import {
  citizenPlacesForRecords,
  ContribError,
  countPending,
  countUnattached,
  createContribution,
  listDecided,
  listForRecords,
  listLog,
  listOwn,
  listQueue,
  mediaForServing,
  moderate,
  removePhoto,
  setBlocked,
  withdrawOwn,
} from './store';
import { makeJpeg } from './testing/images';

const db = testSql() as unknown as Sql;
const RECORD = 'T-9000000001';
const OTHER_RECORD = 'T-9000000002';
const fakeLocate = async () => ({ unionId: 'X-1', upazilaId: 'U-1', districtId: 'D-1' });
let dir: string;
const identities: string[] = [];

async function newAuthor(): Promise<string> {
  const id = (await createIdentity(db)).identityId;
  identities.push(id);
  return id;
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'deshmap-store-'));
});

afterAll(async () => {
  await db`delete from app.contribution where identity_id = any(${identities})`;
  await db`delete from app.media where identity_id = any(${identities})`;
  await db`delete from app.moderation_log where identity_id = any(${identities}) or actor like 'test-%'`;
  await db`delete from app.identity where identity_id = any(${identities})`;
  await rm(dir, { recursive: true, force: true });
  await db.end({ timeout: 5 });
});

describe('a contribution’s life', () => {
  it('is pending and seen only by its author until a moderator approves it; then everyone sees it', async () => {
    const author = await newAuthor();
    const stranger = await newAuthor();
    const id = await createContribution({ identityId: author, accountId: null, recordId: RECORD, item: { kind: 'report', category: 'stopped', text: 'কাজ তিন মাস ধরে বন্ধ' } }, db);
    expect(await countPending({ identityId: author, accountId: null }, db)).toBe(1);

    const mine = await listForRecords([RECORD], { identityId: author, accountId: null }, db);
    expect(mine.ownPending.map((c) => c.id)).toEqual([id]);
    expect(mine.approved.map((c) => c.id)).not.toContain(id);
    const theirs = await listForRecords([RECORD], { identityId: stranger, accountId: null }, db);
    expect(theirs.ownPending).toEqual([]);
    expect(theirs.approved.map((c) => c.id)).not.toContain(id);

    expect((await listQueue({ limit: 500 }, db)).map((q) => q.id)).toContain(id);
    await moderate({ contributionId: id, action: 'approve', reason: null, actor: 'test-mod' }, fakeLocate, db);
    const after = await listForRecords([RECORD, OTHER_RECORD], { identityId: stranger, accountId: null }, db);
    const shown = after.approved.find((c) => c.id === id);
    expect(shown?.report).toEqual({ category: 'stopped', text: 'কাজ তিন মাস ধরে বন্ধ' });
    expect((await listQueue({ limit: 500 }, db)).map((q) => q.id)).not.toContain(id);

    // A decision is final: approving twice, or rejecting an approved item, is refused.
    await expect(moderate({ contributionId: id, action: 'approve', reason: null, actor: 'test-mod' }, fakeLocate, db)).rejects.toThrow(ContribError);
    await expect(moderate({ contributionId: id, action: 'reject', reason: 'x', actor: 'test-mod' }, fakeLocate, db)).rejects.toThrow(ContribError);

    // Taken down later, it disappears again; the author sees why.
    await moderate({ contributionId: id, action: 'remove', reason: 'personal_info', actor: 'test-mod' }, fakeLocate, db);
    expect((await listForRecords([RECORD], { identityId: stranger, accountId: null }, db)).approved.map((c) => c.id)).not.toContain(id);
    const own = await listOwn({ identityId: author, accountId: null }, {}, db);
    expect(own.find((c) => c.id === id)).toMatchObject({ status: 'removed', reason: 'personal_info' });

    const log = (await listLog({ limit: 50 }, db)).filter((l) => l.contributionId === id);
    expect(log.map((l) => l.action)).toEqual(['remove', 'approve']);
    expect(log[0]).toMatchObject({ actor: 'test-mod', reason: 'personal_info', identityId: author, recordId: RECORD });
  });

  it('rejects with a reason the author can read, and lets the author withdraw what is still waiting', async () => {
    const author = await newAuthor();
    const a = await createContribution({ identityId: author, accountId: null, recordId: RECORD, item: { kind: 'report', category: 'other', text: 'one' } }, db);
    const b = await createContribution({ identityId: author, accountId: null, recordId: RECORD, item: { kind: 'report', category: 'other', text: 'two' } }, db);
    await moderate({ contributionId: a, action: 'reject', reason: 'not_this_work', actor: 'test-mod' }, fakeLocate, db);
    expect(await withdrawOwn(a, { identityId: author, accountId: null }, db)).toBe(false);
    expect(await withdrawOwn(b, { identityId: await newAuthor(), accountId: null }, db)).toBe(false);
    expect(await withdrawOwn(b, { identityId: author, accountId: null }, db)).toBe(true);
    const own = await listOwn({ identityId: author, accountId: null }, {}, db);
    expect(own.map((c) => [c.id, c.status, c.reason])).toEqual([[a, 'rejected', 'not_this_work']]);
    expect((await listDecided({ status: 'decided', limit: 100 }, db)).map((c) => c.id)).toContain(a);
  });

  it('turns an approved pin into a P1 citizen place, and takes it away when removed', async () => {
    const author = await newAuthor();
    const id = await createContribution({ identityId: author, accountId: null, recordId: OTHER_RECORD, item: { kind: 'pin', lng: 90.5933, lat: 24.1047, zoom: 17 } }, db);
    expect(await citizenPlacesForRecords([OTHER_RECORD], db)).toEqual([]);
    await moderate({ contributionId: id, action: 'approve', reason: null, actor: 'test-mod' }, fakeLocate, db);
    const [place] = await citizenPlacesForRecords([OTHER_RECORD], db);
    expect(place).toMatchObject({ contributionId: id, recordId: OTHER_RECORD, precision: 1, source: 'citizen', lng: 90.5933, lat: 24.1047, unionId: 'X-1', upazilaId: 'U-1', districtId: 'D-1' });
    await moderate({ contributionId: id, action: 'remove', reason: 'wrong_place', actor: 'test-mod' }, fakeLocate, db);
    expect(await citizenPlacesForRecords([OTHER_RECORD], db)).toEqual([]);
  });
});

describe('photos', () => {
  it('stores only stripped WebP files, attaches them to one set, and serves them by the rules', async () => {
    const author = await newAuthor();
    const jpeg = await makeJpeg(1200, 900, { dateTimeOriginal: '2026:11:12 09:41:07', lat: 24.1047, lng: 90.5933 });
    const one = await storeUpload(jpeg, author, db, dir);
    const two = await storeUpload(await makeJpeg(900, 1200), author, db, dir);
    expect(one).toMatchObject({ width: 1200, height: 900, capturedAt: '2026-11-12T03:41:07.000Z', hadGps: true });
    expect(two.hadGps).toBe(false);
    expect(await countUnattached(author, db)).toBe(2);

    const served = await mediaForServing(one.mediaId, db);
    expect(served).toMatchObject({ identityId: author, contributionStatus: null, removed: false });
    const file = await readPhotoFile(served!.storedName, 'full', dir);
    expect(file?.subarray(8, 12).toString('latin1')).toBe('WEBP');

    // Someone else cannot put this device's uploads into their set.
    const thief = await newAuthor();
    await expect(createContribution({ identityId: thief, accountId: null, recordId: RECORD, item: { kind: 'photos', photos: [{ mediaId: one.mediaId, tag: 'before' }] } }, db)).rejects.toThrow('photos_not_found');

    const id = await createContribution(
      { identityId: author, accountId: null, recordId: RECORD, item: { kind: 'photos', photos: [{ mediaId: two.mediaId, tag: 'during' }, { mediaId: one.mediaId, tag: 'after' }] } },
      db,
    );
    expect(await countUnattached(author, db)).toBe(0);
    const [queued] = (await listQueue({ limit: 500 }, db)).filter((q) => q.id === id);
    expect(queued.photos.map((p) => [p.mediaId, p.position, p.tag])).toEqual([
      [two.mediaId, 1, 'during'],
      [one.mediaId, 2, 'after'],
    ]);
    // The photo's own place is for moderators.
    expect(queued.photoGps[one.mediaId]?.lat).toBeCloseTo(24.1047, 5);
    // A photo can be in one set only.
    await expect(createContribution({ identityId: author, accountId: null, recordId: RECORD, item: { kind: 'photos', photos: [{ mediaId: one.mediaId, tag: 'before' }] } }, db)).rejects.toThrow('photos_not_found');

    await moderate({ contributionId: id, action: 'approve', reason: null, actor: 'test-mod' }, fakeLocate, db);
    expect((await mediaForServing(one.mediaId, db))?.contributionStatus).toBe('approved');
    // Decided: the photo's own place is not kept (review round 1, 9 Dec 2026).
    const [gps] = await db<{ lat: number | null; lng: number | null }[]>`select gps_lat as lat, gps_lng as lng from app.media where media_id = ${one.mediaId}`;
    expect(gps).toEqual({ lat: null, lng: null });
    await removePhoto({ mediaId: one.mediaId, reason: 'shows_people', actor: 'test-mod' }, db);
    const shown = (await listForRecords([RECORD], { identityId: null, accountId: null }, db)).approved.find((c) => c.id === id);
    expect(shown?.photos.map((p) => p.mediaId)).toEqual([two.mediaId]);
    expect((await mediaForServing(one.mediaId, db))?.removed).toBe(true);
  });

  it('keeps what the sender said the photos show for moderators only', async () => {
    const author = await newAuthor();
    const up = await storeUpload(await makeJpeg(600, 600), author, db, dir);
    const plain = await storeUpload(await makeJpeg(600, 600), author, db, dir);
    const tapped = await createContribution({ identityId: author, accountId: null, recordId: RECORD, item: { kind: 'photos', photos: [{ mediaId: up.mediaId, tag: 'during' }], shows: 'bridge_culvert' } }, db);
    const untapped = await createContribution({ identityId: author, accountId: null, recordId: RECORD, item: { kind: 'photos', photos: [{ mediaId: plain.mediaId, tag: 'during' }] } }, db);
    const queue = await listQueue({ limit: 500 }, db);
    expect(queue.find((q) => q.id === tapped)?.photoShows).toBe('bridge_culvert');
    expect(queue.find((q) => q.id === untapped)?.photoShows).toBeNull();
    // Not on what the author (or, once approved, anyone) is given.
    const own = (await listOwn({ identityId: author, accountId: null }, {}, db)).find((c) => c.id === tapped);
    expect(own).toBeDefined();
    expect(own).not.toHaveProperty('photoShows');
    // The database holds only the five taps, and only on photo sets.
    await expect(db`update app.contribution set photo_shows = 'bridge' where contribution_id = ${tapped}`).rejects.toThrow();
    const report = await createContribution({ identityId: author, accountId: null, recordId: RECORD, item: { kind: 'report', category: 'other', text: 'x' } }, db);
    await expect(db`update app.contribution set photo_shows = 'road' where contribution_id = ${report}`).rejects.toThrow();
  });

  it('purges uploads never sent after a day', async () => {
    const author = await newAuthor();
    const up = await storeUpload(await makeJpeg(600, 600), author, db, dir);
    const stored = (await mediaForServing(up.mediaId, db))!.storedName;
    await purgeMedia(new Date(), db, dir);
    expect(await mediaForServing(up.mediaId, db)).not.toBeNull();
    await purgeMedia(new Date(Date.now() + 2 * 86_400_000), db, dir);
    expect(await mediaForServing(up.mediaId, db)).toBeNull();
    expect(await readPhotoFile(stored, 'full', dir)).toBeNull();
  });
});

describe('blocking', () => {
  it('blocks the identity, rejects what it has waiting, logs it; unblocking lifts it', async () => {
    const author = await newAuthor();
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push(await createContribution({ identityId: author, accountId: null, recordId: RECORD, item: { kind: 'report', category: 'other', text: `spam ${i}` } }, db));
    expect(await setBlocked({ identityId: author, block: true, reason: 'spam', actor: 'test-mod' }, db)).toBe(3);
    const [row] = await db<{ blocked_at: Date | null; block_reason: string | null }[]>`select blocked_at, block_reason from app.identity where identity_id = ${author}`;
    expect(row.block_reason).toBe('spam');
    expect(await countPending({ identityId: author, accountId: null }, db)).toBe(0);
    const log = (await listLog({ limit: 100 }, db)).filter((l) => l.identityId === author);
    expect(log.filter((l) => l.action === 'reject')).toHaveLength(3);
    expect(log.find((l) => l.action === 'block')?.detail).toMatchObject({ rejected: 3 });
    await setBlocked({ identityId: author, block: false, reason: null, actor: 'test-mod' }, db);
    const [after] = await db<{ blocked_at: Date | null }[]>`select blocked_at from app.identity where identity_id = ${author}`;
    expect(after.blocked_at).toBeNull();
    await expect(setBlocked({ identityId: 'x'.repeat(22), block: true, reason: 'x', actor: 'test-mod' }, db)).rejects.toThrow('not_found');
  });
});

describe('where a pin falls (live pub)', () => {
  it('finds the union, upazila and district of a point in Kapasia, and how far a point is from a place', async () => {
    const place = await placeAtPoint(90.5933, 24.1047);
    expect(place.upazilaId).toBe('U-166');
    expect(place.districtId).toMatch(/^D-/);
    expect(place.unionId).not.toBeNull();
    expect(await pointVersusPlace(90.5933, 24.1047, 'U-166')).toEqual({ inside: true, metres: 0 });
    const far = await pointVersusPlace(90.4125, 23.8103, 'U-166');
    expect(far?.inside).toBe(false);
    expect(far!.metres).toBeGreaterThan(20_000);
  });
});
