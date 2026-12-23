// The gold set (docs/LOCATE.md "The gold set"; app.loc_gold, migration 303). Proposes works whose
// true place is established independently, by seeded random sampling per asset class, and stores
// the accepted ones; writes the owner's hand-check (walk) sheet. Lists go to a scratch folder, never
// into the repository: they hold places, and the OSM-derived ones are ODbL.
//
//   set -a; . ~/services/deshmap/deshmap.env; set +a
//   pnpm loc:gold propose --out <dir>        # candidates per class and basis -> <dir>/proposals.jsonl,
//                                            #   <dir>/reader-sheet.tsv (the reader basis: read it)
//   pnpm loc:gold insert --out <dir> [--accepted <file>] [--per-class 50] [--total 500] [--test-db]
//                                            # rule rows + the reader rows whose record ids <file> lists
//   pnpm loc:gold sheet --out <dir> [--home-point <lat,lon> --walk-km 2.5]   # 100 gold works + 30 tier C
//                                            #   candidates; the point is the owner's: never commit it
//   pnpm loc:gold rebase --out <dir> [--gz-schema gz] [--apply]   # the rows on LGED school points (K2)
//
// Features that place a gold work: OpenStreetMap and the Survey of Bangladesh NSDI points. LGED's
// school layer is a name aid only and never places anything (owner, 23 Dec 2026); the rows K5 took
// from it are moved by `rebase` to the one OSM / NSDI point the same rules find, or marked unusable
// (app.loc_gold.unusable, migration 305). `rebase` prints dev rows one by one and the holdout half as
// counts only (rules are tuned on dev). LOC_GOLD_SCHEMA (default app) points it at a dry run's copy.
//
// Bases, strongest first (one per work): typed_and_feature (a typed pin that passed every pin check,
// in the union the title names, within 150 m of one mapped feature of the right kind whose name the
// title writes), road_id_and_name (the LGED road ID the title cites, mapped, and two rare ends of the
// road's name in the title, one road only), reader (no pin; exactly one feature of the right kind in
// the work's union whose name the title writes, read by hand before it is accepted).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { GOLD_CLASSES, GOLD_SEED, goldClass, goldRank, goldSplit, kindFits, parseHomePoint, titleNamesInstitution, walkMode, type GoldClass, type HomePoint } from '../src/lib/loc/gold.ts';
import type { Sql } from '../src/lib/db/index.ts';
import { openDb, run } from './loc-common.ts';

const schemaOf = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`${name} is not a schema name`);
  return name;
};
const GOLD = schemaOf(process.env.LOC_GOLD_SCHEMA || 'app');
// the features that may place a gold work (never LGED's school layer: a name aid only)
const PLACING = ['osm', 'nsdi'];

type Basis = 'typed_and_feature' | 'road_id_and_name' | 'reader';
interface Proposal {
  recordId: string;
  cls: GoldClass;
  basis: Basis;
  rank: string;
  toleranceM: number;
  featureId?: string;
  roadCode?: string;
  sources: Record<string, unknown>;
  // for the reading sheet only
  title?: string;
  featureName?: string;
  featureKind?: string;
}

interface Pair {
  record_id: string;
  work_type: string | null;
  title: string;
  feature_id: string;
  kind_group: string;
  kind: string | null;
  name_en: string | null;
  cl: string;
  d: number | null;
  evidence: string | null;
  union_name: string | null;
  tn: string;
  core_norm: string;
}

// A title listing several items names several sites: none of them is the work's one place.
const LIST = /\(\s*(\d+|i{1,3}|iv|v|a|b)\s*\)|\b\d+\s*[.)]\s+\S|;|\band\b.*\b(school|masjid|mosque|madras+a|bazar|hat)\b.*\b(school|masjid|mosque|madras+a|bazar|hat)\b/i;

