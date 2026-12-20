// Answers to open reports in the database (writes go only to deshmap_test, src/test/db.ts): an answer
// is taken only for a listed report, once per device while pending or approved, counts nowhere until
// approved, and an approved one puts the report's photos on the named work.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { createIdentity } from '../identity';
import type { Sql } from '../db';
import { storeUpload } from './media';
import { answerableReport, answersOfReport, createContribution, listForRecords, moderate, ownAnswer, reportsAnsweredFor } from './store';
import { makeJpeg } from './testing/images';

const db = testSql() as unknown as Sql;
// Made-up ids of the right shape: app does not refer to pub by key, so they need not exist here.
const PLACE = 'UN-999902';
const WORK_A = 'T-9000000101';
const WORK_B = 'T-9000000102';
const fakeLocate = async () => ({ unionId: 'X-1', upazilaId: 'U-1', districtId: 'D-1' });
let dir: string;
const identities: string[] = [];

async function newAuthor(): Promise<string> {
  const id = (await createIdentity(db)).identityId;
  identities.push(id);
  return id;
}

async function approve(id: string, action: 'approve' | 'reject' = 'approve') {
  await moderate({ contributionId: id, action, reason: action === 'reject' ? 'not this work' : null, actor: 'test-mod' }, fakeLocate, db);
}

async function approvedReport(): Promise<string> {
  const author = await newAuthor();
  const up = await storeUpload(await makeJpeg(600, 600), author, db, dir);
  const id = await createContribution(
    {
      identityId: author,
      accountId: null,
      recordId: null,
      item: { kind: 'open', photos: [{ mediaId: up.mediaId, tag: 'during' }], shows: 'road', placeId: PLACE, roadCode: null, position: null },
    },
    db,
  );
  await approve(id);
  return id;
}

function answer(author: string, openReportId: string, recordId: string) {
  return createContribution({ identityId: author, accountId: null, recordId, item: { kind: 'answer', openReportId } }, db);
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'deshmap-answer-'));
  await db`delete from app.contribution where place_id = ${PLACE}`;
});

afterAll(async () => {
  await db`delete from app.contribution where identity_id = any(${identities}) and kind = 'answer'`;
  await db`delete from app.contribution where identity_id = any(${identities})`;
  await db`delete from app.media where identity_id = any(${identities})`;
  await db`delete from app.moderation_log where identity_id = any(${identities}) or actor like 'test-%'`;
  await db`delete from app.identity where identity_id = any(${identities})`;
  await rm(dir, { recursive: true, force: true });
  await db.end({ timeout: 5 });
});

describe('an answer to an open report', () => {
  it('is taken only for an approved report with a photo up', async () => {
    const author = await newAuthor();
    const up = await storeUpload(await makeJpeg(600, 600), author, db, dir);
    const pending = await createContribution(
      { identityId: author, accountId: null, recordId: null, item: { kind: 'open', photos: [{ mediaId: up.mediaId, tag: 'during' }], shows: 'drain', placeId: PLACE, roadCode: null, position: null } },
      db,
    );
    expect(await answerableReport(pending, db)).toBe(false);
    await approve(pending);
    expect(await answerableReport(pending, db)).toBe(true);
    expect(await answerableReport('999999999', db)).toBe(false);
  });

  it('is counted nowhere until approved, once per device, and puts the report on the named work', async () => {
    const report = await approvedReport();
    const first = await newAuthor();
    const id = await answer(first, report, WORK_A);

    expect(await ownAnswer(report, { identityId: first, accountId: null }, db)).toMatchObject({ id, status: 'pending', recordId: WORK_A });
    expect(await ownAnswer(report, { identityId: await newAuthor(), accountId: null }, db)).toBeNull();
    expect(await answersOfReport(report, db)).toEqual([]);
    expect(await reportsAnsweredFor([WORK_A], {}, db)).toEqual([]);

    // The second answer of the same device is refused by the database too, not only by the route.
    await expect(answer(first, report, WORK_B)).rejects.toMatchObject({ code: '23505' });

    await approve(id);
    expect(await ownAnswer(report, { identityId: first, accountId: null }, db)).toMatchObject({ status: 'approved' });
    expect((await answersOfReport(report, db)).map((a) => a.recordId)).toEqual([WORK_A]);
    const onWork = await reportsAnsweredFor([WORK_A], {}, db);
    expect(onWork.map((r) => r.id)).toEqual([report]);
    expect(onWork[0].photos).toHaveLength(1);
    expect(await reportsAnsweredFor([WORK_B], {}, db)).toEqual([]);

    // Answers are not the work's own contributions: they stay out of its list.
    const listed = await listForRecords([WORK_A], { identityId: first, accountId: null }, db);
    expect([...listed.approved, ...listed.ownPending].some((c) => c.kind === 'answer')).toBe(false);
  });

  it('keeps differing approved answers side by side, and a rejected one frees the device to answer again', async () => {
    const report = await approvedReport();
    const [a, b, c] = [await newAuthor(), await newAuthor(), await newAuthor()];
    await approve(await answer(a, report, WORK_A));
    await approve(await answer(b, report, WORK_B));
    const rejected = await answer(c, report, WORK_B);
    await approve(rejected, 'reject');
    expect((await answersOfReport(report, db)).map((x) => x.recordId)).toEqual([WORK_A, WORK_B]);
    expect(await ownAnswer(report, { identityId: c, accountId: null }, db)).toBeNull();
    await expect(answer(c, report, WORK_A)).resolves.toMatch(/^\d+$/);
  });

  it('goes with its report when the report is deleted', async () => {
    const report = await approvedReport();
    const author = await newAuthor();
    const id = await answer(author, report, WORK_A);
    await db`delete from app.contribution where contribution_id = ${report}`;
    const [row] = await db<{ n: number }[]>`select count(*)::int as n from app.contribution where contribution_id = ${id}`;
    expect(row.n).toBe(0);
  });
});
