// "About here" markers (docs/specs/about-here/SPEC.md section 5, rules 1-10): etl.about_rows and build
// step 65 on mock pub_next / bld / gz tables, inside transactions that are rolled back (the pattern of
// loc.int.test.ts: the test database has no build schemas, and nobody else sees an open gate). Every
// place, institution, title and point here is made up.

import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ABOUT_CHECKS, ABOUT_DRAWN_CHECK, ABOUT_GATE_CHECK, ABOUT_SAME_CHECK, aboutChecks } from '../../../etl/check/about';
import { summarise } from '../../../etl/check/summary';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { LOC_PROMPT_VERSION } from './prompt';
import { SITE } from './test-fixtures';

const db = testSql() as unknown as Sql;
const build = (f: string) => readFileSync(new URL(`../../../etl/build/${f}`, import.meta.url), 'utf8');
/** A step's SQL without psql's own commands. */
const step = (f: string) => build(f).split('\n').filter((l) => !l.startsWith('\\')).join('\n');
/** The about-here functions of 00_rules.sql and the name functions rules 11 and 12 call (the whole file needs src and
 *  the place names' functions). Each ends at the first line that closes its body ($$ or $re$). */
const aboutRules = [
  ...build('00_rules.sql').matchAll(
    /^create or replace function etl\.(?:about_(?:list_ok|placements|rows|word_key|initials|keys_close|words_fit|alike_fits_better|names_found|district_elsewhere)|near_place_centre|bn_fold|site_shelter_re|site_kind_re|site_kind_of|site_generic_words|inst_core)\([\s\S]*?(?:\$\$|\$re\$);$/gm,
  ),
].map((m) => m[0]);

// Two unions side by side in one upazila, each about 1 km square (0.001 degree is about 100 m), and a
// union of another upazila far away.
type Feature = { at?: [number, number]; list?: string; kind?: string; union?: string | null; upazila?: string; flags?: string[]; siteOk?: boolean; conflict?: boolean; ext?: object; geom?: string };
const F: Record<string, Feature> = {
  'nsdi:in': {}, 'osm:in': {}, 'dghs_loc:in': { kind: 'uhc' },
  'deshmap_pin:1': {}, 'lged_edu:1': {},
  'osm:lged': { ext: { source: 'LGED' } }, 'osm:lgedname': { ext: { source_name: 'LGED school survey' } },
  'dghs_loc:dup': { flags: ['duplicate_point'] }, 'dghs_loc:coarse': { flags: ['coarse_point'] },
  'dghs_loc:centre': { flags: ['on_place_centre'] }, 'dghs_loc:conflict': { conflict: true },
  'nsdi:notsite': { siteOk: false },
  'osm:nopoint': { geom: 'null', at: undefined }, 'osm:outline': { geom: 'st_buffer(pt, 0.0002)' },
  'nsdi:oncentre': { at: [90.0051, 23.009] }, 'nsdi:offcentre': { at: [90.0055, 23.009] },
  'nsdi:bazar': { kind: 'market' }, 'nsdi:roadschool': {},
  'nsdi:near': { at: [90.025, 23.005], union: null }, 'nsdi:far': { at: [90.04, 23.005], union: null },
  'nsdi:otherupazila': { at: [91.005, 23.005], union: 'u-dighi', upazila: 'z-other' },
  'nsdi:shared': { at: [90.0099, 23.004] }, 'nsdi:sameschool': {},
  'nsdi:drawn': {}, 'nsdi:road': {}, 'nsdi:goods': {},
  'nsdi:p1': {}, 'nsdi:p2': {}, 'nsdi:q1': {}, 'nsdi:r1': {}, 'nsdi:s1': {}, 'nsdi:t1': {},
  'nsdi:x1': {}, 'nsdi:x2': {}, 'nsdi:agree': {}, 'nsdi:m1': {}, 'nsdi:m2': {}, 'nsdi:h1': {}, 'nsdi:w1': {},
  'nsdi:one': {}, 'nsdi:split': {}, 'nsdi:moved': {}, 'nsdi:lost': {}, 'nsdi:finer': {}, 'nsdi:e1': {}, 'nsdi:e2': {},
  'nsdi:stale': {}, 'nsdi:recpin': {}, 'nsdi:elsewhere': { at: [90.041, 23.006], union: null },
  'nsdi:sharedrec': {}, 'nsdi:sharedwork': {}, 'nsdi:two': {},
  'nsdi:three': {}, 'nsdi:halfpick': {}, 'nsdi:pinonly': {},
  // about 9 m inside and outside the north edge of a union, a pourashava and an upazila. The outside ones
  // of the last two keep the gazetteer's id of the place: the outline decides, not that id.
  'nsdi:unionin': { at: [90.003, 23.0099187] }, 'nsdi:unionout': { at: [90.003, 23.0100813], union: null },
  'nsdi:townin': { at: [90.053, 23.0599187], union: 'm-town' }, 'nsdi:townout': { at: [90.053, 23.0600813], union: 'm-town' },
  'nsdi:upazilain': { at: [90.003, 23.0999187], union: null }, 'nsdi:upazilaout': { at: [90.003, 23.1000813], union: null },
  'nsdi:alike1': {}, 'nsdi:alike2': {}, 'nsdi:alike3': {}, 'nsdi:alike4': {}, 'nsdi:alike5': {}, 'nsdi:alike6': {},
  'nsdi:d1': {}, 'nsdi:d2': {}, 'nsdi:d3': {}, 'nsdi:d4': { at: [91.003, 23.003], union: 'u-dighi', upazila: 'z-other' },
};

type Pick = string | null; // a feature two readers picked; null: they did not agree on one
type Rec = {
  id: string;
  /** the picks of parts 1..n (one pick: part 0) */
  picks: Pick[];
  title?: string;
  /** the record's places, finest first; default union Rampur */
  places?: [number, string][];
  /** the readers' picks where they are not simply two that agree, for part 1 / 0 */
  answers?: Pick[];
  stale?: boolean;
  parts?: number;
  /** rule 11: the phrase the readers were asked about, the name-only look-alikes and the picked institution's
   *  names (default the fixture's), for part 1 / 0 (by pick) */
  alike?: ({ core: string; alikes: string[]; names?: string[] } | undefined)[];
  /** rule 12: the work's location words (default the fixture's, "Rampur, Sadar") */
  where?: string[];
};
type Work = { records: Rec[]; kind?: string | null; places?: [number, string][] };

const one = (id: string, pick: string, r: Partial<Rec> = {}, w: Partial<Work> = {}): Work => ({ records: [{ id, picks: [pick], ...r }], ...w });
const WORKS: Record<string, Work> = {
  nsdi: one('A-1', 'nsdi:in'), osm: one('A-2', 'osm:in'), dghs: one('A-3', 'dghs_loc:in'),
  // rule 1
  oneReader: one('B-1', 'nsdi:one', { answers: ['nsdi:one'] }),
  disagree: one('B-2', 'nsdi:split', { answers: ['nsdi:split', 'nsdi:one'] }),
  noSite: one('B-3', 'nsdi:one', { answers: [null, null] }),
  staleHash: one('B-4', 'nsdi:stale', { stale: true }),
  // rule 2
  typedPin: one('C-1', 'deshmap_pin:1'), lgedSurvey: one('C-2', 'lged_edu:1'),
  lgedTag: one('C-3', 'osm:lged'), lgedNameTag: one('C-4', 'osm:lgedname'),
  // rule 3, and "an outline and no point: no marker"
  flagDuplicate: one('D-1', 'dghs_loc:dup'), flagCoarse: one('D-2', 'dghs_loc:coarse'), flagCentre: one('D-3', 'dghs_loc:centre'),
  adminConflict: one('D-4', 'dghs_loc:conflict'), notSite: one('D-5', 'nsdi:notsite'), gone: one('D-6', 'nsdi:gone'),
  noPoint: one('D-7', 'osm:nopoint'), outline: one('D-8', 'osm:outline'),
  // rule 4
  onCentre: one('E-1', 'nsdi:oncentre'), offCentre: one('E-2', 'nsdi:offcentre'),
  // rule 5: a bazar named by a river-bank work, a school by a highway work; a shed is at the bazar
  bank: one('F-1', 'nsdi:bazar', { title: 'Temporary Protective work along the R/B of Kalipur River from km. 72.650 to km. 72.950 at Rampur Bazar' }),
  highway: one('F-2', 'nsdi:roadschool', { title: 'Construction of drain beside Rampur High School on Rampur-Kashipur Road (Z-4602) at ch. 3+100' }),
  shed: one('F-3', 'nsdi:bazar', { title: 'Construction of Market Shed at Rampur Bazar' }),
  // rule 6: 9 m inside and outside the outline of the work's place
  unionIn: one('G-10', 'nsdi:unionin'), unionOut: one('G-11', 'nsdi:unionout'),
  townIn: one('G-12', 'nsdi:townin', { places: [[3, 'm-town']] }), townOut: one('G-13', 'nsdi:townout', { places: [[3, 'm-town']] }),
  upazilaIn: one('G-14', 'nsdi:upazilain', { places: [[4, 'z-sadar']] }), upazilaOut: one('G-15', 'nsdi:upazilaout', { places: [[4, 'z-sadar']] }),
  // 1.5 km and 3 km east of the union; an upazila's own feature and another upazila's
  near: one('G-1', 'nsdi:near'), far: one('G-2', 'nsdi:far'),
  upazila: one('G-3', 'nsdi:h1', { places: [[4, 'z-sadar']] }),
  otherUpazila: one('G-4', 'nsdi:otherupazila', { places: [[4, 'z-sadar']] }),
  // (the record says upazila, another record of the work gives a union the feature is far from;
  // the build moved the work to another upazila; the work keeps no union or upazila at all)
  finerWork: one('G-5', 'nsdi:finer', { places: [[4, 'z-sadar']] }, { places: [[3, 'u-dighi'], [4, 'z-sadar']] }),
  movedWork: one('G-6', 'nsdi:moved', {}, { places: [[4, 'z-other']] }),
  // (3 km from the union the record names, though in the upazila the work ended up with)
  recordElsewhere: one('G-8', 'nsdi:elsewhere', {}, { places: [[4, 'z-sadar']] }),
  // (a work in two unions: the marker is counted in the one that holds it, not the near one)
  twoUnions: one('G-9', 'nsdi:two', {}, { places: [[3, 'u-kashipur'], [3, 'u-rampur']] }),
  districtOnly: one('G-7', 'nsdi:lost', {}, { places: [[5, 'd-x']] }),
  // rule 7
  sharedA: one('H-1', 'nsdi:shared'), sharedB: one('H-2', 'nsdi:shared', { places: [[3, 'u-kashipur']] }),
  // (only the records' best places differ; only the works' places differ)
  sharedRecA: one('H-5', 'nsdi:sharedrec'), sharedRecB: one('H-6', 'nsdi:sharedrec', { places: [[4, 'z-sadar']] }, { places: [[3, 'u-rampur']] }),
  sharedWorkA: one('H-7', 'nsdi:sharedwork'), sharedWorkB: one('H-8', 'nsdi:sharedwork', {}, { places: [[3, 'u-kashipur']] }),
  // (every agreed pick counts: the third record's place is far from the feature, so rule 6 refuses its
  // pick; the other part of this one is not agreed; this one has a pin and no coarser place)
  threeA: one('H-10', 'nsdi:three'), threeB: one('H-11', 'nsdi:three'), threeC: one('H-12', 'nsdi:three', { places: [[3, 'u-dighi']] }),
  halfPickA: one('H-13', 'nsdi:halfpick'), halfPickB: { records: [{ id: 'H-14', picks: ['nsdi:halfpick', null], places: [[3, 'u-kashipur']] }] },
  pinOnlyA: one('H-15', 'nsdi:pinonly'), pinOnlyB: one('H-16', 'nsdi:pinonly', { places: [[1, 'u-kashipur']] }),
  sameSchoolA: one('H-3', 'nsdi:sameschool'), sameSchoolB: one('H-4', 'nsdi:sameschool'),
  // rule 8: a pin of its own record; a road-name line step 52 gave the work after step 40; a pin of the record
  // that the work's places no longer show
  pinned: one('I-1', 'nsdi:drawn', { places: [[1, 'u-rampur'], [3, 'u-rampur']] }),
  roadLine: one('I-2', 'nsdi:road', {}, { places: [[2, 'z-sadar'], [3, 'u-rampur']] }),
  pinnedRecord: one('I-3', 'nsdi:recpin', { places: [[1, 'u-rampur'], [3, 'u-rampur']] }, { places: [[3, 'u-rampur']] }),
  // rule 9; a work with no kind (the purchase gate off) is not a purchase
  purchase: one('J-1', 'nsdi:goods', {}, { kind: 'purchase' }), noKind: one('J-2', 'nsdi:w1', {}, { kind: null }),
  // rule 10: both parts; one accepted; one refused by another rule; one feature for both
  twoParts: { records: [{ id: 'K-1', picks: ['nsdi:p1', 'nsdi:p2'] }] },
  halfAgreed: { records: [{ id: 'K-2', picks: ['nsdi:q1', null] }] },
  halfRefused: { records: [{ id: 'K-3', picks: ['nsdi:r1', 'nsdi:oncentre'] }] },
  oneForBoth: { records: [{ id: 'K-4', picks: ['nsdi:s1', 'nsdi:s1'] }] },
  // … and works of two records: the same pick; different picks; a different pick that would itself be
  // refused; one naming two institutions of which one is agreed; both parts agreed twice
  agree: { records: [{ id: 'L-2', picks: ['nsdi:agree'] }, { id: 'L-1', picks: ['nsdi:agree'] }] },
  differ: { records: [{ id: 'L-3', picks: ['nsdi:x1'] }, { id: 'L-4', picks: ['nsdi:x2'] }] },
  differRefused: { records: [{ id: 'L-5', picks: ['nsdi:t1'] }, { id: 'L-6', picks: ['deshmap_pin:1'] }] },
  differentParts: { records: [{ id: 'L-7', picks: ['nsdi:m1'] }, { id: 'L-8', picks: ['nsdi:m1', null] }] },
  agreeParts: { records: [{ id: 'L-9', picks: ['nsdi:e1', 'nsdi:e2'] }, { id: 'M-1', picks: ['nsdi:e1', 'nsdi:e2'] }] },
  // rule 11: a look-alike has the word the picked name lacks; a look-alike of the picked name spelt otherwise,
  // and one that differs only by a status word, change nothing; one part refused takes the work's other part
  alikeBetter: one('N-1', 'nsdi:alike1', { alike: [{ core: 'Rimpa Kharkhari', alikes: ['Rimpa Kharkhary High School'] }] }),
  alikeSame: one('N-2', 'nsdi:alike2', { alike: [{ core: 'Kharkhari', alikes: ['Kharkhary High School', 'Kharkhari Govt. High School'] }] }),
  alikeOnePart: { records: [{ id: 'N-3', picks: ['nsdi:alike3', 'nsdi:alike4'], alike: [undefined, { core: 'Kharkhari Dr Rimpa', alikes: ['Kharkhari Dr. Rimpa High School'] }] }] },
  // (the readers' phrase has no word the list's name lacks, and the look-alike adds one: no refusal)
  alikeLonger: one('N-4', 'nsdi:alike5', { alike: [{ core: 'Kharkhari', alikes: ['Kharkhari Rimpa High School'] }] }),
  // (the picked name has a word the readers' phrase lacks, the look-alike has none)
  alikeReversed: one('N-5', 'nsdi:alike6', { alike: [{ core: 'Kharkhari', names: ['Rimpa Kharkhari High School'], alikes: ['Kharkhari High School'] }] }),
  // rule 12: the location words name another district; that one and the work's own; a district named like
  // the work's own union; a name of two districts
  districtElsewhere: one('O-1', 'nsdi:d1', { where: ['Rampur, Baliadanga'] }),
  districtOwnToo: one('O-2', 'nsdi:d2', { where: ['Rampur, Kolaganj, Baliadanga'] }),
  districtLikeUnion: one('O-3', 'nsdi:d4', { where: ['Dighi, Other'], places: [[3, 'u-dighi']] }),
  districtTwoNamed: one('O-4', 'nsdi:d3', { where: ['Twinpur'] }),
};
const names = Object.keys(WORKS);
const workId = (name: string) => names.indexOf(name) + 1;

type Row = {
  work_id: string; part: number; n_parts: number; record_id: string; feature_id: string; list: string; licence: string;
  place_id: string; union_id: string | null; upazila_id: string; district_id: string; how: Record<string, unknown>; own_point: boolean;
};
type World = {
  would: Row[]; about: Row[];
  step37: { record_id: string; feature_id: string }[];
  placements: object[]; parts: object[];
  nearCentre: { feature_id: string }[];
};
class Rollback extends Error {}

/** Builds the mock tables, runs `body`, and rolls everything back. */
async function inWorld(body: (tx: Sql) => Promise<void>): Promise<void> {
  await db.begin(async (t) => {
    const tx = t as unknown as Sql;
    await tx`create extension if not exists postgis`;
    for (const s of ['pub_next', 'bld', 'gz']) await tx`create schema ${tx(s)}`;
    for (const f of aboutRules) await tx.unsafe(f);

    await tx`create table pub_next.place (place_id text primary key, tier text, name_en text, name_bn text, geom geometry, status text default 'current', centre geometry)`;
    await tx`insert into pub_next.place values
      ('u-rampur', 'union', 'Rampur', 'রামপুর', st_makeenvelope(90.000, 23.000, 90.010, 23.010, 4326)),
      ('u-kashipur', 'union', 'Kashipur', 'কাশীপুর', st_makeenvelope(90.010, 23.000, 90.020, 23.010, 4326)),
      ('u-dighi', 'union', 'Dighi', 'দিঘি', st_makeenvelope(91.000, 23.000, 91.010, 23.010, 4326)),
      ('z-sadar', 'upazila', 'Sadar', 'সদর', st_makeenvelope(89.900, 22.900, 90.100, 23.100, 4326)),
      ('z-other', 'upazila', 'Other', 'অন্য', st_makeenvelope(90.900, 22.900, 91.100, 23.100, 4326)),
      ('m-town', 'pourashava', 'Town', 'টাউন', st_makeenvelope(90.050, 23.050, 90.060, 23.060, 4326)),
      ('d-x', 'district', 'X', 'এক্স', null)`;
    await tx`create table bld.place_up (place_id text primary key, tier text, union_id text, upazila_id text, district_id text)`;
    await tx`insert into bld.place_up values ('u-rampur', 'union', 'u-rampur', 'z-sadar', 'd-x'), ('u-kashipur', 'union', 'u-kashipur', 'z-sadar', 'd-x'),
      ('u-dighi', 'union', 'u-dighi', 'z-other', 'd-x'), ('z-sadar', 'upazila', null, 'z-sadar', 'd-x'), ('z-other', 'upazila', null, 'z-other', 'd-x'),
      ('m-town', 'pourashava', 'm-town', 'z-sadar', 'd-x'), ('d-x', 'district', null, null, 'd-x')`;
    // the places' names as step 10 writes them (dm_norm); districts d-y and d-z are elsewhere, and "Twinpur"
    // is the name of two districts
    await tx`create table pub_next.place_alias (alias_norm text, place_id text, alias text, lang text, source text, tier text)`;
    await tx`insert into pub_next.place_alias values ('rampur', 'u-rampur', 'Rampur', 'en', 'name', 'union'), ('kasipur', 'u-kashipur', 'Kashipur', 'en', 'name', 'union'),
      ('dighi', 'u-dighi', 'Dighi', 'en', 'name', 'union'), ('sadar', 'z-sadar', 'Sadar', 'en', 'name', 'upazila'), ('other', 'z-other', 'Other', 'en', 'name', 'upazila'),
      ('kolaganj', 'd-x', 'Kolaganj', 'en', 'name', 'district'), ('baliadanga', 'd-y', 'Baliadanga', 'en', 'name', 'district'),
      ('dighi', 'd-z', 'Dighi', 'en', 'name', 'district'), ('twinpur', 'd-y', 'Twinpur', 'en', 'name', 'district'), ('twinpur', 'd-z', 'Twinpur', 'en', 'name', 'district')`;
    await tx`create table bld.place_centre (place_id text, tier text, c geometry)`;
    await tx`insert into bld.place_centre values ('u-rampur', 'union', st_point(90.005, 23.009, 4326))`;

    await tx`create table gz.source (source_id text primary key, licence text not null, title text not null)`;
    await tx`insert into gz.source values ('osm', 'ODbL-1.0', 'OpenStreetMap'), ('nsdi', 'nsdi-none', 'NSDI named points'), ('dghs_loc', 'dghs-site', 'DGHS coordinates'),
      ('deshmap_pin', 'public_record', 'Typed pins'), ('lged_edu', 'hdx-other', 'LGED school survey')`;
    await tx`create table gz.feature (feature_id text primary key, source_id text, kind text, site_ok boolean, name_en text, name_bn text, village text,
               geom geometry, pt geometry(Point, 4326), ext_ids jsonb, union_id text, upazila_id text, district_id text, admin_conflict boolean, flags text[])`;
    let i = 0;
    for (const [id, f] of Object.entries(F)) {
      // spread over Rampur, about 50 m apart, away from the centre
      const [x, y] = f.at ?? [90.001 + 0.0005 * (i % 14), 23.001 + 0.0005 * Math.floor(i / 14)];
      i++;
      await tx`insert into gz.feature values (${id}, ${id.split(':')[0]}, ${f.kind ?? 'school_secondary'}, ${f.siteOk ?? true}, ${`Name ${id.split(':')[1]}`}, 'নাম', 'Kharkhari',
        null, st_point(${x}, ${y}, 4326), ${f.ext ? tx.json(f.ext as never) : null}, ${f.union === undefined ? 'u-rampur' : f.union}, ${f.upazila ?? 'z-sadar'}, 'd-x', ${f.conflict ?? false}, ${f.flags ?? []})`;
      if (f.geom === 'null') await tx`update gz.feature set geom = st_buffer(pt, 0.01), pt = null where feature_id = ${id}`;
      else await tx.unsafe(`update gz.feature set geom = ${f.geom ?? 'pt'} where feature_id = '${id}'`);
    }

    await tx`create table pub_next.record (record_id text primary key, work_id bigint, title_en text, title_bn text)`;
    await tx`create table pub_next.work (work_id bigint primary key, site_kind text)`;
    await tx`create table bld.record_place (record_id text, precision smallint, place_id text, geom geometry, evidence text, confidence text, source text,
               differs_from_office boolean, office_district_id text, method text, feature_id text, licence text, role text, how jsonb)`;
    await tx`create table pub_next.work_place (work_id bigint, seq smallint, precision smallint, place_id text, district_id text, upazila_id text, union_id text, primary key (work_id, seq))`;
    // the candidates' table is made by step 37 itself; filled as step 36 would
    const s37 = step('37_loc_agent.sql');
    await tx.unsafe(s37.slice(0, s37.indexOf('select etl.loc_hash_candidates')));
    const ids: string[] = [];
    for (const name of names) {
      const w = WORKS[name];
      await tx`insert into pub_next.work values (${workId(name)}, ${w.kind === undefined ? 'site' : w.kind})`;
      for (const r of w.records) {
        ids.push(r.id);
        await tx`insert into pub_next.record values (${r.id}, ${workId(name)}, ${r.title ?? SITE.work.title_en})`;
        for (const [p, place] of r.places ?? [[3, 'u-rampur']]) await tx`insert into bld.record_place (record_id, precision, place_id, office_district_id) values (${r.id}, ${p}, ${place}, 'd-x')`;
        for (const [n, pick] of r.picks.entries()) {
          const a = r.alike?.[n];
          const payload = { ...SITE, work: { ...SITE.work, title_en: r.title ?? SITE.work.title_en, title_bn: null, location_words: r.where ?? SITE.work.location_words },
                            candidates: [{ ...SITE.candidates[0], feature_id: pick ?? 'nsdi:none', names: a?.names ?? SITE.candidates[0].names }],
                            ...(a ? { phrase: { ...SITE.phrase, core: a.core }, alikes: a.alikes.map((name) => ({ name, list: 'banbeis' })) } : {}) };
          await tx`insert into pub_next.loc_candidate (record_id, work_id, task, part, n_parts, priority, payload)
                   values (${r.id}, ${r.id}, 'site', ${r.picks.length === 1 ? 0 : n + 1}, ${r.picks.length}, 1, ${tx.json(payload as never)})`;
        }
      }
      // the work's places: given, or its records' own
      const places = w.places ?? [...new Set(w.records.flatMap((r) => r.places ?? [[3, 'u-rampur'] as [number, string]]).map((p) => p.join(' ')))].map((p) => p.split(' ') as unknown as [number, string]);
      for (const [n, [p, place]] of places.entries())
        await tx`insert into pub_next.work_place select ${workId(name)}, ${n + 1}, ${Number(p)}, ${place}, district_id, upazila_id, union_id from bld.place_up where place_id = ${place}`;
    }
    await tx`create table pub_next.record_place as select record_id, precision, place_id, method, feature_id from bld.record_place`;

    await tx`select etl.loc_hash_candidates('pub_next.loc_candidate')`;
    const hashes = await tx<{ record_id: string; part: number; input_hash: string }[]>`select record_id, part, input_hash from pub_next.loc_candidate`;
    for (const r of Object.values(WORKS).flatMap((w) => w.records))
      for (const [n, pick] of r.picks.entries()) {
        const h = r.stale ? '0'.repeat(32) : hashes.find((x) => x.record_id === r.id && x.part === (r.picks.length === 1 ? 0 : n + 1))!.input_hash;
        for (const [k, a] of (r.answers ?? [pick, pick]).entries())
          await tx`insert into app.loc_answer (record_id, input_hash, task, session_label, pick, feature_id, reason, model, prompt_version)
                   values (${r.id}, ${h}, 'site', ${`s-${k}`}, ${a ? 'c123' : 'none'}, ${a}, ${a ? 'name_and_type_match' : 'type_mismatch'}, 'test', ${LOC_PROMPT_VERSION})`;
      }
    await body(tx);
    throw new Rollback();
  }).catch((e) => {
    if (!(e instanceof Rollback)) throw e;
  });
}

async function openGate(tx: Sql, method: string) {
  const [e] = await tx<{ eval_id: string }[]>`insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, passed, note)
               values (${method}, 'about.int.test', 1, 1, true, 'test only, rolled back') returning eval_id`;
  await tx`update app.loc_gate set enabled = true, last_eval_id = ${e.eval_id}, changed_by = 'about.int.test' where method = ${method}`;
}

/** Step 65 (and step 37 before it, in the build's order) with the gates open or closed. */
async function run(o: { open?: boolean; agentSite?: boolean; lists?: string[] } = {}): Promise<World> {
  let out!: World;
  await inWorld(async (tx) => {
    if (o.open) await openGate(tx, 'agent_site_about');
    if (o.agentSite) await openGate(tx, 'agent_site');
    if (o.lists) await tx`update app.loc_gate set threshold = jsonb_set(threshold, '{lists}', ${tx.json(o.lists)}) where method = 'agent_site_about'`;
    await tx.unsafe(step('37_loc_agent.sql'));
    await tx.unsafe(step('65_about_here.sql'));
    const rows = (t: string) => tx<Row[]>`select a.work_id, a.part, a.n_parts, a.record_id, a.feature_id, a.list, a.licence, a.place_id, a.union_id, a.upazila_id, a.district_id, a.how,
                                              st_equals(a.geom, f.pt) as own_point
                                         from ${tx(t)} a join gz.feature f using (feature_id) order by a.work_id, a.part`;
    out = {
      would: [...(await rows('bld.about_would'))],
      about: [...(await rows('pub_next.work_about'))],
      step37: [...(await tx<{ record_id: string; feature_id: string }[]>`select record_id, feature_id from bld.record_place where method = 'agent_site' order by 1, 2`)],
      placements: [...(await tx<object[]>`select * from etl.loc_site_placements('pub_next.loc_candidate') order by record_id, part`)],
      parts: [...(await tx<object[]>`select * from etl.about_placements('pub_next.loc_candidate') order by record_id, part`)],
      nearCentre: [...(await tx<{ feature_id: string }[]>`select feature_id from gz.feature where pt is not null and etl.near_place_centre(pt, 'bld.place_centre')`)],
    };
  });
  return out;
}

const of = (rows: Row[], name: string) => rows.filter((r) => Number(r.work_id) === workId(name)).map((r) => `${r.record_id}/${r.part} ${r.feature_id}`);
let closed: World;
let open: World;

beforeAll(async () => {
  await db`create schema if not exists etl`;
  await db.unsafe(build('loc_agent_rules.sql'));
  closed = await run();
  open = await run({ open: true });
}, 120_000);
afterAll(async () => {
  await db.end();
});

describe('step 65 (65_about_here.sql)', () => {
  it('while the gate is closed makes the would-draw rows and an empty work_about', () => {
    expect(closed.about).toEqual([]);
    expect(closed.would.length).toBeGreaterThan(0);
  });

  it('while the gate is open makes one marker row per would-draw row, the same rows', () => {
    expect(open.about).toEqual(open.would);
    expect(open.would).toEqual(closed.would);
  });

  it('gives a marker to exactly these works', () => {
    const got = [...new Set(closed.would.map((r) => names[Number(r.work_id) - 1]))];
    expect(got).toEqual(['nsdi', 'osm', 'dghs', 'offCentre', 'shed', 'unionIn', 'townIn', 'upazilaIn', 'upazila', 'twoUnions', 'sameSchoolA', 'sameSchoolB', 'noKind', 'twoParts', 'agree', 'agreeParts', 'alikeSame', 'alikeLonger',
      'districtOwnToo', 'districtLikeUnion', 'districtTwoNamed']);
  });

  it('stops when the table of place centres is empty', async () => {
    await expect(inWorld(async (tx) => {
      await tx`delete from bld.place_centre`;
      await tx.unsafe(step('65_about_here.sql'));
    })).rejects.toThrow(/bld\.place_centre is empty/);
  });

  it('stops when no district has a name of its own (rule 12 cannot be judged)', async () => {
    await expect(inWorld(async (tx) => {
      // (left: only a name two districts share)
      await tx`delete from pub_next.place_alias where tier = 'district' and alias_norm <> 'twinpur'`;
      await tx.unsafe(step('65_about_here.sql'));
    })).rejects.toThrow(/no district names, so rule 12/);
  });

  it('makes both tables, empty, when the gazetteer is not loaded', async () => {
    await inWorld(async (tx) => {
      await openGate(tx, 'agent_site_about');
      await tx`drop schema gz cascade`;
      await tx.unsafe(step('65_about_here.sql'));
      expect([...(await tx`select (select count(*)::int from bld.about_would) as would, (select count(*)::int from pub_next.work_about) as about`)]).toEqual([{ would: 0, about: 0 }]);
    });
  });

  it('leaves every other table row for row as it was, gate closed or open', async () => {
    for (const open of [false, true])
      await inWorld(async (tx) => {
        const sums = async () => {
          const out: Record<string, string> = {};
          for (const { t } of await tx<{ t: string }[]>`select table_schema || '.' || table_name as t from information_schema.tables
                                                         where table_schema in ('pub_next', 'bld', 'gz', 'app') and table_type = 'BASE TABLE' order by 1`)
            out[t] = (await tx<{ h: string }[]>`select count(*) || ' ' || md5(coalesce(string_agg(x::text, chr(10) order by x::text), '')) as h from ${tx(t)} x`)[0].h;
          return out;
        };
        if (open) await openGate(tx, 'agent_site_about');
        const before = await sums();
        expect(Object.keys(before)).toContain('pub_next.work_place');
        await tx.unsafe(step('65_about_here.sql'));
        const { 'bld.about_would': would, 'pub_next.work_about': about, ...rest } = await sums();
        expect(rest).toEqual(before);
        expect(Number(would.split(' ')[0])).toBeGreaterThan(0);
        expect(Number(about.split(' ')[0]) > 0).toBe(open);
      });
  });

  it('writes only its own two tables', () => {
    const written = [...build('65_about_here.sql').replace(/--.*$/gm, '').matchAll(/\b(?:insert into|update|delete from|truncate(?: table)?|alter table|create table(?: if not exists)?|drop table(?: if exists)?|on)\s+((?:pub_next|pub|bld|app|gz|src)\.\w+)/gi)].map((m) => m[1]);
    expect([...new Set(written)].sort()).toEqual(['bld.about_would', 'pub_next.work_about']);
  });
});

describe('etl.about_rows', () => {
  it('rule 1: two readers who agree, on the current item', () => {
    for (const w of ['oneReader', 'disagree', 'noSite', 'staleHash']) expect(of(closed.would, w), w).toEqual([]);
  });

  it('rule 2: never a typed pin, LGED\'s survey or a copy of it', () => {
    for (const w of ['typedPin', 'lgedSurvey', 'lgedTag', 'lgedNameTag']) expect(of(closed.would, w), w).toEqual([]);
    expect(closed.would.map((r) => r.list).filter((l) => !['nsdi', 'osm', 'dghs_loc'].includes(l))).toEqual([]);
  });

  it('rule 2: only the lists the gate names (decision D1 without a code change)', async () => {
    const w = await run({ open: true, lists: ['nsdi', 'osm'] });
    expect(of(w.about, 'dghs')).toEqual([]);
    expect(of(w.about, 'nsdi')).toEqual(['A-1/0 nsdi:in']);
    expect((await run({ open: true, lists: [] })).would).toEqual([]);
  });

  it('rule 3: a site, unflagged, with a point of the list\'s own (no outline)', () => {
    for (const w of ['flagDuplicate', 'flagCoarse', 'flagCentre', 'adminConflict', 'notSite', 'gone', 'noPoint', 'outline']) expect(of(closed.would, w), w).toEqual([]);
  });

  it('rule 4: not on a place centre, as etl.near_place_centre says', () => {
    expect(closed.nearCentre.map((r) => r.feature_id)).toEqual(['nsdi:oncentre']);
    expect(of(closed.would, 'onCentre')).toEqual([]);
    expect(of(closed.would, 'offCentre')).toEqual(['E-2/0 nsdi:offcentre']);
  });

  it('rule 5: not a landmark of a river-bank or highway work; the shed is at the bazar', () => {
    for (const w of ['bank', 'highway']) expect(of(closed.would, w), w).toEqual([]);
    expect(of(closed.would, 'shed')).toEqual(['F-3/0 nsdi:bazar']);
  });

  it('rule 6: inside the outline of the work\'s finest place, with no allowance', () => {
    expect(of(closed.would, 'unionIn')).toEqual(['G-10/0 nsdi:unionin']);
    expect(of(closed.would, 'townIn')).toEqual(['G-12/0 nsdi:townin']);
    expect(of(closed.would, 'upazilaIn')).toEqual(['G-14/0 nsdi:upazilain']);
    for (const w of ['unionOut', 'townOut', 'upazilaOut', 'near']) expect(of(closed.would, w), w).toEqual([]);
  });

  it('rule 6: and in or near the best place of the record', () => {
    expect(of(closed.would, 'upazila')).toEqual(['G-3/0 nsdi:h1']);
    for (const w of ['far', 'otherUpazila', 'finerWork', 'movedWork', 'recordElsewhere', 'districtOnly']) expect(of(closed.would, w), w).toEqual([]);
  });

  it('rule 7: one feature for two unions marks neither; two works at one school are fine', () => {
    for (const w of ['sharedA', 'sharedB', 'sharedRecA', 'sharedRecB', 'sharedWorkA', 'sharedWorkB']) expect(of(closed.would, w), w).toEqual([]);
    for (const w of ['sameSchoolA', 'sameSchoolB']) expect(of(closed.would, w), w).toHaveLength(1);
  });

  it('rule 7: counts every agreed pick, also one the other rules refuse for its own record', () => {
    for (const w of ['threeA', 'threeB', 'threeC', 'halfPickA', 'halfPickB', 'pinOnlyA', 'pinOnlyB']) expect(of(closed.would, w), w).toEqual([]);
  });

  it('rule 8: never beside a pin or a line, whichever step gave it', () => {
    for (const w of ['pinned', 'roadLine', 'pinnedRecord']) expect(of(closed.would, w), w).toEqual([]);
  });

  it('rule 8: a pin step 37 itself gives the record leaves no marker', async () => {
    await inWorld(async (tx) => {
      await tx`insert into pub_next.record_place (record_id, precision, place_id, method) values ('A-1', 1, 'u-rampur', 'agent_site')`;
      await tx`update pub_next.work_place set seq = 2 where work_id = ${workId('nsdi')}`;
      await tx`insert into pub_next.work_place values (${workId('nsdi')}, 1, 1, 'u-rampur', 'd-x', 'z-sadar', 'u-rampur')`;
      expect([...(await tx`select * from etl.about_rows('pub_next.loc_candidate') where work_id = ${workId('nsdi')}`)]).toEqual([]);
    });
  });

  it('rule 9: no purchase', () => {
    expect(of(closed.would, 'purchase')).toEqual([]);
    expect(of(closed.would, 'noKind')).toHaveLength(1);
  });

  it('rule 10: every institution of the work or none', () => {
    expect(of(closed.would, 'twoParts')).toEqual(['K-1/1 nsdi:p1', 'K-1/2 nsdi:p2']);
    for (const w of ['halfAgreed', 'halfRefused', 'oneForBoth']) expect(of(closed.would, w), w).toEqual([]);
  });

  it('rule 10: two records of one work: one marker when they agree, none when they differ', () => {
    expect(of(closed.would, 'agree')).toEqual(['L-1/0 nsdi:agree']);
    expect(of(closed.would, 'agreeParts')).toEqual(['L-9/1 nsdi:e1', 'L-9/2 nsdi:e2']);
    for (const w of ['differ', 'differRefused', 'differentParts']) expect(of(closed.would, w), w).toEqual([]);
  });

  it('rule 11: no marker where a look-alike fits the words the readers were asked about better', () => {
    for (const w of ['alikeBetter', 'alikeOnePart', 'alikeReversed']) expect(of(closed.would, w), w).toEqual([]);
    expect(of(closed.would, 'alikeSame')).toEqual(['N-2/0 nsdi:alike2']);
    expect(of(closed.would, 'alikeLonger')).toEqual(['N-4/0 nsdi:alike5']);
  });

  it("rule 12: no marker where the location words name another district and not the marker's own", () => {
    expect(of(closed.would, 'districtElsewhere')).toEqual([]);
    expect(of(closed.would, 'districtOwnToo')).toEqual(['O-2/0 nsdi:d2']);
    // (a district named like the work's own union does not count; nor a name of two districts)
    expect(of(closed.would, 'districtLikeUnion')).toEqual(['O-3/0 nsdi:d4']);
    expect(of(closed.would, 'districtTwoNamed')).toEqual(['O-4/0 nsdi:d3']);
  });

  it('reads the parts of a work as etl.loc_site_placements does', () => {
    // every column of both, by name
    expect(closed.placements.length).toBeGreaterThan(20);
    expect(Object.keys(closed.placements[0]).sort()).toEqual(['feature_id', 'input_hash', 'labels', 'n_parts', 'part', 'record_id']);
    expect(closed.parts).toEqual(closed.placements);
  });

  it('carries the list\'s own point, its licence and the place the marker lies in', () => {
    expect(closed.would.every((r) => r.own_point)).toBe(true);
    const row = (w: string) => closed.would.find((r) => Number(r.work_id) === workId(w))!;
    expect(row('osm')).toMatchObject({ list: 'osm', licence: 'ODbL-1.0', place_id: 'u-rampur', union_id: 'u-rampur', upazila_id: 'z-sadar', district_id: 'd-x', part: 0, n_parts: 1 });
    expect(row('twoUnions')).toMatchObject({ place_id: 'u-rampur', union_id: 'u-rampur' });
    expect(row('upazila')).toMatchObject({ place_id: 'z-sadar', union_id: null, upazila_id: 'z-sadar' });
  });

  it('says how without a coordinate or an id', () => {
    expect(closed.would[0].how).toEqual({
      method: 'agent_site_about', part: 0, parts: 1, readers: 2, prompt_version: LOC_PROMPT_VERSION,
      feature: { name_en: 'Name in', name_bn: 'নাম', kind: 'school_secondary', union: 'Rampur', union_bn: 'রামপুর', upazila: 'Sadar', upazila_bn: 'সদর',
                 village: 'Kharkhari', source: 'nsdi', source_title: 'NSDI named points' },
    });
    for (const r of closed.would) {
      expect(JSON.stringify(r.how)).not.toMatch(/\d{2}\.\d{4,}/);
      expect(JSON.stringify(r.how)).not.toMatch(/"id":/);
      expect(JSON.stringify(r.how)).not.toContain(r.feature_id);
    }
  });
});

describe('same rule as step 37', () => {
  it('every agent_site pin of step 37 would be a marker too, but for the rules only a marker has', async () => {
    const both = await run({ open: true, agentSite: true });
    const key = (r: { record_id: string; feature_id: string }) => `${r.record_id} ${r.feature_id}`;
    const about = new Set(both.would.map(key));
    expect(both.step37.length).toBeGreaterThan(20);
    // step 37 runs before works exist and reads neither the place centres nor the gate's lists
    expect(both.step37.map(key).filter((k) => !about.has(k))).toEqual([
      'C-1 deshmap_pin:1', // rule 2: another work's typed pin
      'D-4 dghs_loc:conflict', // rule 3: the list's own upazila contradicts its point
      'D-8 osm:outline', // section 5: an outline and no point
      'E-1 nsdi:oncentre', // rule 4
      'G-1 nsdi:near', 'G-11 nsdi:unionout', 'G-13 nsdi:townout', 'G-15 nsdi:upazilaout', // rule 6: 37 allows 2 km, and reads the gazetteer's ids
      'G-5 nsdi:finer', 'G-6 nsdi:moved', 'G-7 nsdi:lost', // rule 6 on the work's place
      'H-10 nsdi:three', 'H-11 nsdi:three', 'H-13 nsdi:halfpick', 'H-15 nsdi:pinonly', // rule 7 over every agreed pick
      'H-7 nsdi:sharedwork', 'H-8 nsdi:sharedwork', // rule 7 on the works' places
      'I-2 nsdi:road', // rule 8: step 52's line
      'J-1 nsdi:goods', // rule 9
      'K-3 nsdi:oncentre', 'K-3 nsdi:r1', // rule 10 with rule 4
      'L-2 nsdi:agree', // rule 10: one marker for two records
      'L-3 nsdi:x1', 'L-4 nsdi:x2', 'L-5 nsdi:t1', 'L-6 deshmap_pin:1', 'L-7 nsdi:m1', // rule 10: the work's records differ
      'M-1 nsdi:e1', 'M-1 nsdi:e2', // rule 10: one marker for two records
      'N-1 nsdi:alike1', 'N-3 nsdi:alike3', 'N-3 nsdi:alike4', 'N-5 nsdi:alike6', // rule 11, and rule 10 with it
      'O-1 nsdi:d1', // rule 12
    ]);
    // and no marker where step 37 would refuse the site
    const pins = new Set(both.step37.map(key));
    expect([...about].filter((k) => !pins.has(k))).toEqual([]);
  });
});

describe('the nightly checks (etl/check/about.ts)', () => {
  type Result = { name: string; value: number | string; ok: boolean; note?: string; notice?: boolean };
  const check = async (tx: Sql, schema = 'pub_next'): Promise<Result[]> => {
    const out: Result[] = [];
    await aboutChecks(async (q) => [...(await tx.unsafe(q))], schema, (name, value, _expected, ok, note) => out.push({ name, value, ok, note }),
      (line) => out.push({ name: line, value: '', ok: true, notice: true }));
    return out;
  };
  const notices = (rs: Result[]) => rs.filter((r) => r.notice).map((r) => r.name);
  const failed = (rs: Result[]) => rs.filter((r) => !r.ok).map((r) => r.name);
  const built = (o: { open: boolean }, body: (tx: Sql) => Promise<void>) => inWorld(async (tx) => {
    if (o.open) await openGate(tx, 'agent_site_about');
    await tx.unsafe(step('65_about_here.sql'));
    await body(tx);
  });

  it('hold with the gate closed (an empty table) and open', async () => {
    for (const open of [false, true])
      await built({ open }, async (tx) => {
        const rs = await check(tx);
        expect(failed(rs)).toEqual([]);
        expect(rs.map((r) => r.name)).toEqual([...ABOUT_CHECKS.map((c) => c.label), 'bld.about_would made by step 65', ...(open ? [ABOUT_SAME_CHECK] : []), 'about-here markers by list', 'about-here markers the rules allow, by list (whatever the gate says)']);
        expect(rs.at(-2)!.value === '0').toBe(!open);
        expect(rs.at(-1)!.value).toMatch(/^dghs_loc 1, nsdi \d+, osm 1$/);
      });
  });

  it('a pub from before step 65 is "not built yet"; a new build without the table fails', async () => {
    await inWorld(async (tx) => {
      expect(await check(tx)).toMatchObject([{ name: 'about-here markers (work_about)', value: 'missing', ok: false }]);
      expect(await check(tx, 'pub')).toMatchObject([{ name: 'about-here markers (work_about)', value: 'not built yet', ok: true }]);
    });
  });

  it('without the gazetteer a marker, published or kept back, fails every check that reads it', async () => {
    for (const open of [false, true])
      await built({ open }, async (tx) => {
        await tx`drop schema gz cascade`;
        const labels = ABOUT_CHECKS.filter((c) => c.needs?.includes('gz')).map((c) => c.label);
        const rs = await check(tx);
        expect(failed(rs)).toEqual(open ? labels : []);
        expect(notices(rs)).toHaveLength(open ? 0 : labels.length);
        if (!open) expect(notices(rs)[0]).toContain('cannot be read: no gz');
      });
  });

  const id = workId;
  const FAR = "about-here markers outside the work's finest place, or far outside their record's";
  const FACTS = '"about here" facts holding coordinates, a feature id, a reader or a key not theirs';
  const ALIKE = "about-here markers where a look-alike fits the work's words better than the institution";
  const DISTRICT = 'about-here markers whose location words name another district';
  const sibling = `insert into pub_next.record values ('Z-2', ${id('nsdi')});
      insert into pub_next.loc_candidate (record_id, work_id, task, part, n_parts, priority, payload, input_hash) values ('Z-2', 'Z-2', 'site'`;
  const siblingAnswers = `insert into app.loc_answer (record_id, input_hash, task, session_label, pick, feature_id, reason, model, prompt_version)
      select 'Z-2', repeat('e', 32), 'site', l, 'c123', 'nsdi:one', 'name_and_type_match', 'test', '${LOC_PROMPT_VERSION}' from unnest(array['s-0', 's-1']) l`;
  /** [the check that must fail, and no other; what is broken] */
  const breaks = (A: string): [string, string][] => [
    ['about-here markers while the about-here gate is closed', `update app.loc_gate set enabled = false where method = 'agent_site_about'`],
    ['about-here markers without two agreeing readers on the current hash', `delete from app.loc_answer where record_id = 'A-1' and session_label = 's-1'`],
    ['about-here markers without two agreeing readers on the current hash', `update pub_next.loc_candidate set input_hash = repeat('0', 32) where record_id = 'A-1'`],
    ['about-here markers without two agreeing readers on the current hash', `update ${A} set part = 2 where work_id = ${id('nsdi')}`],
    ['about-here markers from an excluded list', `update app.loc_gate set threshold = jsonb_set(threshold, '{lists}', '["nsdi","osm"]') where method = 'agent_site_about'`],
    ['about-here markers from an excluded list', `update gz.feature set ext_ids = '{"source_name":"LGED"}' where feature_id = 'osm:in'`],
    ['about-here markers from an excluded list', `update ${A} set list = 'osm' where work_id = ${id('nsdi')}`],
    ['about-here markers on works drawn exactly', `insert into pub_next.work_place values (${id('nsdi')}, 9, 2, 'u-rampur', 'd-x', 'z-sadar', 'u-rampur')`],
    // a second record of the work, with a pin that never reached the work's places
    ['about-here markers of works with a pin or line on any of their records', `insert into pub_next.record values ('Z-1', ${id('nsdi')}); insert into pub_next.record_place values ('Z-1', 1, 'u-rampur')`],
    ['about-here markers on purchases, or on no work', `update pub_next.work set site_kind = 'purchase' where work_id = ${id('nsdi')}`],
    ['about-here markers on purchases, or on no work', `delete from pub_next.work where work_id = ${id('nsdi')}`],
    ['about-here markers within 30 m of a place centre', `update pub_next.place set centre = (select pt from gz.feature where feature_id = 'nsdi:in') where place_id = 'u-dighi'`],
    ['about-here markers without their list, licence, feature or facts, or not a point', `alter table ${A} alter licence drop not null; update ${A} set licence = null where work_id = ${id('nsdi')}`],
    ['about-here markers without their list, licence, feature or facts, or not a point', `update ${A} set how = how #- '{feature,kind}' where work_id = ${id('nsdi')}`],
    ["about-here markers not at their feature's own point", `update ${A} set geom = st_translate(geom, 0.00001, 0) where work_id = ${id('nsdi')}`],
    ['about-here markers whose feature is gone, flagged, not a site or only an outline', `update gz.feature set flags = '{coarse_point}' where feature_id = 'nsdi:in'`],
    ['about-here markers whose feature is gone, flagged, not a site or only an outline', `update gz.feature set site_ok = false where feature_id = 'nsdi:in'`],
    ['about-here markers whose feature is gone, flagged, not a site or only an outline', `update gz.feature set admin_conflict = true where feature_id = 'nsdi:in'`],
    ['about-here markers whose feature is gone, flagged, not a site or only an outline', `update gz.feature set geom = st_buffer(pt, 0.0002) where feature_id = 'nsdi:in'`],
    ['about-here markers whose feature is gone, flagged, not a site or only an outline', `delete from gz.feature where feature_id = 'nsdi:in'`],
    ['about-here markers where the landmark rule holds', `update pub_next.record set title_en = 'River bank protection work of Kalipur River at Rampur Bazar' where record_id = 'F-3'`],
    // the union 3 km away; the marker in an upazila that does not hold it; a place not the work's own
    [FAR, `update pub_next.place set geom = st_translate(geom, 0.045, 0) where place_id = 'u-rampur'`],
    [FAR, `update pub_next.place set geom = st_translate(geom, 1, 0) where place_id = 'z-sadar'`],
    [FAR, `update pub_next.work_place set place_id = 'u-kashipur' where work_id = ${id('nsdi')}`],
    // another record that agreed on the feature, itself without a marker, names another place; the works' places differ
    ['about-here features marking works whose places differ', `update pub_next.record_place set place_id = 'z-sadar', precision = 4 where record_id = 'H-4'; delete from ${A} where work_id = ${id('sameSchoolB')}`],
    ['about-here features marking works whose places differ', `update pub_next.work_place set place_id = 'z-sadar', precision = 4 where work_id = ${id('sameSchoolB')}; update ${A} set place_id = 'z-sadar' where work_id = ${id('sameSchoolB')}`],
    ['about-here works with only some of their parts', `delete from ${A} where work_id = ${id('twoParts')} and part = 2`],
    [FACTS, `update ${A} set how = how || '{"at":"90.123456"}' where work_id = ${id('nsdi')}`],
    [FACTS, `update ${A} set how = jsonb_set(how, '{feature,id}', '"x"') where work_id = ${id('nsdi')}`],
    [FACTS, `update ${A} set how = how || '{"ref":"nsdi:in"}' where work_id = ${id('nsdi')}`],
    // a marker moved to another work of the same union
    ["about-here markers whose record is not one of the work's", `update ${A} set work_id = ${id('noSite')} where work_id = ${id('nsdi')}`],
    // rule 10: a part dropped and the count rewritten; a sibling record that agreed on another institution,
    // or that names two
    ['about-here markers the readings of the work contradict', `delete from ${A} where work_id = ${id('twoParts')} and part = 2; update ${A} set n_parts = 1 where work_id = ${id('twoParts')}`],
    ['about-here markers the readings of the work contradict', `${sibling}, 0, 1, 1, '{}', repeat('e', 32)); ${siblingAnswers}`],
    ['about-here markers the readings of the work contradict', `${sibling}, 1, 2, 1, '{}', repeat('e', 32))`],
    // rule 6: 9 m outside, at each tier (the outline pulled in by 18 m); a place with no outline
    [FAR, `update pub_next.place set geom = st_makeenvelope(90.000, 23.000, 90.010, 23.0098374, 4326) where place_id = 'u-rampur'`],
    [FAR, `update pub_next.place set geom = st_makeenvelope(90.050, 23.050, 90.060, 23.0598374, 4326) where place_id = 'm-town'`],
    [FAR, `update pub_next.place set geom = st_makeenvelope(89.900, 22.900, 90.100, 23.0998374, 4326) where place_id = 'z-sadar'`],
    [FAR, `update pub_next.place set geom = null where place_id = 'm-town'`],
    // rule 6: counted in the upazila while the work has a union far away; the record's own place far away
    [FAR, `update pub_next.work_place set place_id = 'u-dighi' where work_id = ${id('nsdi')}; insert into pub_next.work_place values (${id('nsdi')}, 9, 4, 'z-sadar', 'd-x', 'z-sadar', null); update ${A} set place_id = 'z-sadar', union_id = null where work_id = ${id('nsdi')}`],
    [FAR, `update pub_next.record_place set place_id = 'u-dighi' where record_id = 'A-1'`],
    ["about-here markers whose licence or institution is not the list's", `update ${A} set licence = 'CC0' where work_id = ${id('nsdi')}`],
    ["about-here markers whose licence or institution is not the list's", `update ${A} set how = jsonb_set(how, '{feature,name_en}', '"Another School"') where work_id = ${id('nsdi')}`],
    [FACTS, `update ${A} set how = how || '{"readers":["s-0","s-1"]}' where work_id = ${id('nsdi')}`],
    [FACTS, `update ${A} set how = how || '{"by":"s-0"}' where work_id = ${id('nsdi')}`],
    // rule 11: the item now asks about a name of two words, and a look-alike has both
    [ALIKE, `update pub_next.loc_candidate set payload = payload || '{"phrase":{"text":"Rimpa Kharkhari High School","core":"Rimpa Kharkhari","inst_type":"school_secondary","village":null,"union":null,"ward":null},"alikes":[{"name":"Rimpa Kharkhari High School","list":"banbeis"}]}' where record_id = 'A-1'`],
    // rule 11, the other way: the picked institution's name has a word the phrase lacks, the look-alike not
    [ALIKE, `update pub_next.loc_candidate set payload = jsonb_set(payload, '{candidates,0,names}', '["Rimpa Kharkhari High School"]') || '{"alikes":[{"name":"Kharkhari High School","list":"banbeis"}]}' where record_id = 'A-1'`],
    // rule 12: the item's location words name another district; the work's union loses the name it shares with one
    [DISTRICT, `update pub_next.loc_candidate set payload = jsonb_set(payload, '{work,location_words}', '["Rampur, Baliadanga"]') where record_id = 'A-1'`],
    [DISTRICT, `delete from pub_next.place_alias where place_id = 'u-dighi'`],
    // (no district names: the rule cannot be judged, every marker counts)
    [DISTRICT, `delete from pub_next.place_alias where tier = 'district'`],
  ];

  it('each fails, alone, on data broken for it', async () => {
    expect([...new Set(breaks('').map((b) => b[0]))].sort()).toEqual(ABOUT_CHECKS.map((c) => c.label).sort());
    await built({ open: true }, async (tx) => {
      for (const [label, sql] of breaks('pub_next.work_about')) {
        await tx.unsafe('savepoint broken');
        await tx.unsafe(sql);
        // (the same fault in both tables, as a fault of the rules makes it; else they differ, a check of its own)
        for (const one of sql.split(';').filter((x) => x.includes('pub_next.work_about'))) await tx.unsafe(one.replaceAll('pub_next.work_about', 'bld.about_would'));
        const rs = await check(tx);
        expect(failed(rs), sql).toEqual([label]);
        expect(notices(rs), sql).toEqual([]);
        await tx.unsafe('rollback to savepoint broken');
      }
      expect(failed(await check(tx))).toEqual([]);
    });
  }, 60_000);

  it('while the gate is closed each prints one line on the markers kept back, and blocks nothing', async () => {
    await built({ open: false }, async (tx) => {
      const clean = summarise(await check(tx));
      expect(clean).toMatchObject({ failed: 0, notices: [] });
      const judged = clean.line.split(', ')[0];
      for (const [label, sql] of breaks('bld.about_would').filter((b) => b[0] !== ABOUT_GATE_CHECK)) {
        await tx.unsafe('savepoint broken');
        await tx.unsafe(sql);
        const rs = await check(tx);
        expect(failed(rs), sql).toEqual([]);
        expect(notices(rs), sql).toHaveLength(1);
        expect(notices(rs)[0], sql).toMatch(/^ABOUT-HERE \(gate closed, not blocking\): .+: \d+; work ids \(up to 5\): \d+(, \d+){0,4}$/);
        expect(notices(rs)[0], sql).toContain(`: ${label}: `);
        expect(summarise(rs).line, sql).toBe(`${judged}, 0 failed, 1 ABOUT-HERE not blocking`);
        await tx.unsafe('rollback to savepoint broken');
      }
    });
  }, 60_000);

  it('with the gate open the published rows must be the rows the rules allow, all of them', async () => {
    await built({ open: true }, async (tx) => {
      for (const sql of [
        'truncate pub_next.work_about',
        `delete from pub_next.work_about where work_id > ${id('dghs')}`,
        `delete from bld.about_would where work_id = ${id('nsdi')}`,
        `update pub_next.work_about set district_id = 'd-y' where work_id = ${id('nsdi')}`,
      ]) {
        await tx.unsafe('savepoint broken');
        await tx.unsafe(sql);
        const rs = await check(tx);
        expect(failed(rs), sql).toEqual([ABOUT_SAME_CHECK]);
        expect(summarise(rs).failed, sql).toBe(1);
        await tx.unsafe('rollback to savepoint broken');
      }
    });
  });

  it('names at most five works, each once', async () => {
    await built({ open: false }, async (tx) => {
      await tx`update bld.about_would set geom = st_translate(geom, 0.00001, 0)`;
      const ids = [...(await tx<{ w: string }[]>`select distinct work_id as w from bld.about_would order by 1 limit 5`)].map((r) => r.w);
      const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from bld.about_would`;
      expect(notices(await check(tx))).toEqual([`ABOUT-HERE (gate closed, not blocking): about-here markers not at their feature's own point: ${n}; work ids (up to 5): ${ids.join(', ')}`]);
      expect(ids).toHaveLength(5);
    });
  });

  it('a build without bld.about_would, or with a marker published behind a closed gate, is blocked', async () => {
    await built({ open: false }, async (tx) => {
      await tx`insert into pub_next.work_about select * from bld.about_would limit 1`;
      expect(failed(await check(tx))).toEqual([ABOUT_GATE_CHECK]);
      await tx`truncate pub_next.work_about`;
      await tx`drop table bld.about_would`;
      expect(failed(await check(tx))).toEqual(['bld.about_would made by step 65']);
    });
  });

  it('a marker on a work drawn exactly blocks a new build and is only printed on the live pub; every other check fails there too', async () => {
    await built({ open: true }, async (tx) => {
      const all = breaks('pub_next.work_about');
      const [, drawn] = all.find((b) => b[0] === ABOUT_DRAWN_CHECK)!;
      await tx.unsafe('savepoint broken');
      await tx.unsafe(drawn);
      const next = await check(tx);
      expect(failed(next)).toEqual([ABOUT_DRAWN_CHECK]);
      expect(notices(next)).toEqual([]);
      await tx.unsafe('rollback to savepoint broken');

      await tx`alter schema pub_next rename to pub`;
      expect(summarise(await check(tx, 'pub'))).toMatchObject({ failed: 0, notices: [] });
      for (const [label, sql] of all) {
        await tx.unsafe('savepoint live');
        await tx.unsafe(sql.replaceAll('pub_next.', 'pub.'));
        const rs = await check(tx, 'pub');
        if (label === ABOUT_DRAWN_CHECK) {
          expect(failed(rs)).toEqual([]);
          expect(notices(rs)).toEqual([`ABOUT-HERE (live pub, not blocking): ${label}: 1; the site does not show them; work ids (up to 5): ${id('nsdi')}`]);
          expect(summarise(rs)).toMatchObject({ failed: 0, line: expect.stringContaining(' 0 failed, 1 ABOUT-HERE not blocking') });
        } else {
          expect(failed(rs), sql).toEqual([label]);
          expect(notices(rs), sql).toEqual([]);
        }
        await tx.unsafe('rollback to savepoint live');
      }
    });
  }, 60_000);
});
