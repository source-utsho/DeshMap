// Writes only to the test database (deshmap_test), migrated by src/test/int-setup.ts.

import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { createIdentity } from '../identity';
import { recordSend, removeSubscription, saveSubscription, subscriptionsOf, MAX_FAILURES } from '../push/subscriptions';
import { makeTestSubscription } from '../push/testing';
import { applyFollowOps, clearDeviceFollows, linkIdentityFollows, listFollows } from './store';
import { MAX_FOLLOWS, type FollowOp } from './types';

const db = testSql();
const ids: string[] = [];
const accounts: string[] = [];
const at = '2026-12-09T04:00:00.000Z';
const add = (kind: FollowOp['kind'], id: string): FollowOp => ({ op: 'add', kind, id, at });
const remove = (kind: FollowOp['kind'], id: string): FollowOp => ({ op: 'remove', kind, id, at });

async function newIdentity(): Promise<string> {
  const identity = await createIdentity(db);
  ids.push(identity.identityId);
  return identity.identityId;
}

beforeAll(async () => {
  await db`select 1 from app.follow limit 0`;
});

afterAll(async () => {
  await db`delete from app.follow where account_id = any(${accounts}::text[])`;
  await db`delete from app.account where account_id = any(${accounts}::text[])`;
  await db`delete from app.identity where identity_id = any(${ids}::text[])`;
  await db.end({ timeout: 5 });
});

describe('server-side follows of a device', () => {
  it('applies changes in order; repeating one does no harm', async () => {
    const owner = { identityId: await newIdentity(), accountId: null };
    let r = await applyFollowOps(db, owner, [add('place', 'U-166'), add('work', 'T-9'), add('place', 'U-166'), remove('firm', '1')]);
    expect(r.items.map((i) => `${i.kind}:${i.id}`).sort()).toEqual(['place:U-166', 'work:T-9']);
    r = await applyFollowOps(db, owner, [remove('work', 'T-9'), remove('work', 'T-9')]);
    expect(r.items.map((i) => i.id)).toEqual(['U-166']);
    expect(await listFollows(db, owner)).toEqual(r.items);
  });

  it('refuses adds past the cap, and counts them', async () => {
    const owner = { identityId: await newIdentity(), accountId: null };
    const ops = Array.from({ length: MAX_FOLLOWS + 3 }, (_, i) => add('firm', String(i + 1)));
    const r = await applyFollowOps(db, owner, ops);
    expect(r.items).toHaveLength(MAX_FOLLOWS);
    expect(r.refused).toBe(3);
  });

  it('keeps two devices apart, and two tabs at once cannot pass the cap', async () => {
    const a = { identityId: await newIdentity(), accountId: null };
    const b = { identityId: await newIdentity(), accountId: null };
    await applyFollowOps(db, a, [add('place', 'U-1')]);
    expect(await listFollows(db, b)).toEqual([]);
    const fill = Array.from({ length: MAX_FOLLOWS - 1 }, (_, i) => add('firm', String(i + 1)));
    await applyFollowOps(db, b, fill);
    const [x, y] = await Promise.all([applyFollowOps(db, b, [add('place', 'U-2')]), applyFollowOps(db, b, [add('place', 'U-3')])]);
    expect(x.refused + y.refused).toBe(1);
    expect(await listFollows(db, b)).toHaveLength(MAX_FOLLOWS);
  });

  it('stores an office follow (network step 1, migration 160) and removes it', async () => {
    const owner = { identityId: await newIdentity(), accountId: null };
    let r = await applyFollowOps(db, owner, [add('office', '900000000000001'), add('firm', '900000000000001')]);
    expect(r.items.map((i) => `${i.kind}:${i.id}`).sort()).toEqual(['firm:900000000000001', 'office:900000000000001']);
    const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from app.follow where identity_id = ${owner.identityId} and kind = 'office'`;
    expect(n).toBe(1);
    r = await applyFollowOps(db, owner, [remove('office', '900000000000001')]);
    expect(r.items.map((i) => `${i.kind}:${i.id}`)).toEqual(['firm:900000000000001']);
    // The kinds the check allows are exactly the four: anything else is still refused.
    await expect(db`insert into app.follow (identity_id, kind, target_id) values (${owner.identityId}, 'person', '1')`).rejects.toThrow(/follow_kind_check/);
  });

  it('forgets the device’s list when asked (alerts turned off)', async () => {
    const owner = { identityId: await newIdentity(), accountId: null };
    await applyFollowOps(db, owner, [add('place', 'U-1'), add('work', 'T-1')]);
    expect(await clearDeviceFollows(db, owner.identityId)).toBe(2);
    expect(await listFollows(db, owner)).toEqual([]);
  });
});

describe('an account (for the accounts feature)', () => {
  it('at sign-in a device’s list joins the account’s; every device then shares one list', async () => {
    // A real account row: the follow code writes nothing for an account that is gone (deleteAccount).
    const account = randomBytes(16).toString('base64url').slice(0, 22);
    accounts.push(account);
    await db`insert into app.account (account_id, display_name, webauthn_user_id) values (${account}, 'e2e follow test', ${randomBytes(16).toString('base64url')})`;
    const phone = await newIdentity();
    const laptop = await newIdentity();
    await applyFollowOps(db, { identityId: phone, accountId: null }, [add('place', 'U-1'), add('work', 'T-5')]);
    await applyFollowOps(db, { identityId: laptop, accountId: null }, [add('place', 'U-1'), add('firm', '42')]);
    await linkIdentityFollows(db, phone, account);
    await linkIdentityFollows(db, laptop, account);
    await linkIdentityFollows(db, laptop, account); // idempotent
    const onPhone = { identityId: phone, accountId: account };
    const onLaptop = { identityId: laptop, accountId: account };
    expect((await listFollows(db, onPhone)).map((i) => `${i.kind}:${i.id}`).sort()).toEqual(['firm:42', 'place:U-1', 'work:T-5']);
    // Removed on the laptop, gone on the phone too; added on the phone once, whatever the laptop had.
    await applyFollowOps(db, onLaptop, [remove('work', 'T-5'), add('place', 'U-1')]);
    expect((await listFollows(db, onPhone)).map((i) => i.id).sort()).toEqual(['42', 'U-1']);
    const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from app.follow where account_id = ${account}`;
    expect(n).toBe(2);
  });
});

