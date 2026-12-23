// The back-test of method 3 (docs/LOCATE.md "Gates"): reads bld.m3_eval, which
// `LOC_EVAL=1 etl/build/build.sh --only 36` (or a full build with LOC_EVAL=1) leaves behind, and
// scores the gazetteer tiers against the coordinates typed in the records: precision within
// 150 m, within 500 m, median error and the Wilson 95% lower bound, by tier, by the source of the
// point and by kind. With --record it writes one app.loc_gate_eval row per gate and opens or closes
// gazetteer_a / gazetteer_b on the result (the database refuses to open a gate on anything else).
//
//   set -a; . ~/services/deshmap/deshmap.env; set +a
//   pnpm loc:eval                 # print only
//   pnpm loc:eval --record        # record the measurements and set the gates
//
// What a gate is judged on: the placements that would be shown - two-list matches (owner, 23 Dec
// 2026: two independent lists, OpenStreetMap and NSDI, put a fitting institution within 150 m). Points from the LGED survey are measured apart (gazetteer_lged_coords), recorded as
// not passed: that gate opens only on the owner's ruling about the survey's licence. Each gate also
// needs the hand audit of 200 school matches (an app.loc_gate_eval row of gazetteer_b with test_set
// 'audit_200_schools' that passed), because the typed pins are nearly all mosques.
//
// The gold path (docs/LOCATE.md "The gold set"): scores typed_coords, road_named, gazetteer_a,
// gazetteer_b and compound against app.loc_gold, the holdout half unless --split says dev or all. With --record it
// writes one app.loc_gate_eval row per method (test_set 'gold:<split>', passed per the gate's bar)
// and never opens or closes a gate: that stays a separate, deliberate step.
//
//   pnpm loc:eval --gold [--split holdout|dev|all] [--method <m>] [--record]
//
// Method 3's and the compound method's answers are read from <LOC_BLD_SCHEMA>.m3_* / .m10_judged
// (default bld; a private copy's schema in a dry run), the gold set from <LOC_GOLD_SCHEMA>.loc_gold
// (default app). Gold rows marked unusable (the K2 re-base) are left out. --record refuses either
// copy, in both modes (recordRefusal): a dry run is printed only.

import { execSync } from 'node:child_process';
import { sql } from '../src/lib/db/index.ts';
import { backtestRecords, judge, recordRefusal, score, type GazetteerBar, type Score } from '../src/lib/loc/eval.ts';
import { GOLD_CLASSES, scoreGold, type GoldScore } from '../src/lib/loc/gold.ts';

const record = process.argv.includes('--record');

interface Row {
  tier: string;
  point_source: string | null;
  inst_type: string;
  error_m: string | null;
  record_id: string;
  inst_name: string;
  feature_id: string | null;
  truth_evidence: string;
  two_list: boolean;
}

// The schema of method 3's and method 10's build tables (default bld; a dry run's private copy) and
// of the gold set (default app; a dry run's copy of app.loc_gold with its re-base applied).
const schemaOf = (env: string, dflt: string) => {
  const s = process.env[env] || dflt;
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`${env} is not a schema name`);
  return s;
};
const BLD = schemaOf('LOC_BLD_SCHEMA', 'bld');
const GOLD = schemaOf('LOC_GOLD_SCHEMA', 'app');
const goldTable = () => sql(GOLD + '.loc_gold');
// (both modes: a dry run's copy is never recorded, so it can never open or close a live gate)
const refusal = recordRefusal(record, BLD, GOLD);
if (refusal) throw new Error(refusal);
const group = (t: string) =>
  /school|college|madrasa/.test(t)
    ? 'education'
    : /mosque|eidgah|graveyard|temple|church|pagoda/.test(t)
      ? 'religious'
      : /market|growth/.test(t)
        ? 'market'
        : /uhc|clinic|fwc|hospital/.test(t)
          ? 'health'
          : 'other';
const fmt = (s: Score) =>
  `n ${String(s.n).padStart(5)}  within 150 m ${(s.precision * 100).toFixed(1).padStart(5)}%  ` +
  `Wilson ${(s.wilsonLo * 100).toFixed(1).padStart(5)}%  within 500 m ${(s.within500 * 100).toFixed(1).padStart(5)}%  ` +
  `median ${s.medianErrM == null ? '-' : Math.round(s.medianErrM) + ' m'}`;

const argOf = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

interface GoldRow {
  record_id: string;
  asset_class: string;
  basis: string;
  tolerance_m: number;
  error_m: number | null;
}

