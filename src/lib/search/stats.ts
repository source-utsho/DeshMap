// Word frequencies of the search columns, from Postgres's own statistics (pg_stats): ANALYZE keeps
// the 1,000 most common words of a tsvector column with the share of rows that contain each
// (`most_common_elems`, `most_common_elem_freqs`; the last three numbers are the lowest and highest
// frequency and the share of NULLs). Read once per build of `pub` (memo.ts), about 1 ms.
// tsquery.ts plans each works query with them.

import 'server-only';
import { memo } from '../data/memo';
import { searchSql } from './db';
import { lexemeStats, type LexemeStats } from './tsquery';

interface Row {
  rows: number | null;
  elems: string[] | null;
  freqs: number[] | null;
}

async function load(table: 'work' | 'firm' | 'office'): Promise<LexemeStats> {
  const [row] = await searchSql<Row[]>`
    select c.reltuples::float8 as rows, s.most_common_elems::text::text[] as elems, s.most_common_elem_freqs::float8[] as freqs
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'pub'
      left join pg_stats s on s.schemaname = 'pub' and s.tablename = c.relname and s.attname = 'search'
     where c.relname = ${table}`;
  if (!row?.elems || !row.freqs || !row.rows || row.rows <= 0) {
    // No statistics (a table not yet analysed): every word counts as rare, so GIN leads; never wrong, at worst slower.
    return { rows: Math.max(0, row?.rows ?? 0), floor: 0, freq: () => undefined, completions: () => [] };
  }
  return lexemeStats(row.rows, row.elems, row.freqs);
}

export function searchStats(table: 'work' | 'firm' | 'office'): Promise<LexemeStats> {
  return memo(`search-stats:${table}`, () => load(table));
}
