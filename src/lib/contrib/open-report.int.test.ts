// Open reports end to end in the database (writes go only to deshmap_test, src/test/db.ts): pending
// and seen by its author and moderators only, listed on its place and road once approved, the
// attached position kept for moderators only and deleted at the decision.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { createIdentity } from '../identity';
import type { Sql } from '../db';
import { storeUpload } from './media';
import { createContribution, getOpenReport, listOpenReports, listOwn, listQueue, moderate, openReportsOnRoads, removePhoto, withdrawOwn } from './store';
import { makeJpeg } from './testing/images';

const db = testSql() as unknown as Sql;
// Made-up ids of the right shape: app does not refer to pub by key, so they need not exist here.
const PLACE = 'UN-999901';
const ROAD = '999000001';
const fakeLocate = async () => ({ unionId: 'X-1', upazilaId: 'U-1', districtId: 'D-1' });
const nobody = { identityId: null, accountId: null, isAdmin: false };
const moderator = { identityId: null, accountId: null, isAdmin: true };
let dir: string;
const identities: string[] = [];

async function newAuthor(): Promise<string> {
  const id = (await createIdentity(db)).identityId;
  identities.push(id);
  return id;
}

async function sendOpen(author: string, options: { position?: boolean; road?: string | null } = {}): Promise<{ id: string; mediaId: string }> {
  const up = await storeUpload(await makeJpeg(600, 600), author, db, dir);
  const id = await createContribution(
    {
      identityId: author,
      accountId: null,
      recordId: null,
      item: {
        kind: 'open',
        photos: [{ mediaId: up.mediaId, tag: 'during' }],
        shows: 'drain',
        placeId: PLACE,
        roadCode: options.road === undefined ? ROAD : options.road,
        position: options.position ? { lng: 89.06887, lat: 26.37082, accuracy: 12.5 } : null,
      },
    },
    db,
  );
  return { id, mediaId: up.mediaId };
}

async function position(id: string) {
  const [row] = await db<{ lng: number | null; lat: number | null; accuracy_m: number | null }[]>`select lng, lat, accuracy_m from app.contribution where contribution_id = ${id}`;
  return row;
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'deshmap-open-'));
  await db`delete from app.contribution where place_id = ${PLACE}`;
});

afterAll(async () => {
  await db`delete from app.contribution where identity_id = any(${identities})`;
  await db`delete from app.media where identity_id = any(${identities})`;
  await db`delete from app.moderation_log where identity_id = any(${identities}) or actor like 'test-%'`;
  await db`delete from app.identity where identity_id = any(${identities})`;
  await rm(dir, { recursive: true, force: true });
  await db.end({ timeout: 5 });
});

