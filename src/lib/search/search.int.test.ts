// Search against the live `pub`: what it finds, and how long it takes.
//
//   set -a; . ~/services/deshmap/deshmap.env; set +a; pnpm test:int src/lib/search/search.int.test.ts
//
// The timing table types queries the way a person does — one letter more each time — and measures
// the whole call (all its queries and round trips) warm, as a running server meets it. It prints
// the table that docs/ARCHITECTURE.md "Search" quotes, and fails if a call takes over 150 ms (the
// budget for instant results, end to end; the server's share should be far below it).

import { afterAll, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { searchSql } from './db';
import { search } from './server';

afterAll(async () => {
  await searchSql.end({ timeout: 5 });
  await sql.end({ timeout: 5 });
});

const nfc = (s: string) => s.normalize('NFC');

describe('what search finds', () => {
  it('finds a place by its Bangla, English, old and new spellings', async () => {
    for (const q of ['কাপাসিয়া', 'Kapasia', 'kapashia', 'কাপাস']) {
      const r = await search(q, { partial: true });
      expect(r.places[0]?.placeId, q).toBe('U-166');
    }
    const comilla = await search('Comilla', { partial: true });
    expect(comilla.places[0]?.nameEn).toBe('Cumilla');
    expect(comilla.places[0]?.matched).toBe('Comilla');
    const chittagong = await search('chittagong', { partial: false });
    expect(chittagong.places.map((p) => p.nameEn)).toContain('Chattogram');
  });

  it('puts the larger place of a shared name first and says where the others are', async () => {
    const r = await search('kapasia', { partial: false });
    expect(r.places.map((p) => p.placeId).slice(0, 3)).toEqual(['U-166', ...r.places.slice(1, 3).map((p) => p.placeId)]);
    const union = r.places.find((p) => p.tier === 'union')!;
    expect(union.parent).not.toBeNull();
    // A tier word picks the tier.
    const u = await search('kapasia union', { partial: false });
    expect(u.places[0]?.tier).toBe('union');
  });

  it('reads Bangla in every encoding a keyboard produces', async () => {
    // য় as one code point (U+09DF) and as য + nukta; a zero-width joiner from a phonetic keyboard.
    const one = 'কাপাসিয়া';
    const two = 'কাপাসিয়া';
    const zwj = 'কাপা\u200Dসিয়া';
    for (const q of [one, two, zwj]) {
      const r = await search(q, { partial: false });
      expect(r.places[0]?.placeId, JSON.stringify(q)).toBe('U-166');
      expect(r.works.length, JSON.stringify(q)).toBeGreaterThan(0);
    }
  });

  it('finds works by title words, in both scripts, and offers the place’s feed for a type word', async () => {
    const en = await search('kapasia road', { partial: false });
    expect(en.works.length).toBeGreaterThan(0);
    expect(en.intent?.place.placeId).toBe('U-166');
    expect(en.intent?.type).toBe('road');
    expect(en.intent?.href).toBe('/place/gazipur-kapasia?type=road');
    expect(en.intent?.n).toBeGreaterThan(100);
    const bn = await search('কাপাসিয়া রাস্তা', { partial: false });
    expect(bn.intent?.type).toBe('road');
    expect(bn.works.length).toBeGreaterThan(0);
    // A Bangla reader finds the English-titled works too: the place word carries all its spellings.
    expect(bn.works.some((w) => /kapasia/i.test(w.title ?? '') || /কাপাসিয়া/.test(nfc(w.headlineBn ?? '')))).toBe(true);
  });

  it('a tender number and a record id name one work', async () => {
    const [row] = await sql<{ tender_id: string; anchor: string }[]>`
      select r.tender_id::text as tender_id, w.anchor_record_id as anchor
        from pub.record r join pub.work w on w.work_id = r.work_id
       where r.tender_id is not null and w.stage = 'tender_open' limit 1`;
    const byNumber = await search(row.tender_id, { partial: false });
    expect(byNumber.exact?.work.recordId).toBe(row.anchor);
    expect(byNumber.exact?.go).toBe(row.tender_id.length >= 5);
    const byBangla = await search(`টেন্ডার ${row.tender_id.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)])}`, { partial: false });
    expect(byBangla.exact?.work.recordId).toBe(row.anchor);
    const byRecord = await search(`t-${row.tender_id}`, { partial: false });
    expect(byRecord.exact?.work.recordId).toBe(row.anchor);
    expect(byRecord.exact?.go).toBe(true);
  });

  it('finds a work by its package number', async () => {
    const [row] = await sql<{ package_no: string; work_id: string }[]>`
      select package_no, work_id::text from pub.record where package_no like '%/%/%' and kind = 'tender' order by record_id desc limit 1`;
    const r = await search(row.package_no, { partial: false });
    expect(r.works.map((w) => w.workId)).toContain(row.work_id);
  });

  it('finds firms and offices by words, the busiest first', async () => {
    const firms = await search('aminul haque', { partial: false });
    expect(firms.firms[0]?.name).toMatch(/Aminul Haque/i);
    const offices = await search('lged kapasia', { partial: false });
    expect(offices.offices.length).toBeGreaterThan(0);
    expect(offices.offices[0].name).toMatch(/kapasia/i);
    const typing = await search('executive engineer lged cum', { partial: true });
    expect(typing.offices[0]?.name).toMatch(/Cumilla/);
  });

  it('suggests places spelled like a query that found nothing', async () => {
    const r = await search('gazipor', { partial: false });
    if (r.places.length === 0 && r.works.length === 0) expect(r.suggestions.map((p) => p.nameEn)).toContain('Gazipur');
  });

  it('pages works on the /search page without repeats', async () => {
    const one = await search('kapasia road', { partial: false, page: 1 });
    const two = await search('kapasia road', { partial: false, page: 2 });
    expect(two.works.length).toBeGreaterThan(0);
    const ids = new Set(one.works.map((w) => w.workId));
    expect(two.works.some((w) => ids.has(w.workId))).toBe(false);
  });

  it('never fails on text that looks like query syntax', async () => {
    for (const q of ["'", "a' | b", '!!!', 'road & (school', ':*', '\\', 'রাস্তা:* | !', '"kapasia"', '<->', 'x'.repeat(300), '১২', 'M/S. A & B']) {
      const r = await search(q, { partial: true });
      expect(Array.isArray(r.works), q).toBe(true);
    }
  });
});

describe('how fast (whole call, warm)', () => {
  // Each query as typed, letter by letter after the first two.
  const TYPED = ['kapasia road', 'কাপাসিয়া রাস্তা', 'gazipur school', 'road', 'rahman enterprise', 'lged cumilla', 'সড়ক', 'chattogram bridge'];
  const WHOLE = ['kapasia', 'কাপাসিয়া', 'road construction', 'school building', 'supply of medicine', 'tender'];

  it('answers each keystroke well under 150 ms', async () => {
    const rows: { q: string; ms: number; partial: boolean }[] = [];
    const time = async (q: string, partial: boolean) => {
      await search(q, { partial });
      let best = Infinity;
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        await search(q, { partial });
        best = Math.min(best, performance.now() - t0);
      }
      rows.push({ q, ms: best, partial });
    };
    for (const full of TYPED) for (let n = 2; n <= full.length; n++) await time(full.slice(0, n), true);
    for (const q of WHOLE) await time(q, false);
    rows.sort((a, b) => b.ms - a.ms);
    const median = [...rows].sort((a, b) => a.ms - b.ms)[Math.floor(rows.length / 2)].ms;
    console.log(`search: ${rows.length} calls; median ${median.toFixed(1)} ms; slowest:`);
    for (const r of rows.slice(0, 12)) console.log(`  ${r.ms.toFixed(1).padStart(6)} ms  ${r.partial ? 'typing' : 'page  '}  ${r.q}`);
    expect(rows[0].ms).toBeLessThan(150);
  }, 300_000);
});
