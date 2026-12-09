// Database helpers for integration tests. Never prints a connection string.

import postgres from 'postgres';

/** DATABASE_URL with the database name swapped for the test database (deshmap_test, same server). */
export function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set: load the settings first (set -a; . ~/services/deshmap/deshmap.env; set +a)');
  const parsed = new URL(url);
  parsed.pathname = `/${process.env.DESHMAP_TEST_DB ?? 'deshmap_test'}`;
  return parsed.toString();
}

/** A client on the test database, for tests that write. Close it in afterAll. */
export function testSql() {
  return postgres(testDatabaseUrl(), { max: 2, onnotice: () => {} });
}
