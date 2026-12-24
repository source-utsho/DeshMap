// Writes only to the test database (deshmap_test), migrated by src/test/int-setup.ts.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { createIdentity, identityCookieValue, readIdentityCookie } from '../identity';
import { sessionKey } from '../identity/token';
import { pruneRateLimits, rateLimit, windowStart } from './rate-limit';

const db = testSql();
const bucket = `test:${process.pid}:${Date.now()}`;

beforeAll(async () => {
  await db`delete from app.rate_limit where bucket like 'test:%'`;
});

afterAll(async () => {
  await db`delete from app.rate_limit where bucket like 'test:%'`;
  await db.end({ timeout: 5 });
});

describe('rateLimit', () => {
  it('allows up to the limit in a window, then says when to come back', async () => {
    const now = new Date('2026-12-09T10:00:30Z');
    const rule = { bucket, key: '103.4.5.6', limit: 3, windowSec: 60 };
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await rateLimit(rule, db, now));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0, 0]);
    expect(results[3].retryAfterSec).toBe(30);
    expect(results[0].resetAt.toISOString()).toBe('2026-12-09T10:01:00.000Z');
  });

  it('starts again in the next window, and keeps keys and buckets apart', async () => {
    const rule = { bucket, key: '103.4.5.6', limit: 3, windowSec: 60 };
    expect((await rateLimit(rule, db, new Date('2026-12-09T10:01:05Z'))).allowed).toBe(true);
    expect((await rateLimit({ ...rule, key: '103.4.5.7' }, db, new Date('2026-12-09T10:00:31Z'))).hits).toBe(1);
    expect((await rateLimit({ ...rule, bucket: `${bucket}:b` }, db, new Date('2026-12-09T10:00:31Z'))).hits).toBe(1);
  });

  it('counts right under concurrent hits', async () => {
    const now = new Date('2026-12-09T11:00:00Z');
    const rule = { bucket, key: 'burst', limit: 10, windowSec: 60 };
    const results = await Promise.all(Array.from({ length: 15 }, () => rateLimit(rule, db, now)));
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
    expect(Math.max(...results.map((r) => r.hits))).toBe(15);
  });

  // Review round 2 (9 Dec 2026): a hit may weigh more than one (the bulk file, gone with card ND1, was
  // counted in megabytes sent); the rule stays for whatever is costly next.
  it('counts a hit by its cost when it has one', async () => {
    const now = new Date('2026-12-09T12:00:00Z');
    const rule = { bucket, key: 'bytes', limit: 1635, windowSec: 86_400 };
    expect((await rateLimit({ ...rule, cost: 545 }, db, now)).hits).toBe(545);
    expect((await rateLimit({ ...rule, cost: 545 }, db, now)).allowed).toBe(true);
    expect((await rateLimit({ ...rule, cost: 545 }, db, now)).allowed).toBe(true);
    const fourth = await rateLimit({ ...rule, cost: 545 }, db, now);
    expect(fourth).toMatchObject({ allowed: false, hits: 2180 });
  });

  it('never stores the key itself', async () => {
    const rows = await db`select key_hash from app.rate_limit where bucket = ${bucket}`;
    for (const r of rows) expect(r.key_hash).not.toContain('103.4');
  });

  it('aligns windows to the clock and prunes ended ones', async () => {
    expect(windowStart(new Date('2026-12-09T10:00:59Z'), 60).toISOString()).toBe('2026-12-09T10:00:00.000Z');
    const removed = await pruneRateLimits(db, new Date('2026-12-10T00:00:00Z'));
    expect(removed).toBeGreaterThan(0);
  });
});

describe('identity', () => {
  it('creates an identity and reads back only a cookie signed for it', async () => {
    const key = sessionKey('ab'.repeat(32));
    const identity = await createIdentity(db);
    expect(identity.identityId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const cookie = identityCookieValue(identity.identityId, key);
    expect(readIdentityCookie(cookie, key)).toBe(identity.identityId);
    expect(readIdentityCookie(cookie, sessionKey('cd'.repeat(32)))).toBeNull();
    expect(readIdentityCookie(`${identity.identityId}.forged`, key)).toBeNull();
    const [row] = await db`select blocked_at from app.identity where identity_id = ${identity.identityId}`;
    expect(row.blocked_at).toBeNull();
    await db`delete from app.identity where identity_id = ${identity.identityId}`;
  });
});
