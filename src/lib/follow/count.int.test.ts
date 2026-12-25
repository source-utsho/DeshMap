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

const PLACE = 'U-9000000044';

async function follow(kind: FollowKind, target: string, account: string | null, auto = false): Promise<void> {
  const identity = await createIdentity(db);
  identities.push(identity.identityId);
  await db`insert into app.follow (identity_id, kind, target_id, account_id, auto) values (${identity.identityId}, ${kind}, ${target}, ${account}, ${auto})`;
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

  it('leaves out the follows "Keep my area where I am" makes: the number must not move as a member moves (C16 A2)', async () => {
    await follow('place', PLACE, `${run}-e`);
    expect(await followerCount(db, 'place', PLACE)).toBe(1);
    // An automatic follow of the member's "here now" upazila is not a person who chose to follow it.
    await follow('place', PLACE, `${run}-f`, true);
    expect(await followerCount(db, 'place', PLACE)).toBe(1);
    // A follow by hand still raises it.
    await follow('place', PLACE, `${run}-g`);
    expect(await followerCount(db, 'place', PLACE)).toBe(2);
  });
});