describe('push subscriptions', () => {
  it('saves, moves to the identity that last subscribed, records sends, and forgets', async () => {
    const one = await newIdentity();
    const two = await newIdentity();
    const browser = makeTestSubscription(`https://fcm.googleapis.com/fcm/send/int-${Date.now()}`);
    await saveSubscription(db, one, browser.subscription, 'bn');
    await saveSubscription(db, two, browser.subscription, 'en');
    expect(await subscriptionsOf(db, one)).toEqual([]);
    const [sub] = await subscriptionsOf(db, two);
    expect(sub).toMatchObject({ endpoint: browser.subscription.endpoint, lang: 'en', failures: 0 });

    expect(await recordSend(db, sub.subscriptionId, { ok: false })).toBe('kept');
    expect((await subscriptionsOf(db, two))[0].failures).toBe(1);
    expect(await recordSend(db, sub.subscriptionId, { ok: true })).toBe('kept');
    expect((await subscriptionsOf(db, two))[0].failures).toBe(0);
    for (let i = 1; i < MAX_FAILURES; i++) await recordSend(db, sub.subscriptionId, { ok: false });
    expect(await recordSend(db, sub.subscriptionId, { ok: false })).toBe('deleted');
    expect(await subscriptionsOf(db, two)).toEqual([]);

    await saveSubscription(db, two, browser.subscription, 'en');
    expect(await removeSubscription(db, one, browser.subscription.endpoint)).toBe(false);
    expect(await removeSubscription(db, two, browser.subscription.endpoint)).toBe(true);
  });

  it('keeps at most three per identity, the newest', async () => {
    const one = await newIdentity();
    for (let i = 0; i < 5; i++) await saveSubscription(db, one, makeTestSubscription(`https://fcm.googleapis.com/fcm/send/cap-${Date.now()}-${i}`).subscription, 'bn');
    const subs = await subscriptionsOf(db, one);
    expect(subs).toHaveLength(3);
    expect(subs[0].endpoint).toMatch(/-4$/);
  });
});
