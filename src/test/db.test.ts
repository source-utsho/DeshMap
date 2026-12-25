import { afterEach, expect, it, vi } from 'vitest';
import { testDatabaseUrl } from './db';

afterEach(() => vi.unstubAllEnvs());

// Tests write and delete: whatever the settings say, they open the test database and no other.
it('the tests’ database takes the place of the one in the settings, wherever that is named', () => {
  vi.stubEnv('DESHMAP_TEST_DB', 'made_up_test');
  for (const end of ['/live', '/live?database=live', '/live?db=live&sslmode=disable', '?database=live']) {
    vi.stubEnv('DATABASE_URL', `postgres://somebody@127.0.0.1:5432${end}`);
    const url = new URL(testDatabaseUrl());
    expect(url.pathname, end).toBe('/made_up_test');
    expect(url.search, end).toBe(end.includes('sslmode') ? '?sslmode=disable' : '');
  }
});
