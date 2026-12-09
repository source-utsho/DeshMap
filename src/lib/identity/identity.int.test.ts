// Device identities that never did anything are pruned (review round 1, 9 Dec 2026: a cookieless
// script could add one row per request and nothing ever deleted them). Writes go to deshmap_test.

import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { createIdentity, pruneIdentities } from './index';

const db = testSql() as unknown as Sql;
const made: string[] = [];

afterAll(async () => {
  await db`delete from app.follow where identity_id = any(${made})`;
  await db`delete from app.identity where identity_id = any(${made})`;
  await db.end({ timeout: 5 });
});

describe('pruneIdentities', () => {
  it('deletes identities unseen for 30 days that never did anything, and keeps the rest', async () => {
    const idle = (await createIdentity(db)).identityId;
    const recent = (await createIdentity(db)).identityId;
    const following = (await createIdentity(db)).identityId;
    made.push(idle, recent, following);
    await db`update app.identity set last_seen_at = now() - interval '31 days' where identity_id = any(${[idle, following]})`;
    await db`insert into app.follow (identity_id, kind, target_id) values (${following}, 'place', 'U-166')`;
    await pruneIdentities(db);
    const left = (await db<{ identity_id: string }[]>`select identity_id from app.identity where identity_id = any(${made})`).map((r) => r.identity_id);
    expect(left.sort()).toEqual([recent, following].sort());
  });
});
