import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Sql } from '../db';

// The pool is never reached here: the key is hashed before the query is sent.
vi.mock('../db', () => ({ sql: undefined }));
const { rateLimit } = await import('./rate-limit');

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
