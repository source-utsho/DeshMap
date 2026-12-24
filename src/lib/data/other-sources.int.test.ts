// Round 2, R1: what the independent checks of the other warehouse sources found (docs/DATA.md "Other
// sources (round 2, R1)"), held on the live `pub` (read only). Moved here from e2e/other-sources.spec.ts
// when the open API went (card ND1): these asked /api/v1/works/{id}, which answered getWork's
// records as they are, so they now ask getWork itself. Ids are the sources' own and stable.

import { afterAll, describe, expect, it } from 'vitest';
import { recordKindLabel } from '@/lib/i18n/glossary';
import { sql } from '../db';
import { getWork } from './works';

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

async function work(id: string) {
  const w = await getWork(id);
  expect(w, id).not.toBeNull();
  return w!;
}
const own = async (id: string) => (await work(id)).records.find((r) => r.recordId === id)!;
const ids = async (id: string) => (await work(id)).records.map((r) => r.recordId);
const detail = (r: { detail?: unknown }) => (r.detail ?? {}) as Record<string, unknown>;

describe('other sources (R1), on the live pub', () => {
  it('no letter, email, mobile number or person’s name as a title', async () => {
    for (const id of ['BN-1645', 'BN-2474', 'BN-2756', 'WC-1531849', 'WC-1675520', 'BN-1560']) {
      expect(JSON.stringify(await work(id)), id).not.toMatch(/@gmail|\+880|This is to notify|House# 8\/2|Abc Example|Def Example|Ghi Example/);
    }
  });

  it('one work, never two: awards the same day, value and words as an e-GP contract join it', async () => {
    for (const [id, contract] of [['WC-1618526', 'C-596316'], ['B-15087', 'C-118104'], ['B-11611', 'C-597976'], ['WC-1622302', 'C-597976'], ['WC-1885548', 'C-14278']]) {
      expect(await ids(id!), id).toContain(contract);
    }
  });

  it('no official or person as winner, office or title; no HTML references', async () => {
    for (const id of ['BN-2064', 'BN-4264', 'B-13883', 'WC-1553401', 'WC-1518000', 'WC-1277565']) {
      const w = await work(id);
      expect(JSON.stringify(w), id).not.toMatch(/Jahed Hossain|Omar Faruque|tawrit|Aziz Halim|ZULAYMINAYN/);
      // (an office named by its post is an office; as a BPPA notice's winner it is not a firm)
      const r = w.records.find((x) => x.recordId === id)!;
      expect(detail(r).winner, id).toBeUndefined();
      if (id === 'B-13883') expect(r.officeName ?? null).toBeNull();
    }
    const relief = JSON.stringify(await work('R-733'));
    expect(relief).not.toContain('&#39;');
    expect(relief).toContain("'ফণী'");
  });

  it('names each record’s source', async () => {
    const r = await own('WC-1885548');
    expect(r.kind).toBe('wb_contract');
    expect(recordKindLabel(r.kind, 'en')).toBe('World Bank-financed contract');
    expect(await ids('B-15883')).toContain('C-2713199');
    expect(recordKindLabel((await own('B-15883')).kind, 'en')).toBe('Contract award report (BPPA)');
  });

  it('one work, never two between the R1 sources; an award equal to an e-GP contract to the paisa joins it', async () => {
    for (const [id, same] of [['B-10043', 'WN-OP00063490'], ['B-10000', 'WC-1570146'], ['WN-OP00414990', 'WN-OP00417180'],
                              ['MC-4080a1bbe0cc8933d2fb53a5-1', 'C-241964'], ['WN-OP00146081', 'C-725233'], ['B-9559', 'C-794240']]) {
      expect(await ids(id!), id).toContain(same);
    }
  });

  it('no individual consultant named in a title or package number; no person as office; no placeholder title or empty winner', async () => {
    for (const id of ['WC-1277805', 'WC-1269602', 'WC-1228813', 'WC-1570146']) {
      const r = await own(id);
      expect(r.titleEn, id).toBeNull();
      expect(r.description, id).toBeNull();
      expect(r.packageNo ?? '', id).not.toMatch(/\s/);
    }
    expect((await own('WC-1277805')).packageNo).toBe('PMU-S-286');
    expect((await own('B-9667')).officeName).toBeNull();
    for (const id of ['WC-1560844', 'WC-1676473']) expect((await own(id)).titleEn, id).toBeNull();
    const winners = detail(await own('WN-OP00114495')).winners as unknown[] | undefined;
    for (const w of winners ?? []) expect(Object.keys(w as object).length).toBeGreaterThan(0);
  });

  it('stage-1 fixes: no consultant named, no withheld winner by id, the office not the official, the firm not its representative', async () => {
    for (const id of ['WC-1302372', 'WC-1567072', 'WC-1567051', 'WC-1673596']) expect((await own(id)).titleEn, id).toBeNull();
    expect((await own('WC-1302372')).packageNo).toBeNull();
    expect((await own('B-15772')).titleEn).toContain('Safeguard Specialist');
    expect((await own('B-9838')).description).toBeNull();
    const winners = (detail(await own('WN-OP00328054')).winners as Record<string, unknown>[] | undefined) ?? [];
    for (const w of winners) expect(w.egp_tenderer_id === undefined || w.name !== undefined).toBe(true);
    expect((await own('B-15883')).officeName).toBe('Executive Engineer, RHD Road Division, Munshiganj');
    expect((await own('B-15864')).officeName).toBeNull();
    expect(detail(await own('B-11602')).supplier).toBe('Ardua, Inc.');
    expect((await own('WC-1708141')).titleEn).toBeNull();
    expect((await own('BN-2355')).titleEn).toBe('Purchase of Fuse Cutout');
    for (const [id, same] of [['MC-bdb9fa2e784a23b80be9026a-1', 'WC-1621179'], ['B-13887', 'WC-1841751'], ['WN-OP00380499', 'WC-1853426'],
                              ['WC-1264387', 'WC-1324355'], ['WC-1880437', 'C-106244']]) {
      expect(await ids(id!), id).toContain(same);
    }
    // regional lots of one supply stay two works
    expect(await ids('B-12260')).not.toContain('B-12261');
  });

  it('second check of the stage-1 fixes: no consultant by "Contract of", "has signed" or NAT’L:<name>, no proprietor or officer by rank, copies of one report one work, no year 24', async () => {
    for (const id of ['WC-1884431', 'WC-1862172']) expect((await own(id)).titleEn, id).toBeNull();
    for (const id of ['WC-1228826', 'WC-1228827', 'WC-1228829', 'WC-1228831']) expect((await own(id)).packageNo, id).toBeNull();
    for (const id of ['B-12460', 'B-15468']) expect((await own(id)).description, id).toBeNull();
    expect((await own('B-11873')).officeName).toBeNull();
    for (const [id, same] of [['B-9626', 'B-9630'], ['B-9957', 'B-9976'], ['B-13875', 'B-13886']]) expect(await ids(id!), id).toContain(same);
    const b = await own('B-13720');
    expect(b.signedAt === null || !/^0/.test(b.signedAt)).toBe(true);
    const egp = await ids('C-323606');
    expect(egp).not.toContain('WN-OP00285695');
    expect(egp).toContain('WN-OP00285476');
    // a notice cancelling an award is not a work
    expect(await getWork('BN-2374')).toBeNull();
  });
});
