import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Sql } from '../db';

// The pool is never reached here: the key is hashed before the query is sent.
vi.mock('../db', () => ({ sql: undefined }));
const { giveBackHit, hitsNow, rateLimit, rateLimitInMemory } = await import('./rate-limit');

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('rateLimit key hashing', () => {
  it('fails closed in production without DESHMAP_SESSION_KEY: no hash with a public key, no query', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('DESHMAP_SESSION_KEY', '');
    const db = vi.fn();
    await expect(rateLimit({ bucket: 't', key: 'k', limit: 1, windowSec: 60 }, db as unknown as Sql)).rejects.toThrow(/DESHMAP_SESSION_KEY/);
    expect(db).not.toHaveBeenCalled();
  });

  it('hashes with the key it is given, never storing the key itself', async () => {
    vi.stubEnv('DESHMAP_SESSION_KEY', 'test-key');
    const db = vi.fn(async () => [{ hits: 1 }]);
    await rateLimit({ bucket: 't', key: '203.0.113.9', limit: 5, windowSec: 60 }, db as unknown as Sql);
    const values = (db.mock.calls[0] as unknown[]).slice(1);
    expect(values).not.toContain('203.0.113.9');
    expect(values[1]).toMatch(/^[A-Za-z0-9_-]{32}$/);
  });
});

// Browser tests run on a read-only database (docs/ARCHITECTURE.md): the counts stay in the process.
describe('rateLimit in memory (e2e)', () => {
  const rule = { bucket: 'mem-test', key: '203.0.113.7', limit: 3, windowSec: 60 };
  const at = new Date('2026-12-25T10:00:10Z');

  it('needs both switches, never one', () => {
    expect(rateLimitInMemory({ DESHMAP_E2E: '1', DESHMAP_RATE_LIMIT: 'memory' })).toBe(true);
    expect(rateLimitInMemory({ DESHMAP_E2E: '1' })).toBe(false);
    expect(rateLimitInMemory({ DESHMAP_RATE_LIMIT: 'memory' })).toBe(false);
    expect(rateLimitInMemory({ DESHMAP_E2E: '0', DESHMAP_RATE_LIMIT: 'memory' })).toBe(false);
    expect(rateLimitInMemory({})).toBe(false);
  });

  it('counts the same windows and refuses at the limit, with no query at all', async () => {
    vi.stubEnv('DESHMAP_E2E', '1');
    vi.stubEnv('DESHMAP_RATE_LIMIT', 'memory');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = vi.fn() as unknown as Sql;
    const hits = [];
    for (let i = 0; i < 4; i++) hits.push(await rateLimit(rule, db, at));
    expect(hits.map((h) => h.allowed)).toEqual([true, true, true, false]);
    expect(hits[3]).toMatchObject({ hits: 4, remaining: 0, retryAfterSec: 50 });
    await giveBackHit(rule, db, at);
    expect(await hitsNow(rule, db, at)).toBe(3);
    // the next window starts again from nothing
    expect((await rateLimit(rule, db, new Date('2026-12-25T10:01:00Z'))).hits).toBe(1);
    expect(db).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('rate limit: in memory (e2e)');
    warn.mockRestore();
  });

  it('without both switches takes the table path', async () => {
    vi.stubEnv('DESHMAP_SESSION_KEY', 'test-key');
    vi.stubEnv('DESHMAP_RATE_LIMIT', 'memory');
    const db = vi.fn(async () => [{ hits: 1 }]);
    await rateLimit(rule, db as unknown as Sql, at);
    expect(db).toHaveBeenCalledTimes(1);
    expect((db.mock.calls[0] as unknown as [TemplateStringsArray])[0].join('?')).toMatch(/insert into app\.rate_limit/);
  });
});