const GOLD_METHODS = ['typed_coords', 'road_named', 'gazetteer_a', 'gazetteer_b', 'compound'] as const;

// Each method's placement of a gold work, in metres from the gold geometry (null: placed nothing).
// A line against a line is the Hausdorff distance in metres (EPSG 3106, Bangladesh TM); anything
// else the shortest distance. Works are found by the gold record id's work in pub.record.
async function goldErrors(method: (typeof GOLD_METHODS)[number], split: string): Promise<GoldRow[]> {
  const all = split === 'all';
  if (method === 'typed_coords')
    return sql<GoldRow[]>`
      select g.record_id, g.asset_class, g.basis, g.tolerance_m,
             (select min(st_distance(p.geom::geography, g.geom::geography)) from pub.record r join pub.work_place p using (work_id)
               where r.record_id = g.record_id and p.method = 'typed_coords' and p.precision = 1 and p.geom is not null) as error_m
        from ${goldTable()} g where g.unusable is null and (${all} or g.split = ${split})`;
  if (method === 'road_named')
    return sql<GoldRow[]>`
      select g.record_id, g.asset_class, g.basis, g.tolerance_m,
             (select min(case when geometrytype(g.geom) = 'POINT' then st_distance(rd.geom::geography, g.geom::geography)
                              else st_hausdorffdistance(st_transform(rd.geom, 3106), st_transform(g.geom, 3106)) end)
                from pub.record r join pub.work_road wr using (work_id) join pub.road rd using (road_code)
               where r.record_id = g.record_id and wr.basis = 'named' and wr.n_roads = 1) as error_m
        from ${goldTable()} g where g.unusable is null and (${all} or g.split = ${split})`;
  if (method === 'compound') {
    const schema = BLD;
    const [has] = await sql<{ ok: boolean }[]>`select to_regclass(${schema + '.m10_judged'}) is not null as ok`;
    if (!has.ok) throw new Error(`${schema}.m10_judged does not exist: method 10 (37_compound.sql) has not been run`);
    // every accepted match, a work with a typed pin included (its text names the compound as well)
    return sql<GoldRow[]>`
      select g.record_id, g.asset_class, g.basis, g.tolerance_m,
             (select min(st_distance(j.pt::geography, g.geom::geography)) from pub.record r join ${sql(schema + '.m10_judged')} j using (work_id)
               where r.record_id = g.record_id and j.decision = 'accepted' and j.pt is not null) as error_m
        from ${goldTable()} g where g.unusable is null and (${all} or g.split = ${split})`;
  }
  const [ok] = await sql<{ ok: boolean }[]>`select to_regclass(${BLD + '.m3_judged'}) is not null as ok`;
  if (!ok.ok) throw new Error(`${BLD}.m3_judged does not exist: the gazetteer has not been run by a build`);
  const tier = method === 'gazetteer_a' ? 'A' : 'B';
  // the back-test's answer (typed coordinates removed from the text) when the work is in it, else
  // the production answer (works with no pin); a work of several parts: its nearest part. Only a
  // two-list match is a pin (owner, 23 Dec 2026: two independent lists within 150 m); a one-list
  // match is an "about here" place hint and places nothing here.
  const judged = sql(BLD + '.m3_judged');
  return sql<GoldRow[]>`
    select g.record_id, g.asset_class, g.basis, g.tolerance_m,
           (select min(st_distance(j.pt::geography, g.geom::geography)) from pub.record r join ${judged} j using (work_id)
             where r.record_id = g.record_id and j.tier = ${tier} and j.pt is not null and j.two_list
               and j.eval = exists (select 1 from ${judged} e where e.work_id = r.work_id and e.eval)) as error_m
      from ${goldTable()} g where g.unusable is null and (${all} or g.split = ${split})`;
}

const fmtGold = (s: GoldScore) =>
  `gold ${String(s.nGold).padStart(4)}  placed ${String(s.nPlaced).padStart(4)}  right ${String(s.hits).padStart(4)}  ` +
  `precision ${(s.precision * 100).toFixed(1).padStart(5)}%  Wilson ${(s.wilsonLo * 100).toFixed(1).padStart(5)}%  ` +
  `recall ${(s.recall * 100).toFixed(1).padStart(5)}%  median ${s.medianErrM == null ? '-' : Math.round(s.medianErrM) + ' m'}`;