async function typedPairs(db: Sql, gz = 'gz', only?: string[]): Promise<Pair[]> {
  // typed pins (P1: they passed every pin check), one per work, in the union the title names
  return db<Pair[]>`
    with tp as (
      select w.anchor_record_id as record_id, w.work_type, coalesce(w.title_en, w.title_bn) as title, p.evidence, p.geom as pin,
             p.union_id, count(*) over (partition by w.work_id) as n_pins
        from pub.work w join pub.work_place p using (work_id)
       where p.precision = 1 and w.site_kind = 'site' and (${only == null} or w.anchor_record_id = any (${only ?? []}::text[]))),
    tu as (
      select tp.*, ' ' || public.dm_norm(tp.title) || ' ' as tn, pl.name_en as union_name
        from tp join pub.place pl on pl.place_id = tp.union_id
       where tp.n_pins = 1 and ' ' || public.dm_norm(tp.title) || ' ' like '% ' || public.dm_norm(pl.name_en) || ' %')
    select tu.record_id, tu.work_type, tu.title, tu.tn, f.core_norm, f.feature_id, f.kind_group, f.kind, f.name_en,
           coalesce(f.cluster_id::text, f.feature_id) as cl, round(st_distance(f.pt::geography, tu.pin::geography))::int as d,
           tu.evidence, tu.union_name
      from tu join ${db(gz + '.feature')} f
        on f.source_id = any (${PLACING}::text[]) and f.site_ok and f.kind_group <> 'settlement' and f.pt is not null
       and st_dwithin(f.pt, tu.pin, 0.0016) and st_dwithin(f.pt::geography, tu.pin::geography, 150)
       and length(f.core_norm) >= 5 and tu.tn like '% ' || f.core_norm || ' %'`;
}

async function readerPairs(db: Sql, gz = 'gz', only?: string[]): Promise<Pair[]> {
  // works with no pin or line (best place P3 or coarser) whose union is known, and works of the
  // scarce classes whose upazila only is known, works of a city corporation; features of that union / upazila (independently
  // mapped: OSM, NSDI; never a DeshMap pin, never LGED's school layer) whose name the title writes
  return db<Pair[]>`
    with gen as materialized (
      -- a core that many features share ("bridge", "central") or that is a place's own name ("Bhanga" in
      -- Bhanga upazila) does not say which feature the title means
      select core_norm as core from ${db(gz + '.feature')} where core_norm is not null group by 1 having count(*) >= 15
       union select public.dm_norm(name_en) from pub.place where name_en is not null),
    w as materialized (
      select w.anchor_record_id as record_id, w.work_type, coalesce(w.title_en, w.title_bn) as title,
             case when w.union_id like 'UN-%' then w.union_id end as union_id, w.upazila_id,
             ' ' || public.dm_norm(coalesce(w.title_en, w.title_bn)) || ' ' as tn
        from pub.work w
       where w.site_kind = 'site' and w.best_precision >= 3 and (${only == null} or w.anchor_record_id = any (${only ?? []}::text[]))
         and ((w.union_id like 'UN-%' and w.work_type in ('bridge_culvert', 'building_health', 'market_ghat', 'building_other',
                 'irrigation_embankment', 'water_sanitation', 'repair_maintenance', 'other', 'building_education', 'religious_community'))
           or (coalesce(w.union_id, '') not like 'UN-%' and w.upazila_id like 'U-%'
               and w.work_type in ('bridge_culvert', 'building_health', 'market_ghat', 'building_other', 'irrigation_embankment'))
           -- a city corporation has no unions: its works are read against the city's features
           or (coalesce(w.union_id, '') not like 'UN-%' and w.upazila_id like 'CC-%'
               and w.work_type in ('bridge_culvert', 'building_health', 'market_ghat', 'building_other', 'irrigation_embankment',
                 'water_sanitation', 'repair_maintenance', 'other', 'building_education', 'religious_community'))))
    select w.record_id, w.work_type, w.title, w.tn, f.core_norm, f.feature_id, f.kind_group, f.kind, f.name_en,
           coalesce(f.cluster_id::text, f.feature_id) as cl, null::int as d, null::text as evidence,
           concat_ws(' ', pl.name_en, pl.tier) as union_name
      from w join ${db(gz + '.feature')} f
        on f.union_id = w.union_id
       and f.source_id = any (${PLACING}::text[]) and f.kind_group <> 'settlement' and (f.site_ok or f.kind_group = 'water')
       and f.pt is not null and length(f.core_norm) >= 5 and w.tn like '% ' || f.core_norm || ' %'
       and f.core_norm not in (select core from gen)
      join pub.place pl on pl.place_id = w.union_id
     union all
    select w.record_id, w.work_type, w.title, w.tn, f.core_norm, f.feature_id, f.kind_group, f.kind, f.name_en,
           coalesce(f.cluster_id::text, f.feature_id) as cl, null::int as d, null::text as evidence,
           concat_ws(' ', pl.name_en, pl.tier) as union_name
      from w join ${db(gz + '.feature')} f
        on w.union_id is null and f.upazila_id = w.upazila_id
       and f.source_id = any (${PLACING}::text[]) and f.kind_group <> 'settlement' and (f.site_ok or f.kind_group = 'water')
       and f.pt is not null and length(f.core_norm) >= 5 and w.tn like '% ' || f.core_norm || ' %'
       and f.core_norm not in (select core from gen)
      join pub.place pl on pl.place_id = w.upazila_id`;
}

