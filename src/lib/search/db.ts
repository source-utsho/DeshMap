// A small connection pool of its own for search. Search is the one place where a visitor's text
// decides the shape of a query, so its queries run with a statement timeout: a plan that goes
// wrong costs at most STATEMENT_TIMEOUT_MS and an error (the other result groups still come back),
// never a stuck connection in the pool every page shares (src/lib/db).

import 'server-only';
import postgres from 'postgres';

export const STATEMENT_TIMEOUT_MS = 2_000;

declare global {
  var __deshmapSearchSql: ReturnType<typeof postgres> | undefined;
}

function create(): ReturnType<typeof postgres> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set (see .env.example)');
  return postgres(url, {
    max: Number(process.env.DESHMAP_SEARCH_POOL ?? 6),
    idle_timeout: 30,
    connect_timeout: 10,
    onnotice: () => {},
    connection: { application_name: 'deshmap-search', statement_timeout: STATEMENT_TIMEOUT_MS },
  });
}

export const searchSql = globalThis.__deshmapSearchSql ?? create();

if (process.env.NODE_ENV !== 'production') globalThis.__deshmapSearchSql = searchSql;
