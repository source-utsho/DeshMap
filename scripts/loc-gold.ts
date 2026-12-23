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

async function typedPairs(db: Sql): Promise<Pair[]> {
  // typed pins (P1: they passed every pin check), one per work, in the union the title names
  return db<Pair[]>`
    with tp as (
      select w.anchor_record_id as record_id, w.work_type, coalesce(w.title_en, w.title_bn) as title, p.evidence, p.geom as pin,
             p.union_id, count(*) over (partition by w.work_id) as n_pins
        from pub.work w join pub.work_place p using (work_id)
       where p.precision = 1 and w.site_kind = 'site'),
    tu as (
      select tp.*, ' ' || public.dm_norm(tp.title) || ' ' as tn, pl.name_en as union_name
        from tp join pub.place pl on pl.place_id = tp.union_id
       where tp.n_pins = 1 and ' ' || public.dm_norm(tp.title) || ' ' like '% ' || public.dm_norm(pl.name_en) || ' %')
    select tu.record_id, tu.work_type, tu.title, tu.tn, f.core_norm, f.feature_id, f.kind_group, f.kind, f.name_en,
           coalesce(f.cluster_id::text, f.feature_id) as cl, round(st_distance(f.pt::geography, tu.pin::geography))::int as d,
           tu.evidence, tu.union_name
      from tu join gz.feature f
        on f.source_id in ('osm', 'lged_edu') and f.site_ok and f.kind_group <> 'settlement' and f.pt is not null
       and st_dwithin(f.pt, tu.pin, 0.0016) and st_dwithin(f.pt::geography, tu.pin::geography, 150)
       and length(f.core_norm) >= 5 and tu.tn like '% ' || f.core_norm || ' %'`;
}

async function readerPairs(db: Sql): Promise<Pair[]> {
  // works with no pin or line (best place P3 or coarser) whose union is known, and works of the
  // scarce classes whose upazila only is known, works of a city corporation; features of that union / upazila (independently
  // mapped: OSM, LGED's survey; never a DeshMap pin) whose name the title writes
  return db<Pair[]>`
    with gen as materialized (
      -- a core that many features share ("bridge", "central") or that is a place's own name ("Bhanga" in
      -- Bhanga upazila) does not say which feature the title means
      select core_norm as core from gz.feature where core_norm is not null group by 1 having count(*) >= 15
       union select public.dm_norm(name_en) from pub.place where name_en is not null),
    w as materialized (
      select w.anchor_record_id as record_id, w.work_type, coalesce(w.title_en, w.title_bn) as title,
             case when w.union_id like 'UN-%' then w.union_id end as union_id, w.upazila_id,
             ' ' || public.dm_norm(coalesce(w.title_en, w.title_bn)) || ' ' as tn
        from pub.work w
       where w.site_kind = 'site' and w.best_precision >= 3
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
      from w join gz.feature f
        on f.union_id = w.union_id
       and f.source_id in ('osm', 'lged_edu') and f.kind_group <> 'settlement' and (f.site_ok or f.kind_group = 'water')
       and f.pt is not null and length(f.core_norm) >= 5 and w.tn like '% ' || f.core_norm || ' %'
       and f.core_norm not in (select core from gen)
      join pub.place pl on pl.place_id = w.union_id
     union all
    select w.record_id, w.work_type, w.title, w.tn, f.core_norm, f.feature_id, f.kind_group, f.kind, f.name_en,
           coalesce(f.cluster_id::text, f.feature_id) as cl, null::int as d, null::text as evidence,
           concat_ws(' ', pl.name_en, pl.tier) as union_name
      from w join gz.feature f
        on w.union_id is null and f.upazila_id = w.upazila_id
       and f.source_id in ('osm', 'lged_edu') and f.kind_group <> 'settlement' and (f.site_ok or f.kind_group = 'water')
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
  const existing = await db<{ record_id: string; asset_class: string; split: string }[]>`select record_id, asset_class, split from app.loc_gold`;
  const known = new Set(existing.map((r) => r.record_id));
  const fresh = chosen.filter((p) => !known.has(p.recordId));
  // rows already stored keep their split; the new ones are halved per class among themselves
  const split = goldSplit(GOLD_SEED, fresh.map((p) => ({ recordId: p.recordId, cls: p.cls })));
  let n = 0;
  for (const p of fresh) {
    const checkedBy = p.basis === 'reader' ? 'reader' : 'rule';
    const sources = { ...p.sources, ...(p.basis === 'reader' ? { read: 'card K5 builder, 23 Dec 2026' } : {}) };
    const r = p.roadCode
      ? await db`insert into app.loc_gold (record_id, asset_class, geom, tolerance_m, basis, sources, checked_by, seed, split)
                 select ${p.recordId}, ${p.cls}, r.geom, ${p.toleranceM}, ${p.basis}, ${db.json(sources as never)}, ${checkedBy}, ${GOLD_SEED}, ${split.get(p.recordId)!}
                   from pub.road r where r.road_code = ${p.roadCode} on conflict (record_id) do nothing`
      : await db`insert into app.loc_gold (record_id, asset_class, geom, tolerance_m, basis, sources, checked_by, seed, split)
                 select ${p.recordId}, ${p.cls}, f.pt, ${p.toleranceM}, ${p.basis}, ${db.json(sources as never)}, ${checkedBy}, ${GOLD_SEED}, ${split.get(p.recordId)!}
                   from gz.feature f where f.feature_id = ${p.featureId!} on conflict (record_id) do nothing`;
    n += r.count;
  }
  console.log(`inserted ${n} (${existing.length} were there)`);
  const counts = await db<{ asset_class: string; basis: string; split: string; n: number }[]>`
    select asset_class, basis, split, count(*)::int as n from app.loc_gold group by 1, 2, 3 order by 1, 2, 3`;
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
        from app.loc_gold g)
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
  else throw new Error('usage: loc-gold propose|insert|sheet --out <dir>');
});