/** One proposal per work: exactly one feature (cluster) of a fitting kind, the title not a list. */
function fromPairs(pairs: Pair[], basis: Basis): Proposal[] {
  const byWork = new Map<string, Pair[]>();
  for (const p of pairs) byWork.set(p.record_id, [...(byWork.get(p.record_id) ?? []), p]);
  const out: Proposal[] = [];
  for (const [recordId, ps] of byWork) {
    const cls = goldClass(ps[0].work_type, ps[0].title);
    if (LIST.test(ps[0].title)) continue;
    const fit = ps.filter((p) => kindFits(cls, p.kind_group, p.kind) && (basis !== 'reader' || titleNamesInstitution(cls, p.tn, p.core_norm)));
    if (!fit.length || new Set(fit.map((p) => p.cl)).size !== 1) continue;
    const f = fit.sort((a, b) => (a.d ?? 0) - (b.d ?? 0))[0];
    out.push({
      recordId,
      cls,
      basis,
      rank: goldRank(GOLD_SEED, cls, recordId),
      toleranceM: basis === 'reader' && cls === 'embankment' ? 300 : 150,
      featureId: f.feature_id,
      sources: { feature_id: f.feature_id, kind: f.kind, ...(f.d != null ? { pin_to_feature_m: f.d, pin_evidence: f.evidence } : {}), union: f.union_name },
      title: f.title,
      featureName: f.name_en ?? '',
      featureKind: `${f.kind_group}/${f.kind ?? ''}`,
    });
  }
  return out;
}

async function roadProposals(db: Sql): Promise<Proposal[]> {
  const rows = await db<{ record_id: string; work_type: string | null; title: string; road_code: string; ends: number; length_m: string }[]>`
    select w.anchor_record_id as record_id, w.work_type, coalesce(w.title_en, w.title_bn) as title, r.road_code, wr.ends, r.length_m::text
      from pub.work_road wr join pub.work w using (work_id) join pub.road r using (road_code)
     where wr.basis = 'mapped' and wr.ends >= 2 and not r.scattered and w.site_kind = 'site'
       and coalesce(w.title_en, w.title_bn) like '%' || r.road_code || '%'
       and (select count(*) from pub.work_road o where o.work_id = w.work_id) = 1`;
  return rows
    .filter((r) => !LIST.test(r.title))
    .map((r) => ({
      recordId: r.record_id,
      cls: 'road' as const,
      basis: 'road_id_and_name' as const,
      rank: goldRank(GOLD_SEED, 'road', r.record_id),
      toleranceM: 100,
      roadCode: r.road_code,
      sources: { road_code: r.road_code, ends_in_title: r.ends, length_m: Math.round(Number(r.length_m)) },
      title: r.title,
    }));
}

const tsv = (xs: (string | number | null | undefined)[]) => xs.map((x) => String(x ?? '').replace(/[\t\n\r]+/g, ' ')).join('\t');

