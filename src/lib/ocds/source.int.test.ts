// OCDS from the live `pub` (read only): real works of every shape are read, built and checked
// against the official schema. Works are picked from the data, so the test survives a rebuild.

import { afterAll, describe, expect, it } from 'vitest';
import { sql } from '../db';
import { feedClock } from '../data/sections';
import { buildPackage, buildRelease } from './release';
import { parseOcid, rootRecordId } from './rules';
import { countOcdsWorks, listOcdsWorkIds, pubBuiltAt, readOcdsWorks, workIdForOcdsId } from './source';
import { formatErrors, validateRelease, validateReleasePackage } from './validate';

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

const ctx = () => ({ today: feedClock().today, fallbackDate: '2026-12-09T00:00:00Z' });

/** One work id per shape worth checking. */
async function sampleWorkIds(): Promise<Record<string, string>> {
  const pick = async (label: string, where: ReturnType<typeof sql>) => {
    const [row] = await sql<{ id: string }[]>`
      select work_id::text as id from pub.work w
       where (coalesce(w.n_plans, 0) + coalesce(w.n_tenders, 0) + coalesce(w.n_contracts, 0)) > 0 and ${where} limit 1`;
    return [label, row?.id] as const;
  };
  const shapes = await Promise.all([
    pick('pin', sql`w.best_precision = 1 and w.n_contracts > 0`),
    pick('road', sql`w.best_precision = 2`),
    pick('union', sql`w.best_precision = 3`),
    pick('upazila', sql`w.best_precision = 4 and w.n_plans > 0 and w.n_tenders > 0 and w.n_contracts > 0`),
    pick('district', sql`w.best_precision = 5`),
    pick('unplaced', sql`w.best_precision = 6 and w.n_contracts > 0`),
    pick('planned', sql`w.stage = 'planned' and w.n_plans > 0`),
    pick('open', sql`w.stage = 'tender_open'`),
    pick('cancelled', sql`w.stage = 'cancelled' and w.n_contracts = 0`),
    pick('terminated', sql`w.stage = 'cancelled' and w.n_contracts > 0`),
    pick('completed', sql`w.stage = 'completed' and w.n_contracts > 0`),
    pick('overdue', sql`w.overdue`),
    pick('multiContract', sql`w.n_contracts >= 3`),
    pick('multiPlace', sql`w.work_id in (select work_id from pub.work_place group by 1 having count(distinct precision) >= 2 limit 1)`),
    pick('contractOnly', sql`w.n_plans = 0 and w.n_tenders = 0 and w.n_contracts = 1`),
  ]);
  return Object.fromEntries(shapes.filter(([, id]) => id)) as Record<string, string>;
}

