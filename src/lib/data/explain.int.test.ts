// Measures every query the data layer sends for the busiest cases, with EXPLAIN ANALYZE on the
// live `pub`, and prints a table (docs/ARCHITECTURE.md "Data layer" quotes it). Each query is run
// three times and the best execution time kept, so the table shows warm-cache cost, which is what
// a visitor meets on a running server. The test fails if any query takes over 100 ms (the target
// is under 30 ms; the bound leaves room for a busy machine).
//
//   set -a; . ~/services/deshmap/deshmap.env; set +a; pnpm test:int src/lib/data/explain.int.test.ts

import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';

interface Captured {
  query: string;
  params: unknown[];
}

const captured: Captured[] = [];
const url = process.env.DATABASE_URL!;
const client = postgres(url, {
  max: 4,
  onnotice: () => {},
  debug: (_connection, query, params) => {
    captured.push({ query, params });
  },
});
// src/lib/db reuses this client (it looks for one on globalThis first), so every query is seen.
(globalThis as { __deshmapSql?: unknown }).__deshmapSql = client;

const explainer = postgres(url, { max: 1, onnotice: () => {} });

afterAll(async () => {
  await client.end({ timeout: 5 });
  await explainer.end({ timeout: 5 });
});

async function explainAll(label: string, run: () => Promise<unknown>): Promise<{ label: string; worst: number; queries: number; wall: number }> {
  // The whole call, as a page sees it (round trips included): best of three after the first.
  await run();
  let wall = Infinity;
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    await run();
    wall = Math.min(wall, performance.now() - t0);
  }
  captured.length = 0;
  await run();
  const queries = captured.filter((c) => /^\s*(select|with)/i.test(c.query) && !/build_info/.test(c.query));
  let worst = 0;
  for (const q of queries) {
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const [row] = await explainer.unsafe(`explain (analyze, format json) ${q.query}`, q.params as never[]);
      const plan = (row as Record<string, { 'Execution Time': number }[]>)['QUERY PLAN'][0];
      best = Math.min(best, plan['Execution Time']);
    }
    worst = Math.max(worst, best);
  }
  return { label, worst, queries: queries.length, wall };
}

describe('query cost on busy cases (EXPLAIN ANALYZE, warm)', () => {
  it('stays well under 100 ms per query', async () => {
    const data = await import('./index');
    const pick = async (q: string) => ((await explainer.unsafe(q)) as unknown as { id: string }[])[0].id;
    const district = await pick(`select district_id as id from pub.work_place where district_id is not null group by 1 order by count(*) desc limit 1`);
    const upazila = await pick(`select upazila_id as id from pub.work_place where upazila_id like 'U-%' group by 1 order by count(*) desc limit 1`);
    const cc = await pick(`select upazila_id as id from pub.work_place where upazila_id like 'CC-%' group by 1 order by count(*) desc limit 1`);
    const union = await pick(`select union_id as id from pub.work_place where union_id like 'UN-%' group by 1 order by count(*) desc limit 1`);
    const firm = await pick(`select firm_id::text as id from pub.firm order by n_contracts desc limit 1`);
    const office = await pick(`select office_id::text as id from pub.office order by n_works desc limit 1`);
    const work = await pick(`select anchor_record_id as id from pub.work order by n_records desc limit 1`);

    let deepCursor: string | null = null;
    // The deepest page a list has (card ND1: ten).
    for (let i = 0; i < 9; i++) deepCursor = (await data.getFeedPage(district, 'under_way', { cursor: deepCursor, limit: 20 }))?.nextCursor ?? null;

    const results = [];
    results.push(await explainAll(`feed, busiest district (${district})`, () => data.getPlaceFeed(district)));
    results.push(await explainAll(`feed, busiest upazila (${upazila})`, () => data.getPlaceFeed(upazila)));
    results.push(await explainAll(`feed, busiest city corporation (${cc})`, () => data.getPlaceFeed(cc)));
    results.push(await explainAll(`feed, busiest union (${union})`, () => data.getPlaceFeed(union)));
    results.push(await explainAll('feed, Dhaka division', () => data.getPlaceFeed('DIV-3')));
    results.push(await explainAll('feed, Bangladesh', () => data.getPlaceFeed('BD')));
    results.push(await explainAll(`feed page 10, district under way`, () => data.getFeedPage(district, 'under_way', { cursor: deepCursor, limit: 20 })));
    results.push(await explainAll(`feed page, district, type=road`, () => data.getFeedPage(district, 'finished_recently', { filters: { workTypes: ['road'] } })));
    results.push(await explainAll(`feed page, district, rare type`, () => data.getFeedPage(district, 'finished_recently', { filters: { workTypes: ['food_relief'] } })));
    results.push(await explainAll(`feed page, Bangladesh, type=road`, () => data.getFeedPage('BD', 'under_way', { filters: { workTypes: ['road'] } })));
    results.push(await explainAll(`work page (${work})`, () => data.getWork(work)));
    results.push(await explainAll(`firm works, biggest firm`, () => data.getWorksByFirm(firm)));
    results.push(await explainAll(`office works, biggest office`, () => data.getWorksByOffice(office)));
    results.push(await explainAll(`place + ancestors + children + summary`, () =>
      Promise.all([data.getPlace(upazila), data.getPlaceAncestors(union, { includeSelf: true }), data.getPlaceChildren(district), data.getPlaceSummary(upazila)])));
    results.push(await explainAll(`place stats by year/type/stage`, () =>
      Promise.all([data.getPlaceStats('BD', 'year'), data.getPlaceStats(district, 'type'), data.getPlaceStats(upazila, 'stage')])));
    results.push(await explainAll(`top firms + offices, busiest upazila (cold)`, () => Promise.all([data.getTopFirms(upazila), data.getTopOffices(upazila)])));
    results.push(await explainAll(`firm + stats, biggest firm (cold)`, () => Promise.all([data.getFirm(firm), data.getFirmStats(firm)])));
    results.push(await explainAll(`search "kapasia road"`, () => data.search('kapasia road')));
    results.push(await explainAll(`search "road" (very common)`, () => data.search('road')));
    results.push(await explainAll(`search "rahman enterprise"`, () => data.search('rahman enterprise')));

    console.log(
      ['', 'case | queries | slowest query, ms | whole call, ms', '---|---|---|---', ...results.map((r) => `${r.label} | ${r.queries} | ${r.worst.toFixed(1)} | ${r.wall.toFixed(1)}`)].join('\n'),
    );
    for (const r of results) {
      if (r.label.includes('(cold)')) continue; // memoised until the next rebuild; reported, not bounded
      expect(r.worst, r.label).toBeLessThan(100);
    }
  }, 300_000);
});