async function propose(db: Sql, out: string): Promise<void> {
  const typed = fromPairs(await typedPairs(db), 'typed_and_feature');
  const roads = await roadProposals(db);
  const typedIds = new Set([...typed, ...roads].map((p) => p.recordId));
  const reader = fromPairs(await readerPairs(db), 'reader').filter((p) => !typedIds.has(p.recordId));
  const all = [...typed, ...roads, ...reader].sort((a, b) => a.cls.localeCompare(b.cls) || a.basis.localeCompare(b.basis) || a.rank.localeCompare(b.rank));
  writeFileSync(join(out, 'proposals.jsonl'), all.map((p) => JSON.stringify(p)).join('\n') + '\n');
  // the reader basis: the first 80 per class by rank, to read by hand (accept a line only when
  // exactly this one feature can be the work's site), and every city-corporation one: city works are
  // the ones a field check on foot can reach
  const inCity = (p: Proposal) => String(p.sources.union ?? '').endsWith('city_corporation');
  const sheet = GOLD_CLASSES.flatMap((c) => {
    const ranked = reader.filter((p) => p.cls === c).sort((a, b) => a.rank.localeCompare(b.rank));
    return ranked.filter((p, i) => i < 80 || inCity(p));
  });
  writeFileSync(
    join(out, 'reader-sheet.tsv'),
    [tsv(['record_id', 'class', 'union', 'feature', 'kind', 'title'])]
      .concat(sheet.map((p) => tsv([p.recordId, p.cls, p.sources.union as string, p.featureName, p.featureKind, p.title?.slice(0, 220)])))
      .join('\n') + '\n',
  );
  console.log('class        typed_and_feature  road_id_and_name  reader');
  for (const c of GOLD_CLASSES) {
    const n = (b: Basis) => all.filter((p) => p.cls === c && p.basis === b).length;
    console.log(`${c.padEnd(12)} ${String(n('typed_and_feature')).padStart(17)} ${String(n('road_id_and_name')).padStart(17)} ${String(n('reader')).padStart(7)}`);
  }
}