describe('an open report', () => {
  it('is pending and seen only by its author and moderators; once approved everyone sees it on its place and road', async () => {
    const author = await newAuthor();
    const { id } = await sendOpen(author, { position: true });

    expect(await getOpenReport(id, nobody, db)).toBeNull();
    const own = await getOpenReport(id, { identityId: author, accountId: null, isAdmin: false }, db);
    expect(own?.isAuthor).toBe(true);
    expect(own?.report).toMatchObject({ kind: 'open', recordId: null, status: 'pending', open: { shows: 'drain', placeId: PLACE, roadCode: ROAD } });
    // The attached position is not on what the author (or anyone but moderators) is given.
    expect(JSON.stringify(own?.report)).not.toContain('26.37');
    expect((await listOwn({ identityId: author, accountId: null }, {}, db)).some((c) => c.id === id)).toBe(true);
    expect((await getOpenReport(id, moderator, db))?.isAuthor).toBe(false);
    expect((await listOpenReports(PLACE, {}, db)).items).toEqual([]);
    expect((await openReportsOnRoads([ROAD], 3, db)).get(ROAD)).toBeUndefined();

    const [queued] = (await listQueue({ limit: 500 }, db)).filter((q) => q.id === id);
    expect(queued.openPosition).toEqual({ lng: 89.06887, lat: 26.37082, accuracy: 12.5 });
    expect(queued.photoShows).toBe('drain');

    await moderate({ contributionId: id, action: 'approve', reason: null, actor: 'test-mod' }, fakeLocate, db);
    // Decided: the exact position is gone.
    expect(await position(id)).toEqual({ lng: null, lat: null, accuracy_m: null });
    expect((await getOpenReport(id, nobody, db))?.report.status).toBe('approved');
    const listed = await listOpenReports(PLACE, {}, db);
    expect(listed.total).toBe(1);
    expect(listed.items[0]).toMatchObject({ id, shows: 'drain', placeId: PLACE, roadCode: ROAD });
    const onRoad = (await openReportsOnRoads([ROAD, '999000002'], 3, db)).get(ROAD);
    expect(onRoad?.reportsTotal).toBe(1);
    expect(onRoad?.reports[0]).toMatchObject({ id, shows: 'drain' });
    expect(onRoad?.reports[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('is not listed once all its photos are taken down, nor once it is removed; a rejected one stays hidden', async () => {
    const author = await newAuthor();
    const kept = await sendOpen(author, { road: null });
    await moderate({ contributionId: kept.id, action: 'approve', reason: null, actor: 'test-mod' }, fakeLocate, db);
    expect((await listOpenReports(PLACE, {}, db)).items.map((i) => i.id)).toContain(kept.id);
    await removePhoto({ mediaId: kept.mediaId, reason: 'shows_people', actor: 'test-mod' }, db);
    expect((await listOpenReports(PLACE, {}, db)).items.map((i) => i.id)).not.toContain(kept.id);

    const removed = await sendOpen(author);
    await moderate({ contributionId: removed.id, action: 'approve', reason: null, actor: 'test-mod' }, fakeLocate, db);
    await moderate({ contributionId: removed.id, action: 'remove', reason: 'shows_people', actor: 'test-mod' }, fakeLocate, db);
    expect(await getOpenReport(removed.id, nobody, db)).toBeNull();
    expect((await listOpenReports(PLACE, {}, db)).items.map((i) => i.id)).not.toContain(removed.id);

    const rejected = await sendOpen(author, { position: true });
    await moderate({ contributionId: rejected.id, action: 'reject', reason: 'spam', actor: 'test-mod' }, fakeLocate, db);
    expect(await position(rejected.id)).toEqual({ lng: null, lat: null, accuracy_m: null });
    expect(await getOpenReport(rejected.id, nobody, db)).toBeNull();
    expect((await getOpenReport(rejected.id, { identityId: author, accountId: null, isAdmin: false }, db))?.report.reason).toBe('spam');
  });

  it('loses its attached position when the author takes it back', async () => {
    const author = await newAuthor();
    const { id } = await sendOpen(author, { position: true });
    expect((await position(id)).lat).not.toBeNull();
    expect(await withdrawOwn(id, { identityId: author, accountId: null }, db)).toBe(true);
    expect(await position(id)).toEqual({ lng: null, lat: null, accuracy_m: null });
  });

  it('is held to its shape by the database', async () => {
    const author = await newAuthor();
    const { id } = await sendOpen(author);
    // An open report is about a place, never a work; and the other kinds stay about a work.
    await expect(db`update app.contribution set record_id = 'T-9000000001' where contribution_id = ${id}`).rejects.toThrow();
    await expect(db`update app.contribution set place_id = null where contribution_id = ${id}`).rejects.toThrow();
    await expect(db`update app.contribution set place_id = 'UZ-1' where contribution_id = ${id}`).rejects.toThrow();
    await expect(db`update app.contribution set lng = 89.1, lat = null where contribution_id = ${id}`).rejects.toThrow();
    await expect(db`update app.contribution set lng = 10, lat = 10 where contribution_id = ${id}`).rejects.toThrow();
    const report = await createContribution({ identityId: author, accountId: null, recordId: 'T-9000000001', item: { kind: 'report', category: 'other', text: 'x' } }, db);
    await expect(db`update app.contribution set place_id = ${PLACE} where contribution_id = ${report}`).rejects.toThrow();
    await expect(db`update app.contribution set record_id = null where contribution_id = ${report}`).rejects.toThrow();
  });
});
