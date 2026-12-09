// Writes only to the test database (deshmap_test), migrated by src/test/int-setup.ts.

import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { createIdentity } from '../../lib/identity';
import { ownRequests, parseRequest, storeRequest } from './request';
import { correctionQueue, countNewCorrections, reviewCorrection } from './review';

const db = testSql();
const made: string[] = [];
const ACTOR = 'e2e-int-corrections';

afterAll(async () => {
  if (made.length) {
    await db`delete from app.correction_request where identity_id = any(${made})`;
    await db`delete from app.identity where identity_id = any(${made})`;
  }
  await db`delete from app.moderation_log where actor = ${ACTOR}`;
  await db.end({ timeout: 5 });
});

describe('reviewing correction requests', () => {
  it('lists new requests oldest first, records one decision with its log entry, and refuses a second', async () => {
    const a = await createIdentity(db);
    made.push(a.identityId);
    const ids: string[] = [];
    for (const message of ['প্রথম অনুরোধ: রাস্তাটি পাশের ইউনিয়নে।', 'দ্বিতীয় অনুরোধ: টাকার অঙ্ক ভুল।']) {
      const parsed = parseRequest({ record: 'C-520801', topic: 'place', role: 'resident', message, lang: 'bn' });
      if (!parsed.ok) throw new Error(parsed.error);
      ids.push(await storeRequest(db, a.identityId, parsed.request));
    }
    const before = await countNewCorrections(db);
    expect(before).toBeGreaterThanOrEqual(2);
    const queue = (await correctionQueue(db, { limit: 1000 })).filter((r) => r.identityId === a.identityId);
    expect(queue.map((r) => r.id)).toEqual(ids);
    expect(queue[0]).toMatchObject({ recordId: 'C-520801', topic: 'place', role: 'resident', lang: 'bn', indicator: null });

    expect(await reviewCorrection(db, { requestId: ids[0], status: 'accepted', note: 'checked the map', actor: ACTOR })).toBe('ok');
    expect(await reviewCorrection(db, { requestId: ids[0], status: 'rejected', note: null, actor: ACTOR })).toBe('conflict');
    expect(await reviewCorrection(db, { requestId: '999999999999', status: 'done', note: null, actor: ACTOR })).toBe('not_found');

    expect(await countNewCorrections(db)).toBe(before - 1);
    expect((await ownRequests(db, a.identityId)).find((r) => r.id === ids[0])?.status).toBe('accepted');
    const [log] = await db<{ action: string; reason: string | null; detail: Record<string, unknown>; identity_id: string }[]>`
      select action, reason, detail, identity_id from app.moderation_log where actor = ${ACTOR}`;
    expect(log).toMatchObject({ action: 'correction', reason: 'checked the map', identity_id: a.identityId, detail: { request_id: Number(ids[0]), status: 'accepted', record_id: 'C-520801' } });
  });
});