async function insert(db: Sql, out: string, acceptedFile: string | undefined, perClass: number, total: number): Promise<void> {
  const all = readFileSync(join(out, 'proposals.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Proposal);
  const accepted = new Set(acceptedFile ? readFileSync(acceptedFile, 'utf8').split(/\s+/).filter(Boolean) : []);
  const chosen: Proposal[] = [];
  const rest: Proposal[][] = [];
  for (const c of GOLD_CLASSES) {
    // strongest basis first, then by rank; reader rows only when read and accepted
    const order: Basis[] = ['typed_and_feature', 'road_id_and_name', 'reader'];
    const pool = all
      .filter((p) => p.cls === c && (p.basis !== 'reader' || accepted.has(p.recordId)))
      .sort((a, b) => order.indexOf(a.basis) - order.indexOf(b.basis) || a.rank.localeCompare(b.rank));
    chosen.push(...pool.slice(0, perClass));
    rest.push(pool.slice(perClass));
  }
  // classes that fall short of perClass leave room up to `total`: fill it round-robin, by rank, from
  // the classes that have more (in practice LGED roads, the one abundant rule-checked class)
  for (let i = 0; chosen.length < total && rest.some((r) => r.length); i++) {
    const r = rest[i % rest.length];
    if (r.length) chosen.push(r.shift()!);
  }
  const existing = await db<{ record_id: string; asset_class: string; split: string }[]>`select record_id, asset_class, split from ${db(GOLD + '.loc_gold')}`;
  const known = new Set(existing.map((r) => r.record_id));
  const fresh = chosen.filter((p) => !known.has(p.recordId));
  // rows already stored keep their split; the new ones are halved per class among themselves
  const split = goldSplit(GOLD_SEED, fresh.map((p) => ({ recordId: p.recordId, cls: p.cls })));
  let n = 0;
  for (const p of fresh) {
    const checkedBy = p.basis === 'reader' ? 'reader' : 'rule';
    const sources = { ...p.sources, ...(p.basis === 'reader' ? { read: 'card K5 builder, 23 Dec 2026' } : {}) };
    const r = p.roadCode
      ? await db`insert into ${db(GOLD + '.loc_gold')} (record_id, asset_class, geom, tolerance_m, basis, sources, checked_by, seed, split)
                 select ${p.recordId}, ${p.cls}, r.geom, ${p.toleranceM}, ${p.basis}, ${db.json(sources as never)}, ${checkedBy}, ${GOLD_SEED}, ${split.get(p.recordId)!}
                   from pub.road r where r.road_code = ${p.roadCode} on conflict (record_id) do nothing`
      : await db`insert into ${db(GOLD + '.loc_gold')} (record_id, asset_class, geom, tolerance_m, basis, sources, checked_by, seed, split)
                 select ${p.recordId}, ${p.cls}, f.pt, ${p.toleranceM}, ${p.basis}, ${db.json(sources as never)}, ${checkedBy}, ${GOLD_SEED}, ${split.get(p.recordId)!}
                   from gz.feature f where f.feature_id = ${p.featureId!} on conflict (record_id) do nothing`;
    n += r.count;
  }
  console.log(`inserted ${n} (${existing.length} were there)`);
  const counts = await db<{ asset_class: string; basis: string; split: string; n: number }[]>`
    select asset_class, basis, split, count(*)::int as n from ${db(GOLD + '.loc_gold')} where unusable is null group by 1, 2, 3 order by 1, 2, 3`;
  for (const c of counts) console.log(`  ${c.asset_class.padEnd(12)} ${c.basis.padEnd(18)} ${c.split.padEnd(8)} ${c.n}`);
}

interface SheetRow {
  record_id: string;
  asset_class: string;
  basis: string;
  title: string;
  place: string | null;
  lat: number;
  lon: number;
  km: number | null;
  feature: string | null;
}

/**
 * The walk sheet: 100 gold works and 30 tier C candidates. Gold works within --walk-km of the home
 * point are walked (at most 20 on foot: about 2-3 hours with the satellite checks); then the rest
 * inside the city corporation around the point, then a seeded sample of the rest, checked on
 * satellite imagery. Tier C candidates: the 30 nearest the point. The point is the owner's and is
 * passed on the command line only: it never goes into the repository.
 */
async function sheet(db: Sql, out: string, home: HomePoint | null, walkKm: number): Promise<void> {
  const pt = home ? `POINT(${home.lon} ${home.lat})` : null;
  const [city] = pt
    ? await db<{ place_id: string }[]>`select place_id from pub.place where tier = 'city_corporation' and st_contains(geom, st_geomfromtext(${pt}, 4326)) limit 1`
    : [];
  const cityId = city?.place_id ?? null;
  const gold = await db<SheetRow[]>`
    with g as (
      select g.*, case when ${pt}::text is null then null
                       else st_distance(g.geom::geography, st_geomfromtext(${pt}, 4326)::geography) / 1000 end as km,
             ${cityId}::text is not null and exists (select 1 from pub.place c where c.place_id = ${cityId} and st_intersects(c.geom, g.geom)) as in_city
        from ${db(GOLD + '.loc_gold')} g where g.unusable is null)
    select g.record_id, g.asset_class, g.basis, coalesce(w.title_en, w.title_bn, '') as title,
           concat_ws(', ', u.name_en, z.name_en) as place,
           st_y(st_pointonsurface(g.geom)) as lat, st_x(st_pointonsurface(g.geom)) as lon,
           round(g.km::numeric, 1)::float8 as km, g.sources ->> 'feature_id' as feature
      from g left join pub.work w on w.anchor_record_id = g.record_id
      left join pub.place u on u.place_id = w.union_id left join pub.place z on z.place_id = w.upazila_id
     order by case when g.km <= ${walkKm} then 0 when g.in_city then 1 else 2 end,
              case when g.km <= ${walkKm} or g.in_city then g.km end nulls last, md5(${GOLD_SEED} || ':sheet:' || g.record_id)
     limit 100`;
  const tierC = await db<SheetRow[]>`
    with c as (
      select lc.record_id, lc.payload, lc.payload -> 'candidates' -> 0 ->> 'feature_id' as fid from pub.loc_candidate lc
       where lc.task = 'site' and jsonb_array_length(lc.payload -> 'candidates') >= 1)
    select c.record_id, 'tier_c' as asset_class, 'candidate' as basis,
           coalesce(c.payload -> 'work' ->> 'title_en', c.payload -> 'work' ->> 'title_bn', '') as title,
           concat_ws(', ', c.payload -> 'phrase' ->> 'union', c.payload -> 'candidates' -> 0 ->> 'upazila') as place,
           st_y(f.pt) as lat, st_x(f.pt) as lon,
           case when ${pt}::text is null then null
                else round((st_distance(f.pt::geography, st_geomfromtext(${pt}, 4326)::geography) / 1000)::numeric, 1)::float8 end as km,
           concat(f.feature_id, ' ', coalesce(f.name_en, '')) as feature
      from c join gz.feature f on f.feature_id = c.fid
     order by 8 nulls last, md5(${GOLD_SEED} || ':sheet-c:' || c.record_id)
     limit 30`;
  let onFoot = 0;
  const mode = (r: SheetRow) => {
    const m = walkMode(r.km, walkKm, onFoot);
    if (m === 'foot') onFoot++;
    return m;
  };
  const ask = (r: SheetRow) =>
    r.basis === 'candidate'
      ? 'Is the candidate the real site of this work? yes / no / unsure'
      : r.basis === 'road_id_and_name'
        ? 'Is this the road the title names? yes / no / unsure'
        : 'Is the work (or the institution it names) at this point, within 150 m? yes / no / unsure';
  const lines = [tsv(['n', 'mode', 'record_id', 'class', 'basis', 'km_from_home', 'place', 'lat', 'lon', 'map', 'feature', 'question', 'title', 'answer', 'note'])];
  [...gold, ...tierC].forEach((r, i) =>
    lines.push(
      tsv([i + 1, mode(r), r.record_id, r.asset_class, r.basis, r.km, r.place, r.lat.toFixed(5), r.lon.toFixed(5),
           `https://www.google.com/maps/search/?api=1&query=${r.lat.toFixed(5)},${r.lon.toFixed(5)}`, r.feature, ask(r), r.title.slice(0, 200), '', '']),
    ),
  );
  const file = join(out, home ? 'walk-sheet.tsv' : 'walk-sheet-no-home.tsv');
  writeFileSync(file, lines.join('\n') + '\n');
  const near = gold.filter((r) => r.km != null && r.km <= walkKm).length;
  console.log(`${file}: ${gold.length} gold works (${near} within ${walkKm} km), ${tierC.length} tier C candidates, ${onFoot} on foot` +
    `${cityId ? `, city ${cityId}` : ''}${home ? '' : ' (no --home-point: all satellite)'}`);
}

interface GoldOnLged {
  gold_id: string;
  record_id: string;
  asset_class: GoldClass;
  basis: Basis;
  split: string;
  old_feature: string;
  old_core: string | null;
}

/**
 * K2: the gold rows whose point is an LGED school-layer point. Each is put through the gold set's own
 * rule again with OSM and NSDI features only (typed_and_feature: the typed pin within 150 m of one
 * fitting feature the title names; reader: exactly one fitting feature of the union the title names,
 * and it must carry the very name the reader accepted, so the reading still holds). One fitting
 * feature (one cluster; its OSM point first): the row moves to that point and keeps the old feature
 * id in sources.rebased_from. Otherwise it is marked unusable. Without --apply nothing is written.
 */
async function rebase(db: Sql, gzSchema: string, apply: boolean): Promise<void> {
  const gz = schemaOf(gzSchema);
  const goldT = db(GOLD + '.loc_gold');
  const rows = await db<GoldOnLged[]>`
    select g.gold_id::text, g.record_id, g.asset_class, g.basis, g.split, g.sources ->> 'feature_id' as old_feature, f.core_norm as old_core
      from ${goldT} g left join ${db(gz + '.feature')} f on f.feature_id = g.sources ->> 'feature_id'
     where g.unusable is null and g.sources ->> 'feature_id' like 'lged_edu:%'
     order by g.record_id`;
  const typedIds = rows.filter((r) => r.basis === 'typed_and_feature').map((r) => r.record_id);
  const readerIds = rows.filter((r) => r.basis === 'reader').map((r) => r.record_id);
  const found = new Map<string, Proposal>();
  for (const p of typedIds.length ? fromPairs(await typedPairs(db, gz, typedIds), 'typed_and_feature') : []) found.set(p.recordId, p);
  for (const p of readerIds.length ? fromPairs(await readerPairs(db, gz, readerIds), 'reader') : []) found.set(p.recordId, p);
  // fromPairs keeps one feature per work; prefer that cluster's OSM point when it has one
  const featureOf = async (p: Proposal) => {
    const [best] = await db<{ feature_id: string; core_norm: string | null }[]>`
      select f.feature_id, f.core_norm from ${db(gz + '.feature')} f
       where f.source_id = any (${PLACING}::text[]) and f.pt is not null
         and coalesce(f.cluster_id::text, f.feature_id) = (select coalesce(cluster_id::text, feature_id) from ${db(gz + '.feature')} where feature_id = ${p.featureId!})
       order by (f.source_id = 'osm') desc, f.feature_id = ${p.featureId!} desc, f.feature_id limit 1`;
    return best;
  };
  const tally = new Map<string, number>();
  const bump = (k: string) => tally.set(k, (tally.get(k) ?? 0) + 1);
  for (const r of rows) {
    const p = found.get(r.record_id);
    let target: { feature_id: string; core_norm: string | null } | undefined;
    let why = '';
    if (!p) why = `its point was LGED's school layer (${r.old_feature}); no single OSM / NSDI feature fits by the gold rules`;
    else {
      target = await featureOf(p);
      if (r.basis === 'reader' && (!r.old_core || target?.core_norm !== r.old_core)) {
        why = `its point was LGED's school layer (${r.old_feature}); the one OSM / NSDI feature found carries another name than the one read`;
        target = undefined;
      }
    }
    const [moved] = target
      ? await db<{ m: number }[]>`
          select round(st_distance(g.geom::geography, f.pt::geography))::int as m
            from ${goldT} g, ${db(gz + '.feature')} f where g.gold_id = ${r.gold_id} and f.feature_id = ${target.feature_id}`
      : [];
    bump(`${r.split} ${target ? 'moved' : 'unusable'}`);
    // rules are tuned on dev: only dev rows are shown one by one
    if (r.split === 'dev')
      console.log(`  dev ${r.record_id} ${r.asset_class.padEnd(10)} ${r.basis.padEnd(17)} ${r.old_feature} -> ${target ? `${target.feature_id} (${moved.m} m)` : 'unusable'}`);
    if (!apply) continue;
    if (target)
      await db`update ${goldT} g set geom = f.pt,
                 sources = g.sources || jsonb_build_object('feature_id', f.feature_id, 'kind', f.kind, 'rebased_from', g.sources ->> 'feature_id',
                                                           'rebased', 'card K2, LGED school layer is a name aid only (owner, 23 Dec 2026)')
                 from ${db(gz + '.feature')} f where g.gold_id = ${r.gold_id} and f.feature_id = ${target.feature_id}`;
    else await db`update ${goldT} set unusable = ${why.slice(0, 300)} where gold_id = ${r.gold_id}`;
  }
  console.log(`gold rows on LGED school points: ${rows.length}${apply ? '' : ' (dry run: --apply writes)'}`);
  for (const [k, n] of [...tally.entries()].sort()) console.log(`  ${k.padEnd(18)} ${n}`);
}

run(async (holder) => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'test-db': { type: 'boolean', default: false },
      out: { type: 'string' },
      accepted: { type: 'string' },
      'per-class': { type: 'string', default: '50' },
      total: { type: 'string', default: '500' },
      'home-point': { type: 'string' },
      'walk-km': { type: 'string', default: '2.5' },
      'gz-schema': { type: 'string', default: 'gz' },
      apply: { type: 'boolean', default: false },
    },
  });
  const cmd = positionals[0];
  if (!values.out) throw new Error('--out <scratch dir> is required (lists never go into the repository)');
  mkdirSync(values.out, { recursive: true });
  const db = await openDb(values['test-db']);
  holder.current = db;
  if (cmd === 'propose') await propose(db, values.out);
  else if (cmd === 'insert') await insert(db, values.out, values.accepted, Number(values['per-class']), Number(values.total));
  else if (cmd === 'sheet') await sheet(db, values.out, parseHomePoint(values['home-point']), Number(values['walk-km']));
  else if (cmd === 'rebase') await rebase(db, values['gz-schema']!, values.apply!);
  else throw new Error('usage: loc-gold propose|insert|sheet|rebase --out <dir>');
});
