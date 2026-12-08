// One shared Postgres pool for the web app, the worker and the scripts.
// DATABASE_URL comes from the service's settings file (never from the repository).

import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL is not set (see .env.example)');
}

declare global {
  var __deshmapSql: ReturnType<typeof postgres> | undefined;
}

export const sql =
  globalThis.__deshmapSql ??
  postgres(url, {
    max: Number(process.env.DESHMAP_DB_POOL ?? 10),
    idle_timeout: 30,
    connect_timeout: 10,
    onnotice: () => {},
  });

if (process.env.NODE_ENV !== 'production') globalThis.__deshmapSql = sql;

export type Sql = typeof sql;