async function goldMain(): Promise<void> {
  const split = argOf('--split') ?? 'holdout';
  if (!['holdout', 'dev', 'all'].includes(split)) throw new Error('--split is holdout, dev or all');
  // Holdout rule (LOCATE, "The gold set"): rules are tuned on dev, so only a holdout eval may be recorded.
  // The gate guard trusts any passing row of the method, so a recorded dev or all row could open a gate.
  if (record && split !== 'holdout') throw new Error('--record is only allowed with --split holdout (dev and all are for tuning)');
  const only = argOf('--method');
  const methods = GOLD_METHODS.filter((m) => !only || m === only);
  if (!methods.length) throw new Error(`--method is one of ${GOLD_METHODS.join(', ')}`);
  const buildRef = (() => {
    try {
      return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
    } catch {
      return 'unknown';
    }
  })();
  for (const m of methods) {
    const rows = (await goldErrors(m, split)).map((r) => ({ ...r, error_m: r.error_m == null ? null : Number(r.error_m) }));
    const sc = (xs: GoldRow[]) => scoreGold(xs.map((r) => ({ errorM: r.error_m, toleranceM: r.tolerance_m })));
    const s = sc(rows);
    console.log(`\n${m} on gold:${split}: ${fmtGold(s)}`);
    const byClass = Object.fromEntries(GOLD_CLASSES.map((c) => [c, sc(rows.filter((r) => r.asset_class === c))]));
    const byBasis = Object.fromEntries(['typed_and_feature', 'road_id_and_name', 'reader'].map((b) => [b, sc(rows.filter((r) => r.basis === b))]));
    for (const [k, v] of [...Object.entries(byClass), ...Object.entries(byBasis)]) if (v.nPlaced) console.log(`  ${k.padEnd(18)} ${fmtGold(v)}`);
    const [g] = await sql<{ threshold: GazetteerBar & { parser_precision?: number } }[]>`select threshold from app.loc_gate where method = ${m}`;
    const bar: GazetteerBar = { precision: g.threshold.precision ?? g.threshold.parser_precision, wilson_lo: g.threshold.wilson_lo, n_min: g.threshold.n_min };
    const v = judge({ n: s.nPlaced, hits: s.hits, precision: s.precision, wilsonLo: s.wilsonLo, within500: 0, medianErrM: s.medianErrM, apart500: 0 }, bar);
    console.log(`  bar ${JSON.stringify(bar)}: ${v.passed ? 'met' : 'not met'}${v.reasons.length ? ' - ' + v.reasons.join('; ') : ''}`);
    if (!record) continue;
    const ins = await sql<{ eval_id: string }[]>`
      insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, precision, wilson_lo, median_err_m, passed, build_ref, detail, note)
      values (${m}, ${'gold:' + split}, ${s.nPlaced}, ${s.hits}, ${s.precision.toFixed(5)}, ${s.wilsonLo.toFixed(5)},
              ${s.medianErrM == null ? null : s.medianErrM.toFixed(1)}, ${v.passed}, ${buildRef},
              ${sql.json({ n_gold: s.nGold, recall: s.recall, by_class: byClass, by_basis: byBasis, reasons: v.reasons } as never)},
              ${`gold set (app.loc_gold, ${split}): placements within each row's tolerance; recorded only, the gate is not changed (scripts/loc-eval.ts --gold)`})
      returning eval_id::text`;
    console.log(`  recorded eval ${ins[0].eval_id} (gate unchanged)`);
  }
}

async function main(): Promise<void> {
  if (process.argv.includes('--gold')) return goldMain();
  const exists = await sql<{ ok: boolean }[]>`select to_regclass(${BLD + '.m3_eval'}) is not null as ok`;
  if (!exists[0].ok) throw new Error(`${BLD}.m3_eval does not exist: run LOC_EVAL=1 etl/build/build.sh --only 36 first`);
  const rows = await sql<Row[]>`
    select tier, point_source, inst_type, error_m::text, record_id, inst_name, feature_id, truth_evidence, two_list
      from ${sql(BLD + '.m3_eval')}`;
  const err = (r: Row) => ({ errorM: r.error_m == null ? null : Number(r.error_m) });

  console.log(`back-test works (one typed pin, one institution, placed by text): ${rows.length}`);
  const byTier = new Map<string, number>();
  for (const r of rows) byTier.set(r.tier, (byTier.get(r.tier) ?? 0) + 1);
  console.log('decisions:', Object.fromEntries([...byTier.entries()].sort()));

  const sel = (tiers: string[], shown: boolean | null, kind?: string) =>
    rows.filter(
      (r) =>
        tiers.includes(r.tier) &&
        (shown == null || (shown ? r.two_list : r.point_source === 'lged_edu')) &&
        (kind == null || group(r.inst_type) === kind),
    );

  console.log('\nby tier, points that would be shown (two lists within 150 m: OpenStreetMap, NSDI):');
  for (const t of ['A', 'B']) console.log(`  tier ${t}: ${fmt(score(sel([t], true).map(err)))}`);
  console.log(`  A or B: ${fmt(score(sel(['A', 'B'], true).map(err)))}`);
  console.log('\nby source of the point:');
  for (const t of ['A', 'B'])
    for (const src of ['osm', 'nsdi', 'deshmap_pin', 'lged_edu'])
      console.log(`  tier ${t} ${src.padEnd(12)}: ${fmt(score(rows.filter((r) => r.tier === t && r.point_source === src).map(err)))}`);
  console.log('\nby kind (tiers A and B, shown points):');
  for (const k of ['religious', 'education', 'market', 'health', 'other'])
    console.log(`  ${k.padEnd(10)}: ${fmt(score(sel(['A', 'B'], true, k).map(err)))}`);
  console.log('\nby the kind of typed pin (tiers A and B, shown points):');
  for (const ev of ['gps_confirmed', 'pin_union_from_text', 'gps_text'])
    console.log(`  ${ev.padEnd(20)}: ${fmt(score(rows.filter((r) => ['A', 'B'].includes(r.tier) && r.two_list && r.truth_evidence === ev).map(err)))}`);
  console.log(`\ntier C (left for agent sessions): ${fmt(score(sel(['C'], null).map(err)))}`);

  // The ceiling: two typed pins of different works that name the same institution (same kind, same
  // core) in the same union. They are the truth this test measures against, and they agree within
  // 150 m only so often: a matcher cannot be measured as more precise than the truth is.
  const ceiling = await sql<{ ntok: number; n: number; p150: string; p500: string }[]>`
    with p as (
      select least(array_length(string_to_array(a.core_norm, ' '), 1), 3) as ntok, st_distance(a.pt::geography, b.pt::geography) as d
        from gz.feature a join gz.feature b on b.source_id = 'deshmap_pin' and b.feature_id > a.feature_id and b.union_id = a.union_id
         and b.core_norm = a.core_norm and b.kind = a.kind and (b.ext_ids ->> 'work_id') <> (a.ext_ids ->> 'work_id')
         and (b.ext_ids ->> 'title_norm') <> (a.ext_ids ->> 'title_norm')
       where a.source_id = 'deshmap_pin')
    select ntok, count(*)::int as n, round(avg((d <= 150)::int), 3)::text as p150, round(avg((d <= 500)::int), 3)::text as p500
      from p group by 1 order by 1`;
  console.log('\nthe truth against itself: typed pins of two works naming the same institution in the same union');
  for (const c of ceiling) console.log(`  core of ${c.ntok}${c.ntok === 3 ? '+' : ''} word(s): ${c.n} pairs, within 150 m ${c.p150}, within 500 m ${c.p500}`);

  // the strictest subset: the same core word for word, three words or more, inside the named union
  const strict = await sql<Row[]>`
    select e.tier, e.point_source, e.inst_type, e.error_m::text, e.record_id, e.inst_name, e.feature_id, e.truth_evidence, e.two_list
      from ${sql(BLD + '.m3_eval')} e join ${sql(BLD + '.m3_judged')} j using (qid)
     where e.tier in ('A', 'B') and j.s_name = 1.0 and j.in_union and array_length(string_to_array(lower(j.core), ' '), 1) >= 3`;
  console.log(`same core word for word, 3+ words, inside the named union: ${fmt(score(strict.filter((r) => r.two_list).map(err)))}`);

  const misses = sel(['A', 'B'], true)
    .filter((r) => r.error_m != null && Number(r.error_m) > 1000)
    .sort((a, b) => a.record_id.localeCompare(b.record_id));
  console.log(`\nmisses over 1 km (tiers A/B, shown): ${misses.length}; the first 50 to read by hand:`);
  for (const m of misses.slice(0, 50))
    console.log(`  ${m.record_id}  ${m.tier}  ${Math.round(Number(m.error_m))} m  ${m.feature_id}  ${m.inst_name}`);

  // one institution, two places: production queries of the same kind and core in the same
  // place resolved to different clusters
  const dis = await sql<{ groups: number; split: number }[]>`
    select count(*)::int as groups, count(*) filter (where n_cl > 1)::int as split from (
      select count(distinct cl) as n_cl from ${sql(BLD + '.m3_judged')}
       where not eval and tier in ('A', 'B')
       group by inst_type, lower(core), coalesce(array_to_string(unions, ','), array_to_string(upazilas, ','))
      having count(distinct record_id) > 1) g`;
  const disagreement = dis[0].groups ? dis[0].split / dis[0].groups : 0;
  console.log(`\none institution resolved to two places: ${dis[0].split} of ${dis[0].groups} groups of records`);

  const gates = await sql<{ method: string; threshold: GazetteerBar }[]>`
    select method, threshold from app.loc_gate where method in ('gazetteer_a', 'gazetteer_b')`;
  const audit = await sql<{ passed: boolean; eval_id: string; precision: string }[]>`
    select passed, eval_id::text, precision::text from app.loc_gate_eval
     where method = 'gazetteer_b' and test_set = 'audit_200_schools' order by measured_at desc limit 1`;
  const auditOk = audit.length > 0 && audit[0].passed;
  console.log(`hand audit of 200 school matches: ${audit.length ? `${audit[0].precision} (${auditOk ? 'passed' : 'failed'})` : 'not recorded'}`);

  const buildRef = (() => {
    try {
      return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
    } catch {
      return 'unknown';
    }
  })();
  for (const g of gates) {
    const tier = g.method === 'gazetteer_a' ? 'A' : 'B';
    const s = score(sel([tier], true).map(err), g.threshold.within_m ?? 150);
    const dShare = Math.max(s.apart500, tier === 'A' ? disagreement : 0);
    const v = judge(s, g.threshold, dShare);
    if (!auditOk) v.reasons.push('the hand audit of 200 school matches has not passed');
    const passed = v.passed && auditOk;
    console.log(`\n${g.method}: ${passed ? 'PASSED' : 'not passed'}${v.reasons.length ? ' - ' + v.reasons.join('; ') : ''}`);
    if (!record) continue;
    // A gate whose bar is another test (gazetteer_a since migration 306: a hand read of two-list pins)
    // is measured by that test; a back-test row would close it on a bar it no longer has.
    const bar = (g.threshold as { test?: string }).test;
    if (!backtestRecords(bar)) {
      console.log(`  not recorded: ${g.method}'s bar is ${bar} (app.loc_gate.threshold), not this back-test`);
      continue;
    }
    const detail = {
      by_source: Object.fromEntries(
        ['osm', 'nsdi', 'deshmap_pin', 'lged_edu'].map((src) => [src, score(rows.filter((r) => r.tier === tier && r.point_source === src).map(err))]),
      ),
      within500: s.within500,
      audit_eval_id: audit[0]?.eval_id ?? null,
      reasons: v.reasons,
    };
    const ins = await sql<{ eval_id: string }[]>`
      insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, precision, wilson_lo, median_err_m, disagreement, passed, build_ref, detail, note)
      values (${g.method}, 'typed_pin_backtest', ${s.n}, ${s.hits}, ${s.precision.toFixed(5)}, ${s.wilsonLo.toFixed(5)},
              ${s.medianErrM == null ? null : s.medianErrM.toFixed(1)}, ${dShare.toFixed(5)}, ${passed}, ${buildRef},
              ${sql.json(detail)}, ${`tier ${tier}, two-list matches (OpenStreetMap, NSDI within 150 m), within 150 m of the typed pin (scripts/loc-eval.ts)`})
      returning eval_id::text`;
    await sql`update app.loc_gate set enabled = ${passed}, last_eval_id = ${ins[0].eval_id}, changed_by = 'scripts/loc-eval.ts',
                note = ${(passed ? 'back-test passed' : 'back-test not passed: ' + v.reasons.join('; ')).slice(0, 500)}
               where method = ${g.method}`;
    console.log(`  recorded eval ${ins[0].eval_id}; gate ${passed ? 'on' : 'off'}`);
  }
  // the LGED survey's points: measured, never opened here (the owner rules on the licence)
  const lged = score(sel(['A', 'B'], false).map(err));
  console.log(`\nLGED survey points (tiers A/B): ${fmt(lged)}`);
  if (record && lged.n > 0) {
    await sql`insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, precision, wilson_lo, median_err_m, passed, build_ref, note)
              values ('gazetteer_lged_coords', 'typed_pin_backtest', ${lged.n}, ${lged.hits}, ${lged.precision.toFixed(5)},
                      ${lged.wilsonLo.toFixed(5)}, ${lged.medianErrM == null ? null : lged.medianErrM.toFixed(1)}, false, ${buildRef},
                      'measured only: this gate opens on the owner''s ruling about the HDX LGED licence, not on a measurement')`;
  }
}

main()
  .then(() => sql.end())
  .catch(async (e) => {
    console.error(e);
    await sql.end({ timeout: 1 });
    process.exit(1);
  });
