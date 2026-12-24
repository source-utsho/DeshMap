// Integration tests of Pages to follow (card C6) against the live `pub` (read only). Places are
// picked from the data so the tests survive a rebuild; only invariants are asserted.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { SUGGEST_GROUP } from '../now/suggest-pick';
import { feedClock } from './sections';
import { suggestFor } from './suggest';

const today = feedClock().today;

let busyUpazila: { id: string; district: string };
let union: { id: string; parent: string };

beforeAll(async () => {
  [busyUpazila] = await sql`
    select p.place_id as id, p.parent_id as district from pub.place p
     where p.place_id = (select upazila_id from pub.work_place where upazila_id like 'U-%' group by 1 order by count(*) desc limit 1)`;
  [union] = await sql`
    select p.place_id as id, p.parent_id as parent from pub.place p
     where p.tier = 'union' and p.status = 'current' and p.parent_id = ${busyUpazila.id}
     order by p.place_id limit 1`;
});

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

const desc = (xs: number[]) => xs.every((x, i) => i === 0 || xs[i - 1]! >= x);

describe('suggestFor', () => {
  it('a busy upazila: itself and its district, then offices, firms and works, each ordered by its number', async () => {
    const a = await suggestFor(busyUpazila.id);
    expect(a).not.toBeNull();
    expect(a!.placeId).toBe(busyUpazila.id);
    expect(a!.area).toBe('upazila');
    expect(a!.places.map((p) => p.id)).toEqual([busyUpazila.id, busyUpazila.district]);
    expect(a!.places.every((p) => p.kind === 'place' && p.nWorks > 0)).toBe(true);

    for (const list of [a!.offices, a!.firms, a!.works]) {
      expect(list.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThanOrEqual(SUGGEST_GROUP);
    }
    expect(desc(a!.offices.map((o) => o.nWorks))).toBe(true);
    expect(desc(a!.firms.map((f) => f.nContracts))).toBe(true);
    expect(desc(a!.works.map((w) => Number(w.valueTaka)))).toBe(true);
  });

  it('the numbers are the record: works an office buys in the upazila, contracts a firm holds there', async () => {
    const a = (await suggestFor(busyUpazila.id))!;
    const top = a.offices[0]!;
    const [{ n }] = await sql<{ n: number }[]>`
      select count(*)::int as n from pub.work w
       where w.office_id = ${top.id}::bigint
         and exists (select 1 from pub.work_place wp where wp.work_id = w.work_id and wp.upazila_id = ${busyUpazila.id})`;
    expect(top.nWorks).toBe(n);
    const firm = a.firms[0]!;
    const [{ n: c }] = await sql<{ n: number }[]>`
      select count(*)::int as n from pub.work w
       where w.firm_id = ${firm.id}::bigint
         and exists (select 1 from pub.work_place wp where wp.work_id = w.work_id and wp.upazila_id = ${busyUpazila.id})`;
    expect(firm.nContracts).toBe(c);
  });

  it('works offered are under way and not past their end date, linked by their record id', async () => {
    const a = (await suggestFor(busyUpazila.id))!;
    const rows = await sql<{ stage: string; overdue: boolean | null; planned_completion: string | null }[]>`
      select stage, overdue, planned_completion::text from pub.work where anchor_record_id = any(${a.works.map((w) => w.id)}::text[])`;
    expect(rows).toHaveLength(a.works.length);
    for (const r of rows) {
      expect(r.stage).toBe('under_way');
      expect(r.overdue).not.toBe(true);
      expect(r.planned_completion! >= today).toBe(true);
    }
  });

  it('a union is answered for its upazila (the numbers are the upazila’s)', async () => {
    const a = await suggestFor(union.id);
    expect(a!.placeId).toBe(union.parent);
    expect(a!.area).toBe('upazila');
  });

  it('a union whose upazila was made part of a city corporation is answered for the city corporation', async () => {
    const [moved] = await sql<{ id: string; successor: string; tier: string }[]>`
      select p.place_id as id, u.successor_id as successor, s.tier from pub.place p
        join pub.place u on u.place_id = p.parent_id join pub.place s on s.place_id = u.successor_id
       where p.tier = 'union' and p.status = 'current' and u.status <> 'current'
       order by p.place_id limit 1`;
    if (!moved) return;
    const a = (await suggestFor(moved.id))!;
    expect(a.placeId).toBe(moved.successor);
    expect(a.area).toBe(moved.tier === 'city_corporation' ? 'city' : 'upazila');
  });

  it('a district: itself only as a place; the country: no place, the biggest buyers and firms anywhere', async () => {
    const d = (await suggestFor(busyUpazila.district))!;
    expect(d.area).toBe('district');
    expect(d.places.map((p) => p.id)).toEqual([busyUpazila.district]);
    const bd = (await suggestFor('BD'))!;
    expect(bd.area).toBe('country');
    expect(bd.places).toEqual([]);
    expect(bd.offices.length).toBe(SUGGEST_GROUP);
    expect(desc(bd.offices.map((o) => o.nWorks))).toBe(true);
  });

  it('an unknown place has no answer', async () => {
    expect(await suggestFor('U-0')).toBeNull();
  });
});