describe('OCDS from pub', () => {
  it('every shape of work becomes a valid release', async () => {
    const shapes = await sampleWorkIds();
    expect(Object.keys(shapes).length).toBeGreaterThanOrEqual(14);
    const works = await readOcdsWorks(Object.values(shapes));
    expect(works).toHaveLength(Object.keys(shapes).length);
    for (const [label, id] of Object.entries(shapes)) {
      const work = works.find((w) => w.workId === id)!;
      const release = buildRelease(work, ctx());
      expect(release, label).not.toBeNull();
      const errors = validateRelease(release);
      expect(errors, `${label} (${id}):\n${formatErrors(errors)}`).toEqual([]);
      // The ocid names a member of the work: it resolves back to it.
      expect(rootRecordId(id, work.records.map((r) => r.recordId)), label).not.toBeNull();
      expect(await workIdForOcdsId(release!.ocid), label).toBe(id);
    }
  });

  it('draws only P1 points and P2 lines, and names every other place as a gazetteer entry', async () => {
    const shapes = await sampleWorkIds();
    const works = await readOcdsWorks([shapes.pin, shapes.road, shapes.district, shapes.unplaced]);
    const [pin, road, district, unplaced] = works.map((w) => buildRelease(w, ctx())!);
    expect(pin.tender.items[0].deliveryLocation?.geometry?.type).toMatch(/Point$/);
    expect(road.tender.items[0].deliveryLocation?.geometry?.type).toMatch(/LineString$/);
    expect(district.tender.items[0].deliveryLocation?.geometry).toBeUndefined();
    expect(district.tender.items[0].deliveryLocation?.gazetteer?.identifiers[0]).toMatch(/^D-/);
    expect(unplaced.tender.items.every((i) => i.deliveryLocation === undefined)).toBe(true);
  });

  it('a page of works in id order makes a valid package, and the next page goes on from it', async () => {
    const first = await listOcdsWorkIds(null, 50);
    const second = await listOcdsWorkIds(first[first.length - 1], 50);
    expect(first).toHaveLength(50);
    expect(BigInt(second[0])).toBeGreaterThan(BigInt(first[49]));
    const works = await readOcdsWorks(first);
    const releases = works.map((w) => buildRelease(w, ctx())).filter((r) => r !== null);
    expect(releases).toHaveLength(50);
    const publishedDate = (await pubBuiltAt())!;
    const pkg = buildPackage(releases, { origin: 'https://deshmap.example', uri: 'https://deshmap.example/api/v1/ocds/releases', publishedDate }, 'https://deshmap.example/api/v1/ocds/releases?cursor=x');
    const errors = validateReleasePackage(pkg);
    expect(errors, formatErrors(errors)).toEqual([]);
  });

  it('finds the root record of nearly every work (the ocid fallback is for anomalies only)', async () => {
    // A random slice of 2,000 works: their ids are hashes, so a range of ids is a random sample.
    const ids = await listOcdsWorkIds('2000000000000000', 2000);
    const works = await readOcdsWorks(ids);
    const missing = works.filter((w) => rootRecordId(w.workId, w.records.map((r) => r.recordId)) === null);
    expect(missing.map((w) => w.workId)).toEqual([]);
  });

  it('reads any member record id or ocid to the work, and nothing else', async () => {
    const [row] = await sql<{ work_id: string; record_id: string }[]>`select work_id::text as work_id, record_id from pub.record where kind = 'tender' limit 1`;
    expect(await workIdForOcdsId(row.record_id)).toBe(row.work_id);
    expect(await workIdForOcdsId(`ocds-deshmap-${row.record_id}`)).toBe(row.work_id);
    expect(await workIdForOcdsId(`ocds-deshmap-W${row.work_id}`)).toBe(row.work_id);
    expect(await workIdForOcdsId('ocds-deshmap-T-1')).toBeNull();
    expect(await workIdForOcdsId('nonsense')).toBeNull();
    // A NUL reached Postgres and the API answered 500 (review round 1, 9 Dec 2026).
    for (const bad of ['\u0000', '%00', 'T-1\u0000', 'ocds-deshmap-\u0000', 'ocds-deshmap-%00']) expect(await workIdForOcdsId(bad), JSON.stringify(bad)).toBeNull();
    expect(parseOcid('ocds-deshmap-W1')).toEqual({ workId: '1' });
  });

  // Round 2, R1: a work of contract awards published outside e-GP (World Bank, AIIB, IsDB, BPPA) is
  // a release too (buildRelease); the independent check of R1 found this test still expecting only
  // e-GP works (1,252,938 counted, 1,237,517 expected: the 15,421 R1 releases).
  it('counts the works OCDS covers: e-GP works and works of outside awards, not council works, projects or orders', async () => {
    const [all] = await sql<{ n: number }[]>`
      select count(*)::int as n from pub.work w
       where coalesce(w.n_plans,0) + coalesce(w.n_tenders,0) + coalesce(w.n_contracts,0) > 0
          or exists (select 1 from pub.record r where r.work_id = w.work_id
                        and r.kind in ('wb_award', 'wb_contract', 'bppa_award', 'bppa_noa', 'aiib_contract', 'mdb_award'))`;
    expect(await countOcdsWorks()).toBe(all.n);
  });
});
