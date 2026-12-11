// Pilot of the agent-session path before L2/L3 exist (docs/handoff/40-locate-l4.md): builds real
// unclear items from what the live `pub` holds today and writes them, in the exact shape step 36 will
// write (pub.loc_candidate, payload = src/lib/loc/item.ts PayloadSchema), into the fixture table
// loc_pilot.loc_candidate of the TEST database. pub is only read; nothing is written to deshmap.
//
//   pnpm loc:pilot [--site 20] [--multi 5] [--stretch 10] [--backtest 0]
//
// Candidates come from the one gazetteer-like source pub already has: DeshMap's own pins (P1 rows
// from coordinates the record itself gives, evidence gps_confirmed or gps_text, i.e. the design's
// `deshmap_pin` source), with the institution phrase read from each pinned work's title by a crude
// reader (pilotPhrases below; L2's etl.site_phrase replaces it). Pins of the same work and of works
// with the identical title are left out (they would be the answer itself).
//   site     current works placed at a union (P3) whose title names one institution, with at least one
//            pin of a compatible kind and a close name in the upazila; works whose own typed pin was
//            refused for lying outside the union the text names come first
//   multi    the same for titles naming two or more institutions, every one with a candidate
//   stretch  current works drawn on one LGED road line (P2, a single piece) whose title states a
//            chainage range; the two ends with the class of road each meets, the pins within 500 m
//            and the union each lies in
//   backtest (--backtest N) works with a typed pin of their own (P1, gps_confirmed or gps_text, so
//            past every pin check) whose title names one institution, asked as if unplaced:
//            the coordinates are masked from the texts (renderItem), the work's own pin and pins of
//            identical titles are left out, and the union counts as named only when its name is a
//            word of the title (so "inside" never comes from the pin itself). Written to
//            loc_pilot.loc_backtest with one more column, `truth` = {m: {feature_id: metres from the
//            typed pin}}, which pnpm loc:gate --backtest scores (docs/LOCATE.md "Gates"). A stand-in
//            for L2's back-test set on gazetteer candidates.
// Distances are computed in the database and leave it only as whole metres.

import { parseArgs } from 'node:util';
import type { Sql } from '../src/lib/db/index.ts';
import { inputHash, type Candidate, type Payload, type SitePayload, type StretchPayload } from '../src/lib/loc/item.ts';
import postgres from 'postgres';
import { hasWords } from '../src/lib/loc/validate.ts';
import { openDb, run } from './loc-common.ts';

const KINDS: [string, RegExp][] = [
  ['school_college', /\bschool\s*(?:&|and)\s*college\b/i],
  ['school_secondary', /\b(?:girls'?\s+|boys'?\s+)?(?:high|secondary)\s+school\b/i],
  ['school_primary', /\b(?:govt\.?\s+|government\s+|registered\s+)?primary\s+school\b|\bG\.?P\.?S\b/i],
  ['madrasa', /\b(?:dakhil\s+|alim\s+|fazil\s+|kamil\s+|hafizia\s+)?madras+a?h?\b/i],
  ['college', /\b(?:degree\s+|govt\.?\s+)?college\b/i],
  ['eidgah', /\bei?dgah\b/i],
  ['mosque', /\b(?:jame\s+)?(?:masjid|mosque)\b/i],
  ['temple', /\b(?:mandir|temple)\b/i],
  ['market', /\b(?:bazar|bazaar|haat|hat)\b/i],
  ['community_clinic', /\bcommunity\s+clinic\b/i],
];
const COMPATIBLE: Record<string, string[]> = { school_secondary: ['school_college'], school_college: ['school_secondary', 'college'], college: ['school_college'] };
const STOP = new Set(['of', 'at', 'in', 'under', 'for', 'the', 'and', 'to', 'construction', 'constructing', 'repair', 'repairing', 'renovation', 'improvement',
  'building', 'buildings', 'extension', 'vertical', 'storied', 'boundary', 'wall', 'academic', 'room', 'rooms', 'toilet', 'with', 'from', 'near', 'no', 'name', 'named',
  'development', 'maintenance', 'rehabilitation', 'supply', 'installation', 'gate', 'floor', 'shed', 'road', 'work', 'works', 'existing', 'new', 'cum', 'complex', 'office',
  'upazila', 'union', 'district', 'dist', 'zila', 'thana', 'pourashava', 'city', 'corporation', 'ward', 'village', 'para', 'lot', 'package', 'phase', 'project', 'eed', 'lged', 'dphe', 'hall', 'shahid', 'minar', 'by', 'on', 'adjacent', 'beside']);
