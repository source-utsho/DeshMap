// The place hint's read (card PH) against the database: pub.place_hint once a nightly has built and
// swapped it, else pub_next.place_hint when a build left it there; skipped when neither exists.
// The missing-table path runs on the test database, which has no pub schema.

import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { sql, type Sql } from '../db';
import { placeHints } from '../loc/hint';
import { getPlaceHintRows, hintTable } from './place-hints';

const test = testSql() as unknown as Sql;
afterAll(async () => {
  await (test as unknown as { end: () => Promise<void> }).end();
});

async function liveTable(): Promise<string | null> {
  for (const t of ['pub.place_hint', 'pub_next.place_hint']) {
    const [r] = await sql<{ ok: boolean }[]>`select to_regclass(${t}) is not null as ok`;
    if (r.ok) return t;
  }
  return null;
}

describe('place hints, read', () => {
  it('only the two known tables can be named', () => {
    expect(hintTable('pub_next.place_hint')).toBe('pub_next.place_hint');
    expect(hintTable('app.loc_answer')).toBe('pub.place_hint');
    expect(hintTable(undefined)).toBe('pub.place_hint');
  });

  it('a database without the table gives no hint, not an error', async () => {
    expect(await getPlaceHintRows('T-1', test, 'pub.place_hint')).toEqual([]);
  });

  it('holds only shown columns; points only where the licence allows; pins link to a work', async (ctx) => {
    const t = await liveTable();
    if (!t) return ctx.skip();
    const [schema, name] = t.split('.');
    const cols = await sql<{ column_name: string }[]>`select column_name from information_schema.columns where table_schema = ${schema} and table_name = ${name}`;
    expect(cols.map((c) => c.column_name).filter((c) => /truth|s_name|payload|description|input_hash/.test(c))).toEqual([]);
    const [bad] = await sql<{ lged: number; pin: number; rank: number }[]>`
      select count(*) filter (where source not in ('osm', 'nsdi', 'lged_edu') and geom is not null)::int as pin,
             count(*) filter (where source = 'lged_edu' and geom is not null
                              and not coalesce((select enabled from app.loc_gate where method = 'gazetteer_lged_coords'), false))::int as lged,
             count(*) filter (where rank > 3)::int as rank
        from ${sql(t)}`;
    expect(bad).toEqual({ lged: 0, pin: 0, rank: 0 });
    // the count the words say agrees with the rows (step 51 counts after the join to gz)
    const [off] = await sql<{ n: number }[]>`
      select count(*)::int as n from (select work_id, part, max(n_places) as said, count(*) as rows from ${sql(t)} group by 1, 2) p
       where p.rows <> least(p.said, 3)`;
    expect(off.n).toBe(0);
    for (const source of ['osm', 'nsdi', 'lged_edu', 'deshmap_pin']) {
      const [w] = await sql<{ work_id: string }[]>`select work_id from ${sql(t)} where source = ${source} and n_places <= 3 limit 1`;
      if (!w) continue;
      const rows = await getPlaceHintRows(w.work_id, sql, t);
      expect(rows.length).toBeGreaterThan(0);
      const place = placeHints(rows, 'en').flatMap((h) => h.places).find((p) => p.source === source)!;
      if (source === 'osm' || source === 'nsdi') {
        const [lon, lat] = place.point!;
        expect(lon).toBeGreaterThan(87.5);
        expect(lon).toBeLessThan(93);
        expect(lat).toBeGreaterThan(20.5);
        expect(lat).toBeLessThan(27);
      } else {
        expect(place.point).toBeNull();
      }
      if (source === 'deshmap_pin') expect(place.otherWork).toMatch(/^[A-Z]{1,3}-/);
    }
  });
});
