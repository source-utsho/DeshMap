// Reads the live pub (DATABASE_URL); writes nothing. Fixtures are looked up, not hard-coded: pub is
// rebuilt every night.

import { afterAll, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { dhakaToday, firmsNow, MAX_TRACKED, openTendersOf, placesNow, recentContractsOf, worksNow } from './watch';

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

async function timed<T>(run: () => Promise<T>): Promise<{ value: T; ms: number }> {
  await run(); // warm
  const started = performance.now();
  const value = await run();
  return { value, ms: performance.now() - started };
}

describe('what a followed place shows now', () => {
  it('a place no longer current stands for its successor', async () => {
    const [old] = await sql<{ place_id: string; successor_id: string }[]>`
      select place_id, successor_id from pub.place where status <> 'current' and successor_id is not null limit 1`;
    const places = await placesNow(sql, [old.place_id, 'U-166', 'U-nowhere']);
    expect(places.get(old.place_id)).toMatchObject({ followedId: old.place_id, placeId: old.successor_id });
    expect(places.get('U-166')).toMatchObject({ placeId: 'U-166', tier: 'upazila', slug: 'gazipur-kapasia' });
    expect(places.has('U-nowhere')).toBe(false);
  });

  it('open tenders of the busiest upazila, district, a division and the country: each work once, all open, fast', async () => {
    const [busiest] = await sql<{ upazila_id: string; n: number }[]>`
      select upazila_id, count(distinct work_id)::int as n from pub.work_place
       where stage = 'tender_open' and upazila_id like 'U-%' group by 1 order by 2 desc limit 1`;
    const now = new Date();
    for (const place of [
      { placeId: busiest.upazila_id, tier: 'upazila' as const },
      { placeId: 'D-10', tier: 'district' as const },
      { placeId: 'DIV-3', tier: 'division' as const },
      { placeId: 'BD', tier: 'national' as const },
    ]) {
      const { value: open, ms } = await timed(() => openTendersOf(sql, place, now));
      expect(open.length, place.placeId).toBeGreaterThan(0);
      expect(open.length).toBeLessThanOrEqual(MAX_TRACKED);
      expect(new Set(open.map((o) => o.workId)).size, `${place.placeId}: one row per work`).toBe(open.length);
      for (const o of open) expect(o.itemId).toMatch(/^[TPCLG]-/);
      const published = open.map((o) => o.publishedAt ?? '');
      expect([...published].sort().reverse(), 'newest first').toEqual(published);
      expect(ms, `${place.placeId} took ${ms.toFixed(1)} ms`).toBeLessThan(150);
      console.log(`openTendersOf ${place.placeId}: ${open.length} in ${ms.toFixed(1)} ms`);
    }
    const ids = (await openTendersOf(sql, { placeId: busiest.upazila_id, tier: 'upazila' }, now)).map((o) => o.workId);
    const rows = await sql<{ stage: string; closes_at: Date | null }[]>`select stage, closes_at from pub.work where work_id = any(${ids}::bigint[])`;
    for (const r of rows) {
      expect(r.stage).toBe('tender_open');
      if (r.closes_at) expect(r.closes_at.getTime()).toBeGreaterThan(now.getTime());
    }
  });
});

describe('what a followed firm and work show now', () => {
  it('a busy firm’s contracts of the last months, newest first, fast', async () => {
    const [firm] = await sql<{ firm_id: string }[]>`
      select firm_id::text as firm_id from pub.record where kind = 'contract' and signed_at > current_date - 180 and firm_id is not null
       group by 1 order by count(*) desc limit 1`;
    const { value: contracts, ms } = await timed(() => recentContractsOf(sql, firm.firm_id));
    expect(contracts.length).toBeGreaterThan(0);
    for (const c of contracts) expect(c.itemId).toMatch(/^C-\d+$/);
    const days = contracts.map((c) => c.signedAt ?? '');
    expect([...days].sort().reverse()).toEqual(days);
    expect(ms).toBeLessThan(100);
    console.log(`recentContractsOf ${firm.firm_id}: ${contracts.length} in ${ms.toFixed(1)} ms`);
    const firms = await firmsNow(sql, [firm.firm_id, '999999999999']);
    expect(firms.get(firm.firm_id)?.nContracts).toBeGreaterThan(0);
    expect(firms.size).toBe(1);
  });

  it('a work followed by its tender’s id is found at its current address, with its feed stage', async () => {
    const [w] = await sql<{ tender: string; anchor: string; stage: string }[]>`
      select t.record_id as tender, w.anchor_record_id as anchor, w.stage
        from pub.work w join pub.record t on t.work_id = w.work_id and t.kind = 'tender'
       where w.stage = 'under_way' and w.anchor_record_id like 'C-%' limit 1`;
    const works = await worksNow(sql, [w.tender, 'T-1'], dhakaToday());
    const now = works.get(w.tender)!;
    expect(now.recordId).toBe(w.anchor);
    expect(['under_way', 'overdue', 'completion_unpublished']).toContain(now.stage);
  });
});
