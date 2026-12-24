// For tests only: which columns of the `app` schema hold a value in clear (B21, B32). Every column
// of every table is searched: as text (whatever its type, cast), as bytes in a bytea column, and as
// coordinates written out in a PostGIS column. Used by src/lib/auth/position.int.test.ts against
// deshmap_test and by e2e/net2-position-request.spec.ts against the live schema (read-only there).

import type { Sql } from '../../db';

export async function columnsHolding(db: Sql, needle: string | Buffer): Promise<string[]> {
  const columns = await db<{ table_name: string; column_name: string; data_type: string; udt_name: string }[]>`
    select c.table_name, c.column_name, c.data_type, c.udt_name
      from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'app' and t.table_type = 'BASE TABLE'
     order by c.table_name, c.ordinal_position`;
  const bytes = Buffer.isBuffer(needle);
  const hits: string[] = [];
  for (const c of columns) {
    const table = db(c.table_name);
    const column = db(c.column_name);
    let found: { n: number }[];
    if (c.data_type === 'bytea') {
      found = await db<{ n: number }[]>`select count(*)::int as n from app.${table} where position(${Buffer.from(needle)}::bytea in ${column}) > 0`;
    } else if (bytes) {
      continue;
    } else if (c.udt_name === 'geometry' || c.udt_name === 'geography') {
      found = await db<{ n: number }[]>`select count(*)::int as n from app.${table} where st_astext(${column}::geometry) ilike ${`%${needle}%`}`;
    } else {
      found = await db<{ n: number }[]>`select count(*)::int as n from app.${table} where ${column}::text ilike ${`%${needle}%`}`;
    }
    if (found[0].n > 0) hits.push(`${c.table_name}.${c.column_name}`);
  }
  return hits;
}