const GENERIC = new Set(['govt', 'government', 'model', 'pilot', 'girls', 'boys', 'balika', 'jame', 'high', 'adarsha', 'adarsho', 'central', 'secondary', 'degree',
  'registered', 'non', 'dakhil', 'alim', 'fazil', 'kamil', 'hafizia', 'primary', 'school', 'college', 'madrasa', 'madrasah', 'mosque', 'masjid', 'bazar', 'hat',
  'mohila', 'zame', 'jam', 'jamey', 'jami', 'e', 'technical', 'vocational', 'nurani', 'islamia', 'sadar', 'purba', 'paschim', 'uttar', 'dakshin', 'east', 'west', 'north', 'south', 'nimno', 'madhyamik', 'biddaloy', 'bidyalay']);

export interface PilotPhrase {
  text: string;
  kind: string;
  core: string;
}

/** The institutions a title names, crudely: 1-3 name words before a kind word. */
export function pilotPhrases(title: string): PilotPhrase[] {
  const out: PilotPhrase[] = [];
  const t = title.replace(/[()[\],;:]/g, ' . ').replace(/\s+/g, ' ');
  const taken: [number, number][] = [];
  for (const [kind, re] of KINDS) {
    for (const m of t.matchAll(new RegExp(re.source, 'gi'))) {
      const s = m.index;
      const e = s + m[0].length;
      if (taken.some(([a, b]) => s < b && e > a)) continue;
      taken.push([s, e]);
      const before = t.slice(0, s).trim().split(' ');
      const name: string[] = [];
      while (before.length && name.length < 3) {
        const w = before.pop()!;
        const lw = w.toLowerCase().replace(/[^a-z'-]/g, '').replace(/^-+|-+$/g, '');
        if (!lw || STOP.has(lw) || /^\d/.test(w) || w === '.' || w === '-' || w === '&') break;
        name.unshift(w);
      }
      const core = name.map((w) => w.toLowerCase().replace(/[^a-z]/g, '')).filter((w) => w && !GENERIC.has(w)).join(' ');
      // a district's or a town's name is not an institution ("Cox's Bazar", "Dist- Cox's Bazar")
      if (!core || (kind === 'market' && /\bcox/.test(core))) continue;
      out.push({ text: `${name.join(' ')} ${m[0]}`.replace(/\s+/g, ' ').trim(), kind, core });
    }
  }
  return out;
}

const skel = (s: string) => s.replace(/[aeiouy\s]/g, '').replace(/(.)\1+/g, '$1');
function sName(a: string, b: string): number {
  if (a === b) return 1;
  if (skel(a) === skel(b)) return 0.9;
  const ta = new Set(a.split(' '));
  const tb = new Set(b.split(' '));
  if ([...ta].every((x) => tb.has(x)) || [...tb].every((x) => ta.has(x))) return 0.8;
  const inter = [...ta].filter((x) => tb.has(x)).length;
  return Math.round((inter / new Set([...ta, ...tb]).size) * 100) / 100;
}
const typeMatch = (want: string, got: string): Candidate['type_match'] => (want === got ? 'exact' : COMPATIBLE[want]?.includes(got) ? 'compatible' : 'rejected');

interface PoolWork {
  anchor: string; work_id: string; title_en: string; title_bn: string | null; description: string | null; union_id: string; upazila_id: string;
  office: string | null; office_address: string | null; stage: string; value_taka: string | null; refused_pin: boolean;
}
interface Pin { fid: string; work_id: string; title_en: string; upazila_id: string; union_id: string | null; union_name: string | null; upazila_name: string | null; year: number | null }

const KIND_WORDS = String.raw`(high|secondary|primary) school|school (and|&) college|college|madras|masjid|mosque|ei?dgah|mandir|temple|bazar|haat|community clinic`;

async function places(live: Sql, workId: string) {
  const rows = await live<{ place_id: string; tier: string; name_en: string; name_bn: string | null; precision: number; ancestors: string[] }[]>`
    with recursive up as (
      select wp.place_id as start, p.parent_id as id, 1 as depth from pub.work_place wp join pub.place p on p.place_id = wp.place_id
       where wp.work_id = ${workId} and wp.precision between 3 and 5
      union all
      select up.start, p.parent_id, up.depth + 1 from up join pub.place p on p.place_id = up.id where up.id is not null and up.depth < 6
    )
    select distinct on (wp.place_id) wp.place_id, p.tier, p.name_en, p.name_bn, wp.precision,
           coalesce((select array_agg(id order by depth) from up where up.start = wp.place_id and id is not null), '{}') as ancestors
      from pub.work_place wp join pub.place p on p.place_id = wp.place_id
     where wp.work_id = ${workId} and wp.precision between 3 and 5
     order by wp.place_id, wp.precision`;
  return rows.map((r) => ({ ...r, precision: Number(r.precision) }));
}

async function buildSites(live: Sql, nSite: number, nMulti: number) {
  const pool = await live<PoolWork[]>`
    select w.anchor_record_id as anchor, w.work_id::text, w.title_en, w.title_bn, r.description, w.union_id, w.upazila_id,
           o.name as office, o.address as office_address, w.stage, w.value_taka::text,
           exists (select 1 from pub.record_place rp join pub.record r2 on r2.record_id = rp.record_id
                    where r2.work_id = w.work_id and rp.evidence = 'point_far_from_named_place') as refused_pin
      from pub.work w
      left join pub.record r on r.record_id = w.anchor_record_id
      left join pub.office o on o.office_id = w.office_id
     where w.stage in ('tender_open', 'tender_closed', 'under_way') and not w.overdue and w.site_kind = 'site'
       and w.best_precision = 3 and w.union_id is not null and w.upazila_id is not null
       and w.title_en ~* ${KIND_WORDS}
     order by md5('dm-loc-pilot:' || w.anchor_record_id)
     limit 6000`;
  const upazilas = [...new Set(pool.map((w) => w.upazila_id))];
  const pins = await live<Pin[]>`
    select 'deshmap_pin:' || wp.record_id || '-' || wp.seq as fid, w.work_id::text, w.title_en, wp.upazila_id, wp.union_id,
           u.name_en as union_name, z.name_en as upazila_name, extract(year from coalesce(w.signed_at, w.published_at::date))::int as year
      from pub.work_place wp
      join pub.work w on w.work_id = wp.work_id
      left join pub.place u on u.place_id = wp.union_id
      left join pub.place z on z.place_id = wp.upazila_id
     where wp.precision = 1 and wp.evidence in ('gps_confirmed', 'gps_text') and wp.upazila_id = any (${upazilas})
       and w.title_en ~* ${KIND_WORDS}`;
  const pinPhrases = pins.map((p) => ({ pin: p, ph: pilotPhrases(p.title_en)[0] })).filter((x) => x.ph);
  const byUpazila = new Map<string, typeof pinPhrases>();
  for (const x of pinPhrases) byUpazila.set(x.pin.upazila_id, [...(byUpazila.get(x.pin.upazila_id) ?? []), x]);

  const pick = { site: [] as { w: PoolWork; phrases: PilotPhrase[]; cands: (typeof pinPhrases)[] }[], multi: [] as { w: PoolWork; phrases: PilotPhrase[]; cands: (typeof pinPhrases)[] }[] };
  const sorted = [...pool].sort((a, b) => Number(b.refused_pin) - Number(a.refused_pin));
  for (const w of sorted) {
    const phrases = pilotPhrases(w.title_en);
    if (!phrases.length) continue;
    const local = (byUpazila.get(w.upazila_id) ?? []).filter((x) => x.pin.work_id !== w.work_id && x.pin.title_en.trim().toLowerCase() !== w.title_en.trim().toLowerCase());
    const cands = phrases.map((ph) => {
      const seen = new Set<string>();
      return local
        .filter((x) => typeMatch(ph.kind, x.ph.kind) !== 'rejected' && sName(ph.core, x.ph.core) >= 0.4)
        // one candidate per pinned work and phrase
        .filter((x) => !seen.has(x.pin.work_id) && seen.add(x.pin.work_id))
        .slice(0, 6);
    });
    if (cands.some((c) => c.length === 0)) continue;
    if (phrases.length === 1 && pick.site.length < nSite) pick.site.push({ w, phrases, cands });
    else if (phrases.length >= 2 && phrases.length <= 3 && pick.multi.length < nMulti) pick.multi.push({ w, phrases, cands });
    if (pick.site.length >= nSite && pick.multi.length >= nMulti) break;
  }

  const rows: { record_id: string; work_id: string; task: 'site'; part: number; n_parts: number; priority: number; payload: SitePayload }[] = [];
  for (const { w, phrases, cands } of [...pick.site, ...pick.multi]) {
    const ps = await places(live, w.work_id);
    const [union] = await live<{ name_en: string }[]>`select name_en from pub.place where place_id = ${w.union_id}`;
    for (let i = 0; i < phrases.length; i++) {
      const ids = cands[i].map((x) => x.pin.fid);
      // distances, computed in the database; only whole metres come back
      const dist = await live<{ fid: string; other: string | null; m: number }[]>`
        with c as (select wp.record_id || '-' || wp.seq as k, wp.geom from pub.work_place wp
                    where 'deshmap_pin:' || wp.record_id || '-' || wp.seq = any (${ids}))
        select 'deshmap_pin:' || c.k as fid, null as other,
               round(st_distance(c.geom::geography, u.geom::geography))::int as m
          from c, pub.place u where u.place_id = ${w.union_id}
        union all
        select 'deshmap_pin:' || a.k, 'deshmap_pin:' || b.k, round(st_distance(a.geom::geography, b.geom::geography))::int
          from c a, c b where a.k <> b.k`;
      const kindInUnion = (kind: string, unionId: string | null) =>
        unionId ? (byUpazila.get(w.upazila_id) ?? []).filter((x) => x.pin.union_id === unionId && typeMatch(kind, x.ph.kind) !== 'rejected').length : null;
      const candidates: Candidate[] = cands[i].map((x) => {
        const out = dist.find((d) => d.fid === x.pin.fid && d.other === null)?.m ?? null;
        return {
          feature_id: x.pin.fid, kind: x.ph.kind, names: [x.ph.text], source: 'deshmap_pin',
          source_title: 'DeshMap pins (coordinates given in another work’s record)', source_year: x.pin.year,
          village: null, ward: null, union: x.pin.union_name, upazila: x.pin.upazila_name,
          outside_union_m: out, between_m: Object.fromEntries(dist.filter((d) => d.fid === x.pin.fid && d.other).map((d) => [d.other!, d.m])),
          same_place: [], flags: [], kind_in_union: kindInUnion(phrases[i].kind, w.union_id),
          s_name: sName(phrases[i].core, x.ph.core), type_match: typeMatch(phrases[i].kind, x.ph.kind), site_ok: true, inside_area: out !== null && out <= 2000,
        };
      });
      const multi = phrases.length > 1;
      rows.push({
        record_id: w.anchor, work_id: w.anchor, task: 'site', part: multi ? i + 1 : 0, n_parts: multi ? phrases.length : 1,
        priority: (w.stage === 'tender_open' ? 0 : w.stage === 'tender_closed' ? 1 : 2) * 1e6 + rows.length,
        payload: {
          task: 'site', gz_snapshot: 'pilot-pub', part: multi ? { n: i + 1, of: phrases.length } : null,
          work: { title_en: w.title_en, title_bn: w.title_bn, description: w.description, location_words: [], office: w.office, office_address: w.office_address, n_named: phrases.length },
          phrase: { text: phrases[i].text, inst_type: phrases[i].kind, core: phrases[i].core, village: null, union: union?.name_en ?? null, ward: null },
          places: ps, candidates, alikes: [],
        },
      });
    }
  }
  return rows;
}

interface BtWork { anchor: string; work_id: string; title_en: string; title_bn: string | null; description: string | null; upazila_id: string;
  union_id: string | null; union_name: string | null; office: string | null; office_address: string | null; rid: string; seq: number }

/** Works with a typed pin of their own, asked as if they had none: the back-test of the readers. */
async function buildBacktest(live: Sql, n: number) {
  if (n <= 0) return [];
  const pool = await live<BtWork[]>`
    select w.anchor_record_id as anchor, w.work_id::text, w.title_en, w.title_bn, r.description, wp.upazila_id, wp.union_id,
           u.name_en as union_name,
           o.name as office, o.address as office_address, wp.record_id as rid, wp.seq
      from pub.work w
      join pub.work_place wp on wp.work_id = w.work_id and wp.precision = 1 and wp.evidence in ('gps_confirmed', 'gps_text')
      left join pub.place u on u.place_id = wp.union_id
      left join pub.record r on r.record_id = w.anchor_record_id
      left join pub.office o on o.office_id = w.office_id
     where w.site_kind = 'site' and wp.upazila_id is not null and w.title_en ~* ${KIND_WORDS}
       and (select count(*) from pub.work_place x where x.work_id = w.work_id and x.precision = 1) = 1
     order by md5('dm-loc-backtest:' || w.anchor_record_id)
     limit 4000`;
  const upazilas = [...new Set(pool.map((w) => w.upazila_id))];
  const pins = await live<Pin[]>`
    select 'deshmap_pin:' || wp.record_id || '-' || wp.seq as fid, w.work_id::text, w.title_en, wp.upazila_id, wp.union_id,
           u.name_en as union_name, z.name_en as upazila_name, extract(year from coalesce(w.signed_at, w.published_at::date))::int as year
      from pub.work_place wp
      join pub.work w on w.work_id = wp.work_id
      left join pub.place u on u.place_id = wp.union_id
      left join pub.place z on z.place_id = wp.upazila_id
     where wp.precision = 1 and wp.evidence in ('gps_confirmed', 'gps_text') and wp.upazila_id = any (${upazilas})
       and w.title_en ~* ${KIND_WORDS}`;
  const byUpazila = new Map<string, { pin: Pin; ph: PilotPhrase }[]>();
  for (const p of pins) {
    const ph = pilotPhrases(p.title_en)[0];
    if (ph) byUpazila.set(p.upazila_id, [...(byUpazila.get(p.upazila_id) ?? []), { pin: p, ph }]);
  }
  const rows: { record_id: string; work_id: string; task: 'site'; part: number; n_parts: number; priority: number; payload: SitePayload; truth: { m: Record<string, number> } }[] = [];
  for (const w of pool) {
    if (rows.length >= n) break;
    const phrases = pilotPhrases(w.title_en);
    if (phrases.length !== 1) continue;
    const [ph] = phrases;
    const seen = new Set<string>();
    const cands = (byUpazila.get(w.upazila_id) ?? [])
      .filter((x) => x.pin.work_id !== w.work_id && x.pin.title_en.trim().toLowerCase() !== w.title_en.trim().toLowerCase())
      .filter((x) => typeMatch(ph.kind, x.ph.kind) !== 'rejected' && sName(ph.core, x.ph.core) >= 0.4)
      .filter((x) => !seen.has(x.pin.work_id) && seen.add(x.pin.work_id))
      .slice(0, 6);
    if (!cands.length) continue;
    const ids = cands.map((x) => x.pin.fid);
    const unionId = w.union_name && hasWords(w.title_en, w.union_name) ? w.union_id : null;
    // distances in the database, whole metres only: to the named union's outline, to each other, and (truth) to the typed pin
    const dist = await live<{ fid: string; other: string | null; m: number | null; truth_m: number }[]>`
      with c as (select wp.record_id || '-' || wp.seq as k, wp.geom from pub.work_place wp
                  where 'deshmap_pin:' || wp.record_id || '-' || wp.seq = any (${ids})),
           t as (select geom from pub.work_place where record_id = ${w.rid} and seq = ${w.seq})
      select 'deshmap_pin:' || c.k as fid, null as other,
             (select round(st_distance(c.geom::geography, u.geom::geography))::int from pub.place u where u.place_id = ${unionId}) as m,
             round(st_distance(c.geom::geography, t.geom::geography))::int as truth_m
        from c, t
      union all
      select 'deshmap_pin:' || a.k, 'deshmap_pin:' || b.k, round(st_distance(a.geom::geography, b.geom::geography))::int, 0
        from c a, c b where a.k <> b.k`;
    const own = dist.filter((d) => d.other === null);
    const [z] = await live<{ name_en: string; ancestors: string[] }[]>`
      select p.name_en, array_remove(array[p.parent_id, d.parent_id], null) as ancestors
        from pub.place p left join pub.place d on d.place_id = p.parent_id where p.place_id = ${w.upazila_id}`;
    const [u] = unionId ? await live<{ name_en: string; name_bn: string | null }[]>`select name_en, name_bn from pub.place where place_id = ${unionId}` : [];
    const places = [
      ...(u ? [{ place_id: unionId!, tier: 'union', name_en: u.name_en, name_bn: u.name_bn, precision: 3, ancestors: [w.upazila_id, ...z.ancestors] }] : []),
      { place_id: w.upazila_id, tier: 'upazila', name_en: z.name_en, name_bn: null, precision: 4, ancestors: z.ancestors },
    ];
    const kindInUnion = unionId ? (byUpazila.get(w.upazila_id) ?? []).filter((x) => x.pin.union_id === unionId && x.pin.work_id !== w.work_id && typeMatch(ph.kind, x.ph.kind) !== 'rejected').length : null;
    const candidates: Candidate[] = cands.map((x) => {
      const out = unionId ? (own.find((d) => d.fid === x.pin.fid)?.m ?? null) : null;
      return {
        feature_id: x.pin.fid, kind: x.ph.kind, names: [x.ph.text], source: 'deshmap_pin',
        source_title: 'DeshMap pins (coordinates given in another work’s record)', source_year: x.pin.year,
        village: null, ward: null, union: x.pin.union_name, upazila: x.pin.upazila_name,
        outside_union_m: out, between_m: Object.fromEntries(dist.filter((d) => d.fid === x.pin.fid && d.other).map((d) => [d.other!, d.m ?? 0])),
        same_place: [], flags: [], kind_in_union: kindInUnion,
        s_name: sName(ph.core, x.ph.core), type_match: typeMatch(ph.kind, x.ph.kind), site_ok: true,
        // the search area: within 2 km of the named union, else the upazila the candidates were drawn from
        inside_area: out === null ? true : out <= 2000,
      };
    });
    rows.push({
      record_id: w.anchor, work_id: w.anchor, task: 'site', part: 0, n_parts: 1, priority: rows.length,
      payload: {
        task: 'site', gz_snapshot: 'pilot-pub', part: null,
        work: { title_en: w.title_en, title_bn: w.title_bn, description: w.description, location_words: [], office: w.office, office_address: w.office_address, n_named: 1 },
        phrase: { text: ph.text, inst_type: ph.kind, core: ph.core, village: null, union: u?.name_en ?? null, ward: null },
        places, candidates, alikes: [],
      },
      truth: { m: Object.fromEntries(own.map((d) => [d.fid, d.truth_m])) },
    });
  }
  return rows;
}

const CHAINAGE = String.raw`(?:ch(?:ainage)?\.?|km)\s*[:.-]?\s*[0-9][0-9+.,]*\s*(?:m|km)?\s*(?:-|to)\s*[0-9][0-9+.,]*\s*(?:m|km)?`;
const CLASS_RANK: Record<string, number> = { 'Village Road B': 1, 'Village Road A': 2, 'Union Road': 3, 'Upazila Road': 4, 'Zila Road': 5, 'Regional Highway': 6, 'National Highway': 7 };

async function buildStretches(live: Sql, n: number) {
  const works = await live<{ anchor: string; title_en: string; title_bn: string | null; description: string | null; road_code: string; name: string | null; road_type: string; length_m: number; stage: string; chainage: string }[]>`
    select distinct on (w.work_id) w.anchor_record_id as anchor, w.title_en, w.title_bn, r.description, rd.road_code, rd.name, rd.road_type,
           round(rd.length_m)::int as length_m, w.stage, substring(w.title_en from ${'(?i)' + CHAINAGE}) as chainage
      from pub.work w
      join pub.work_place wp on wp.work_id = w.work_id and wp.precision = 2 and wp.road_code is not null
      join pub.road rd on rd.road_code = wp.road_code and rd.n_parts = 1 and rd.length_m >= 1000
      left join pub.record r on r.record_id = w.anchor_record_id
     where w.stage in ('tender_open', 'tender_closed', 'under_way') and not w.overdue and w.title_en ~* ${CHAINAGE}
     order by w.work_id, md5('dm-loc-pilot-stretch:' || w.anchor_record_id)
     limit 400`;
  const chosen = works.sort((a, b) => (a.anchor < b.anchor ? -1 : 1)).filter((w) => w.chainage).slice(0, n);
  const rows: { record_id: string; work_id: string; task: 'stretch'; part: number; n_parts: number; priority: number; payload: StretchPayload }[] = [];
  for (const w of chosen) {
    const ends = await live<{ which: string; joins: string | null; union: string | null }[]>`
      with l as (select st_geometryn(geom, 1) as g from pub.road where road_code = ${w.road_code}),
           e as (select 'start' as which, st_startpoint(g) as p from l union all select 'end', st_endpoint(g) from l)
      select e.which,
             (select o.road_type from pub.road o where o.road_code <> ${w.road_code} and st_dwithin(o.geom::geography, e.p::geography, 20)
               order by case o.road_type when 'National Highway' then 7 when 'Regional Highway' then 6 when 'Zila Road' then 5 when 'Upazila Road' then 4
                                         when 'Union Road' then 3 when 'Village Road A' then 2 else 1 end desc limit 1) as joins,
             (select u.name_en from pub.place u where u.tier = 'union' and u.geom is not null and st_intersects(u.geom, e.p) limit 1) as union
        from e`;
    const feats = await live<{ which: string; title_en: string; m: number }[]>`
      with l as (select st_geometryn(geom, 1) as g from pub.road where road_code = ${w.road_code}),
           e as (select 'start' as which, st_startpoint(g) as p from l union all select 'end', st_endpoint(g) from l)
      select e.which, wk.title_en, round(st_distance(wp.geom::geography, e.p::geography))::int as m
        from e join pub.work_place wp on wp.precision = 1 and wp.evidence in ('gps_confirmed', 'gps_text') and st_dwithin(wp.geom::geography, e.p::geography, 500)
        join pub.work wk on wk.work_id = wp.work_id
       where wk.title_en ~* ${KIND_WORDS}
       order by 1, 3 limit 40`;
    const end = (which: string) => {
      const e = ends.find((x) => x.which === which)!;
      const seen = new Set<string>();
      const features = feats.filter((f) => f.which === which).flatMap((f) => {
        const ph = pilotPhrases(f.title_en)[0];
        return ph && !seen.has(ph.text.toLowerCase()) && seen.add(ph.text.toLowerCase()) ? [{ name: ph.text, kind: ph.kind, m: f.m }] : [];
      }).slice(0, 5);
      return { joins: e.joins, joins_higher: (CLASS_RANK[e.joins ?? ''] ?? 0) > (CLASS_RANK[w.road_type] ?? 0), features, union: e.union };
    };
    const firstEnd = (w.name ?? '').split(/\s+-\s+|-|\s+to\s+/i)[0]?.replace(/\b(road|rd|gc|up office|bazar|hat)\b/gi, '').trim();
    rows.push({
      record_id: w.anchor, work_id: w.anchor, task: 'stretch', part: 0, n_parts: 1,
      priority: (w.stage === 'tender_open' ? 0 : w.stage === 'tender_closed' ? 1 : 2) * 1e6 + rows.length,
      payload: {
        task: 'stretch', gz_snapshot: 'pilot-pub', work: { title_en: w.title_en, title_bn: w.title_bn, description: w.description },
        road: { code: w.road_code, name: w.name, length_m: w.length_m },
        chainage: { text: w.chainage, from_m: null, to_m: null },
        ends: { start: end('start'), end: end('end') }, first_end: firstEnd ? [firstEnd] : [],
      },
    });
  }
  return rows;
}

run(async (holder) => {
  const { values } = parseArgs({ options: { site: { type: 'string', default: '20' }, multi: { type: 'string', default: '5' }, stretch: { type: 'string', default: '10' }, backtest: { type: 'string', default: '0' } } });
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set: load the settings first');
  // one read-only connection to the live database: this script cannot write to pub (or anything there)
  const live = postgres(process.env.DATABASE_URL, {
    max: 1, onnotice: () => {}, connection: { default_transaction_read_only: true, statement_timeout: 120_000 },
  }) as unknown as Sql;
  const test = (holder.current = await openDb(true));
  try {
    const [ro] = await live<{ ro: string }[]>`select current_setting('default_transaction_read_only') as ro`;
    if (ro.ro !== 'on') throw new Error('the live connection is not read-only');
    const sites = await buildSites(live, Number(values.site), Number(values.multi));
    const stretches = await buildStretches(live, Number(values.stretch));
    await test`create schema if not exists loc_pilot`;
    await test`drop table if exists loc_pilot.loc_candidate`;
    await test`create table loc_pilot.loc_candidate (record_id text not null, work_id text, task text not null, part smallint not null default 0,
                 n_parts smallint not null default 1, priority integer not null, payload jsonb not null, input_hash text, primary key (record_id, task, part))`;
    for (const r of [...sites, ...stretches]) {
      const hash = inputHash(r.record_id, r.part, r.payload as Payload);
      await test`insert into loc_pilot.loc_candidate (record_id, work_id, task, part, n_parts, priority, payload, input_hash)
                 values (${r.record_id}, ${r.work_id}, ${r.task}, ${r.part}, ${r.n_parts}, ${r.priority}, ${test.json(r.payload as never)}, ${hash})`;
    }
    const backtest = await buildBacktest(live, Number(values.backtest));
    if (backtest.length) {
      await test`drop table if exists loc_pilot.loc_backtest`;
      await test`create table loc_pilot.loc_backtest (record_id text not null, work_id text, task text not null, part smallint not null default 0,
                   n_parts smallint not null default 1, priority integer not null, payload jsonb not null, input_hash text, truth jsonb not null,
                   primary key (record_id, task, part))`;
      for (const r of backtest) {
        await test`insert into loc_pilot.loc_backtest (record_id, work_id, task, part, n_parts, priority, payload, input_hash, truth)
                   values (${r.record_id}, ${r.work_id}, ${r.task}, ${r.part}, ${r.n_parts}, ${r.priority}, ${test.json(r.payload as never)},
                           ${inputHash(r.record_id, r.part, r.payload)}, ${test.json(r.truth)})`;
      }
      const near = backtest.filter((r) => Object.values(r.truth.m).some((m) => m <= 150)).length;
      console.log(`loc_pilot.loc_backtest in the test database: ${backtest.length} site items from works with a typed pin; ${near} have a candidate within 150 m of it`);
    }
    const single = sites.filter((s) => s.n_parts === 1).length;
    console.log(`loc_pilot.loc_candidate in the test database: ${single} site items, ${sites.length - single} parts of ${new Set(sites.filter((s) => s.n_parts > 1).map((s) => s.record_id)).size} multi-site works, ${stretches.length} stretch items`);
  } finally {
    await live.end();
  }
});
