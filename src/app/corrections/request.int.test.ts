// Writes only to the test database (deshmap_test), migrated by src/test/int-setup.ts.

import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { createIdentity } from '../../lib/identity';
import { ownRequests, parseRequest, storeRequest } from './request';

const db = testSql();
const made: string[] = [];

afterAll(async () => {
  if (made.length) {
    await db`delete from app.correction_request where identity_id = any(${made})`;
    await db`delete from app.identity where identity_id = any(${made})`;
  }
  await db.end({ timeout: 5 });
});

describe('correction requests', () => {
  it('are stored for their device and shown back only to it', async () => {
    const a = await createIdentity(db);
    const b = await createIdentity(db);
    made.push(a.identityId, b.identityId);
    const parsed = parseRequest({ record: 'C-520801', indicator: 'single_bidder', topic: 'indicator', role: 'official', message: 'এই টেন্ডারে আসলে তিনটি দর জমা পড়েছিল।', lang: 'bn' });
    if (!parsed.ok) throw new Error(parsed.error);
    const id = await storeRequest(db, a.identityId, parsed.request);
    expect(id).toMatch(/^\d+$/);
    const mine = await ownRequests(db, a.identityId);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ id, recordId: 'C-520801', topic: 'indicator', status: 'new' });
    expect(await ownRequests(db, b.identityId)).toEqual([]);
    const [row] = await db`select indicator, role, lang, reviewed_at from app.correction_request where request_id = ${id}`;
    expect(row).toMatchObject({ indicator: 'single_bidder', role: 'official', lang: 'bn', reviewed_at: null });
  });

  it('are refused by the database when they break its rules', async () => {
    const a = await createIdentity(db);
    made.push(a.identityId);
    await expect(db`insert into app.correction_request (identity_id, topic, role, message, lang) values (${a.identityId}, 'place', 'resident', 'short', 'bn')`).rejects.toThrow();
    await expect(db`insert into app.correction_request (identity_id, topic, role, message, lang, record_id) values (${a.identityId}, 'place', 'resident', 'long enough text', 'bn', 'pub.work 1')`).rejects.toThrow();
    await expect(db`insert into app.correction_request (identity_id, topic, role, message, lang) values ('nobody-at-all-xxxxxxxx', 'place', 'resident', 'long enough text', 'bn')`).rejects.toThrow();
  });
});
