// Writes only to the test database (deshmap_test), migrated by src/test/int-setup.ts. The database
// is shared with other sessions: every row here has an invented target id and account ids of its
// own, and only those rows are removed.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { createIdentity } from '../identity';
import { followerCount } from './count';
import type { FollowKind } from './types';

const db = testSql();
const run = `c4-${Date.now().toString(36)}`;
const identities: string[] = [];
// Ids no real page has (a firm or office id is at most 16 digits; these are invented).
const FIRM = '900000000000044';
const OFFICE = '900000000000045';

async function follow(kind: FollowKind, target: string, account: string | null): Promise<void> {
  const identity = await createIdentity(db);
  identities.push(identity.identityId);
  await db`insert into app.follow (identity_id, kind, target_id, account_id) values (${identity.identityId}, ${kind}, ${target}, ${account})`;
}

beforeAll(async () => {
  await db`select 1 from app.follow limit 0`;
});

afterAll(async () => {
  await db`delete from app.identity where identity_id = any(${identities}::text[])`;
  await db.end({ timeout: 5 });
});

describe('followerCount', () => {
  it('counts only rows with an account', async () => {
    expect(await followerCount(db, 'firm', FIRM)).toBe(0);
    // Two devices with alerts on and no account: not people who signed in.
    await follow('firm', FIRM, null);
    await follow('firm', FIRM, null);
    expect(await followerCount(db, 'firm', FIRM)).toBe(0);
    // Three signed-in accounts (an account follows a target once: follow_account_target).
    await follow('firm', FIRM, `${run}-a`);
    await follow('firm', FIRM, `${run}-b`);
    await follow('firm', FIRM, `${run}-c`);
    expect(await followerCount(db, 'firm', FIRM)).toBe(3);
  });

  it('keeps kinds and targets apart', async () => {
    await follow('office', OFFICE, `${run}-a`);
    await follow('office', FIRM, `${run}-d`);
    expect(await followerCount(db, 'office', OFFICE)).toBe(1);
    expect(await followerCount(db, 'office', FIRM)).toBe(1);
    expect(await followerCount(db, 'firm', FIRM)).toBe(3);
    expect(await followerCount(db, 'place', FIRM)).toBe(0);
  });
});
