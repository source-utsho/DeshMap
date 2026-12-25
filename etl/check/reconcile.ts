// DeshMap's numbers against the warehouse (docs/DATA.md §7). `pnpm test:data` checks the live
// pub; the nightly refresh runs it on the staging schema before the swap:
//
//   pnpm test:data                  # schema pub
//   pnpm test:data -- --schema pub_next
//
// Warehouse numbers are taken in the same run, one cheap single-table query at a time, through the
// read-only command of docs/DATA.md. Prints one table; exits 1 when any check fails.
//
// The DeshMap-side checks run side by side, DESHMAP_CHECK_POOL units at a time (default 6; 1 is the
// old one-at-a-time run); warehouse queries still go one at a time through one queue. The table is
// printed in the same order and with the same verdicts as a one-at-a-time run (./schedule.ts). The
// seconds each check took go to stderr as it finishes, and the slowest are listed under the table.

import { AsyncLocalStorage } from 'node:async_hooks';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import postgres from 'postgres';
import { aboutChecks } from './about';
import { FS, RS, splitRows } from './psql-rows';
import { NO_OFFICE_OLD_DAYS, noOfficeBar, noOfficeOk, noOfficeText } from './no-office';
import { summarise } from './summary';
import { joinInOrder, runLimited, serialQueue, slowest, type UnitResult } from './schedule';

type Row = Record<string, unknown>;

// Pairs the duplicate readings of R1 may still find (otherSources; measured 11 Dec 2026 after the
// second independent check, docs/DATA.md "Measured after the second check"): World Bank contracts
// with two or more e-GP contracts of the same day, title and value - lots of one package, 26 - and
// awards in taka with an e-GP contract of the same value and title, 0. A little room for new rows.
// Third check of R1 (11 Dec 2026): R1 awards that another R1 record publishes as the same award,
// read without the build's keys: 730 on the pub before the pair rules, 73 after (25 AIIB lines
// that are a co-financing share of a Bank contract or one of several lines of a package, 40 BPPA
// reports beside a Bank contract of the same package and day but outside the year's rate - mostly
// individual consultants, two reports per contract -, 6 reports of one package and value whose
// winners are persons, 2 joined only after the pair was judged). A little room for new rows.
const R1_DUP_ALLOWED = { wc: 30, taka: 5, cross: 80, wcPkg: 2 };
// pins the check's own loose reading of union names finds far from every union named, where the
// build's reading differs. 12 Dec 2026 (after the second independent check, which found the earlier
// allowance of 14 hiding far pins - C-748805, C-659453, C-8570 - now refused by the build): 9 pin
// rows on 5 records, each read - two lists of sites naming several unions (C-122646, 5 rows;
// C-173428), and three pins in the place their text names, read wrongly here (C-2699788 "South
// Durgapur Union" in Dakshin Algi Durgapur, C-607748 "Union Neguary" in Nigair, C-661234 "Union
// Nazipur" in Nazipur Paurashava). More means the build's reading stopped working.
const L1_LOOSE_ALLOWED = 9;
// (measured on the build, listed in the handoff; 0 is the aim)
const L1_POU_ALLOWED = 1; // C-364056, "Tetulia Union" pinned in Tentulia (a letter apart): the build reads it, this check does not
const L1_TWIN_ALLOWED = 0;
// seconds: since the unit's previous check (or its start); whSeconds: of those, spent waiting for
// the warehouse queue while another unit's warehouse query ran
// (a notice is a line that is printed under the table and blocks nothing: ./summary.ts)
type Check = { name: string; deshmap: string; warehouse: string; ok: boolean; notice?: boolean; note?: string; seconds: number; whSeconds: number; step: string };

const args = process.argv.slice(2);
const schemaArg = args.includes('--schema') ? args[args.indexOf('--schema') + 1] : 'pub';
if (!/^[a-z_][a-z0-9_]*$/.test(schemaArg ?? '')) throw new Error('--schema must be a plain schema name');
const S = schemaArg as string;
const SAMPLE = Number(process.env.DESHMAP_CHECK_SAMPLE ?? 200);
// --only <step>[,<step>]: run some steps only (development; the nightly run runs them all)
const ONLY = args.includes('--only') ? String(args[args.indexOf('--only') + 1]).split(',') : null;

const POOL = Number(process.env.DESHMAP_CHECK_POOL ?? 6);
if (!Number.isInteger(POOL) || POOL < 1 || POOL > 12) throw new Error('DESHMAP_CHECK_POOL must be a whole number from 1 to 12');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set (source the settings file first)');
// No parallel hash joins when checks run side by side: several at once outgrow the container's 1 GB
// of shared memory, as the build's big joins did (etl/build/build.sh). Workers still scan in parallel.
const sql = postgres(url, {
  max: Math.max(2, POOL),
  onnotice: () => {},
  connection: { application_name: 'deshmap-check', ...(POOL > 1 ? { enable_parallel_hash: 'off' } : {}) },
});
const checks: Check[] = [];

// The unit (a step or a part of one) whose code is running: add() files a check under it, and
// times it, whichever other units are running meanwhile.
type UnitState = { checks: Check[]; step: string; last: number; whWait: number };
const unitNow = new AsyncLocalStorage<UnitState>();

// ------------------------------------------------------------------------------------------------
// warehouse: the read-only command of docs/DATA.md, one query at a time

const whQueue = serialQueue();
const whStats = { queries: 0, seconds: 0 };

type Ran = { status: number | null; stdout: string; stderr: string };
function run(cmd: string, argv: string[], maxBuffer: number): Promise<Ran> {
  return new Promise((resolve) => {
    const p = spawn(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    let tooBig = false;
    p.stdout.on('data', (b: Buffer) => {
      size += b.length;
      if (size > maxBuffer) {
        tooBig = true;
        p.kill();
      } else out.push(b);
    });
    p.stderr.on('data', (b: Buffer) => err.push(b));
    p.on('error', (e) => resolve({ status: null, stdout: '', stderr: e.message }));
    p.on('close', (code) => resolve({
      status: tooBig ? null : code,
      // decoded once whole: a chunk may end inside a multi-byte letter
      stdout: Buffer.concat(out).toString('utf8'),
      stderr: (tooBig ? 'output larger than the buffer; ' : '') + Buffer.concat(err).toString('utf8'),
    }));
  });
}

async function wh(query: string): Promise<string[][]> {
  const container = process.env.DESHMAP_WH_CONTAINER ?? 'deshloop-collections-pg16';
  const db = process.env.DESHMAP_WH_DB ?? 'deshloop_source';
  const user = process.env.DESHMAP_WH_USER ?? 'planning_reader';
  const opts = '-c default_transaction_read_only=on -c statement_timeout=5min -c lock_timeout=20s';
  const unit = unitNow.getStore();
  const asked = performance.now();
  // The queue, not the caller, decides when this runs: never two warehouse queries at once, from
  // however many units.
  return whQueue(async () => {
    const started = performance.now();
    if (unit) unit.whWait += (started - asked) / 1000;
    try {
      for (let attempt = 1; attempt <= 3; attempt++) {
        const r = await run(
          'docker',
          // Fields on US and rows on RS, never on tab or newline (./psql-rows.ts says why).
          ['exec', '-e', `PGOPTIONS=${opts}`, container, 'psql', '-X', '-q', '-At', '-F', FS, '-R', RS, '-v', 'ON_ERROR_STOP=1',
            '-U', user, '-d', db, '-c', query],
          64 * 1024 * 1024,
        );
        if (r.status === 0) return splitRows(r.stdout);
        // A warehouse rebuild (04:00-06:00 Dhaka) can hold a lock: wait and try again, never hammer
        // (the queue stays held meanwhile, so no other warehouse query slips in).
        if (attempt < 3) {
          process.stderr.write(`warehouse query failed (attempt ${attempt}), retrying in 60 s: ${r.stderr.trim()}\n`);
          await new Promise((res) => setTimeout(res, 60_000));
        } else {
          throw new Error(`warehouse query failed: ${r.stderr.trim()}`);
        }
      }
      return [];
    } finally {
      whStats.queries++;
      whStats.seconds += (performance.now() - started) / 1000;
    }
  });
}
const whNumber = async (q: string): Promise<number> => Number((await wh(q))[0]?.[0] ?? NaN);

// ------------------------------------------------------------------------------------------------

const fmt = (n: number) => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(n));
function add(name: string, deshmap: number | string, warehouse: number | string, ok: boolean, note?: string, notice = false) {
  const unit = unitNow.getStore();
  const now = performance.now();
  const c: Check = {
    name,
    deshmap: typeof deshmap === 'number' ? fmt(deshmap) : deshmap,
    warehouse: typeof warehouse === 'number' ? fmt(warehouse) : warehouse,
    ok,
    notice,
    note,
    seconds: unit ? (now - unit.last) / 1000 : 0,
    whSeconds: unit?.whWait ?? 0,
    step: unit?.step ?? '-',
  };
  if (unit) {
    unit.last = now;
    unit.whWait = 0;
    unit.checks.push(c);
    if (!notice) process.stderr.write(`check ${c.seconds.toFixed(1).padStart(7)} s  ${c.step}: ${name}\n`);
  } else {
    checks.push(c);
  }
}
// The warehouse keeps collecting while DeshMap builds: new rows since the copy are allowed, a few.
const closeEnough = (dm: number, w: number, share = 0.002, floor = 50) => Math.abs(dm - w) <= Math.max(floor, w * share);
const one = async (q: string): Promise<number> => Number(Object.values((await sql.unsafe(q))[0] as Row)[0]);

// Rows the warehouse collected after DeshMap's copy are the only allowed difference. The copy's
// high-water mark per source (src.load_log, in the source column's own clock) says which rows
// those are; a few rows deleted in the warehouse since the copy are the only other slack.
// (Before 9 Dec 2026 a two-sided 0.2% was allowed: about 2,270 plans or 1,800 contracts could
// have gone missing silently.)
async function highWater(object: string, anyMode: boolean, local: boolean): Promise<string> {
  const r = (await sql.unsafe(
    `select to_char(high_water at time zone $2, 'YYYY-MM-DD HH24:MI:SS.US') as hw from src.load_log
      where object = $1 and high_water is not null ${anyMode ? '' : "and mode = 'full'"}
      order by finished_at desc limit 1`,
    [object, local ? 'Asia/Dhaka' : 'UTC'],
  )) as Row[];
  if (!r.length) throw new Error(`no high-water mark for ${object} in src.load_log`);
  const hw = String(r[0].hw);
  if (!/^\d{4}-\d{2}-\d{2} [\d:.]+$/.test(hw)) throw new Error(`odd high-water mark ${hw}`);
  return local ? hw : `${hw}+00`;
}

async function counts() {
  // [label, kind, warehouse table, time column, column is local time (no zone), tenders take hourly updates]
  const sets: [string, string, string, string, boolean, boolean][] = [
    ['tenders', 'tender', 'public.egp_tender_detail', 'captured_at', false, true],
    ['contracts', 'contract', 'public.egp_contracts', 'scraped_at', true, false],
    ['plan packages', 'plan', 'public.egp_app_package', 'loaded_at', false, false],
  ];
  const srcObject: Record<string, string> = { tender: 'egp_tender_detail', contract: 'egp_contracts', plan: 'egp_app_plan_line' };
  for (const [label, kind, table, col, local, anyMode] of sets) {
    const dm = await one(`select count(*) from ${S}.record where kind = '${kind}'`);
    const hw = await highWater(srcObject[kind], anyMode, local);
    const [w, since] = ((await wh(`select count(*), count(*) filter (where ${col} > '${hw}') from ${table}`))[0] ?? []).map(Number);
    const slack = Math.max(10, Math.round(w * 0.0001));
    const ok = dm <= w + slack && dm >= w - since - slack;
    add(`number of ${label}`, dm, w, ok,
      `allowed: ${fmt(since)} rows collected after the copy (${col} > ${hw}), ${fmt(slack)} deleted since`);
  }
  // gov_projects: 40 seed rows without data_source are not copied (docs/DATA.md "Source copy as built")
  const g = await one(`select count(*) from ${S}.record where kind = 'project'`);
  // nor the 217 e-GP rows: copies of contracts already shown (review round 3, 10_links.sql)
  const gw = await whNumber("select count(*) from public.gov_projects where data_source is not null and data_source not in ('', 'egp')");
  // nor the Election Commission's voting projects (etl.election_work; independent check of R1)
  const gElection = await one(`select count(*) from src.gov_projects where coalesce(data_source, '') not in ('', 'egp')
     and etl.election_work(concat_ws(' ', title, title_bn))`);
  add('number of ADP / other projects (less those about elections)', g, gw - gElection, g === gw - gElection, `about elections, left out: ${gElection}`);
}

async function contractValue() {
  const dm = await one(
    `select coalesce(sum(value_taka), 0) from ${S}.record where kind = 'contract' and detail ->> 'value_source' = 'award_page'`,
  );
  const hw = await highWater('egp_award_detail', false, false);
  const [w, since] = ((await wh(`select coalesce(sum(contract_value_taka), 0),
                                 coalesce(sum(abs(contract_value_taka)) filter (where captured_at > '${hw}'), 0)
                            from public.egp_award_detail`))[0] ?? []).map(Number);
  // values read again after the copy may differ by their whole amount; otherwise Tk 1 crore of slack
  add('sum of contract value (award pages), taka', dm, w, Math.abs(dm - w) <= since + 1e7,
    `allowed: Tk ${fmt(since)} of awards read after the copy, plus Tk 1 crore`);
  // Every contract, including the few hundred with no award-page value (taken from the contract
  // list), against the contract list's own total: that list rounds to Tk 10,000 and is one taka
  // low on 5.8% of rows, so the two agree to a small share, not exactly.
  const dmAll = await one(`select coalesce(sum(value_taka), 0) from ${S}.record where kind = 'contract'`);
  const wAll = await whNumber(
    "select coalesce(sum(value_taka), 0) from public.egp_contracts where value_confidence is distinct from 'none'",
  );
  add('sum of contract value (all contracts) vs contract list, taka', dmAll, wAll, closeEnough(dmAll, wAll, 0.005, 1e6),
    'allowed: 0.5% (the list is rounded)');
  const noSource = await one(
    `select count(*) from ${S}.record where kind = 'contract' and value_taka is not null
        and coalesce(detail ->> 'value_source', '') not in ('award_page', 'contract_list')`,
  );
  add('contract values with no stated source', noSource, 0, noSource === 0);
}

async function openTenders() {
  const dm = await one(
    `select count(*) from ${S}.record where kind = 'tender' and closes_at > now() and coalesce(status, '') <> 'Cancelled'`,
  );
  const dmAll = await one(`select count(*) from ${S}.record where kind = 'tender' and closes_at > now()`);
  // Only the warehouse tenders published by the newest one this build copied: a daytime build takes
  // two hours, and e-GP's hourly readers add new notices meanwhile (24 Dec 2026, the 10:08 hand
  // build: 4,058 against 4,149, all of the gap published after the copy; 3,795 against 3,802 with
  // the cutoff). The hourly top-up brings those in after the swap.
  const cutoff = String(
    Object.values(
      (await sql.unsafe(`select to_char(max(published_at) at time zone 'Asia/Dhaka', 'YYYY-MM-DD HH24:MI:SS') from ${S}.record where kind = 'tender'`))[0] as Row,
    )[0] ?? '',
  );
  const cutoffSql = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(cutoff) ? `'${cutoff}'::timestamp` : 'null';
  const w = await whNumber(
    `select count(*) from public.egp_tender_detail_dated where closes_at_local > (now() at time zone 'Asia/Dhaka')
        and (published_at_local is null or ${cutoffSql} is null or published_at_local <= ${cutoffSql})`,
  );
  add('tenders closing in the future (incl. cancelled)', dmAll, w, closeEnough(dmAll, w, 0.02, 30),
    `warehouse tenders published by ${cutoff || '-'} (the newest this build copied)`);
  const works = await one(`select count(*) from ${S}.work where stage = 'tender_open'`);
  // Stages were set during the build: compare with the tenders open then (a tender that closed
  // between the build and this check made the check fail on a correct build until 9 Dec 2026).
  const dmAtBuild = await one(
    `select count(*) from ${S}.record where kind = 'tender' and coalesce(status, '') <> 'Cancelled'
        and closes_at > (select built_at - interval '1 hour' from ${S}.build_info)`,
  );
  add('open tenders at build time (not cancelled) / works at tender_open', `${fmt(dmAtBuild)} / ${fmt(works)}`, '-',
    works <= dmAtBuild && works > 0, `${fmt(dm)} still open now`);
  // The stage rule recomputed from the records: a work is tender_open when it has no contract and
  // its latest tender notice is not cancelled and closes in the future. "Future" is between the
  // build time (stages were set then; the hourly run moves closed ones on) and now.
  const expected = async (at: string) =>
    one(`with t as (select distinct on (work_id) work_id, status, closes_at from ${S}.record
                     where kind = 'tender' order by work_id, published_at desc nulls last)
         select count(*) from t join ${S}.work w using (work_id)
          where w.n_contracts = 0 and t.closes_at > ${at} and coalesce(t.status, '') <> 'Cancelled'`);
  const lo = await expected('now()');
  // (stages are set in step 50, a few minutes before build_info is written at the end)
  const hi = await expected(`(select built_at - interval '1 hour' from ${S}.build_info)`);
  add('works at tender_open = works whose latest tender is open', works, `${fmt(lo)}-${fmt(hi)}`, works >= lo && works <= hi);
}

async function placement() {
  // cumulative share of records placed at least at each level, per kind; DeshMap >= warehouse
  const levels = ['point', 'road', 'union', 'upazila', 'district'];
  const w = await wh(`
    select kind, best, count(*) from (
      select kind, record_id, min(case precision when 'point' then 1
                                   when 'road' then case when road_in_map then 2 else 4 end
                                   when 'union' then 3 when 'upazila' then 4 when 'city_corporation' then 4
                                   when 'district' then 5 else 6 end) as best
        from public.work_location group by kind, record_id) x
    group by kind, best`);
  const whBy: Record<string, number[]> = {};
  for (const [kind, best, n] of w) {
    const k = kind === 'plan_package' ? 'plan' : (kind as string);
    whBy[k] ??= [0, 0, 0, 0, 0, 0, 0];
    whBy[k][Number(best)] += Number(n);
  }
  // each record's OWN best place (record_place), not its work's: a plan record must not borrow its
  // contract's place, or a record that lost its own place would be hidden
  const dmRows = await sql.unsafe(`
    select r.kind, coalesce(b.best, 6) as best, count(*)::bigint as n
      from ${S}.record r
      left join (select record_id, min(precision) as best from ${S}.record_place group by record_id) b using (record_id)
     where r.kind in ('tender', 'contract', 'plan') group by 1, 2`);
  const dmBy: Record<string, number[]> = {};
  for (const r of dmRows as Row[]) {
    const k = String(r.kind);
    dmBy[k] ??= [0, 0, 0, 0, 0, 0, 0];
    dmBy[k][Number(r.best)] += Number(r.n);
  }
  // Documented exceptions (etl/build/30_place.sql), each allowed only at the levels it can lower:
  // a road line not drawn (reused code, more than ~2 km away, or LGED's map gives the code to a road
  // of another name or of no name) stays at its upazila (levels 2-3);
  // a union that became a pourashava is that pourashava (level 3); a pin that is a shared default
  // or typed to 2 decimals keeps its union or upazila (levels 1 up to the new one); a place read
  // from text whose name the text does not contain is dropped (levels 4-5).
  const firstLevel: Record<string, number> = {
    road_code_scattered_outside_upazila: 2, road_far_from_named_upazila: 2, road_network: 2, union_converted_to_pourashava: 3,
    shared_point: 1, coarse_point: 1, point_on_place_centre: 1, point_far_from_named_place: 1, point_far_from_named_upazila: 1,
    point_far_from_named_pourashava: 1, point_refused_in_work: 1,
    place_name_not_in_text: 4,
    place_name_only_in_road_name: 4, road_name_differs: 2, road_name_unchecked: 2,
  };
  const demRows = (await sql.unsafe(`
    select left(record_id, 1) as k, evidence, precision, count(distinct record_id)::bigint as n from ${S}.record_place
     where evidence in (${Object.keys(firstLevel).map((e) => `'${e}'`).join(', ')})
     group by 1, 2, 3`)) as Row[];
  const demotedAt: Record<string, number[]> = {};
  for (const r of demRows) {
    const kind = { T: 'tender', C: 'contract', P: 'plan' }[String(r.k)] ?? String(r.k);
    demotedAt[kind] ??= [0, 0, 0, 0, 0, 0, 0];
    const from = firstLevel[String(r.evidence)];
    const to = Math.min(5, Number(r.precision) - 1);   // levels the record no longer reaches
    for (let lvl = from; lvl <= to; lvl++) demotedAt[kind][lvl] += Number(r.n);
  }
  for (const kind of ['tender', 'contract', 'plan']) {
    const wv = whBy[kind] ?? [0, 0, 0, 0, 0, 0, 0];
    const dv = dmBy[kind] ?? [0, 0, 0, 0, 0, 0, 0];
    const wTot = wv.reduce((a, b) => a + b, 0);
    const dTot = dv.reduce((a, b) => a + b, 0);
    const parts: string[] = [];
    const wparts: string[] = [];
    let ok = true;
    let wCum = 0;
    let dCum = 0;
    for (let lvl = 1; lvl <= 5; lvl++) {
      wCum += wv[lvl];
      dCum += dv[lvl];
      const ws = wCum / wTot;
      const ds = dCum / dTot;
      parts.push(`${levels[lvl - 1]} ${(ds * 100).toFixed(1)}%`);
      wparts.push(`${(ws * 100).toFixed(1)}%`);
      // allowed below the warehouse: the documented demotions, and 0.05 points of drift for rows the
      // warehouse placed after the copy was taken
      if (ds + (demotedAt[kind]?.[lvl] ?? 0) / dTot < ws - 0.0005) ok = false;
    }
    add(`${kind}: share placed at least at point/road/union/upazila/district`, parts.join(', '), wparts.join(', '), ok,
      `each record's own places; documented demotions by level ${(demotedAt[kind] ?? []).slice(1, 6).map(fmt).join('/') || 0}`);
  }
}

async function integrity() {
  const badPlace = await one(
    `select count(*) from ${S}.work_place wp where wp.place_id is not null and not exists (select 1 from ${S}.place p where p.place_id = wp.place_id)`,
  );
  add('work_place.place_id missing from place', badPlace, 0, badPlace === 0);
  const noWork = await one(
    `select count(*) from ${S}.record r where r.work_id is null or not exists (select 1 from ${S}.work w where w.work_id = r.work_id)`,
  );
  add('records without exactly one work', noWork, 0, noWork === 0);
  const nrec = await one(
    `select count(*) from ${S}.work w where w.n_records <> (select count(*) from ${S}.record r where r.work_id = w.work_id)`,
  );
  add('works whose n_records disagrees with its records', nrec, 0, nrec === 0);
  const anchors = await one(
    `select count(*) from ${S}.work w where not exists (select 1 from ${S}.record r where r.record_id = w.anchor_record_id and r.work_id = w.work_id)`,
  );
  add('works whose anchor is not one of its records', anchors, 0, anchors === 0);
  const pins = await one(
    `select count(*) from ${S}.work_place where (geom is not null) <> (precision in (1, 2))`,
  );
  add('geometry only on P1 / P2 rows (and on all of them)', pins, 0, pins === 0);
  const noPlace = await one(`select count(*) from ${S}.work w where not exists (select 1 from ${S}.work_place wp where wp.work_id = w.work_id)`);
  add('works with no work_place row', noPlace, 0, noPlace === 0);
  // orphans
  const orphans: [string, string][] = [
    ['work.firm_id not in firm', `select count(*) from ${S}.work w where w.firm_id is not null and not exists (select 1 from ${S}.firm f where f.firm_id = w.firm_id)`],
    ['work.office_id not in office', `select count(*) from ${S}.work w where w.office_id is not null and not exists (select 1 from ${S}.office o where o.office_id = w.office_id)`],
    ['record.firm_id not in firm', `select count(*) from ${S}.record r where r.firm_id is not null and not exists (select 1 from ${S}.firm f where f.firm_id = r.firm_id)`],
    ['record.office_id not in office', `select count(*) from ${S}.record r where r.office_id is not null and not exists (select 1 from ${S}.office o where o.office_id = r.office_id)`],
    ['indicator.work_id not in work', `select count(*) from ${S}.indicator i where not exists (select 1 from ${S}.work w where w.work_id = i.work_id)`],
    ['record_place.record_id not in record', `select count(*) from ${S}.record_place rp where not exists (select 1 from ${S}.record r where r.record_id = rp.record_id)`],
  ];
  for (const [label, q] of orphans) {
    const n = await one(q);
    add(label, n, 0, n === 0);
  }
  // Only live places (place.status = 'current') are listed (docs/DATA.md "Places as built").
  const notCurrent = await one(
    `select count(*) from ${S}.work_place wp where exists (select 1 from ${S}.place p where p.status <> 'current'
        and p.place_id in (wp.place_id, wp.district_id, wp.upazila_id, wp.union_id))`,
  );
  add('work_place rows on places that are not current', notCurrent, 0, notCurrent === 0);
  // A road line is drawn only near the upazila the record names (30_place.sql: about 2 km).
  const farRoads = await one(
    `select count(*) from ${S}.work_place wp join ${S}.place p using (place_id)
      where wp.precision = 2 and wp.source = 'warehouse' and p.geom is not null and not st_dwithin(wp.geom, p.geom, 0.02)`,
  );
  add('road lines drawn far from their named place', farRoads, 0, farRoads === 0);
  // every id a feed filters on names a place
  const badIds = await one(
    `select count(*) from ${S}.work_place wp where
        (wp.district_id is not null and not exists (select 1 from ${S}.place p where p.place_id = wp.district_id))
     or (wp.upazila_id is not null and not exists (select 1 from ${S}.place p where p.place_id = wp.upazila_id))
     or (wp.union_id is not null and not exists (select 1 from ${S}.place p where p.place_id = wp.union_id))`,
  );
  add('work_place district / upazila / union ids missing from place', badIds, 0, badIds === 0);
  // "X and N other upazilas": N = the distinct other places at the work's best precision. (Until
  // 9 Dec 2026 the build subtracted one place twice: 29,281 works with two places read as one.)
  // Places of other precisions too make it "N other places" (review round 6: 1,213 works of mixed
  // precision named one place only); a pin headlined by its upazila (town and sibling pins) counts
  // upazilas.
  const nMore = await one(String.raw`
    -- A road-name line (method 9, 52_work_road.sql) replaces the work's own upazila row and the
    -- build keeps the headline made before it (23 Dec 2026: 561 K1 works failed here). So the check
    -- reads the work as the headline did: when the work has other rows, the line stands for the
    -- upazila row it replaced (precision 4), and is left out when that upazila only contains other
    -- rows of the work (its unions: "in Bagasura Union", not "and 1 other place").
    with r as (
      select wp.work_id, wp.place_id, wp.upazila_id,
             case when wp.method is not distinct from 'road_named' and x.others then 4 else wp.precision end as precision,
             case when x.line and x.others then null else w.best_precision end as bp0
        from ${S}.work_place wp join ${S}.work w using (work_id)
        cross join lateral (
          select bool_or(o.method is not distinct from 'road_named') as line,
                 bool_or(o.method is distinct from 'road_named') as others
            from ${S}.work_place o where o.work_id = wp.work_id) x
       where w.best_precision <= 5
         and not (wp.method is not distinct from 'road_named' and x.others
                  and exists (select 1 from ${S}.work_place o where o.work_id = wp.work_id
                                 and o.upazila_id = wp.place_id and o.place_id is distinct from wp.place_id))),
    p as (select r.*, coalesce(r.bp0, min(r.precision) over (partition by r.work_id)) as bp from r),
    b as (
      select work_id,
             count(distinct place_id) filter (where precision = bp) - 1 as n_same,
             count(distinct place_id) filter (where precision < 6) - 1 as n_all,
             count(distinct coalesce(upazila_id, place_id)) filter (where precision = bp) - 1 as u_same,
             count(distinct coalesce(upazila_id, place_id)) filter (where precision < 6) - 1 as u_all
        from p group by work_id),
    h as (
      select b.*, coalesce((regexp_match(w.headline_en, ' and (\d+) other '))[1]::int, 0) as n,
             w.headline_en ~ ' other places?$' as places,
             w.best_precision = 1 and w.headline_en ~ '(Upazila|upazilas?)$' as by_upazila
        from b join ${S}.work w using (work_id))
    select count(*) from h
     where case when by_upazila then n <> case when places then u_all else u_same end or (u_all > u_same and not places)
                else n <> case when places then n_all else n_same end or (n_all > n_same and not places) end`);
  add('headlines whose "and N other places" is not the number of other places', nMore, 0, nMore === 0);
}

// Location honesty beyond the warehouse comparison: errors inherited from the warehouse pass a
// "DeshMap >= warehouse" check, so these look at the places themselves.
async function placeHonesty() {
  // a pin lies inside the place it is listed under (where that place has an outline)
  // - or, within about 2 km, under the one union its own text names (30_place.sql:
  // pin_union_from_text; union outlines are an older survey)
  const pinOut = await one(
    `select count(*) from ${S}.work_place wp join ${S}.place p using (place_id)
      where wp.precision = 1 and p.geom is not null and not st_intersects(wp.geom, p.geom)
        and not (wp.evidence = 'pin_union_from_text' and p.tier = 'union' and st_dwithin(wp.geom, p.geom, 0.0201))`,
  );
  add('pins outside the place they are listed under', pinOut, 0, pinOut === 0);
  // A Sadar upazila read from a district tag beside the work's place in another upazila of that
  // district (40_work_place.sql; review round 1, 9 Dec 2026: 586 works in Bagerhat and
  // Brahmanbaria Sadar that were elsewhere)
  const sadarTag = await one(String.raw`
    select count(*) from ${S}.work_place c join ${S}.place p on p.place_id = c.place_id
      join ${S}.record r on r.record_id = c.record_id
     where c.precision = 4 and p.tier = 'upazila' and p.name_en ~* '\msadar$'
       and c.evidence in ('named_upazila', 'upazila_in_text', 'text_upazila', 'lot_location')
       and concat_ws(' ', r.title_en, r.title_bn, r.description, r.detail ->> 'work_location', r.detail ->> 'package_name',
                     r.detail ->> 'package', r.detail ->> 'lot', r.detail ->> 'lots') !~* '(sadar|sador|sodor|shadar|সদর)'
       and exists (select 1 from ${S}.work_place f where f.work_id = c.work_id and f.precision <= 4
                     and f.district_id = c.district_id and f.upazila_id is not null and f.upazila_id <> c.place_id)`);
  add('Sadar upazilas read from a district tag beside a place in another upazila', sadarTag, 0, sadarTag === 0);
  // ... nor as the work's only place when its text names another upazila or pourashava of the
  // district ("X Upazila", "X Pourashava"; 40_work_place.sql; review round 6: 333 works, C-18600
  // "under Dupchachia Upazila, Bogura District" in Bogura Sadar). Read here with the places'
  // English names, not the build's aliases.
  const sadarOnly = await one(String.raw`
    select count(distinct c.work_id) from ${S}.work_place c join ${S}.place p on p.place_id = c.place_id
      join ${S}.record r on r.record_id = c.record_id
      join ${S}.place s on s.parent_id = p.parent_id and s.tier = 'upazila' and s.place_id <> p.place_id and s.name_en !~* 'sadar'
     where c.precision = 4 and p.tier = 'upazila' and p.name_en ~* '\msadar$'
       and c.evidence in ('named_upazila', 'upazila_in_text', 'text_upazila', 'lot_location', 'office_upazila')
       and not exists (select 1 from ${S}.work_place o where o.work_id = c.work_id and o.place_id is distinct from c.place_id)
       and concat_ws(' ', r.title_en, r.title_bn, r.description, r.detail ->> 'work_location', r.detail ->> 'package_name',
                     r.detail ->> 'package', r.detail ->> 'lot', r.detail ->> 'lots') !~* '(sadar|sador|sodor|shadar|সদর)'
       and r.title_en ~* ('\m' || s.name_en || '\s+(pourashava|paurashava|pourashova|municipality|upazila|upazilla)\M')`);
  add('works only in a Sadar upazila whose title names another upazila of the district', sadarOnly, 0, sadarOnly === 0);
  // Every work whose office has a district has an office district (60_firm_office.sql; review
  // round 6: 1,021 works, 172 open tenders, listed nowhere)
  const noOfficeDistrict = await one(
    `select count(*) from ${S}.work w join ${S}.office o using (office_id)
      where w.office_district_id is null and o.district_id is not null`,
  );
  add('works whose office has a district but the work none', noOfficeDistrict, 0, noOfficeDistrict === 0);
  // no pin typed to 2 decimals (about 1 km), no coordinate the warehouse's text reading puts in
  // two or more unions (an office default, 30_place.sql)
  const coarse = await one(
    `select count(*) from ${S}.work_place where precision = 1
        and (st_x(geom)::numeric = round(st_x(geom)::numeric, 2) or st_y(geom)::numeric = round(st_y(geom)::numeric, 2))`,
  );
  add('pins with a coordinate typed to 2 decimals (about 1 km)', coarse, 0, coarse === 0);
  // No pin coordinate shared by works whose texts name different unions (an office default,
  // 30_place.sql). The names are read here on their own, not with the build's reading: the word
  // before "union" / "UP" or after "union:" in the record's text, counted when it is the name of
  // one union of the pin's district. (The first version of this check used the warehouse's
  // union_area_id, empty on 91% of point rows: it saw such coordinates as fine.)
  const shared = await one(String.raw`
    with p as (
      select round(st_x(wp.geom)::numeric, 5) as x, round(st_y(wp.geom)::numeric, 5) as y, wp.work_id, wp.district_id,
             r.record_id, concat_ws(' ', r.title_en, r.description, r.detail ->> 'work_location') as txt
        from ${S}.work_place wp join ${S}.record r on r.record_id = wp.record_id
       where wp.precision = 1
    ), multi as (
      select x, y from p group by x, y having count(distinct work_id) >= 2
    ), words as (
      -- "X union" / "X UP" (with the word before X: "Char Bhurungamari Union") or "union: X"
      select p.x, p.y, p.work_id, p.record_id, p.district_id, lower(m[1]) as w1, lower(coalesce(m[2], m[3])) as w2
        from p join multi using (x, y),
             regexp_matches(p.txt, '(?:([A-Za-z]+)[\s-]+)?([A-Za-z]{4,})\s+(?:union|UP)\M|\munion\s*[:\-]\s*([A-Za-z]{4,})', 'gi') m
       where lower(coalesce(m[2], m[3])) not in ('under', 'this', 'each', 'same', 'that', 'from', 'with', 'different', 'various',
                                                 'other', 'parishad', 'sadar', 'pourashava', 'paurashava', 'municipality', 'latitude')
    ), named as (
      select w.x, w.y, w.work_id, w.record_id, w.district_id,
             case when w.w1 is not null and exists (select 1 from ${S}.place_alias a
                         where a.alias_norm = public.dm_norm(w.w1 || ' ' || w.w2) and a.tier = 'union')
                  then public.dm_norm(w.w1 || ' ' || w.w2) else public.dm_norm(w.w2) end as nm
        from words w
    ), upz as (
      -- upazilas the text names ("X Upazila", "Upazila: X"): a union read outside them is another
      -- union of that name
      select q.record_id, array_agg(distinct a.place_id) as upazilas
        from (select p.record_id, m[1] as nm from p join multi using (x, y)
                cross join lateral regexp_matches(p.txt, '([A-Za-z]{4,})\s+upa?zil+a\M', 'gi') m
              union all
              select p.record_id, m[1] from p join multi using (x, y)
                cross join lateral regexp_matches(p.txt, '\mupa?zil+a\s*[:\-]?\s*([A-Za-z]{4,})', 'gi') m) q
        join ${S}.place_alias a on a.alias_norm = public.dm_norm(q.nm) and a.tier = 'upazila'
       group by q.record_id
    ), resolved as (
      -- a name counts when it is one union of the pin's district (inside the upazila named)
      select n.x, n.y, n.work_id, n.record_id, min(a.place_id) as union_id
        from named n join ${S}.place_alias a on a.alias_norm = n.nm and a.tier = 'union'
        join ${S}.place pl on pl.place_id = a.place_id and pl.district_id = n.district_id and pl.status = 'current'
        left join upz on upz.record_id = n.record_id
       where upz.upazilas is null or pl.parent_id = any (upz.upazilas)
       group by n.x, n.y, n.work_id, n.record_id, n.nm having count(distinct a.place_id) = 1
    ), per_record as (
      -- a record that names two unions says nothing about where its pin is
      select x, y, work_id, min(union_id) as union_id from resolved
       group by x, y, work_id, record_id having count(distinct union_id) = 1
    )
    select count(*) from (select x, y from per_record group by x, y having count(distinct union_id) >= 2) z`);
  add('pin coordinates shared by works whose texts name different unions', shared, 0, shared === 0);
}

// A pin more than ~2 km outside the one union its text names ("X union" / "union: X"), where that
// name is one union of the pin's district or of the buying office's (30_place.sql:
// point_far_from_named_place; the office's district since the second check of L1, 10 Dec 2026:
// "Pakutia Union … Nagarpur, Tangail" was drawn 18 km away across the district line).
// (the same reading serves three checks; the pins within 2 km are listed under the named union
// only for a union of the pin's district)
const namedUnionCte = (officeDistrict: boolean) => String.raw`
    with p as (
      select wp.work_id, wp.geom, wp.district_id, wp.office_district_id, wp.method, wp.union_id as listed_union, r.record_id,
             concat_ws(' ', r.title_en, r.description, r.detail ->> 'work_location') as txt
        from ${S}.work_place wp join ${S}.record r on r.record_id = wp.record_id
       where wp.precision = 1
    ), w as (
      -- the word before "union" and the one before that ("Char Bhurungamari Union", "Ishan Gopalpur Union")
      select p.record_id, p.work_id, p.geom, p.district_id, p.office_district_id, p.listed_union, lower(m[1]) as w1, lower(m[2]) as w2
        from p, regexp_matches(p.txt, '(?:([A-Za-z]+)[\s-]+)?([A-Za-z]{4,})\s+union\M', 'gi') m
       where lower(m[2]) not in ('under', 'this', 'each', 'same', 'that', 'from', 'with', 'different', 'various', 'other', 'parishad', 'sadar', 'pourashava', 'paurashava', 'municipality')
    ), n as (
      -- the two-word name when it is a union's name, else the last word
      select w.record_id, w.work_id, w.geom, w.district_id, w.office_district_id, w.listed_union,
             case when w.w1 is not null and exists (select 1 from ${S}.place_alias a
                         where a.alias_norm = public.dm_norm(w.w1 || ' ' || w.w2) and a.tier = 'union')
                  then w.w1 || ' ' || w.w2 else w.w2 end as nm
        from w
    ), one_name as (
      select record_id, work_id, geom, district_id, office_district_id, listed_union, min(nm) as nm from n
       group by record_id, work_id, geom, district_id, office_district_id, listed_union having count(distinct public.dm_skel(nm)) = 1
    ), upz as (
      -- upazilas the text names ("X Upazila", "Upazila: X"): a union read outside them is a
      -- misreading (another union of that name), not a misplaced pin
      -- (two patterns, not one alternation: in "Under Upazila: Kapasia" the first would consume
      -- "Upazila" and hide the second)
      select q.record_id, array_agg(distinct a.place_id) as upazilas
        from (select p.record_id, m[1] as nm from p cross join lateral regexp_matches(p.txt, '([A-Za-z]{4,})\s+upa?zil+a\M', 'gi') m
              union all
              select p.record_id, m[1] from p cross join lateral regexp_matches(p.txt, '\mupa?zil+a\s*[:\-]?\s*([A-Za-z]{4,})', 'gi') m) q
        join ${S}.place_alias a on a.alias_norm = public.dm_norm(q.nm) and a.tier = 'upazila'
       group by q.record_id
    ), u as (
      select o.work_id, o.geom, o.listed_union, min(a.place_id) as union_id, public.dm_norm(min(o.nm)) as nm
        from one_name o join ${S}.place_alias a on a.alias_norm = public.dm_norm(o.nm) and a.tier = 'union'
        join ${S}.place pl on pl.place_id = a.place_id and pl.status = 'current'
         and (pl.district_id = o.district_id ${officeDistrict ? 'or pl.district_id = o.office_district_id' : ''})
        left join upz on upz.record_id = o.record_id
       where upz.upazilas is null or pl.parent_id = any (upz.upazilas)
       group by o.record_id, o.work_id, o.geom, o.listed_union having count(distinct a.place_id) = 1
    )
`;

async function placeHonestyFarPins() {
  const farPins = await one(namedUnionCte(true) + String.raw`
    -- (a pin inside a union of another upazila spelled within one letter of the name - or with its
    -- consonant skeleton - is in the namesake the text means: "Sonaray Union … Nilphamari" pinned
    -- in Sonaroy of Nilphamari Sadar, not Sonaray of Domar)
    select count(*) from u join ${S}.place pl on pl.place_id = u.union_id
     where pl.geom is not null and not st_dwithin(u.geom, pl.geom, 0.0201)
       and not exists (select 1 from ${S}.place s join ${S}.place_alias a on a.place_id = s.place_id
                        where s.tier = 'union' and s.status = 'current' and s.place_id <> pl.place_id
                          and s.parent_id is distinct from pl.parent_id and st_intersects(s.geom, u.geom)
                          and (levenshtein(a.alias_norm, u.nm) <= 1
                               or (length(public.dm_skel(u.nm)) >= 3 and public.dm_skel(a.alias_norm) = public.dm_skel(u.nm))))`);
  add('pins more than 2 km outside the union their text names', farPins, 0, farPins === 0);
}

async function placeHonestyFarTypedUpz() {
  // A pin DeshMap read itself (method 0) whose text names no union but one upazila ("X Upazila",
  // "Upazila: X") of the pin's or the office's district lies within ~2 km of it (30_place.sql:
  // point_far_from_named_upazila; second check of L1: "… Harinakundu Upazila jhenaidah" was drawn
  // 12 km away in Kaliganj).
  // The typed pins first, and the upazilas read only from their records' texts (card R4, 25 Dec
  // 2026): on namedUnionCte's every-P1-pin p the planner took upz for one row and re-read all of p,
  // regex and all, for each of its rows (2,138 s of a 2,186 s check run). The text is the record's,
  // so its upazilas are the same read from any of its pins; the count and the offending pins were
  // proved equal to the old query's on the same pub (docs/handoff/82-r4-typed-upazila-check.md).
  const farTypedUpz = await one(String.raw`
    with p as (
      select wp.work_id, wp.geom, wp.district_id, wp.office_district_id, r.record_id,
             concat_ws(' ', r.title_en, r.description, r.detail ->> 'work_location') as txt
        from ${S}.work_place wp join ${S}.record r on r.record_id = wp.record_id
       where wp.precision = 1 and wp.method = 'typed_coords'
    ), t as (
      select distinct record_id, txt from p
    ), upz as (
      -- (as namedUnionCte's upz)
      select q.record_id, array_agg(distinct a.place_id) as upazilas
        from (select t.record_id, m[1] as nm from t cross join lateral regexp_matches(t.txt, '([A-Za-z]{4,})\s+upa?zil+a\M', 'gi') m
              union all
              select t.record_id, m[1] from t cross join lateral regexp_matches(t.txt, '\mupa?zil+a\s*[:\-]?\s*([A-Za-z]{4,})', 'gi') m) q
        join ${S}.place_alias a on a.alias_norm = public.dm_norm(q.nm) and a.tier = 'upazila'
       group by q.record_id
    )
    select count(*) from p join upz using (record_id) join ${S}.place pl on pl.place_id = upz.upazilas[1]
     where cardinality(upz.upazilas) = 1
       and pl.district_id in (p.district_id, p.office_district_id)
       and p.txt !~* '\m(union|unoin|uinon|up)\M|ইউনিয়ন'
       and pl.geom is not null and not st_dwithin(p.geom, pl.geom, 0.0201)`);
  add('typed-coordinate pins more than 2 km outside the upazila their text names', farTypedUpz, 0, farTypedUpz === 0);
}

async function placeHonestyUnionRows() {
  // Third independent check of L1 (11 Dec 2026): the checks above read union names with DeshMap's
  // own spellings, so a pin far from a union whose spelling DeshMap does not read ("Lowkati",
  // "Bodorpur") passed them while the same record had a P3 row for that union (the warehouse's
  // reading, often refusing that very coordinate). These read the record's own union rows instead:
  // a typed P1 pin more than ~2 km from the one union the record's P3 rows name (not when the pin
  // lies in a union of another upazila spelled as the named one: the namesake the text means), and
  // one coordinate shared by works whose records' P3 rows name different unions.
  const unionRowsCte = String.raw`
    with pin as (
      select wp.work_id, wp.record_id, wp.geom from ${S}.work_place wp
       where wp.precision = 1 and wp.method = 'typed_coords' and wp.geom is not null
    ), u3 as (
      select wp.record_id, min(wp.union_id) as union_id from ${S}.work_place wp
       where wp.precision = 3 and wp.union_id is not null and wp.record_id in (select record_id from pin)
       group by wp.record_id having count(distinct wp.union_id) = 1
    )`;
  const farFromRows = (await sql.unsafe(unionRowsCte + String.raw`
    select pin.record_id from pin join u3 using (record_id) join ${S}.place pl on pl.place_id = u3.union_id and pl.tier = 'union'
     where pl.geom is not null and not st_dwithin(pin.geom, pl.geom, 0.0201)
       and not exists (select 1 from ${S}.place s join ${S}.place_alias a on a.place_id = s.place_id
                         join ${S}.place_alias b on b.place_id = pl.place_id
                        where s.tier = 'union' and s.status = 'current' and s.place_id <> pl.place_id
                          and s.parent_id is distinct from pl.parent_id and st_intersects(s.geom, pin.geom)
                          and (a.alias_norm = b.alias_norm or levenshtein(a.alias_norm, b.alias_norm) <= 1
                               or (length(public.dm_skel(b.alias_norm)) >= 3 and public.dm_skel(a.alias_norm) = public.dm_skel(b.alias_norm))))
     order by 1`)) as Row[];
  add('typed-coordinate pins more than 2 km from the union the same record\'s P3 rows name', farFromRows.length, 0, farFromRows.length === 0,
    farFromRows.slice(0, 6).map((r) => String(r.record_id)).join(', ') || undefined);
  const sharedRows = (await sql.unsafe(String.raw`
    with pin as (
      select wp.work_id, wp.record_id, round(st_x(wp.geom)::numeric, 5) as x, round(st_y(wp.geom)::numeric, 5) as y
        from ${S}.work_place wp where wp.precision = 1 and wp.geom is not null
    ), multi as (
      select x, y from pin group by x, y having count(distinct work_id) >= 2
    ), u3 as (
      select wp.work_id, min(wp.union_id) as union_id from ${S}.work_place wp
       where wp.precision = 3 and wp.union_id is not null
         and wp.record_id in (select record_id from pin join multi using (x, y))
       group by wp.work_id having count(distinct wp.union_id) = 1
    )
    select pin.x, pin.y, string_agg(distinct pin.record_id, ' ') as records from pin join multi using (x, y) join u3 using (work_id)
     group by pin.x, pin.y having count(distinct u3.union_id) >= 2`)) as Row[];
  add('pin coordinates shared by works whose P3 rows name different unions', sharedRows.length, 0, sharedRows.length === 0,
    sharedRows.slice(0, 3).map((r) => String(r.records)).join('; ') || undefined);
  // Independent check of the stage-1 fixes (11 Dec 2026): the readings above use the build's
  // spellings or its P3 rows, so a union spelled in a way neither DeshMap nor the warehouse reads
  // ("Anahola Union" for Anehola, 14 km from the pin) passed them all, while the work page said
  // "the title names Anehola union". (1) The union the work page names (work_place.named_place_id)
  // lies within ~2 km of the pin. (2) Read here on its own: the word beside "union" ("X Union",
  // "Union: X", "Char X Union" as two words) compared with every union of the pin's district and
  // the office's by one letter or the consonant skeleton; a pin none of whose matched unions lies
  // within ~2 km, and none in its own union, is a pin far from the union its text names.
  const namedFar = (await sql.unsafe(String.raw`
    select wp.record_id from ${S}.work_place wp join ${S}.place pl on pl.place_id = wp.named_place_id
     where wp.precision = 1 and pl.geom is not null and not st_dwithin(wp.geom, pl.geom, 0.0201) order by 1`)) as Row[];
  add('pins more than 2 km from the union the work page says the record names', namedFar.length, 0, namedFar.length === 0,
    namedFar.slice(0, 6).map((r) => String(r.record_id)).join(', ') || undefined);
  const looseFar = (await sql.unsafe(String.raw`
    with p as (
      select wp.work_id, wp.seq, wp.record_id, wp.geom, wp.union_id, wp.district_id, wp.office_district_id,
             -- (words glued together split: "MosqueUnion X", "UnionX")
        regexp_replace(regexp_replace(concat_ws(' ', r.title_en, r.description, r.detail ->> 'work_location'),
          '([a-z])(Union|UNION)', '\1 \2', 'g'), '\m(Union|UNION)([A-Z])', '\1 \2', 'g') as txt
        from ${S}.work_place wp join ${S}.record r on r.record_id = wp.record_id
       where wp.precision = 1 and wp.geom is not null
    ), w as (
      select p.work_id, p.seq, lower(m[1]) as w1, lower(coalesce(m[2], m[3])) as w2
        -- (not "Union: X Pourashava", the pourashava)
        from p, regexp_matches(p.txt, '(?:([A-Za-z]+)[\s-]+)?([A-Za-z]{4,})\s+(?:union|U\.?P)\M|\munion\s*[:\-]\s*([A-Za-z]{4,})\M(?!\s*(?:pou|pau|por|mun)\w*)', 'gi') m
       where lower(coalesce(m[2], m[3])) !~ '^(under|this|each|same|that|from|with|different|various|other|parishad|sadar|pourashava|paurashava|municipality|latitude|mosque|graveyard|mondir|madrasha|eidgah|field|bazar|school|road|bari|para|pur|nagar|ganj|char|uttar|dakshin|purba|paschim)$'
    ), n as (
      -- (a name without its direction word too: "Bangora" is Purba Bangara's name)
      select distinct work_id, seq, x.nm from w,
        lateral (values (public.dm_norm(w2)), (case when w1 is not null then public.dm_norm(w1 || ' ' || w2) end)) x(nm)
       where x.nm is not null
    ), multi as (
      -- (a text naming two or more places this way is a list of sites: not read here)
      select work_id, seq from n group by work_id, seq having count(*) > 2
    ), al as materialized (
      -- every current union's spellings, each skeleton and core worked out once, not once for every
      -- name it is compared with (card R4, 25 Dec 2026: 3.8 million name-union pairs; the same values,
      -- the pins listed proved equal on the same pub)
      select u.district_id, a.place_id, a.alias_norm, public.dm_skel(a.alias_norm) as skel, c.core
        from ${S}.place u join ${S}.place_alias a on a.place_id = u.place_id
        cross join lateral (select regexp_replace(a.alias_norm, '^(purba|pascim|paschim|utar|uttar|daksin|dakhin|north|south|east|west)\s+|\s+(purba|pascim|paschim|utar|uttar|daksin|dakhin)$', '') as core) c
       where u.tier = 'union' and u.status = 'current'
    ), nn as materialized (
      select n.work_id, n.seq, n.nm, public.dm_skel(n.nm) as skel, p.district_id, p.office_district_id
        from n join p using (work_id, seq)
       where length(n.nm) >= 4 and (n.work_id, n.seq) not in (select work_id, seq from multi)
    ), m as (
      -- (the pin's district and the office's, the second only when it is another: each union once,
      -- as "u.district_id in (…)" gave it, and a join the planner can hash)
      select nn.work_id, nn.seq, al.place_id
        from nn cross join lateral (values (nn.district_id),
                                           (case when nn.office_district_id is distinct from nn.district_id then nn.office_district_id end)) d(district_id)
        join al on al.district_id = d.district_id
       where (al.alias_norm = nn.nm or (abs(length(al.alias_norm) - length(nn.nm)) <= 1 and levenshtein(al.alias_norm, nn.nm) <= 1)
              or (length(nn.skel) >= 4 and al.skel = nn.skel)
              or (al.core <> al.alias_norm and length(al.core) >= 4 and abs(length(al.core) - length(nn.nm)) <= 1 and levenshtein(al.core, nn.nm) <= 1))
    )
    select p.record_id from p join m using (work_id, seq) join ${S}.place u on u.place_id = m.place_id
     group by p.work_id, p.seq, p.record_id, p.geom, p.union_id
    -- (a pin listed under no union is not in a union its text names: without coalesce the NULL
    -- of union_id hid 1,168 pins from this check - second independent check, 12 Dec 2026)
    having bool_and(u.geom is not null) and not bool_or(st_dwithin(p.geom, u.geom, 0.0201))
       and not coalesce(bool_or(u.place_id = p.union_id), false)
     order by 1`)) as Row[];
  add('pins more than 2 km from every union their text names, spelled within a letter', looseFar.length, `≤ ${L1_LOOSE_ALLOWED}`,
    looseFar.length <= L1_LOOSE_ALLOWED, [...new Set(looseFar.map((r) => String(r.record_id)))].slice(0, 12).join(', ') || undefined);
  // Second independent check of the stage-1 fixes (12 Dec 2026): pins 5-30 km from the pourashava
  // their text names ("Under Shakhipur Pouroshava" pinned in Basail). Read here on its own: the
  // word before a pourashava word, matched by its first word (one letter off for five letters or
  // more) with the pourashavas of the pin's district and the office's; a pin more than ~2 km from
  // every one matched (all with an outline) and from every union its record's P3 rows name.
  const pouFar = (await sql.unsafe(String.raw`
    with p as (
      select wp.work_id, wp.seq, wp.record_id, wp.geom, wp.district_id, wp.office_district_id, wp.union_id,
             regexp_replace(concat_ws(' ', r.title_en, r.description, r.detail ->> 'work_location'),
               '([a-z])(Pou?r[aou]?s+h?[aou]?(v|b|bh)?a|Paurashava|Municipality)', '\1 \2', 'g') as txt
        from ${S}.work_place wp join ${S}.record r on r.record_id = wp.record_id
       where wp.precision = 1 and wp.geom is not null
    ), n as (
      select distinct p.work_id, p.seq, public.dm_norm(lower(m[1])) as nm
        from p, regexp_matches(p.txt, '([A-Za-z]{4,})\s*(?:pou?r[ao]?s+h?[aou]?(?:v|b|bh)?a|paurashava|municipality)\M', 'gi') m
       where lower(m[1]) !~ '^(under|sadar|the|upazila|union|model|city|this|same)$'
    ), m as (
      select n.work_id, n.seq, pz.place_id, pz.geom
        from n join p using (work_id, seq)
        join ${S}.place pz on pz.tier = 'pourashava' and pz.status = 'current' and pz.district_id in (p.district_id, p.office_district_id)
       where exists (select 1 from ${S}.place_alias a where a.place_id = pz.place_id
                       and (split_part(a.alias_norm, ' ', 1) = n.nm
                            or (length(n.nm) >= 5 and levenshtein(split_part(a.alias_norm, ' ', 1), n.nm) <= 1)))
    )
    select p.record_id from p join m using (work_id, seq)
     group by p.work_id, p.seq, p.record_id, p.geom, p.union_id, p.txt
    having bool_and(m.geom is not null) and not bool_or(st_dwithin(p.geom, m.geom, 0.0201))
       and not exists (select 1 from ${S}.work_place u3 join ${S}.place u on u.place_id = u3.union_id
                        where u3.record_id = p.record_id and u3.precision = 3 and u.geom is not null and st_dwithin(p.geom, u.geom, 0.0201))
       -- (nor a pin in a union the text names: "Paschim Gohira … Union Raozan Pourashava" pinned in
       -- Gahira, "Ganguria Union" in Ganguria - the pin is a place the text gives, as in 30_place.sql)
       and not exists (select 1 from ${S}.place_alias a where a.place_id = p.union_id and length(a.alias_norm) >= 4
                         and ' ' || public.dm_norm(p.txt) || ' ' like '% ' || a.alias_norm || ' %')
     order by 1`)) as Row[];
  add('pins more than 2 km from the pourashava their text names', pouFar.length, `≤ ${L1_POU_ALLOWED}`, pouFar.length <= L1_POU_ALLOWED,
    pouFar.slice(0, 8).map((r) => String(r.record_id)).join(', ') || undefined);
  // A coordinate refused on one record is refused for its work (30_place.sql point_refused_in_work):
  // no work keeps a pin more than ~2 km from the place another of its records was refused for.
  const twinDrawn = (await sql.unsafe(String.raw`
    select distinct d.work_id from ${S}.work_place d
      join ${S}.work_place r on r.work_id = d.work_id and r.record_id <> d.record_id
       and coalesce(r.how ->> 'not_drawn', r.evidence) in ('point_far_from_named_place', 'point_far_from_named_upazila', 'point_far_from_named_pourashava')
      join ${S}.place pl on pl.place_id = r.place_id
     where d.precision = 1 and d.geom is not null and pl.geom is not null and not st_dwithin(d.geom, pl.geom, 0.0201)
     order by 1`)) as Row[];
  add('works drawn more than 2 km from the place another of their records refused its pin for', twinDrawn.length, `≤ ${L1_TWIN_ALLOWED}`,
    twinDrawn.length <= L1_TWIN_ALLOWED, twinDrawn.slice(0, 8).map((r) => String(r.work_id)).join(', ') || undefined);
}

async function placeHonestyOtherUnion() {
  // Within that 2 km a pin is listed under the union its text names, not the one whose (older)
  // outline it falls in (30_place.sql: pin_union_from_text; review round 1, 9 Dec 2026: 2,186 works),
  // unless the pin lies in a namesake of the name, a union or a pourashava ("Boda Union" pinned in
  // Boda Pourashava): the pin settles which is meant, as in 30_place.sql
  const otherUnion = await one(namedUnionCte(false) + String.raw`
    select count(*) from u join ${S}.place pl on pl.place_id = u.union_id
     where pl.geom is not null and st_dwithin(u.geom, pl.geom, 0.0199) and u.listed_union is distinct from u.union_id
       and not exists (select 1 from ${S}.place s join ${S}.place_alias a on a.place_id = s.place_id
                        where s.tier in ('union', 'pourashava') and s.status = 'current' and s.place_id <> pl.place_id
                          and st_intersects(s.geom, u.geom)
                          and (levenshtein(a.alias_norm, u.nm) <= 1
                               or (length(public.dm_skel(u.nm)) >= 3 and public.dm_skel(a.alias_norm) = public.dm_skel(u.nm))))`);
  add('pins within 2 km of the union their text names listed under another union', otherUnion, 0, otherUnion === 0);
}

async function placeHonestyRest() {
  // A pin on the centre of a place is a centroid typed as a site (CLAUDE.md: never a pin on a centroid).
  // (driven by the ~16,000 centres, each probing the pin index work_place_geom)
  const onCentre = await one(`
    with c as materialized (
      select st_centroid(geom) as c from ${S}.place
       where geom is not null and status = 'current' and tier in ('union', 'pourashava', 'upazila', 'city_corporation', 'district')
      union all
      select centre from ${S}.place
       where centre is not null and status = 'current' and tier in ('union', 'pourashava', 'upazila', 'city_corporation', 'district'))
    select count(distinct (wp.work_id, wp.seq)) from c join ${S}.work_place wp
      on wp.geom is not null and st_dwithin(wp.geom, c.c, 0.0003) and wp.precision = 1`);
  add('pins within 30 m of a place centre', onCentre, 0, onCentre === 0);
  // A road code that covers a network is not drawn as "on this road" (30_place.sql: road_network)
  const network = await one(`
    select count(*) from ${S}.work_place wp join ${S}.road r using (road_code) join ${S}.record rec on rec.record_id = wp.record_id
     where wp.precision = 2 and (r.n_parts >= 10 or (r.length_m > 20000
           and (etl.stated_length_m(rec.title_en) is null or r.length_m > 10 * etl.stated_length_m(rec.title_en))))`);
  add('road lines that are a whole road network', network, 0, network === 0);
  // A district read from the text must be named there. Per district, the share of its
  // district_in_text rows whose text holds one of its names exactly is high (88-100%; spelling
  // variants make up the rest); Meherpur was 4% on 9 Dec 2026 ("Mirpur" read as Meherpur).
  const low = (await sql.unsafe(`
    with r as (
      select rp.place_id, ' ' || public.dm_norm(concat_ws(' ', x.title_en, x.title_bn, x.description, x.detail ->> 'package',
               x.detail ->> 'lot', x.detail ->> 'lots', x.detail ->> 'package_name', x.detail ->> 'contract_description',
               x.detail ->> 'ref_title', x.detail ->> 'work_location')) || ' ' as txt
        from ${S}.record_place rp join ${S}.record x using (record_id)
       where rp.evidence = 'district_in_text' and rp.precision = 5)
    select r.place_id, count(*) as n,
           avg((exists (select 1 from ${S}.place_alias a where a.place_id = r.place_id and coalesce(a.source, '') <> 'acronym'
                          and r.txt like '% ' || a.alias_norm || ' %'))::int) as named
      from r group by r.place_id having count(*) >= 50`)) as Row[];
  const bad = low.filter((r) => Number(r.named) < 0.75);
  add('districts read from text whose name is mostly not in the text', bad.length ? bad.map((r) => `${r.place_id} ${(Number(r.named) * 100).toFixed(0)}% of ${r.n}`).join(', ') : 0,
    '0 (each ≥ 75%)', bad.length === 0,
    `lowest: ${low.sort((a, b) => Number(a.named) - Number(b.named)).slice(0, 3).map((r) => `${r.place_id} ${(Number(r.named) * 100).toFixed(0)}%`).join(', ')}`);
  // A place name used as a material grade is not a place: no record placed in Sylhet district by
  // its text, from an office elsewhere, whose only "Sylhet" is "Sylhet sand" (fourth independent
  // check, 9 Dec 2026: 275 record rows, 170 works).
  const sand = await one(String.raw`
    with r as (
      select rp.record_id, concat_ws(' ', r.title_en, r.description, r.detail ->> 'package_name', r.detail ->> 'work_location',
                                     r.detail ->> 'ref_title', r.detail ->> 'contract_description') as txt
        from ${S}.record_place rp join ${S}.record r using (record_id) join ${S}.work w using (work_id)
       where rp.place_id = (select place_id from ${S}.place where tier = 'district' and name_en ilike 'sylhet')
         and rp.evidence in ('district_in_text', 'lot_district', 'named_district')
         and w.office_district_id is distinct from rp.place_id)
    select count(*) from r
     where txt ~* 'sylhet[\s''’-]*(coarse|type|quality|origin|grade)?[\s-]*sand'
       and regexp_replace(txt, 'sylhet[\s''’-]*(coarse|type|quality|origin|grade)?[\s-]*sand', '', 'gi') !~* 'sylhet'`);
  add('records placed in Sylhet only by "Sylhet sand"', sand, 0, sand === 0);
  // A place named only as an end of a road's name, or in a project's name, is not where
  // the work is (review round 4, 10 Dec 2026: 268 N-1 works of road divisions elsewhere in Teknaf).
  // Works let by an office outside the place's district and placed there by such a name only.
  const roadName = await one(String.raw`
    with r as (
      select distinct wp.work_id, wp.place_id, x.project_name,
             concat_ws(' ', x.title_en, x.title_bn, x.description, x.detail ->> 'package_name',
                       x.detail ->> 'work_location', x.detail ->> 'contract_description', x.detail ->> 'ref_title',
                       x.detail ->> 'package', x.detail ->> 'lot', x.detail ->> 'lots',
                       (select string_agg(concat_ws(' ', l.location, l.identification), ' ') from src.egp_tender_lot l
                         where l.tender_id = x.tender_id)) as raw
        from ${S}.work_place wp join ${S}.work w using (work_id) join ${S}.record x on x.record_id = wp.record_id
       where wp.evidence in ('upazila_in_text', 'named_upazila', 'lot_location', 'district_in_text', 'named_district', 'lot_district')
         and wp.district_id is distinct from wp.office_district_id)
    select count(*) from r
     where exists (select 1 from ${S}.place_alias a where a.place_id = r.place_id and coalesce(a.source, '') <> 'acronym'
                     and length(a.alias_norm) >= 4 and ' ' || public.dm_norm(concat_ws(' ', r.raw, r.project_name)) || ' ' like '% ' || a.alias_norm || ' %')
       and not exists (select 1 from ${S}.place_alias a where a.place_id = r.place_id and coalesce(a.source, '') <> 'acronym'
                     and length(a.alias_norm) >= 3
                     and (' ' || public.dm_norm(etl.strip_road_names(r.raw)) || ' ' like '% ' || a.alias_norm || ' %'
                          -- the build also takes a name inside a joined word or a little misspelt
                          or replace(public.dm_norm(etl.strip_road_names(r.raw)), ' ', '') like '%' || replace(a.alias_norm, ' ', '') || '%'
                          or exists (select 1 from unnest(string_to_array(public.dm_norm(etl.strip_road_names(r.raw)), ' ')) t(w)
                                      where length(w) >= 4 and abs(length(w) - length(a.alias_norm)) <= 2 and levenshtein(w, a.alias_norm) <= 2)))`);
  // 3,859 on the pub before the rule; 17 after it (10 Dec 2026), each named again in a spelling or a
  // joined word the build's looser reading accepts, or a road number before the road word ("(R-140)
  // Road"): listed in docs/history/DATA-review-rounds.md "Review round 4". More than 20 means the rule stopped working.
  add('works placed outside their office\'s district only by a road or project name', roadName, '≤ 20', roadName <= 20);
  // portal works whose host names a district are placed at least in that district
  const portal = await one(
    `select count(*) from ${S}.record r join ${S}.record_place rp using (record_id)
      where r.kind = 'local_work' and rp.precision = 6
        and exists (select 1 from ${S}.place_alias a where a.tier = 'district'
                      and a.alias_norm = public.dm_norm(substring(r.detail ->> 'portal' from '\\.([a-z]+)\\.gov\\.bd$')))`,
  );
  add('portal works not placed although the host names a district', portal, 0, portal === 0);
  // Review round 5: a pin in another union of its upazila than the one its title names is
  // headlined by the upazila (50_work.sql, work_pin_sibling), never by the pin's union.
  const pinNamed = await one(`
    select count(*) from ${S}.work_place wp join ${S}.work w using (work_id) join ${S}.place u on u.place_id = wp.place_id
     where wp.named_place_id is not null and u.tier = 'union' and w.headline_en ~* '\\munion\\M'`);
  const pinNamedAll = await one(`select count(*) from ${S}.work_place where named_place_id is not null`);
  add('pins in another union than the title names, headlined by the pin\'s union', pinNamed, 0, pinNamed === 0,
    `${fmt(pinNamedAll)} such pins, headlined by their upazila`);
  // Review round 6: the build's first-five-letters reading missed spellings ("Shajadapur" for
  // Shahjadapur, "Kornibari", "Lowrence"): about 330 pins headlined by their own union. Read here
  // with trigrams (not the build's etl.same_name_word): a title word before "union"/"UP" close to
  // the last word of a sibling union's name and not to the pin's own union's. A few readings are
  // not names (directions, two-word names): 21 on 10 Dec 2026; more than 30 means the build's rule stopped working.
  const pinSpelt = await one(String.raw`
    with t as (
      select w.work_id, wp.place_id as pin, wp.upazila_id, w.headline_en,
             lower((regexp_match(w.title_en, '([A-Za-z]{4,})\s*(?:union|U\.?P\.?)(?![a-z])', 'i'))[1]) as named
        from ${S}.work_place wp join ${S}.work w using (work_id) join ${S}.place u on u.place_id = wp.place_id and u.tier = 'union'
       where wp.seq = 1 and wp.precision = 1 and w.headline_en ~* '\munion\M'
    )
    select count(distinct t.work_id) from t
      join ${S}.place s on s.parent_id = t.upazila_id and s.tier = 'union' and s.status = 'current' and s.place_id <> t.pin
      join ${S}.place p on p.place_id = t.pin
     where t.named is not null and t.named !~ '^(south|north|east|west|uttar|dakshin|dakhin|purba|paschim|poschim|char|sadar|under|middle|madhya|this|that|each)$'
       and similarity(t.named, lower(regexp_replace(s.name_en, '^.*\s', ''))) >= 0.5
       and similarity(t.named, lower(regexp_replace(p.name_en, '^.*\s', ''))) < 0.3`);
  add('pins in a sibling union by another spelling of its name, headlined by the pin\'s union', pinSpelt, '≤ 30', pinSpelt <= 30);
  // "4th of 12 upazilas … by value per person" counted siblings with no population (review round 5)
  const perPersonRank = await one(`
    with s as (select s.*, count(*) filter (where taka_per_person_prev_fy is not null) over (partition by parent_id, tier) as n_pp
                 from ${S}.place_summary s)
    select count(*) from s where taka_per_person_prev_fy is not null and (n_siblings <> n_pp or rank_in_parent > n_pp)`);
  add('per-person ranks whose "of N" counts places without a population', perPersonRank, 0, perPersonRank === 0);
  // Review round 7: a place with nothing in the year was ranked ("2nd of 10" for every union at Tk 0)
  const zeroRanked = await one(`select count(*) from ${S}.place_summary where coalesce(taka_prev_fy, 0) <= 0 and rank_in_parent is not null`);
  add('places ranked with no value in the year ranked by', zeroRanked, 0, zeroRanked === 0);
  // Review round 7: Cumilla's two Sadars - a work only in Adarsha Sadar whose text names Sadar
  // Dakkhin (South). Read with the reviewer's pattern on the raw text, not the build's dm_norm one.
  const otherSadar = await one(String.raw`
    select count(distinct c.work_id) from ${S}.work_place c
      join ${S}.place p on p.place_id = c.place_id and p.tier = 'upazila' and p.name_en ~* '\msadar$'
      join ${S}.place o on o.district_id = p.district_id and o.tier = 'upazila' and o.status = 'current'
                         and o.name_en ~* '\msadar\s+(dakkhin|dakshin|south)$'
      join ${S}.record r on r.work_id = c.work_id
     -- (the warehouse's reading of the text; a road's registered upazila is another source)
     where c.evidence in ('named_upazila', 'upazila_in_text', 'text_upazila', 'lot_location', 'office_upazila', 'office_territory')
       and not exists (select 1 from ${S}.work_place x where x.work_id = c.work_id and x.upazila_id = o.place_id)
       and concat_ws(' ', r.title_en, r.title_bn, r.description, r.detail ->> 'work_location', r.detail ->> 'lot')
             ~* 'sadar[\s-]*(dakkhin|dakshin|dakhin|dokkhin|daksin|dakkin|south)|dakshin\s*sadar|sadar\s*d\.|সদর\s*দক্ষিণ'
       and concat_ws(' ', r.title_en, r.title_bn, r.description) !~* 'adarsh?a\s+sadar|আদর্শ\s+সদর'`);
  add('works only in a district\'s first Sadar whose text names its second (Sadar Dakkhin)', otherSadar, 0, otherSadar === 0);
  const sadarWebsite = await one(String.raw`
    select count(*) from ${S}.place_alias a join ${S}.place p using (place_id)
     where a.source = 'website' and a.alias ~ 'sadar$' and p.name_en ~* '\msadar\s+\S+$' and p.name_en !~* '\(.*\)$'`);
  add('website aliases "<district>sadar" on a second Sadar upazila', sadarWebsite, 0, sadarWebsite === 0);
  // Review round 7: "Karnaphuli Water Treatment Plant, Pomra, Rangunia" also in Karnaphuli Upazila
  const facility = await one(String.raw`
    select count(distinct wp.work_id) from ${S}.work_place wp join ${S}.work w using (work_id)
     where wp.place_id = 'U-n-karnaphuli' and wp.evidence in ('upazila_in_text', 'lot_location', 'text_upazila')
       and w.title_en ~* 'karnaphuli\s*(water|paper|w\.?t\.?p|river|nodi|tunnel|fert|hydro)'
       and w.title_en ~* '(rangunia|pomra|chandraghona|kaptai)'`);
  add('works in Karnaphuli Upazila only by a facility named after it, beside the upazila the text names', facility, '≤ 10', facility <= 10);
  // Review round 8: ADP projects stood in the one district printed for them while their title
  // named the Hill Tracts, a division or other districts (526 at P5, 73 naming another district).
  // Read on the raw title with the places' own names, not the build's dm_norm aliases.
  const projectElsewhere = await one(String.raw`
    with g as (
      select wp.work_id, wp.place_id, normalize(concat_ws(' ', r.title_bn, r.title_en), NFC) as t
        from ${S}.work_place wp join ${S}.record r on r.record_id = wp.record_id
       where wp.evidence = 'project_district' and wp.precision = 5 and r.record_id like 'G-%')
    select count(distinct g.work_id) from g
     where g.t ~* '(পার্বত্য\s+চট্টগ্রাম|hill\s+tracts)'
        or exists (select 1 from ${S}.place d
                    where (d.tier = 'division' and (g.t ~ (normalize(d.name_bn, NFC) || '\s*বিভাগ(?!ী)') or g.t ~* ('\m' || d.name_en || '\s+division')))
                       or (d.tier = 'district' and d.place_id <> g.place_id
                           and (g.t ~ ('(^|[^ঀ-৿])' || normalize(d.name_bn, NFC) || '(ের|র|য়|এর|এ|ে|তে|স্থ|কে)?([^ঀ-৿]|$)')
                                or g.t ~* ('\m' || d.name_en || '\M'))))`);
  add('ADP projects in their printed district only, whose title names the Hill Tracts, a division or another district', projectElsewhere, 0, projectElsewhere === 0);
}

async function stages() {
  // Overdue rests only on a status that still says something about today: an eCMS / certificate
  // 'Ongoing' whose own end is less than a year old, or the portal's "under way" with an end date
  // less than a year old (etl.status_unfinished_current).
  const staleOverdue = await one(
    `select count(*) from ${S}.work w where w.overdue and not exists (
        select 1 from ${S}.record r where r.work_id = w.work_id and (
          (r.kind = 'contract' and r.status = 'Ongoing' and (r.detail #>> '{ecms,end}')::date >= current_date - 366)
          or (r.kind = 'local_work' and r.status = 'বাস্তবায়নাধীন' and r.planned_completion >= current_date - 366)))`,
  );
  add('overdue works resting on a stale or missing status', staleOverdue, 0, staleOverdue === 0);
  const overdueNotDue = await one(
    `select count(*) from ${S}.work w where w.overdue and (w.stage <> 'under_way' or not w.status_published
        or not exists (select 1 from ${S}.indicator i where i.work_id = w.work_id and i.code = 'overdue'
                          and (i.detail ->> 'due')::date < (now() at time zone 'Asia/Dhaka')::date))`,
  );
  add('overdue works not under way, without status or not past due', overdueNotDue, 0, overdueNotDue === 0);
  // A cancellation first seen on the warehouse's back-fill day has no known date.
  const backfill = await one(
    `select count(*) from ${S}.work w where w.stage = 'cancelled' and w.stage_at = (
        select min(((detail ->> 'cancelled_at')::timestamptz at time zone 'Asia/Dhaka')::date)
          from ${S}.record where kind = 'tender' and detail ? 'cancelled_at')`,
  );
  add('cancelled works dated on the back-fill day', backfill, 0, backfill === 0);
  const terminated = await one(
    `select count(*) from ${S}.work w where w.stage = 'under_way' and exists (select 1 from ${S}.record r
        where r.work_id = w.work_id and r.kind = 'tender' and r.status = 'Contract Terminated'
          and r.published_at = (select max(published_at) from ${S}.record t where t.work_id = w.work_id and t.kind = 'tender'))`,
  );
  add('works under way whose contract was terminated', terminated, 0, terminated === 0);
  // Under way, planned completion passed, no current status: the feed and the statistics show
  // them as "completion not published", never as under way (etl.feed_stage). Judged on the
  // build's day (a work can pass its planned completion since).
  const asUnderWay = await one(
    `select count(*) from ${S}.work_place wp join ${S}.work w using (work_id)
      where wp.stage = 'under_way' and not w.status_published
        and w.planned_completion < (select build_day from ${S}.build_info)`,
  );
  add('works past completion with no status shown as under way in the feed', asUnderWay, 0, asUnderWay === 0);
  const bd = (await sql.unsafe(
    `select s.n_under_way + s.n_completion_unpublished as feed, (select count(*) from ${S}.work where stage = 'under_way') as works
       from ${S}.place_summary s where s.place_id = 'BD'`,
  )) as Row[];
  const feed = Number(bd[0]?.feed ?? NaN);
  const uw = Number(bd[0]?.works ?? NaN);
  add('BD: under way + completion not published = works under way', feed, uw, feed === uw);
  // The app says "status not published" and "planned (no tender seen)" from these two columns.
  const cols = await one(`select count(*) from information_schema.columns where table_schema = '${S}' and table_name = 'work'
                            and column_name in ('status_published', 'plan_stale')`);
  add('work.status_published and work.plan_stale present', cols, 2, cols === 2);
  const staleWrong = await one(String.raw`
    select count(*) from ${S}.work w, (select left(etl.fy((select build_day from ${S}.build_info)), 4)::int as fy_now) f
     where (w.plan_stale and (w.stage <> 'planned' or w.n_tenders > 0 or w.n_contracts > 0
                              or (w.n_plans = 0 and w.anchor_record_id !~ '^(L|E|R|DL)-')))
        or (not w.plan_stale and w.stage = 'planned' and w.n_plans > 0 and w.n_tenders = 0 and w.n_contracts = 0
            and w.fiscal_year ~ '^\d{4}' and left(w.fiscal_year, 4)::int + 2 < f.fy_now)`);
  add('plan lines more than two fiscal years old with no tender not marked plan_stale (or marked wrongly)', staleWrong, 0, staleWrong === 0);
  // Review round 2 (9 Dec 2026). A council's status printed with য় as one code point was not read
  // (11,047 lines shown as planned): no line whose printed status says implemented or under way may
  // be without a status.
  const councilUnread = await one(`
    select count(*) from ${S}.record where kind = 'local_work' and status is null
       and etl.bn_fold(detail ->> 'status_as_printed') ~ etl.bn_fold('(বাস্তবায়িত|বাস্তবায়নাধীন)')`);
  add('council lines whose printed status was not read', councilUnread, 0, councilUnread === 0);
  // A council's line years old or past its own end, with no status: "no later news", not live
  // "Planned" (13,734 before)
  const councilStale = await one(String.raw`
    select count(*) from ${S}.work w, (select build_day as today from ${S}.build_info) b
     where w.stage = 'planned' and not w.plan_stale and w.anchor_record_id like 'L-%'
       and w.n_plans = 0 and w.n_tenders = 0 and w.n_contracts = 0
       and ((w.fiscal_year ~ '^\d{4}' and left(w.fiscal_year, 4)::int + 2 < left(etl.fy(b.today), 4)::int)
            or w.planned_completion < b.today or (w.fiscal_year is null and w.planned_completion is null))`);
  add('council lines years old or past their end shown as live planned', councilStale, 0, councilStale === 0);
  // A council's "under way" line with no usable date and nothing current: "completion not
  // published", not live "under way" (review round 3: 1,088 lines)
  const councilUndated = await one(`
    select count(*) from ${S}.work_place wp join ${S}.work w using (work_id)
     where wp.stage = 'under_way' and w.anchor_record_id like 'L-%' and w.planned_completion is null and not w.status_published`);
  add('undated council lines with no current status shown as live under way', councilUndated, 0, councilUndated === 0);
  // ADP allocations are not added to place totals: their plan packages and contracts already count
  const adpSum = (await sql.unsafe(`
    select (select taka from ${S}.place_summary where place_id = 'BD')::numeric as shown,
           (select coalesce(sum(value_taka), 0) from ${S}.work
             where not (anchor_record_id ~ '^(G|A)-' and value_kind = 'allocation') and anchor_record_id !~ '^E-')::numeric as expected`)) as Row[];
  const shownTaka = Number(adpSum[0]?.shown ?? NaN);
  const expectedTaka = Number(adpSum[0]?.expected ?? NaN);
  add('BD total value leaves out ADP project allocations', shownTaka, expectedTaka, Math.abs(shownTaka - expectedTaka) < 1);
  // A work of several contracts is "status published" only when every contract is completed or an
  // unfinished one has a current 'Ongoing' (44 before: a completed contract spoke for another)
  const multiStatus = await one(`
    select count(*) from ${S}.work w
     where w.stage = 'under_way' and w.status_published and w.n_contracts > 1
       and not exists (select 1 from ${S}.record r where r.work_id = w.work_id and r.kind = 'contract' and r.status = 'Ongoing'
                         and etl.status_unfinished_current((r.detail #>> '{ecms,end}')::date,
                               (select build_day from ${S}.build_info)))`);
  add('works of several contracts whose status comes from a completed one', multiStatus, 0, multiStatus === 0);
  // far_from_estimate compares a package total with its estimate; a unit rate, a month's hire or a
  // framework call-off is not a total (80_indicator.sql)
  const rateFar = await one(String.raw`
    select count(*) from ${S}.indicator i join ${S}.work w using (work_id)
     where i.code = 'far_from_estimate' and (w.contract_taka < 0.02 * w.estimate_taka
        or exists (select 1 from ${S}.record r where r.work_id = w.work_id
                     and concat_ws(' ', r.title_en, r.description) ~* '\m(framework|rate contract|unit rate|linen washing|on hire|hiring|per month|monthly|outsourcing)\M'))`);
  add('far_from_estimate on unit-rate, framework or hire contracts', rateFar, 0, rateFar === 0);
  // nor on contracts of two or more tenders added up: the same package awarded twice, a yearly
  // repeat (review round 1, 9 Dec 2026: 167 such works)
  const sumFar = await one(`
    select count(*) from ${S}.indicator i
     where i.code = 'far_from_estimate'
       and (select count(distinct coalesce(r.tender_id::text, r.record_id)) from ${S}.record r
             where r.work_id = i.work_id and r.kind = 'contract') > 1`);
  add('far_from_estimate on contracts of two or more tenders added up', sumFar, 0, sumFar === 0);
}

// Duplicates: a contract-only work and a plan-only work that are the same package (same
// organisation and package number, plan fiscal year from 3 years before the contract's fiscal
// year to the one after it - a package for the coming year is often signed in May or June -,
// titles alike, values within 0.5-2x). The linking rules should have joined them. Written over
// two relations so the self-test can run it on a fixture. (Until 9 Dec 2026 the regex '^\d{4}'
// lost its backslash in a template string, matched nothing and the check could never fail; it
// hid 3,798 twins. String.raw keeps every backslash as typed. The window ended at the contract's
// own year until the fourth independent check, like the build's, so it could not see the 1,169
// twins in the next year.)
const twinSql = (rec: string, work: string) => String.raw`
    with c as (
      select r.work_id, etl.name_key(r.organization) as org, lower(regexp_replace(r.package_no, '\s+', '', 'g')) as pkg,
             left(r.fiscal_year, 4)::int as fy, left(r.title_en, 80) as title, r.value_taka
        from ${rec} join ${work} using (work_id)
       where r.kind = 'contract' and w.n_plans = 0 and w.n_tenders = 0 and r.fiscal_year ~ '^\d{4}'
    ), p as (
      select r.work_id, etl.name_key(r.organization) as org, lower(regexp_replace(r.package_no, '\s+', '', 'g')) as pkg,
             left(r.fiscal_year, 4)::int as fy, left(r.title_en, 80) as title, r.value_taka
        from ${rec} join ${work} using (work_id)
       where r.kind = 'plan' and w.n_contracts = 0 and w.n_tenders = 0 and r.fiscal_year ~ '^\d{4}'
    ), m as (
      select c.work_id, count(*) as n
        from c join p using (org, pkg)
       where length(c.pkg) >= 6 and p.fy between c.fy - 3 and c.fy + 1 and similarity(c.title, p.title) >= 0.6
         and c.value_taka between 0.5 * p.value_taka and 2 * p.value_taka
       group by c.work_id)
    select count(*) filter (where n = 1) as one, count(*) filter (where n > 1) as several from m`;

// The fixture for the twin check: one contract-only work beside one plan-only twin and one beside
// a twin planned for the next fiscal year (both must be found), and a contract whose package
// number differs (must not).
const twinFixture = {
  rec: String.raw`(values
      (1::bigint, 'contract', 'Local Government Engineering Department', 'LGED/KAP/W-12', '2024-25', 'Construction of RCC road from Kapasia bazar to Toke', 1000000::numeric),
      (2::bigint, 'plan', 'Local Government Engineering Department', 'LGED/KAP/W-12', '2024-25', 'Construction of RCC road from Kapasia bazar to Toke', 1100000::numeric),
      (3::bigint, 'contract', 'Local Government Engineering Department', 'LGED/KAP/W-99', '2024-25', 'Construction of RCC road from Kapasia bazar to Toke', 1000000::numeric),
      (4::bigint, 'contract', 'Department of Public Health Engineering', 'DPHE/OUT-8/2025-26', '2024-25', 'Outsourcing of drivers and guards', 534514::numeric),
      (5::bigint, 'plan', 'Department of Public Health Engineering', 'DPHE/OUT-8/2025-26', '2025-26', 'Outsourcing of drivers and guards', 534648::numeric))
    r(work_id, kind, organization, package_no, fiscal_year, title_en, value_taka)`,
  work: String.raw`(values (1::bigint, 0, 0, 1), (2::bigint, 1, 0, 0), (3::bigint, 0, 0, 1), (4::bigint, 0, 0, 1), (5::bigint, 1, 0, 0))
    w(work_id, n_plans, n_tenders, n_contracts)`,
};

async function linking() {
  const [dupRow] = (await sql.unsafe(twinSql(`${S}.record r`, `${S}.work w`))) as Row[];
  const dup = Number(dupRow.one);
  const [self] = (await sql.unsafe(twinSql(twinFixture.rec, twinFixture.work))) as Row[];
  if (Number(self.one) !== 2) {
    add('self-test: twin check finds the planted twins', Number(self.one), 2, false, 'the check cannot fail: fix its SQL');
  }
  const contractOnly = await one(`select count(*) from ${S}.work where n_contracts > 0 and n_plans = 0 and n_tenders = 0`);
  add('contract-only works with one obvious plan-only twin', `${fmt(dup)} of ${fmt(contractOnly)}`, '≤ 1%', dup <= contractOnly * 0.01,
    `${fmt(Number(dupRow.several))} more have two or more such twins (left unlinked as ambiguous); self-test found ${fmt(Number(self.one))} of 2 planted`);
  // A work's members must be of one plan package at most: several plan lines in one work only
  // as versions of one package (same office, package number, fiscal year and title; 10_links.sql).
  const twoPlans = await one(String.raw`
    select count(*) from (
      select r.work_id from ${S}.record r where r.kind = 'plan'
       group by r.work_id
      having count(distinct (lower(regexp_replace(coalesce(r.package_no, ''), '\s+', '', 'g')),
                             lower(regexp_replace(coalesce(r.office_name, ''), '[^a-zA-Z0-9]+', '', 'g')),
                             coalesce(r.fiscal_year, ''),
                             regexp_replace(lower(coalesce(r.title_en, '')), '[^a-z0-9ঀ-৿]+', '', 'g'))) > 1) x`);
  const versions = await one(`select count(*) from ${S}.work where n_plans > 1`);
  add('works with more than one plan package (other than versions of one)', twoPlans, 0, twoPlans === 0,
    `${fmt(versions)} works hold two or more versions of one plan package`);
  // A plan line that repeats a package with a tender or contract (same office, package number,
  // year and title: an APP revision) must not stand as a plan-only work beside it (fourth
  // independent check, 9 Dec 2026: 4,604 such works, Tk 80.5 bn counted twice). Allowed: groups
  // where two or more lines have their own tender or contract (ambiguous, left alone).
  const planTwins = await one(String.raw`
    with k as (
      select r.work_id, w.n_tenders + w.n_contracts > 0 as linked, w.n_plans,
             lower(regexp_replace(coalesce(r.package_no, ''), '\s+', '', 'g')) as pkg,
             lower(regexp_replace(coalesce(r.office_name, ''), '[^a-zA-Z0-9]+', '', 'g')) as office,
             r.fiscal_year as fy, regexp_replace(lower(coalesce(r.title_en, '')), '[^a-z0-9ঀ-৿]+', '', 'g') as t
        from ${S}.record r join ${S}.work w using (work_id)
       where r.kind = 'plan' and coalesce(r.package_no, '') <> '' and coalesce(r.title_en, '') <> '' and r.fiscal_year is not null
    ), g as (
      select pkg, office, fy, t, count(distinct work_id) filter (where linked) as n_linked
        from k group by pkg, office, fy, t having count(distinct work_id) > 1)
    select count(distinct k.work_id) from k join g using (pkg, office, fy, t)
     where not k.linked and g.n_linked = 1`);
  const planOnly = await one(`select count(*) from ${S}.work where n_plans > 0 and n_tenders = 0 and n_contracts = 0`);
  add('plan-only works that repeat a package with a tender or contract', `${fmt(planTwins)} of ${fmt(planOnly)}`, '≤ 0.05%',
    planTwins <= planOnly * 0.0005);
  // A re-tendered package: a cancelled plan / tender work beside a contract-only work for the same
  // package (same organisation and package number, signed after the tender closed and within 400
  // days, titles alike). The linking rules join them (10_links.sql, third rule).
  const retender = await one(`
    with t as (
      select r.work_id, etl.name_key(r.organization) as org, lower(regexp_replace(coalesce(p.package_no, r.package_no), '\\s+', '', 'g')) as pkg,
             (r.closes_at at time zone 'Asia/Dhaka')::date as closed, left(r.title_en, 80) as title
        from ${S}.record r join ${S}.work w using (work_id)
        left join ${S}.record p on p.work_id = r.work_id and p.kind = 'plan'
       where r.kind = 'tender' and w.stage = 'cancelled' and w.n_contracts = 0
    ), c as (
      select r.work_id, etl.name_key(r.organization) as org, lower(regexp_replace(r.package_no, '\\s+', '', 'g')) as pkg,
             r.signed_at, left(r.title_en, 80) as title
        from ${S}.record r join ${S}.work w using (work_id)
       where r.kind = 'contract' and w.n_plans = 0 and w.n_tenders = 0
    ), m as (
      select c.work_id, count(distinct t.work_id) as n from c join t using (org, pkg)
       where c.signed_at > t.closed and c.signed_at <= t.closed + 400 and similarity(c.title, t.title) >= 0.5
       group by c.work_id)
    select count(*) from m where n = 1`);
  const cancelled = await one(`select count(*) from ${S}.work where stage = 'cancelled' and n_contracts = 0`);
  add('contract-only works with one cancelled-tender twin', `${fmt(retender)} of ${fmt(cancelled)} cancelled`, '≤ 0.5%',
    retender <= cancelled * 0.005);
  // One package number reused for different objects (review round 5: C-320391, two madrasas in
  // two upazilas, one work of Tk 2.2 crore): the contracts of one work do not name different
  // upazilas ("<name> Upazila" in their titles).
  const twoUpazilas = await one(String.raw`
    with c as (
      select r.work_id, r.record_id, array_agg(distinct m[1] order by m[1]) as u
        from ${S}.record r join ${S}.work w using (work_id),
             regexp_matches(public.dm_norm(coalesce(r.title_en, '')), '(\S{4,})\s+upazila', 'g') m
       where r.kind = 'contract' and w.n_contracts > 1 and m[1] not in ('under', 'name', 'various', 'different', 'same', 'each', 'other', 'this')
       group by r.work_id, r.record_id)
    select count(*) from (select work_id from c group by work_id having count(distinct u) > 1) x`);
  const multi = await one(`select count(*) from ${S}.work where n_contracts > 1`);
  add('works whose contracts name different upazilas', `${fmt(twoUpazilas)} of ${fmt(multi)}`, 0, twoUpazilas === 0);
  // a share, not a count: new tenders whose plan the warehouse has not collected yet (no-office.ts)
  const [no] = (await sql.unsafe(`
    select count(*) as works, count(*) filter (where office_id is null) as no_office,
           count(*) filter (where old) as old_works, count(*) filter (where old and office_id is null) as old_no_office
      from (select office_id, coalesce(published_at < now() - interval '${NO_OFFICE_OLD_DAYS} days', true) as old
              from ${S}.work where n_tenders > 0) w`)) as Row[];
  const noOffice = { works: Number(no.works), noOffice: Number(no.no_office), oldWorks: Number(no.old_works), oldNoOffice: Number(no.old_no_office) };
  add('tender works with no office', noOfficeText(noOffice), noOfficeBar, noOfficeOk(noOffice),
    'a tender with no plan and no award, and no other tender of its plan, address, code, post or place naming an office');
}

// Values, not names: no national ID number in any text that is shown (CLAUDE.md). Written
// independently of etl.mask_nid so a fault there is caught here: any NID label, then up to 30
// characters that are neither digits nor brackets (letters too: "National Identity Card No."; a
// bracket ends it, so "[number removed] Mob 017…" is not read as an ID), then 10-17 digits
// with spaces or dashes. (Until 9 Dec 2026 this pattern lost its backslashes in a template
// string: "\m" became "m" and the check could not match an ID.)
const nidPattern = String.raw`(\m(n\.?\s?i\.?\s?d|national\s*id\w*|smart\s*card|voter\s*id\w*)|জাতীয়\s*পরিচয়|এনআইডি|এন\s*আই\s*ডি|ভোটার\s*আইডি)[^][0-9০-৯]{0,30}[0-9০-৯][0-9০-৯ -]{8,20}[0-9০-৯]`;
const nidPrefilter = String.raw`(nid|n\.i\.d|national|smart|voter|জাতীয়|এনআইডি|এন আই ডি|ভোটার)`;
// realistic ID strings the check must catch, and two it must not
const nidMustMatch = [
  'House 12, Road 3, Dhamrai, Dhaka, NID: 1111222233',
  'Prop. Abdul Karim, National Identity Card No. 1234567890123, Bogura',
  'NID No-19901234567890123',
  'N.I.D Number : 1234 5678 90',
  'Smart Card No. 1234567890',
  'জাতীয় পরিচয়পত্র নং ১৯৮৫২৬৯৪৮১২৩৪৫৬৭৮',
  'এনআইডি কার্ড নম্বর: ১২৩৪৫৬৭৮৯০',
];
const nidMustNot = ['Road ID No: 333325073 Under Upazila: Kaliakoir', 'NID: [number removed]',
  'Mirpur, Dhaka-1216 Proprietor nid [number removed] Mob 01700000000'];
// a portal line whose title is a number or an amount, or legacy SutonnyMJ text
const portalNotWork = String.raw`(btrim(title_bn) ~ '^[0-9০-৯.,/=:;()%৳+*\s-]+$' or (title_bn !~ '[ঀ-৿]' and title_bn ~ '[†‡©®ÖÕØ¨ÒÓÔ¯¤¢£¥¦Ð]'))`;
const portalMustMatch = ['৮', '১৬,৬৪,৪৮৯/৭৬', '১২ ৩৪৫ /=', 'jvB‡mÝ I cviwgU wd'];

async function publishedText() {
  // self-tests: each pattern must catch what it is there to catch
  const caught = Number(Object.values(((await sql.unsafe(
    `select count(*) from unnest($2::text[]) t where lower(t) ~ $3 and t ~* $1`, [nidPattern, nidMustMatch, nidPrefilter])) as Row[])[0])[0]);
  const wrong = Number(Object.values(((await sql.unsafe(
    `select count(*) from unnest($2::text[]) t where lower(t) ~ $3 and t ~* $1`, [nidPattern, nidMustNot, nidPrefilter])) as Row[])[0])[0]);
  if (caught !== nidMustMatch.length || wrong !== 0) {
    add('self-test: national ID pattern', `${caught} of ${nidMustMatch.length} caught, ${wrong} false`, 'all, 0', false,
      'the check cannot be trusted: fix nidPattern');
  }
  const q = (table: string, cols: string) =>
    `select count(*) from ${S}.${table} where lower(concat_ws(' ', ${cols})) ~ $2 and concat_ws(' ', ${cols}) ~* $1`;
  const found: string[] = [];
  for (const [table, cols] of [
    ['record', 'title_en, title_bn, description, office_address, official_name, official_designation, official_phone, official_email, project_name, detail::text'],
    ['firm', 'name, address'],
    ['office', 'name, address'],
    ['work', 'title_en, title_bn, headline_en, headline_bn'],
  ] as const) {
    const n = Number(Object.values(((await sql.unsafe(q(table, cols), [nidPattern, nidPrefilter])) as Row[])[0])[0]);
    if (n) found.push(`${table} ${n}`);
  }
  add('national ID numbers in published text', found.length ? found.join(', ') : 0, 0, found.length === 0,
    `self-test: ${caught} of ${nidMustMatch.length} realistic ID strings caught, ${wrong} of ${nidMustNot.length} non-IDs`);
  // a bare 13- or 17-digit number in an address (the older NID shapes), not an 880 phone number
  const bare = `(^|[^0-9+])(?!880)([0-9]{17}|[0-9]{13})([^0-9]|$)`;
  const addr = await one(
    `select (select count(*) from ${S}.firm where address ~ '${bare}')
          + (select count(*) from ${S}.office where address ~ '${bare}')
          + (select count(*) from ${S}.record where office_address ~ '${bare}' or detail ->> 'contractor_address' ~ '${bare}')`,
  );
  add('bare 13- or 17-digit numbers in published addresses', addr, 0, addr === 0);
  const latin = await one(`select count(*) from ${S}.work where headline_bn ~ '[A-Za-z]'`);
  add('Bangla headlines with Latin letters', latin, 0, latin === 0);
  const portalCaught = Number(Object.values(((await sql.unsafe(
    `select count(*) from unnest($1::text[]) title_bn where ${portalNotWork}`, [portalMustMatch])) as Row[])[0])[0]);
  if (portalCaught !== portalMustMatch.length) {
    add('self-test: portal number / SutonnyMJ pattern', `${portalCaught} of ${portalMustMatch.length}`, 'all', false,
      'the check cannot fail: fix portalNotWork');
  }
  const notWorks = await one(`select count(*) from ${S}.record where kind = 'local_work' and ${portalNotWork}`);
  add('portal lines that are a number or SutonnyMJ text', notWorks, 0, notWorks === 0,
    `self-test: ${portalCaught} of ${portalMustMatch.length} planted lines caught`);
  // programme names, table headers and totals in the title column are headings, not works
  // (10_links.sql); a fixed list, independent of the build's rule
  const headings = await one(String.raw`
    select count(*) from ${S}.record where kind = 'local_work'
       and etl.bn_fold(regexp_replace(title_bn, '[^ঀ-৿a-zA-Z]+', '', 'g')) in (select etl.bn_fold(x) from unnest(array[
            'কাবিখা', 'কাবিটা', 'টিআর', 'জিআর', 'এলজিএসপি', 'এলজিইডি', 'এডিপি', 'এডিবি', 'থোকবরাদ্দ',
            'উন্নয়নসহায়তাতহবিল', 'প্রকল্পেরনাম', 'স্কিমেরনাম', 'নাম', 'মোট', 'সর্বমোট', 'সকলপ্রকল্পসমূহ', 'প্রকল্পসমূহ',
            'স্বাস্থ্য', 'ভিজিডি', 'ভিজিএফ', 'RICE']) x)
        or title_bn ~* '(https?://|www\.|click\s*(and|&)\s*download)'`);
  add('portal lines whose title is a programme name, header, total or a link', headings, 0, headings === 0);
  // the e-GP system's demonstration tender is not shown
  const testNotice = await one(String.raw`
    select count(*) from ${S}.record where kind = 'tender' and concat_ws(' ', title_en, description) ~* 'invalid tender|used to explain'`);
  add('e-GP demonstration ("invalid") tenders shown', testNotice, 0, testNotice === 0);
  // Review round 2 (9 Dec 2026): "Pankhali Union Union Parishad" (3,184 offices)
  const doubled = await one(String.raw`select count(*) from ${S}.office where name ~* '\m(union|upazila)\s+\1\M'`);
  add('office names with "Union Union" or "Upazila Upazila"', doubled, 0, doubled === 0);
  // Review round 7: councils named from their web address ("2Notetulia Union Parishad", 117 offices)
  // and the portal's "being updated" placeholder shown as a work (15)
  const webName = await one(String.raw`select count(*) from ${S}.office where name ~ '^[0-9]+No[a-z]'`);
  add('council offices named from the web address ("2Notetulia")', webName, 0, webName === 0);
  const placeholder = await one(String.raw`
    select count(*) from ${S}.record where kind = 'local_work' and title_bn ~ '(পোর্টাল\s*আপডেট|আপডেট\S*\s+(কাজ\s+)?চলছে)'`);
  add('portal "being updated" placeholders shown as works', placeholder, 0, placeholder === 0);
  // the warehouse's redaction marks are shown as "[…]", never with their reference
  const marks = await one(`select count(*) from ${S}.record
     where concat_ws(' ', title_en, title_bn, description, office_address, project_name, detail::text) ~ '(অপসারিত|PDPO-|redacted)'`);
  add('warehouse redaction marks in published text', marks, 0, marks === 0);
  // Review round 3 (9 Dec 2026). A column that is nothing but a mark is left out, not shown as
  // "Project: […]" (306 project names, 412 descriptions before)
  const onlyMarks = await one(String.raw`select count(*) from ${S}.record
     where btrim(regexp_replace(concat_ws(' ', project_name), '\[…\]', '', 'g'), ' .,;:-—/()') = '' and project_name like '%[…]%'
        or btrim(regexp_replace(concat_ws(' ', description), '\[…\]', '', 'g'), ' .,;:-—/()') = '' and description like '%[…]%'`);
  add('record columns that are only a redaction mark', onlyMarks, 0, onlyMarks === 0);
  // a council's list document (a beneficiary or programme list) is not one work (518 titles before)
  const lists = await one(String.raw`select count(*) from ${S}.record where kind = 'local_work'
     and (title_bn ~ 'তালিকা' or title_bn ~ '(উপকারভোগী|উপকারভোগি|ভাতাভোগী).*(নির্বাচন|বাছাই)')`);
  add('council lines whose title names a list or a beneficiary selection', lists, 0, lists === 0);
  // a portal host collected with trailing underscores is read without them (40 works unplaced before)
  const underscored = await one(`select count(*) from ${S}.record where kind = 'local_work' and detail ->> 'portal' ~ '_$'`);
  add('council lines whose portal host ends in underscores', underscored, 0, underscored === 0);
  // e-GP rows of gov_projects are contracts DeshMap already has, not development-programme
  // projects (217 before)
  const egpProjects = await one(`select count(*) from ${S}.record where kind = 'project'
     and (detail ->> 'adp_project_id' is null or detail ->> 'source' = 'e-GP')`);
  add('project records without an ADP project id (e-GP copies of contracts)', egpProjects, 0, egpProjects === 0);
}

async function excludedNames() {
  const pattern =
    '^(bo_.*|.*beneficial.*|.*_owner.*|owner_.*|responsible_official.*|mp_name|mps|union_reps|local_officials|' +
    'rti_.*|acc_.*|.*nid|national_id.*|nid_.*|constituency.*|citizen_report.*|.*election.*|nbr_.*|sc_.*|raw_text|text)$';
  const cols = await sql.unsafe(
    `select table_schema || '.' || table_name || '.' || column_name as c from information_schema.columns
      where table_schema in ('src', '${S}') and column_name ~ $1`,
    [pattern],
  );
  const keys = await sql.unsafe(
    `select distinct k from ${S}.record, jsonb_object_keys(detail) k where k ~ $1`,
    [pattern],
  );
  // excluded tables (docs/DATA.md §2) by name, in any schema DeshMap fills
  const tables = await sql.unsafe(
    `select table_schema || '.' || table_name as t from information_schema.tables
      where table_schema in ('src', 'src_incr', 'bld', '${S}')
        and table_name ~ '^(bo_owner.*|egp_award_bo|union_reps|mps|local_officials|responsible_officials|rti_authorities|nbr_.*|sc_.*|bppa_award_notice|acc_enforcement|ra_agency|record|election.*|ec_.*)$'
        and not (table_schema = '${S}' and table_name = 'record')`,
  );
  const found = [...(cols as Row[]).map((r) => String(r.c)), ...(keys as Row[]).map((r) => `detail.${String(r.k)}`),
    ...(tables as Row[]).map((r) => `table ${String(r.t)}`)];
  add('excluded column / table names in src / pub (and detail keys)', found.length ? found.join(', ') : 0, 0, found.length === 0);
}

async function sampleRecords() {
  // A random sample compared field by field with the warehouse row (tenders, contracts, plans).
  const per = Math.ceil(SAMPLE / 3);
  const mismatches: string[] = [];
  let compared = 0;

  const t = (await sql.unsafe(`
    select tender_id::text as id, ministry, organization, procurement_method, detail ->> 'package' as package,
           to_char(published_at at time zone 'Asia/Dhaka', 'DD-Mon-YYYY HH24:MI') as pub,
           to_char(closes_at at time zone 'Asia/Dhaka', 'DD-Mon-YYYY HH24:MI') as closes
      from ${S}.record where kind = 'tender' order by random() limit ${per}`)) as Row[];
  if (t.length) {
    const rows = await wh(`select tender_id, ministry, organization, procurement_method, package, publication_date, closing_date
                       from public.egp_tender_detail where tender_id in (${t.map((r) => Number(r.id)).join(',')})`);
    const byId = new Map(rows.map((r) => [r[0], r]));
    for (const r of t) {
      const w = byId.get(String(r.id));
      compared++;
      if (!w) { mismatches.push(`T-${r.id}: not in warehouse`); continue; }
      const pairs: [string, unknown, string][] = [
        ['ministry', r.ministry, w[1]], ['organization', r.organization, w[2]],
        ['procurement_method', r.procurement_method, w[3]], ['package', r.package, w[4]],
        ['published', String(r.pub ?? '').toLowerCase(), (w[5] ?? '').toLowerCase()],
        ['closes', String(r.closes ?? '').toLowerCase(), (w[6] ?? '').toLowerCase()],
      ];
      for (const [f, a, b] of pairs) if (String(a ?? '') !== String(b ?? '')) mismatches.push(`T-${r.id}.${f}: ${a} ≠ ${b}`);
    }
  }

  const c = (await sql.unsafe(`
    select source_key::text as id, tender_id::text as tid, value_taka::text as value, signed_at::text as signed,
           detail ->> 'contractor' as contractor, detail ->> 'value_source' as vs, status
      from ${S}.record where kind = 'contract' order by random() limit ${per}`)) as Row[];
  if (c.length) {
    // status: an eCMS line saying Completed makes the record Completed; any eCMS line gives a status
    const cms = await wh(`select tender_id, status from public.egp_cms_contract
                     where tender_id in (${c.map((r) => Number(r.tid)).join(',')})`);
    for (const r of c) {
      const lines = cms.filter((x) => x[0] === String(r.tid)).map((x) => x[1]);
      if (lines.includes('Completed') && r.status !== 'Completed') mismatches.push(`C-${r.id}.status: ${r.status} ≠ Completed (eCMS)`);
      if (lines.length && !r.status) mismatches.push(`C-${r.id}.status: none, eCMS has ${lines.join('/')}`);
    }
    const rows = await wh(`select id, tender_id, signing_date, contractor, value_taka from public.egp_contracts
                      where id in (${c.map((r) => Number(r.id)).join(',')})`);
    const aw = await wh(`select tender_id, contract_value_taka from public.egp_award_detail
                    where tender_id in (${c.map((r) => Number(r.tid)).join(',')})`);
    const byId = new Map(rows.map((r) => [r[0], r]));
    const award = new Map(aw.map((r) => [r[0], r[1]]));
    for (const r of c) {
      const w = byId.get(String(r.id));
      compared++;
      if (!w) { mismatches.push(`C-${r.id}: not in warehouse`); continue; }
      const expectedValue = r.vs === 'award_page' ? award.get(String(r.tid)) : w[4];
      const pairs: [string, unknown, unknown][] = [
        ['tender_id', r.tid, w[1]], ['signed', r.signed, w[2]], ['contractor', r.contractor, w[3]],
        ['value', Number(r.value), Number(expectedValue)],
      ];
      for (const [f, a, b] of pairs) if (String(a ?? '') !== String(b ?? '')) mismatches.push(`C-${r.id}.${f}: ${a} ≠ ${b}`);
    }
  }

  const p = (await sql.unsafe(`
    select source_key::text as id, title_en, value_taka::text as value, fiscal_year, package_no
      from ${S}.record where kind = 'plan' order by random() limit ${per}`)) as Row[];
  if (p.length) {
    // the base table, not the view (the view's office lookup scans an unindexed table)
    const rows = await wh(`select id, package_description, case when est_cost_taka >= 1000 then est_cost_taka end,
                            financial_year, package_no
                       from public.egp_app_package where id in (${p.map((r) => Number(r.id)).join(',')})`);
    const byId = new Map(rows.map((r) => [r[0], r]));
    for (const r of p) {
      const w = byId.get(String(r.id));
      compared++;
      if (!w) { mismatches.push(`P-${r.id}: not in warehouse`); continue; }
      const fy = /^\d{4}-\d{4}$/.test(w[3] ?? '') ? `${w[3].slice(0, 4)}-${w[3].slice(7, 9)}` : '';
      const pairs: [string, unknown, unknown][] = [
        ['value', r.value === null ? '' : Number(r.value), w[2] === '' ? '' : Number(w[2])],
        ['fiscal_year', r.fiscal_year ?? '', fy], ['package_no', r.package_no, w[4]],
        // the title is the description with clerical prefixes removed: it must be inside it
        // an empty title is right only when the description has no words at all
        ['title', r.title_en
          ? w[1].replace(/\s+/g, ' ').includes(String(r.title_en).slice(0, 40))
          : !/[A-Za-z\u0980-\u09FF]{3}/.test(w[1] ?? ''), true],
      ];
      for (const [f, a, b] of pairs) if (String(a ?? '') !== String(b ?? '')) mismatches.push(`P-${r.id}.${f}: ${a} ≠ ${b}`);
    }
  }
  // contracts whose value comes from the contract list (no award-page value)
  const cl = (await sql.unsafe(`
    select source_key::text as id, value_taka::text as value from ${S}.record
     where kind = 'contract' and detail ->> 'value_source' = 'contract_list' order by random() limit 30`)) as Row[];
  if (cl.length) {
    const rows = await wh(`select id, value_taka from public.egp_contracts where id in (${cl.map((r) => Number(r.id)).join(',')})`);
    const byId = new Map(rows.map((r) => [r[0], r[1]]));
    for (const r of cl) {
      compared++;
      if (Number(r.value) !== Number(byId.get(String(r.id)))) mismatches.push(`C-${r.id}.value (list): ${r.value} ≠ ${byId.get(String(r.id))}`);
    }
  }

  // portal works: no source id, so the line must exist on the same portal with the same title
  const lw = (await sql.unsafe(`
    select record_id, detail ->> 'portal' as host, title_bn, value_taka::text as value
      from ${S}.record where kind = 'local_work' order by random() limit 30`)) as Row[];
  if (lw.length) {
    const hosts = [...new Set(lw.map((r) => String(r.host)))].filter((h) => /^[a-z0-9.-]+$/.test(h));
    // whitespace folded on the warehouse side too, so a title compares word for word with norm() below
    // (a host collected with trailing underscores is published without them: 10_links.sql)
    const rows = await wh(`select regexp_replace(host, '_+$', ''), regexp_replace(title, '\\s+', ' ', 'g'), allocation_taka, regexp_replace(description, '\\s+', ' ', 'g')
                       from public.portal_local_work where regexp_replace(host, '_+$', '') in (${hosts.map((h) => `'${h}'`).join(',')})`);
    const norm = (t: string) => t.replace(/\s+/g, ' ').trim();
    for (const r of lw) {
      compared++;
      // the title is the line's title, or its description where the title is a programme name
      const hit = rows.find((w) => w[0] === r.host
        && (norm(w[1] ?? '') === norm(String(r.title_bn ?? '')) || norm(w[3] ?? '').includes(norm(String(r.title_bn ?? ''))))
        && (r.value === null ? true : Number(w[2]) === Number(r.value)));
      if (!hit) mismatches.push(`${r.record_id}: no line on ${r.host} with that title and allocation`);
    }
  }

  // ADP projects
  const g = (await sql.unsafe(`
    select source_key, record_id, title_en, title_bn, value_taka::text as value, ministry
      from ${S}.record where kind = 'project' order by random() limit 20`)) as Row[];
  if (g.length) {
    const ids = g.map((r) => String(r.record_id).slice(2)).filter((id) => /^[0-9a-f-]+$/.test(id));
    const rows = await wh(`select id, regexp_replace(title, '\\s+', ' ', 'g'), regexp_replace(title_bn, '\\s+', ' ', 'g'),
                            allocated_amount, ministry_name from public.gov_projects
                      where id::text in (${ids.map((id) => `'${id}'`).join(',')})`);
    const fold = (t: unknown) => (t == null ? '' : String(t).replace(/\s+/g, ' ').trim());
    const byId = new Map(rows.map((r) => [r[0], r]));
    for (const r of g) {
      compared++;
      const w = byId.get(String(r.record_id).slice(2));
      if (!w) { mismatches.push(`${r.record_id}: not in warehouse`); continue; }
      const titleOk = [r.title_en, r.title_bn].some((t) => fold(t) !== '' && (fold(t) === fold(w[1]) || fold(t) === fold(w[2])));
      const pairs: [string, unknown, unknown][] = [
        ['title', titleOk, true],
        ['value', r.value === null ? '' : Number(r.value), w[3] === '' ? '' : Number(w[3])],
        ['ministry', r.ministry ?? '', w[4]],
      ];
      for (const [f, a, b] of pairs) if (String(a ?? '') !== String(b ?? '')) mismatches.push(`${r.record_id}.${f}: ${a} ≠ ${b}`);
    }
  }

  // places: each sampled e-GP record's own warehouse places against the warehouse's
  // work_location rows (30_place.sql's mapping; a place no longer current stands for its
  // successor; the documented demotions and the dropped text readings are allowed)
  const sampled: [string, string, string[]][] = [
    ['tender', 'T-', t.map((r) => String(r.id))],
    ['contract', 'C-', c.map((r) => String(r.id))],
    ['plan_package', 'P-', p.map((r) => String(r.id))],
  ];
  const succ = new Map(((await sql.unsafe(
    `select place_id, successor_id from ${S}.place where status <> 'current' and successor_id is not null`)) as Row[])
    .map((r) => [String(r.place_id), String(r.successor_id)]));
  const allowedEv = new Set(['road_code_scattered_outside_upazila', 'road_far_from_named_upazila', 'road_network',
    'union_converted_to_pourashava', 'shared_point', 'coarse_point', 'point_on_place_centre', 'point_far_from_named_place',
    'point_far_from_named_upazila', 'point_far_from_named_pourashava', 'point_refused_in_work',
    'place_name_not_in_text', 'place_name_only_in_road_name', 'road_name_differs', 'road_name_unchecked']);
  let placeCompared = 0;
  for (const [kind, prefix, ids] of sampled) {
    if (!ids.length) continue;
    const wrows = await wh(`select record_id, precision, road_in_map, district_area_id, upazila_area_id, union_area_id, area_id
                        from public.work_location where kind = '${kind}' and record_id in (${ids.map((i) => `'${i}'`).join(',')})`);
    const drows = (await sql.unsafe(
      `select record_id, precision, place_id, evidence from ${S}.record_place
        where source = 'warehouse' and record_id = any($1::text[])`, [ids.map((i) => prefix + i)])) as Row[];
    for (const w of wrows) {
      const [rid, prec, inMap, d, u, un, area] = w;
      const level = prec === 'point' ? 1 : prec === 'road' ? (inMap === 't' ? 2 : 4) : prec === 'union' ? 3
        : prec === 'upazila' || prec === 'city_corporation' ? 4 : prec === 'district' ? 5 : 6;
      let place = prec === 'union' ? un : prec === 'upazila' || prec === 'road' ? u : prec === 'city_corporation' ? area
        : prec === 'district' ? d : '';
      place = succ.get(place) ?? place;
      const mine = drows.filter((x) => x.record_id === prefix + rid);
      placeCompared++;
      const ok = mine.some((x) => allowedEv.has(String(x.evidence)))
        || mine.some((x) => Number(x.precision) === level && (level === 1 || level === 6 || x.place_id === place))
        || (level === 3 && mine.some((x) => Number(x.precision) === 4 && x.place_id === place));   // union now a pourashava
      if (!ok) mismatches.push(`${prefix}${rid}.place: warehouse ${prec} ${place} not found`);
    }
  }
  compared += placeCompared;

  // Records the warehouse changed after the copy differ legitimately; allow 1%.
  const allowed = Math.floor(compared * 0.01);
  add(`random records compared field by field`, `${compared} compared, ${mismatches.length} differences`, 'same rows',
    mismatches.length <= allowed, mismatches.slice(0, 5).join('; ') || undefined);
}

// The location engine (docs/LOCATE.md, round 2): every row a method gave carries its method,
// licence and "how"; a method gives rows only while its gate is on; "how" never holds
// coordinates; a cited road's first five digits are an upazila its roads lie in and it is the
// row's upazila; no purchase has a place from its office drawn as a site.
async function locationEngine() {
  const cols = await one(`select count(*) from information_schema.columns
     where table_schema = '${S}' and table_name = 'work_place' and column_name in ('method', 'licence', 'how', 'role')`);
  add('work_place has the location engine columns (method, licence, how, role)', cols, 4, cols === 4);
  if (cols !== 4) return;
  const bare = await one(`select count(*) from ${S}.work_place where method is not null and (licence is null or how is null)`);
  add('location-engine rows without licence or how', bare, 0, bare === 0);
  const noMethod = await one(`select count(*) from ${S}.work_place
     where evidence in ('gps_text', 'road_cited', 'road_code_renumbered', 'road_id_upazila') and method is null`);
  add('gps_text / road_cited / road_code_renumbered / road_id_upazila rows without a method', noMethod, 0, noMethod === 0);
  const closed = (await sql.unsafe(`
    select wp.method, count(*)::bigint as n from ${S}.work_place wp
      left join app.loc_gate g on g.method = wp.method
     where wp.method is not null and not coalesce(g.enabled, false) group by 1`)) as Row[];
  add('location-engine rows of a method whose gate is closed', closed.reduce((a, r) => a + Number(r.n), 0), 0, closed.length === 0,
    closed.map((r) => `${r.method} ${r.n}`).join(', ') || undefined);
  // (a number pair with four or more decimals looks like a coordinate)
  const coordInHow = await one(String.raw`select count(*) from ${S}.work_place where how::text ~ '\d{2}\.\d{4,}'`);
  const selfTest = await one(String.raw`select ('{"x":"23.837936"}' ~ '\d{2}\.\d{4,}')::int + ('{"length_m":2450}' ~ '\d{2}\.\d{4,}')::int`);
  if (selfTest !== 1) add('self-test: coordinate pattern in how', selfTest, 1, false, 'the check cannot work: fix its pattern');
  add('"how we know where" texts holding coordinates', coordInHow, 0, coordInHow === 0);
  const typedNoGeom = await one(`select count(*) from ${S}.work_place where evidence = 'gps_text' and (precision <> 1 or geom is null)`);
  add('typed-coordinate pins (gps_text) that are not a P1 point', typedNoGeom, 0, typedNoGeom === 0);
  const prefix = await one(`select count(*) from ${S}.work_place wp
     where wp.evidence in ('road_cited', 'road_code_renumbered', 'road_id_upazila')
       and not exists (select 1 from ${S}.road r where left(r.road_code, 5) = left(wp.road_code, 5) and r.upazila_id = wp.place_id)
       and not exists (select 1 from ${S}.road r join ${S}.place p on p.place_id = r.upazila_id
                        where left(r.road_code, 5) = left(wp.road_code, 5) and p.successor_id = wp.place_id)`);
  add('cited roads whose ID prefix is not the upazila they are listed under', prefix, 0, prefix === 0);
  const citedFar = await one(`select count(*) from ${S}.work_place wp join ${S}.place p on p.place_id = wp.place_id
     where wp.evidence in ('road_cited', 'road_code_renumbered') and p.geom is not null and not st_dwithin(wp.geom, p.geom, 0.02)`);
  add('cited road lines drawn more than 2 km from their upazila', citedFar, 0, citedFar === 0);
  // A road line is drawn only when LGED's road map names the road the record names (30_place.sql,
  // independent check of L1: the code-to-line link is unreliable), the warehouse's lines and the
  // cited codes of method 1 alike (36_locate.sql; second check of L1).
  const roadName = await one(`select count(*) from ${S}.work_place wp join ${S}.road r using (road_code)
       join ${S}.record rec on rec.record_id = wp.record_id
     where wp.precision = 2 and wp.evidence in ('road_code_mapped', 'road_cited')
       and etl.road_name_agrees(r.name, etl.road_item_text(concat_ws(' . ', rec.title_en, rec.title_bn, rec.description), wp.road_code)) is not true`);
  add('road lines whose LGED name is not the road the record names', roadName, 0, roadName === 0);
  // Renumbered codes (method 1, card B5b): the line is the map's road N+k of the code the title
  // cites (same first six digits, a road class, k 1-60, the how's code and k agree with the row's
  // road), its LGED name has two ends both in the citing item, its licence is lged-renum (out of the open files), it is a P2 line.
  const renumBad = await one(`select count(*) from ${S}.work_place
     where evidence = 'road_code_renumbered'
       and not (precision = 2 and geom is not null and method = 'road_code_renumbered' and licence = 'lged-renum'
                and coalesce(how ->> 'code', '') ~ '^[0-9]{9}$' and coalesce(road_code, '') ~ '^[0-9]{9}$'
                and how ->> 'map_code' = road_code
                and left(how ->> 'code', 6) = left(road_code, 6) and substr(road_code, 6, 1) between '1' and '5'
                and (how ->> 'k')::int = right(road_code, 3)::int - right(how ->> 'code', 3)::int
                and (how ->> 'k')::int between 1 and 60)`);
  add('renumbered road lines whose map road is not the cited code N+k (k 1-60, same prefix and class)', renumBad, 0, renumBad === 0);
  // (the rule lands in etl with the build that first gives such rows)
  if ((await one(`select (to_regproc('etl.road_item_clear') is not null)::int`)) === 1) {
    const renumName = await one(`select count(*) from ${S}.work_place wp join ${S}.road r using (road_code)
         join ${S}.record rec on rec.record_id = wp.record_id
         cross join lateral (select concat_ws(' . ', rec.title_en, rec.title_bn, rec.description) as txt) x
       where wp.evidence = 'road_code_renumbered'
         and (etl.road_item_clear(x.txt, wp.how ->> 'code') is not true
              or etl.road_name_agrees_firmly(r.name, etl.road_item_text(x.txt, wp.how ->> 'code')) is not true)`);
    add('renumbered road lines whose LGED name is not the road the record names (its own item, two ends)', renumName, 0, renumName === 0);
  }
  // Method 6, RHD roads on RHD's own map (card K7): a P2 line from RHD's GIS, licence rhd-gis (so
  // never in the open files or the API), an RHD record that is no award, order or project. A
  // package line is a package of src.rhd_work_package, the record's own package number; a km
  // stretch is on the one RHD road number its title gives, 20 km or less as stated.
  const rhdBad = await one(`select count(*) from ${S}.work_place wp join ${S}.record r using (record_id)
     where wp.method in ('rhd_package', 'rhd_stretch')
       and not (wp.precision = 2 and wp.geom is not null and wp.licence = 'rhd-gis' and wp.source = 'rhd_gis'
                and wp.evidence = case wp.method when 'rhd_package' then 'rhd_package' else 'road_stretch_rhd' end
                and wp.how ->> 'method' = wp.method
                and r.organization ~* 'roads\\s*(&|and)\\s*highways'
                and not (etl.kind_family(r.kind) in ('award', 'order') or r.kind in ('adp_project', 'aid_project', 'agency_project')))`);
  add('RHD lines (method 6) that are not a P2 rhd-gis line of an RHD record (no award, order or project)', rhdBad, 0, rhdBad === 0);
  const rhdEvidence = await one(`select count(*) from ${S}.work_place where evidence in ('rhd_package', 'road_stretch_rhd')
     and (method is null or method not in ('rhd_package', 'rhd_stretch'))`);
  add('rhd_package / road_stretch_rhd rows without their method', rhdEvidence, 0, rhdEvidence === 0);
  if ((await one(`select (to_regclass('src.rhd_work_package') is not null and to_regproc('etl.rhd_package_key') is not null)::int`)) === 1) {
    const pkgBad = await one(`select count(*) from ${S}.work_place wp join ${S}.record r using (record_id)
       where wp.method = 'rhd_package'
         and (wp.feature_id is distinct from 'rhd_pkg:' || etl.rhd_package_key(r.package_no)
              or not exists (select 1 from src.rhd_work_package k where k.package_key = etl.rhd_package_key(r.package_no)))`);
    add('RHD package lines whose package is not the record\'s own package number in RHD\'s map of works', pkgBad, 0, pkgBad === 0);
    // The build caps the sum of the ranges with their band (a list of ranges may span more than
    // 20 km end to end), so the check sums the ranges the title gives, read again, and allows the
    // 100 m a range can lose where its band is clamped at the road's ends (card K7b).
    const kmBad = await one(`select count(*) from ${S}.work_place wp join ${S}.record r using (record_id)
       cross join lateral (select count(*) as n, coalesce(sum(k.to_m - k.from_m), 0) as len,
                                  count(*) filter (where k.form = 'unclear') as unclear
                             from etl.rhd_km_ranges(coalesce(r.title_en, r.title_bn)) k) t
       where wp.method = 'rhd_stretch'
         and not (wp.stretch_m is not null and t.n > 0 and t.unclear = 0 and t.len <= 20000 + 100 * t.n
                  and jsonb_array_length(wp.how -> 'ranges') = t.n
                  and etl.rhd_road_nos(coalesce(r.title_en, r.title_bn)) = array[wp.road_code]
                  and exists (select 1 from src.rhd_road_line l where l.road_no = wp.road_code))`);
    add('RHD km stretches not on the one road number the title gives, or over 20 km in all as stated', kmBad, 0, kmBad === 0);
  }
  // one work, one RHD line: its records agree, and a package line is never beside a km stretch
  const rhdTwice = await one(`select count(*) from (select r.work_id from ${S}.work_place wp join ${S}.record r using (record_id)
       where wp.method in ('rhd_package', 'rhd_stretch') group by 1
      having count(distinct wp.method) > 1 or count(distinct coalesce(wp.feature_id, '') || ':' || coalesce(wp.road_code, '') || ':' || coalesce(wp.how ->> 'ranges', '')) > 1) x`);
  add('works with more than one RHD line (method 6)', rhdTwice, 0, rhdTwice === 0);
  // Method 3 (docs/LOCATE.md "Named institution"): a matched pin names its feature, its licence and
  // its facts; it is a point; it lies in the search area the record's own place gives; the feature
  // is a site in the gazetteer; never a point from the LGED survey; two lists agree; one
  // feature is never the site of works that name different institutions.
  const gzBare = await one(`select count(*) from ${S}.work_place where evidence = 'site_gazetteer'
     and (method not in ('gazetteer_a', 'gazetteer_b') or feature_id is null or licence is null or how is null
          or precision <> 1 or geom is null or geometrytype(geom) <> 'POINT')`);
  add('matched pins (site_gazetteer) without method, feature, licence or facts, or not a point', gzBare, 0, gzBare === 0);
  const gzFar = await one(`select count(*) from ${S}.work_place wp join ${S}.place p on p.place_id = wp.how -> 'area' ->> 'place_id'
     where wp.evidence = 'site_gazetteer' and p.geom is not null and not st_dwithin(wp.geom, p.geom, 0.025)`);
  add('matched pins more than about 2 km outside the place their record names', gzFar, 0, gzFar === 0);
  const lgedPins = await one(`select count(*) from ${S}.work_place where evidence = 'site_gazetteer'
     and (licence = 'hdx-other' or feature_id like 'lged_edu:%')`);
  // (owner, 23 Dec 2026: LGED's school layer is a name aid only, so its points never place anything,
  // whatever the gate; the gate stays for the record)
  add('matched pins with an LGED-survey point (a name aid only)', lgedPins, 0, lgedPins === 0);
  // the two-list rule (owner, 23 Dec 2026; card K2): a matched pin has two independent lists that put
  // a fitting institution within 150 m of each other, and its point is one of theirs
  const oneList = await one(`select count(*) from ${S}.work_place where evidence = 'site_gazetteer'
     and not (jsonb_typeof(how -> 'lists') = 'array' and jsonb_array_length(how -> 'lists') = 2
              and how -> 'lists' ->> 0 <> how -> 'lists' ->> 1
              and (how -> 'second' ->> 'm')::numeric <= 150 and how -> 'second' ->> 'source' is not null)`);
  add('matched pins without two lists within 150 m (the two-list rule)', oneList, 0, oneList === 0);
  const gzShared = await one(`select count(*) from (select feature_id from ${S}.work_place where evidence = 'site_gazetteer'
       group by feature_id having count(distinct nullif(etl.inst_core(how ->> 'phrase'), '')) > 1
          or (count(nullif(etl.inst_core(how ->> 'phrase'), '')) = 0
              and count(distinct lower(regexp_replace(how ->> 'phrase', '[^[:alnum:]]', '', 'g'))) > 1)) x`);
  // (a phrase with no core, "Sadar Hospital" or "UHC" with the place written beside it, names no
  // other institution: 24 Dec 2026 all 12 such pins were the same hospital or UHC as the named ones.
  // A feature matched only by such phrases still fails when the phrases differ: none on 24 Dec)
  add('gazetteer features matched by works naming different institutions', gzShared, 0, gzShared === 0);
  if ((await one(`select (to_regclass('gz.feature') is not null)::int`)) === 1) {
    const gzNotSite = await one(`select count(*) from ${S}.work_place wp left join gz.feature f using (feature_id)
       where wp.evidence = 'site_gazetteer' and (f.feature_id is null or not f.site_ok or f.kind_group in ('settlement', 'water'))`);
    add('matched pins whose feature is gone from the gazetteer or is not a site', gzNotSite, 0, gzNotSite === 0);
  }
  // Method 10 (docs/LOCATE.md "Method 10 — compounds"): a compound pin names its compound, feature,
  // licence and phrase; it is a point; it exists only while the gate is on; it lies within about 2 km
  // of the district its record's text gives; one compound is never the site of works whose texts
  // name different districts; the compound is still an accepted one of the gazetteer.
  const cmpBare = await one(`select count(*) from ${S}.work_place where evidence = 'site_compound'
     and (method is distinct from 'compound' or feature_id is null or licence is null or how is null
          or how ->> 'phrase' is null or how -> 'compound' ->> 'id' is null
          or precision <> 1 or geom is null or geometrytype(geom) <> 'POINT')`);
  add('compound pins (site_compound) without method, feature, licence or facts, or not a point', cmpBare, 0, cmpBare === 0);
  const cmpOpen = await one(`select count(*) from app.loc_gate where method = 'compound' and enabled`);
  const cmpRows = await one(`select count(*) from ${S}.work_place where evidence = 'site_compound' or method = 'compound'`);
  add('compound pins while the compound gate is closed', cmpRows, 0, cmpOpen > 0 || cmpRows === 0);
  const cmpFar = await one(`select count(*) from ${S}.work_place wp join ${S}.place p on p.place_id = wp.how -> 'area' ->> 'district_id'
     where wp.evidence = 'site_compound' and p.geom is not null and not st_dwithin(wp.geom, p.geom, 0.02)`);
  add('compound pins more than about 2 km outside the district their record names', cmpFar, 0, cmpFar === 0);
  const cmpShared = await one(`select count(*) from (select how -> 'compound' ->> 'id' from ${S}.work_place where evidence = 'site_compound'
       group by 1 having count(distinct how -> 'area' ->> 'district_id') > 1) x`);
  add('compounds that are the site of works naming different districts', cmpShared, 0, cmpShared === 0);
  if ((await one(`select (to_regclass('gz.compound') is not null)::int`)) === 1) {
    const cmpGone = await one(`select count(*) from ${S}.work_place wp left join gz.compound c on c.compound_id = wp.how -> 'compound' ->> 'id'
       where wp.evidence = 'site_compound' and (c.compound_id is null or c.status <> 'accepted' or c.feature_id is distinct from wp.feature_id)`);
    add('compound pins whose compound is gone from the gazetteer, rejected, or another feature now', cmpGone, 0, cmpGone === 0);
  }
  // Method 7 (docs/LOCATE.md): every agent pin is a decision two readers agreed on, on the item's
  // current hash (37_loc_agent.sql reads the same etl.loc_decisions; independent check of L4).
  const agentReady = await one(`select (to_regclass('${S}.loc_candidate') is not null
                                        and to_regprocedure('etl.loc_decisions(regclass)') is not null)::int`);
  if (agentReady === 1) {
    const agentLoose = await one(`select count(*) from ${S}.work_place wp
       where wp.method = 'agent_site'
         and not exists (select 1 from etl.loc_decisions('${S}.loc_candidate') d
                          where d.record_id = wp.record_id and d.task = 'site' and d.status = 'accepted' and d.labels >= 2
                            and d.feature_id = wp.feature_id)`);
    add('agent pins without two agreeing readers on the current hash', agentLoose, 0, agentLoose === 0);
    // Step 36 wrote site items (bld.m3_item_payload) when method 3 ran; step 50 keeps those of current
    // works and any already answered. Recomputed here from the payload rows (review of L4-c: a count
    // above zero let a half-written table pass).
    const haveItems = (await one(`select (to_regclass('bld.m3_item_payload') is not null)::int`)) === 1;
    if (haveItems) {
      // (the parts of each record counted in one pass, not by a subquery per payload row, which read
      // the whole unindexed table again for each of its rows: card R4, 25 Dec 2026, proved equal on
      // the same rows; a null record_id has no parts, as the subquery's "=" said)
      const expected = await one(`select count(*) from
           (select o.*, case when o.record_id is null then 0
                             else count(*) filter (where not o.eval) over (partition by o.record_id) end as parts_now
              from bld.m3_item_payload o) p
         where not p.eval
           and p.parts_now = p.n_parts
           and (exists (select 1 from ${S}.record r join ${S}.work w using (work_id)
                         where r.record_id = p.record_id and w.stage in ('tender_open', 'tender_closed', 'under_way'))
                or exists (select 1 from app.loc_answer a where a.record_id = p.record_id and a.task = 'site'))`);
      const items = await one(`select count(*) from ${S}.loc_candidate where task = 'site'`);
      add('agent site items: written by step 36 and kept by step 50 for current works', items, expected, items === expected);
    }
    const unhashed = await one(`select count(*) from ${S}.loc_candidate c
       where c.input_hash is distinct from md5(etl.loc_hash_basis(c.record_id, c.part, c.payload)) or c.work_id is null
          or (c.priority >= 9000000
              and not exists (select 1 from app.loc_answer a where a.record_id = c.record_id and a.task = c.task))`);
    add('agent items whose hash is not current, without a work, or not of a current work', unhashed, 0, unhashed === 0);
    const truthIn = await one(`select count(*) from ${S}.loc_candidate where jsonb_path_exists(payload, 'lax $.**.truth')`);
    add('agent items carrying a truth in their payload', truthIn, 0, truthIn === 0);
    // After a LOC_EVAL build every back-test query is an item; an empty or missing table fails.
    const evalRows = haveItems ? await one(`select count(*) from bld.m3_item_payload where eval`) : 0;
    const haveBt = (await one(`select (to_regclass('${S}.loc_backtest') is not null)::int`)) === 1;
    if (haveBt || evalRows > 0) {
      const btN = haveBt ? await one(`select count(*) from ${S}.loc_backtest`) : 0;
      add('back-test items written (all of this build\'s back-test queries, when it had any)', btN, evalRows,
          evalRows > 0 ? btN === evalRows : btN > 0);
    }
    if (haveBt) {
      const btBad = await one(`select count(*) from ${S}.loc_backtest
         where input_hash is distinct from md5(etl.loc_hash_basis(record_id, part, payload))
            or not (truth ? 'm')
            or (select count(*) from jsonb_object_keys(truth -> 'm')) <> jsonb_array_length(payload -> 'candidates')
            or jsonb_path_exists(payload, 'lax $.**.truth')`);
      add('back-test items whose hash is not current, or without a truth for every candidate, or with it in the payload', btBad, 0, btBad === 0);
    }
  }
  const siteKind = await one(`select count(*) from information_schema.columns
     where table_schema = '${S}' and table_name = 'work' and column_name = 'site_kind'`);
  add('work.site_kind present', siteKind, 1, siteKind === 1);
  if (siteKind === 1) {
    // A purchase has no building site, so it is never drawn (docs/LOCATE.md method 2): a work with
    // a pin or a line is a site (50_work.sql). (This replaced "office places drawn", which could
    // never fail: no row has role 'office'.)
    const purchaseDrawn = await one(`select count(*) from ${S}.work w
       where w.site_kind = 'purchase' and exists (select 1 from ${S}.work_place wp
                                                   where wp.work_id = w.work_id and wp.precision <= 2 and wp.geom is not null)`);
    add('purchases drawn as a pin or line', purchaseDrawn, 0, purchaseDrawn === 0);
    const kinds = (await sql.unsafe(`select coalesce(site_kind, 'not read') as k, count(*)::bigint as n from ${S}.work group by 1 order by 1`)) as Row[];
    add('works by site kind (purchase / site)', kinds.map((r) => `${r.k} ${fmt(Number(r.n))}`).join(', '), '-', true);
  }
  // Method 9 (docs/LOCATE.md "Method 9", 52_work_road.sql): a road link joins a work and a road of
  // this build, under a record of that work (its anchor at build time: the hourly update may move a
  // work's anchor to a newer tender), with a known basis; a link found by name alone rests on two
  // ends or more. (Checked only where the table exists: pub before its first rebuild has none.)
  if ((await one(`select (to_regclass('${S}.work_road') is not null)::int`)) === 1) {
    const roadLinkBad = await one(`select count(*) from ${S}.work_road wr
       where wr.basis not in ('named', 'mapped') or (wr.basis = 'named' and wr.ends < 2)
          or not exists (select 1 from ${S}.work w where w.work_id = wr.work_id)
          or not exists (select 1 from ${S}.record r where r.record_id = wr.record_id and r.work_id = wr.work_id)
          or not exists (select 1 from ${S}.road r where r.road_code = wr.road_code)`);
    add('road links (work_road) without their work or road, or with an unknown basis', roadLinkBad, 0, roadLinkBad === 0);
  }
  // Card K1 (docs/LOCATE.md "Method 9"): a road the title names by its ends is a P2 line with its
  // method, licence and facts (the road and the ends), from a road of this build, and it is the
  // work's only P1/P2 row: it is drawn only where no other method placed the work finer (52_work_road.sql).
  const namedBare = await one(`select count(*) from ${S}.work_place wp
     where (wp.method = 'road_named' or wp.evidence = 'road_named')
       and (wp.method is distinct from 'road_named' or wp.evidence is distinct from 'road_named'
            or wp.licence is null or wp.how is null or wp.how ->> 'road_name' is null
            or jsonb_typeof(wp.how -> 'ends') is distinct from 'array'
            or wp.precision <> 2 or wp.geom is null or wp.road_code is null
            or not exists (select 1 from ${S}.road r where r.road_code = wp.road_code))`);
  add('named-road lines (road_named) without method, licence, facts, a line or their road', namedBare, 0, namedBare === 0);
  const namedShared = await one(`select count(*) from ${S}.work_place wp
     where wp.method = 'road_named'
       and exists (select 1 from ${S}.work_place o where o.work_id = wp.work_id and o.precision <= 2
                    and o.method is distinct from 'road_named')`);
  add('named-road lines on a work another method placed at P1/P2', namedShared, 0, namedShared === 0);
}

// The "about here" markers: rows beside the work, never a place of it (./about.ts).
async function aboutHere() {
  await aboutChecks(async (q) => (await sql.unsafe(q)) as Row[], S, add, (line) => add(line, '', '', true, undefined, true));
}

// Round 2, R1 (docs/DATA.md "Other sources (round 2, R1)", etl/build/12_sources.sql): each source
// copied whole, every row a record unless a documented rule leaves it out, the money adding up to
// the warehouse's, every match the warehouse made kept in one work with its e-GP records, and
// nothing drawn, no election or MP item, no person named as a supplier.
async function otherSources() {
  // [src table, warehouse table and the export's own filter, the copy's time column (objects.tsv)]
  // Every R1 copy (independent check of R1: six were not counted). Rows the warehouse collected
  // after the copy (the column past the copy's high-water mark) are the only allowed difference;
  // ten deleted since, the only other slack. A table with no time column is the warehouse's
  // own derived table (matches, winners, links): it may be rebuilt between copy and check, so a
  // few rows (0.5%, at least 10) may differ, either way, and the note says so.
  const copies: [string, string, string | null][] = [
    ['adp_project_allocation', 'public.adp_project_allocation', 'updated_at'],
    ['adp_book_project', "public.adp_book_project where row_type = 'project' and project_code ~ '^[0-9]{9}$'", null],
    ['project_master', 'public.project_master', 'updated_at'],
    ['ecnec_project_approval', 'public.ecnec_project_approval', 'fetched_at'],
    ['ecnec_approval_detail', 'public.ecnec_approval_detail', 'parsed_at'],
    ['ecnec_project_link', 'public.ecnec_project_link', 'updated_at'],
    ['wb_award_notice', 'public.wb_award_notice', 'fetched_at'],
    ['wb_award_winner', "public.wb_award_bidder where role = 'awarded'", null],
    ['wb_contract_award', 'public.wb_contract_award', 'loaded_at'],
    ['tender_match', 'core.tender_match where usable', null],
    ['bppa_contract_award', 'public.bppa_contract_award', 'fetched_at'],
    ['bppa_noa', 'public.bppa_award_notice', 'parsed_at'],
    ['mdb_contract', 'public.mdb_contract', 'loaded_at'],
    ['mdb_award_notice', 'public.mdb_award_notice', 'fetched_at'],
    ['mdb_award_link', "public.mdb_award_link where bank <> 'ADB'", null],
    ['aims_project', 'public.aims_project', 'loaded_at'],
    ['relief_orders', 'public.relief_orders', 'scraped_at'],
    ['ddm_local_orders', 'public.ddm_local_orders', 'scraped_at'],
    ['agency_project_pipeline', "public.agency_project_pipeline where kind in ('project', 'component')", 'fetched_at'],
  ];
  for (const [table, from, col] of copies) {
    const dm = await one(`select count(*) from src.${table}`);
    if (col) {
      const hw = await highWater(table, false, false);
      // (a row not yet parsed has no parsed_at: it counts as collected after the copy)
      const after = col === 'parsed_at' ? `(${col} > '${hw}' or ${col} is null)` : `${col} > '${hw}'`;
      const [w, since] = ((await wh(`select count(*), count(*) filter (where ${after}) from ${from}`))[0] ?? []).map(Number);
      add(`R1 copy: rows of src.${table}`, dm, w, dm <= w + 10 && dm >= w - since - 10,
        `allowed: ${fmt(since)} rows collected after the copy (${col} > ${hw}), 10 deleted since`);
    } else {
      const w = await whNumber(`select count(*) from ${from}`);
      const slack = Math.max(10, Math.round(w * 0.005));
      add(`R1 copy: rows of src.${table}`, dm, w, Math.abs(dm - w) <= slack, `allowed: ${fmt(slack)} (a derived table with no time column, rebuilt by the warehouse)`);
    }
  }

  // RHD's GIS (location method 6, card K7): not records, only lines; the same count rule as above
  // (the export's own filter, rows fetched after the copy allowed)
  const rhdCopies: [string, string][] = [
    ['rhd_work_package', "public.rhd_work_package where layer_name = 'PMP_All' and package_key is not null"],
    ['rhd_road_line', "public.rhd_road_line where layer_name = 'Highway_info_from_field_2025' and road_no is not null"],
  ];
  for (const [table, from] of rhdCopies) {
    if ((await one(`select (to_regclass('src.${table}') is not null)::int`)) !== 1) {
      add(`RHD GIS copy: rows of src.${table}`, 0, 1, false, 'not copied (etl/lib/objects.tsv)');
      continue;
    }
    const dm = await one(`select count(*) from src.${table}`);
    const hw = await highWater(table, false, false);
    const [w, since] = ((await wh(`select count(*), count(*) filter (where fetched_at > '${hw}') from ${from}`))[0] ?? []).map(Number);
    add(`RHD GIS copy: rows of src.${table}`, dm, w, dm <= w + 10 && dm >= w - since - 10,
      `allowed: ${fmt(since)} rows fetched after the copy (fetched_at > ${hw}), 10 deleted since`);
  }

  // [kind, records expected from src after the documented exclusions]
  const expected: [string, string][] = [
    // codes with a readable name or a gov_projects project (12_sources.sql A), not about elections
    ['adp_project', `select count(*) from (select project_code c from src.adp_project_allocation union select project_code from src.adp_book_project) x
       where (exists (select 1 from src.gov_projects g where g.fd_code = x.c and g.data_source = 'adp' and not etl.election_work(concat_ws(' ', g.title, g.title_bn)))
          or exists (select 1 from src.adp_project_allocation a where a.project_code = x.c and coalesce(etl.blank(a.project_name_bn), etl.blank(a.project_name_en)) is not null)
          or exists (select 1 from src.project_master m where m.code = x.c and coalesce(etl.blank(m.name_bn), etl.blank(m.name_en)) is not null)
          or exists (select 1 from src.adp_book_project e where e.project_code = x.c and e.book_edition = 'english'))
         and not etl.election_work(concat_ws(' ', (select a.project_name_bn || ' ' || a.project_name_en from src.adp_project_allocation a where a.project_code = x.c),
                                             (select m.name_bn || ' ' || m.name_en from src.project_master m where m.code = x.c),
                                             (select string_agg(e.project_name_raw, ' ') from src.adp_book_project e where e.project_code = x.c and e.book_edition = 'english')))`],
    ['ecnec_approval', "select count(*) from src.ecnec_project_approval where not etl.election_work(concat_ws(' ', project_name, title))"],
    ['wb_award', "select count(*) from src.wb_award_notice where not etl.election_work(concat_ws(' ', bid_description, project_name))"],
    ['wb_contract', "select count(*) from src.wb_contract_award where not etl.election_work(concat_ws(' ', description, project_name))"],
    ['bppa_award', "select count(*) from src.bppa_contract_award where not etl.election_work(concat_ws(' ', package_name, contract_description, project_name))"],
    ['bppa_noa', String.raw`select count(*) from src.bppa_noa b where coalesce(etl.blank(b.reference_description),
       case when b.title !~* '^\s*(notification|notice)\s+of\s+award|^\s*noa\M' then etl.blank(b.title) end) is not null
       and not etl.election_work(concat_ws(' ', b.title, b.reference_description))
       and not etl.cancels_award(concat_ws(' . ', b.title, b.reference_description))`],
    ['aiib_contract', "select count(*) from src.mdb_contract where not etl.election_work(concat_ws(' ', contract_description, project_name))"],
    ['mdb_award', "select count(*) from src.mdb_award_notice where not etl.election_work(concat_ws(' ', description, project_name))"],
    ['aid_project', "select count(*) from src.aims_project where executing_agencies ~ 'Government' and not etl.about_election(concat_ws(' ', title, description))"],
    ['relief_order', 'select count(*) from src.relief_orders where etl.blank(title) is not null and not etl.about_election(title)'],
    ['relief_local', 'select count(*) from src.ddm_local_orders where etl.blank(title) is not null and not etl.about_election(title) and etl.relief_notice_kept(title, is_relief)'],
    ['agency_project', 'select count(*) from src.agency_project_pipeline where etl.blank(item_name) is not null and not etl.election_work(item_name)'],
  ];
  for (const [kind, q] of expected) {
    const dm = await one(`select count(*) from ${S}.record where kind = '${kind}'`);
    const want = await one(q);
    add(`R1 records: ${kind}`, dm, want, dm === want, 'warehouse rows less the rows docs/DATA.md leaves out (computed on the copy)');
  }

  // money against the warehouse
  const adp = (await sql.unsafe(`
    select (select coalesce(sum(value_taka), 0) from ${S}.record where kind = 'adp_project' and (detail ->> 'in_adp_2026_27')::bool)
         + (select coalesce(sum(allocation_total_taka), 0) from src.adp_project_allocation a
             where not exists (select 1 from ${S}.record r where r.record_id = 'A-' || a.project_code))::numeric as total,
           (select coalesce(sum(allocation_total_taka), 0) from src.adp_project_allocation a
             where not exists (select 1 from ${S}.record r where r.record_id = 'A-' || a.project_code))::numeric as left_out`)) as Row[];
  const wAdp = await whNumber('select coalesce(sum(allocation_total_taka), 0) from public.adp_project_allocation');
  add('R1 ADP 2026-27 allocations shown + left out (no readable name, or about elections), taka', Number(adp[0].total), wAdp,
    Math.abs(Number(adp[0].total) - wAdp) < 1, `left out: Tk ${fmt(Number(adp[0].left_out))}`);
  // [label, shown in DeshMap, the copy's rows with their record id, warehouse total]. Second
  // independent check of R1: the totals passed only through the 2% allowance while each gap was
  // exactly the records left out (about elections). Now: shown + left out = the copy, to the
  // taka (or cent), with the left-out amount named; the copy against the warehouse within 2%
  // (rows collected or re-read between copy and check).
  const sums: [string, string, string, string][] = [
    ['World Bank award notices in taka', `select coalesce(sum(value_taka), 0) from ${S}.record where kind = 'wb_award'`,
      "select 'WN-' || notice_id as id, signed_price as v from src.wb_award_notice where currency = 'BDT'",
      "select coalesce(sum(signed_price), 0) from public.wb_award_notice where currency = 'BDT'"],
    ['World Bank contracts, US$', `select coalesce(sum((detail ->> 'amount_usd')::numeric), 0) from ${S}.record where kind = 'wb_contract'`,
      "select 'WC-' || contr_id as id, amount_usd as v from src.wb_contract_award",
      'select coalesce(sum(amount_usd), 0) from public.wb_contract_award'],
    ['BPPA award reports, taka', `select coalesce(sum(value_taka), 0) from ${S}.record where kind = 'bppa_award'`,
      "select 'B-' || record_id as id, value_bdt as v from src.bppa_contract_award",
      'select coalesce(sum(value_bdt), 0) from public.bppa_contract_award'],
    ['AIIB contracts, US$', `select coalesce(sum((detail ->> 'amount_usd')::numeric), 0) from ${S}.record where kind = 'aiib_contract'`,
      "select 'MC-' || replace(substr(row_key, 6), ':', '-') as id, round(value_usd_million * 1000000, 2) as v from src.mdb_contract",
      'select coalesce(sum(round(value_usd_million * 1000000, 2)), 0) from public.mdb_contract'],
  ];
  for (const [label, dq, cq, wq] of sums) {
    const dm = await one(dq);
    const [copy, leftOut, nLeft] = ((await sql.unsafe(`
      select coalesce(sum(c.v), 0)::numeric as copy,
             coalesce(sum(c.v) filter (where not exists (select 1 from ${S}.record r where r.record_id = c.id)), 0)::numeric as left_out,
             count(*) filter (where c.v is not null and not exists (select 1 from ${S}.record r where r.record_id = c.id)) as n
        from (${cq}) c`)) as Row[]).map((r) => [Number(r.copy), Number(r.left_out), Number(r.n)])[0];
    add(`R1 total: ${label}, shown + left out = the copy`, dm + leftOut, copy, Math.abs(dm + leftOut - copy) < 1,
      `left out: ${fmt(leftOut)} in ${fmt(nLeft)} records (docs/DATA.md: about elections)`);
    const w = await whNumber(wq);
    add(`R1 total: ${label}, the copy against the warehouse`, copy, w, Math.abs(copy - w) <= Math.max(1, Math.abs(w) * 0.02),
      'allowed: 2% (live sources collect and re-read between copy and check)');
  }

  // every usable warehouse match whose tender DeshMap has is in that tender's work
  const split = await one(`
    select count(*) from src.tender_match m
      join ${S}.record r on r.record_id = case m.source when 'wb' then 'WN-' || m.source_key
                                                        when 'bppa:contract_award' then 'B-' || m.source_key
                                                        when 'bppa:noa' then 'BN-' || m.source_key end
     where exists (select 1 from ${S}.record e where e.tender_id = m.tender_id)
       and not exists (select 1 from ${S}.record e where e.tender_id = m.tender_id and e.work_id = r.work_id)`);
  add('R1 matched to an e-GP tender but not in its work', split, 0, split === 0);
  // one work, never two. Second independent check of R1: the first version of this check repeated
  // the join rule's own conditions, so it was 0 by construction while 189 World Bank contracts of
  // the same day, title and value were works of their own. These read the pairs another way - no
  // package number, no "only one candidate" - and list what they find: a pair left is two e-GP
  // contracts alike enough that the build cannot tell which one the award is (lots of one
  // package signed the same day), never one the build could have joined.
  const wcPairs = (await sql.unsafe(String.raw`
    select x.record_id, min(c.record_id) as c, count(distinct c.work_id) as n
      from ${S}.record x join ${S}.work w on w.anchor_record_id = x.record_id
      join ${S}.record c on c.kind = 'contract' and c.signed_at = x.signed_at
       and c.value_taka between 70 * (x.detail ->> 'amount_usd')::numeric and 130 * (x.detail ->> 'amount_usd')::numeric
     where x.kind = 'wb_contract' and public.similarity(lower(x.title_en), lower(c.title_en)) >= 0.8
     group by x.record_id`)) as Row[];
  const wcOne = wcPairs.filter((r) => Number(r.n) === 1);
  add('R1 World Bank contracts of their own with an e-GP contract of the same day, title and value (70-130 Tk/US$)',
    wcPairs.length, `at most ${R1_DUP_ALLOWED.wc} (lots)`, wcOne.length === 0 && wcPairs.length <= R1_DUP_ALLOWED.wc,
    `${wcOne.length} with one such contract (must be 0); e.g. ${wcPairs.slice(0, 4).map((r) => `${r.record_id}~${r.c}`).join(', ')}`);
  // Independent check of the stage-1 fixes (11 Dec 2026): 22 World Bank contracts with exactly one
  // e-GP contract of the same day and package stayed works of their own (the year written two
  // ways, "2024-25" / "2024-2025"; a letter after the number, "G-06a"; a lot of the same title the
  // day before). Read here with the package as printed, its years written one way (no build key),
  // and the taka a dollar of the year (78-130).
  const wcPkg = (await sql.unsafe(String.raw`
    with x as (
      select r.record_id, r.signed_at, (r.detail ->> 'amount_usd')::numeric as usd,
             lower(regexp_replace(regexp_replace(split_part(coalesce(r.package_no, ''), ':', 1), '(20)?([0-9]{2})\s*[-/]\s*(20)?([0-9]{2})', '\2\4', 'g'), '[^A-Za-z0-9]+', '', 'g')) as k
        from ${S}.record r join ${S}.work w on w.anchor_record_id = r.record_id
       where r.kind = 'wb_contract' and (r.detail ->> 'amount_usd')::numeric > 0
    ), c as (
      select c.record_id, c.work_id, c.signed_at, c.value_taka,
             lower(regexp_replace(regexp_replace(coalesce(c.package_no, ''), '(20)?([0-9]{2})\s*[-/]\s*(20)?([0-9]{2})', '\2\4', 'g'), '[^A-Za-z0-9]+', '', 'g')) as k
        from ${S}.record c where c.kind = 'contract' and c.signed_at is not null
    )
    select x.record_id, min(c.record_id) as c from x join c on c.signed_at = x.signed_at
       and c.value_taka between 78 * x.usd and 130 * x.usd and length(x.k) >= 5 and length(c.k) >= 5
       and (c.k = x.k or c.k like x.k || '_' or x.k like c.k || '_')
     group by x.record_id having count(distinct c.work_id) = 1 order by 1`)) as Row[];
  // (allowed: the Bank's lot "…/D/03-2" or "…/D/04-2" beside e-GP's "…/D/03" or "…/D/04" for taka a
  // dollar outside the year's rate - 110 and 89.9 in 2019 - a lot of a contract, not provably the
  // contract: 2 on 11 Dec 2026)
  add('R1 World Bank contracts of their own with one e-GP contract of the same day and package', wcPkg.length, `≤ ${R1_DUP_ALLOWED.wcPkg}`,
    wcPkg.length <= R1_DUP_ALLOWED.wcPkg, wcPkg.slice(0, 6).map((r) => `${r.record_id}~${r.c}`).join(', ') || undefined);
  const takaPairs = (await sql.unsafe(String.raw`
    select x.record_id, min(c.record_id) as c, count(distinct c.work_id) as n
      from ${S}.record x join ${S}.work w on w.anchor_record_id = x.record_id
      join ${S}.record c on c.kind = 'contract' and round(c.value_taka) = round(x.value_taka)
     where x.kind in ('wb_award', 'bppa_award', 'bppa_noa', 'mdb_award') and x.value_taka >= 100000
       and public.similarity(lower(x.title_en), lower(c.title_en)) >= 0.8
     group by x.record_id`)) as Row[];
  add('R1 awards in taka of their own with an e-GP contract of the same value and title',
    takaPairs.length, `at most ${R1_DUP_ALLOWED.taka}`, takaPairs.length <= R1_DUP_ALLOWED.taka,
    `any date; e.g. ${takaPairs.slice(0, 6).map((r) => `${r.record_id}~${r.c}`).join(', ')}`);
  // Third independent check of R1: one award published by two of the R1 sources (or twice by one)
  // was two or three works, and awards equal to an e-GP contract to the paisa with the same winner
  // stayed works of their own. Read here without the build's package keys, rate band or winner
  // keys: the package as printed (letters and digits, lower case), titles by trigrams. A pair
  // counts when each side has that one candidate in another work; a pair left is one the build
  // could have joined.
  const r1Dup = (await sql.unsafe(String.raw`
    with x as (
      select r.record_id, r.kind, r.work_id, r.value_taka as v, (r.detail ->> 'amount_usd')::numeric as usd, r.signed_at,
             lower(coalesce(r.title_en, '')) as t, lower(regexp_replace(coalesce(r.package_no, ''), '[^A-Za-z0-9]+', '', 'g')) as k,
             lower(regexp_replace(coalesce(r.detail ->> 'supplier', r.detail -> 'winners' -> 0 ->> 'name', ''), '[^A-Za-z]+', '', 'g')) as f,
             r.project_code as pc, lower(regexp_replace(coalesce(r.detail ->> 'delivery_location', ''), '[^A-Za-z]+', '', 'g')) as loc,
             lower(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(r.detail ->> 'invitation_ref', ''), '\s*[,&;]?\s*\(?\s*(issue\s+)?(date|dated|dt)\M.*$', '', 'i'), '^\s*((contract|memo|ref(erence)?)\s*)?(no|nong)\M\.?\s*[:.]?\s*', '', 'i'), '(^|[^0-9])0+([0-9])', '\1\2', 'g'), '[^A-Za-z0-9]+', '', 'g')) as ir,
             lower(regexp_replace(coalesce(r.package_no, ''), '[^A-Za-z0-9]+', '', 'g')) as pk
        from ${S}.record r join ${S}.work w using (work_id)
       where r.kind in ('wb_award', 'wb_contract', 'bppa_award', 'aiib_contract')
         and w.anchor_record_id ~ '^(WN|WC|B|BN|MC|MN)-'
    ), y as (
      select r.record_id, r.kind, r.work_id, r.value_taka as v, (r.detail ->> 'amount_usd')::numeric as usd, r.signed_at,
             lower(coalesce(r.title_en, '')) as t, lower(regexp_replace(coalesce(r.package_no, ''), '[^A-Za-z0-9]+', '', 'g')) as k,
             lower(regexp_replace(coalesce(r.detail ->> 'supplier', r.detail -> 'winners' -> 0 ->> 'name', ''), '[^A-Za-z]+', '', 'g')) as f,
             r.project_code as pc, lower(regexp_replace(coalesce(r.detail ->> 'delivery_location', ''), '[^A-Za-z]+', '', 'g')) as loc,
             lower(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(r.detail ->> 'invitation_ref', ''), '\s*[,&;]?\s*\(?\s*(issue\s+)?(date|dated|dt)\M.*$', '', 'i'), '^\s*((contract|memo|ref(erence)?)\s*)?(no|nong)\M\.?\s*[:.]?\s*', '', 'i'), '(^|[^0-9])0+([0-9])', '\1\2', 'g'), '[^A-Za-z0-9]+', '', 'g')) as ir,
             lower(regexp_replace(coalesce(r.package_no, ''), '[^A-Za-z0-9]+', '', 'g')) as pk
        from ${S}.record r where r.kind in ('wb_award', 'wb_contract', 'bppa_award')
    ), p as (
      select 'BPPA report ~ World Bank contract' as rule, a.record_id as a, b.record_id as b, b.work_id as bw
        from x a join y b on b.kind = 'wb_contract' and b.signed_at = a.signed_at and b.k = a.k and length(a.k) >= 3
       where a.kind = 'bppa_award' and b.usd > 0 and a.v between 70 * b.usd and 130 * b.usd and a.work_id <> b.work_id
      union all
      select 'BPPA report ~ World Bank notice', a.record_id, b.record_id, b.work_id
        from x a join y b on b.kind = 'wb_award' and round(b.v) = round(a.v)
       where a.kind = 'bppa_award' and a.v >= 100000 and public.similarity(a.t, b.t) >= 0.6 and a.work_id <> b.work_id
      union all
      select 'AIIB contract ~ World Bank notice or contract', a.record_id, b.record_id, b.work_id
        from x a join y b on b.kind in ('wb_award', 'wb_contract') and b.k = a.k and length(a.k) >= 4
       where a.kind = 'aiib_contract' and public.similarity(a.t, b.t) >= 0.6 and a.work_id <> b.work_id
      union all
      select 'World Bank notice published twice', a.record_id, b.record_id, b.work_id
        from x a join y b on b.kind = 'wb_award' and b.k = a.k and length(a.k) >= 3 and b.record_id <> a.record_id
       where a.kind = 'wb_award' and (round(a.v) = round(b.v) or round(a.usd, 2) = round(b.usd, 2))
         and public.similarity(a.t, b.t) >= 0.8 and a.work_id <> b.work_id
      union all
      select 'BPPA report published twice', a.record_id, b.record_id, b.work_id
        -- (a short package, "S-1", by the invitation reference: second check of the stage-1 fixes)
        from x a join y b on b.kind = 'bppa_award' and b.record_id <> a.record_id
         and ((b.k = a.k and length(a.k) >= 3) or (a.pk <> '' and b.pk = a.pk and length(a.ir) >= 6 and b.ir = a.ir)
              or (length(a.ir) >= 6 and b.ir = a.ir and a.v <> round(a.v) and round(a.v, 2) = round(b.v, 2)))
       where a.kind = 'bppa_award' and round(a.v) = round(b.v) and a.v >= 100000
         and public.similarity(a.t, b.t) >= 0.8 and a.work_id <> b.work_id
         -- (two firms each awarded one lot of the same value - "Oral Pill" from two makers - are two;
         -- lots of one tender carry references of their own, "…-39" and "…-40"; a delivery place
         -- printed on one copy only is no other place, and copies of one reference, day and title
         -- are one report whatever place they print)
         and (a.f = '' or b.f = '' or public.similarity(a.f, b.f) >= 0.5)
         and not (a.ir <> '' and b.ir <> '' and a.ir <> b.ir)
         and (a.loc = b.loc or a.loc = '' or b.loc = '' or (a.ir <> '' and a.ir = b.ir and a.signed_at = b.signed_at))
         -- (two individual consultants, not shown, hired the same day for the same fee are two:
         -- the source's own supplier names are compared)
         and coalesce((select public.similarity(lower(sa.supplier_name), lower(sb.supplier_name))
                         from src.bppa_contract_award sa, src.bppa_contract_award sb
                        where 'B-' || sa.record_id = a.record_id and 'B-' || sb.record_id = b.record_id), 1) >= 0.5
      -- (independent check of the stage-1 fixes, 11 Dec 2026: the kinds the rules above missed)
      union all
      select 'World Bank notice ~ World Bank contract', a.record_id, b.record_id, b.work_id
        from x a join y b on b.kind = 'wb_contract' and b.pc = a.pc and length(a.k) >= 3 and length(b.k) >= 3
         and (b.k = a.k or b.k like '%' || a.k or a.k like '%' || b.k)
       where a.kind = 'wb_award' and a.work_id <> b.work_id and b.usd > 0
         and (round(a.usd, 2) = round(b.usd, 2) or a.v between 70 * b.usd and 130 * b.usd)
         and (public.similarity(a.t, b.t) >= 0.6 or (a.f <> '' and public.similarity(a.f, b.f) >= 0.5))
      union all
      select 'BPPA report in US$ ~ World Bank notice or contract', a.record_id, b.record_id, b.work_id
        from x a join y b on b.kind in ('wb_award', 'wb_contract') and round(b.usd, 2) = round(a.usd, 2)
       where a.kind = 'bppa_award' and a.usd >= 1000 and a.work_id <> b.work_id
         and (b.signed_at = a.signed_at or public.similarity(a.t, b.t) >= 0.6)
      union all
      select 'World Bank contract published twice', a.record_id, b.record_id, b.work_id
        from x a join y b on b.kind = 'wb_contract' and b.k = a.k and length(a.k) >= 3 and b.record_id <> a.record_id
       where a.kind = 'wb_contract' and b.signed_at = a.signed_at and a.usd > 0 and round(a.usd, 2) = round(b.usd, 2)
         and a.work_id <> b.work_id
         -- (two consultants hired the same day for the same amount are two: "… for Environmental …"
         -- and "… for Social Development …")
         and (a.t = b.t or (a.f <> '' and a.f = b.f))
      union all
      select 'AIIB contract ~ World Bank, same dollars to the cent', a.record_id, b.record_id, b.work_id
        from x a join y b on b.kind in ('wb_award', 'wb_contract') and round(b.usd, 2) = round(a.usd, 2)
       where a.kind = 'aiib_contract' and a.usd >= 1000 and a.work_id <> b.work_id
         and ((length(a.k) >= 3 and length(b.k) >= 3 and (b.k like '%' || a.k or a.k like '%' || b.k)) or public.similarity(a.t, b.t) >= 0.6)
    )
    , one_b as (select rule, a from p group by rule, a having count(distinct bw) = 1)
    , one_a as (select p.rule, p.b from p join ${S}.record ra on ra.record_id = p.a group by p.rule, p.b having count(distinct ra.work_id) = 1)
    select p.rule, p.a, min(p.b) as b from p join one_b using (rule, a) join one_a using (rule, b)
     -- (a pair read both ways is one pair)
     where p.rule not like '%twice' or p.a < p.b
     group by p.rule, p.a order by 1, 2`)) as Row[];
  const byRule = new Map<string, string[]>();
  for (const r of r1Dup) byRule.set(String(r.rule), [...(byRule.get(String(r.rule)) ?? []), `${r.a}~${r.b}`]);
  add('R1 awards of their own that another R1 record publishes as the same award (one candidate)', r1Dup.length,
    `at most ${R1_DUP_ALLOWED.cross}`, r1Dup.length <= R1_DUP_ALLOWED.cross,
    [...byRule].map(([k, v]) => `${k}: ${v.length} (${v.slice(0, 2).join(', ')})`).join('; ') || undefined);
  const paisa = (await sql.unsafe(String.raw`
    with c as (
      select record_id, work_id, round(value_taka, 2) as v2, trunc(value_taka, 2) as vt,
             lower(regexp_replace(regexp_replace(coalesce(detail ->> 'contractor', detail ->> 'supplier', ''), '^\s*(m\s*/\s*s|messrs)\.?', '', 'i'), '[^A-Za-z0-9]+', '', 'g')) as f
        from ${S}.record where kind = 'contract' and value_taka >= 10000 and value_taka <> round(value_taka)
    ), uniq as (select v2 from c group by v2 having count(*) = 1)
    select x.record_id, c.record_id as c
      from ${S}.record x join ${S}.work w on w.anchor_record_id = x.record_id
      join c on c.v2 = round(x.value_taka, 2) join uniq using (v2)
      cross join lateral (select lower(regexp_replace(regexp_replace(coalesce(x.detail ->> 'supplier', x.detail ->> 'winner', x.detail ->> 'contractor',
                                   x.detail -> 'winners' -> 0 ->> 'name', ''), '^\s*(m\s*/\s*s|messrs)\.?', '', 'i'), '[^A-Za-z0-9]+', '', 'g')) as f) xf
     where x.kind in ('wb_award', 'bppa_award', 'bppa_noa', 'mdb_award') and x.value_taka <> round(x.value_taka)
       and length(xf.f) >= 5 and (c.f = xf.f or c.f like xf.f || '%' or xf.f like c.f || '%') and c.work_id <> x.work_id
       -- (another package as printed and an unlike title: another contract of the same winner)
       and not exists (select 1 from ${S}.record e where e.record_id = c.record_id
                         and length(regexp_replace(coalesce(e.package_no, ''), '[^A-Za-z0-9]+', '', 'g')) >= 3
                         and length(regexp_replace(coalesce(x.package_no, ''), '[^A-Za-z0-9]+', '', 'g')) >= 3
                         and lower(regexp_replace(e.package_no, '[^A-Za-z0-9]+', '', 'g')) not like '%' || lower(regexp_replace(x.package_no, '[^A-Za-z0-9]+', '', 'g'))
                         and lower(regexp_replace(x.package_no, '[^A-Za-z0-9]+', '', 'g')) not like '%' || lower(regexp_replace(e.package_no, '[^A-Za-z0-9]+', '', 'g'))
                         and public.similarity(lower(coalesce(e.title_en, '')), lower(coalesce(x.title_en, ''))) < 0.2)
       -- (nor when the contract's work already holds an award of the same kind of the same value to
       -- the paisa, cut or rounded: one contract has one such notice - second check of the stage-1
       -- fixes, the Khulna notice beside the Sirajganj / Natore one)
       and not exists (select 1 from ${S}.record o where o.work_id = c.work_id and o.kind = x.kind and o.record_id <> x.record_id
                         and round(o.value_taka, 2) in (c.v2, c.vt))`)) as Row[];
  add('R1 awards of their own equal to one e-GP contract to the paisa, with the same winner', paisa.length, 0, paisa.length === 0,
    paisa.slice(0, 6).map((r) => `${r.record_id}~${r.c}`).join(', ') || undefined);
  const projDup = await one(String.raw`select count(*) from (
     select x.record_id from ${S}.record x join ${S}.work w on w.anchor_record_id = x.record_id
       join ${S}.record g on (g.kind in ('project', 'adp_project') or (g.kind = 'ecnec_approval' and x.kind <> 'ecnec_approval')) and g.work_id <> x.work_id
        and public.dm_norm(regexp_replace(coalesce(g.title_bn, g.title_en), '\s*[\(\[]\s*[^()\[\]]*(সংশোধিত|revised)\s*[\)\]]\s*$', '', 'i'))
          = public.dm_norm(regexp_replace(coalesce(x.title_bn, x.title_en), '\s*[\(\[]\s*[^()\[\]]*(সংশোধিত|revised)\s*[\)\]]\s*$', '', 'i'))
      where x.kind in ('ecnec_approval', 'aid_project', 'agency_project') and length(public.dm_norm(coalesce(x.title_bn, x.title_en))) >= 15
      group by x.record_id having count(distinct g.work_id) = 1) d`);
  add('R1 approvals and list projects of their own titled exactly as one existing project or approval', projDup, 0, projDup === 0);
  const linked = (await sql.unsafe(`
    select r.kind, count(*) as n,
           count(*) filter (where exists (select 1 from ${S}.record o where o.work_id = r.work_id and o.kind in ('plan', 'tender', 'contract'))) as egp,
           count(*) filter (where exists (select 1 from ${S}.record o where o.work_id = r.work_id and o.kind = 'project')) as project,
           count(*) filter (where w.anchor_record_id = r.record_id) as own
      from ${S}.record r join ${S}.work w using (work_id)
     where etl.kind_family(r.kind) in ('award', 'order') or r.kind in ('adp_project', 'aid_project', 'agency_project')
     group by 1 order by 1`)) as Row[];
  add('R1 records: with an e-GP work / with a project / anchor of their own work',
    linked.map((r) => `${r.kind} ${fmt(Number(r.n))}: ${fmt(Number(r.egp))}/${fmt(Number(r.project))}/${fmt(Number(r.own))}`).join('; '), '-', true);

  // honesty
  const drawn = await one(`select count(*) from ${S}.work_place wp join ${S}.record r on r.record_id = wp.record_id
     where (etl.kind_family(r.kind) in ('award', 'order') or r.kind in ('adp_project', 'aid_project', 'agency_project'))
       and (wp.precision <= 2 or wp.geom is not null)`);
  add('R1 place rows drawn as a pin or line (none of these sources gives one)', drawn, 0, drawn === 0);
  // (every kind, the projects of gov_projects too: independent check of R1, the filter had been
  // applied to three kinds only)
  const election = await one(`select count(*) from ${S}.record
     where (kind in ('aid_project', 'relief_order', 'relief_local') and etl.about_election(concat_ws(' ', title_en, title_bn, description)))
        or ((kind in ('project', 'adp_project', 'ecnec_approval', 'agency_project') or etl.kind_family(kind) = 'award')
            and etl.election_work(concat_ws(' ', title_en, title_bn, project_name)))`);
  // (titles and project names: a project's description names its agency, and the Election
  // Commission's identity-card project, IDEA, is not about elections)
  add('R1 records about elections, MPs or constituencies (every R1 kind and gov_projects)', election, 0, election === 0);
  // the same words read without the rules (a second reading, not the build's filter). The
  // Election Commission's own name is not among them: its identity-card and IT purchases are shown,
  // as in e-GP, until the owner rules (docs/DATA.md §2; second independent check of R1)
  const electionWords = await one(String.raw`select count(*) from ${S}.record
     where (record_id ~ '^(G|A|E|WN|WC|B|BN|MC|MN|ER|R|DL|AP)-')
       and concat_ws(' ', title_en, title_bn, project_name) ~* '(electoral|\mvoters?\M|\mvoting\M|\mballots?\M|\mEVMs?\M|member of parl|ভোটদান|ভোটার|ব্যালট|ইভিএম|সংসদ সদস্য)'`);
  add('R1 records naming voting, voters, ballots or Members of Parliament', electionWords, 0, electionWords === 0);
  const person = await one(`select count(*) from ${S}.record r,
       lateral (select r.detail ->> 'supplier' as v union all select r.detail ->> 'winner' union all select r.detail ->> 'contractor'
                union all select w ->> 'name' from jsonb_array_elements(case when jsonb_typeof(r.detail -> 'winners') = 'array' then r.detail -> 'winners' else '[]' end) w) n
     where etl.kind_family(r.kind) = 'award' and n.v is not null and etl.firm_name_shown(n.v) is null`);
  add('R1 suppliers or winners shown whose name does not read as a firm', person, 0, person === 0);
  // titles and texts too (independent check of R1: "Mr. Abc Example" was a World Bank contract's
  // title, and BPPA notices' titles were whole letters with an official's mobile and email)
  const personTitle = await one(`select count(*) from ${S}.record
     where etl.kind_family(kind) = 'award' and (etl.names_person(title_en, procurement_method) or etl.names_person(description, procurement_method))`);
  add('R1 award titles that name a person', personTitle, 0, personTitle === 0);
  // Third independent check of R1: the check above reads titles with the build's own rule, so it
  // passed while "PMU-S-286: <FULL NAME>" titles were shown. This reading is the source's: the
  // words of every name the sources print as a supplier or winner that is a person (not shown,
  // etl.firm_name_shown), and a part of an individual's or single-source award title - between a
  // code's colon, brackets, commas, dashes - of capitalised words whose every word of three
  // letters or more is such a word. (Two NGOs whose names are also people's words are allowed.)
  const personTok = String.raw`
    with persons as (
      select supplier_names as n from src.wb_contract_award where etl.firm_name_shown(supplier_names, method) is null
      union all select supplier_name from src.bppa_contract_award where etl.firm_name_shown(supplier_name, procurement_method) is null
      union all select coalesce(successful_tenderer, consultant_name) from src.bppa_noa where etl.firm_name_shown(coalesce(successful_tenderer, consultant_name)) is null
      union all select name from src.wb_award_winner where etl.firm_name_shown(name) is null
    ), tok as (
      select distinct lower(w) as w from persons, regexp_split_to_table(coalesce(n, ''), '[^A-Za-z]+') w where length(w) >= 3
    )`;
  const nameShape = String.raw`'^(Sr\.?\s+)?([A-Z]\.?\s*)*[A-Z][A-Za-z]+(\s+([A-Z]\.?|[A-Z][A-Za-z]+)){1,5}\.?$'`;
  // (the sources' supplier fields also hold posts - "Procurement Specialist" - so words of posts,
  // work and offices are not read as a name's)
  // BPPA's invitation reference as a key, as etl.ref_key reads it (date, "No.", leading zeros out)
  const refKey = (t: string) => String.raw`nullif(lower(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(${t}.detail ->> 'invitation_ref', ''), '\s*[,&;]?\s*\(?\s*(issue\s+)?(date|dated|dt)\M.*$', '', 'i'), '^\s*((contract|memo|ref(erence)?)\s*)?(no|nong)\M\.?\s*[:.]?\s*', '', 'i'), '(^|[^0-9])0+([0-9])', '\1\2', 'g'), '[^A-Za-z0-9]+', '', 'g')), '')`;
  const notName = String.raw`'\m(specialists?|consultants?|consultancy|experts?|engineers?|officers?|managers?|advis[eo]rs?|assistants?|coordinators?|accountants?|auditors?|leaders?|directors?|analysts?|economists?|architects?|planners?|associates?|lawyers?|technicians?|developers?|organi[sz]ers?|mobili[sz]ers?|operators?|translators?|trainers?|facilitators?|estimators?|programmers?|secretary|members?|team|firms?|services?|works|goods|supply|study|survey|design|project|program|programme|training|systems?|office|ltd|limited|international|national|bangladesh|management|monitoring|evaluation|procurement|development|support|unit|cell|individual|selection|hiring|agency|ngo|university|institute|bank|vehicles?|rental|equipment|software|hardware|internet|website|data|research|assessment|audit|plan|policy|framework|campaign|awareness|media|communication|event|printing|logistics|security|insurance|legal|health|education|agriculture|water|sanitation|environment\w*|social|gender|safeguards?|resettlement|activities|personnel|body|phase|component|package|lot|contract|agreement|extension|employment|position|post|staff|senior|junior|chief|deputy|principal|lead|short|term|local|division|district|upazila|zone|region|section|department|directorate|ministry|board|authority|corporation|wasa|railway|forest|revenue|executive|superintending|pbs|vaccines?|polio|oral|nid|information|techno\w*)\M'`;
  const allPersonWords = (col: string) => String.raw`${col} !~* ${notName}
            and not exists (select 1 from regexp_split_to_table(lower(${col}), '[^a-z]+') q(x)
                where length(q.x) >= 3 and q.x not in (select w from tok))
            and (select count(*) from regexp_split_to_table(lower(${col}), '[^a-z]+') q(x) where length(q.x) >= 3) >= 1`;
  // The sample name is made of three words the sources print in persons' names (never a real person
  // written into this public repo), shaped like a consultant's award title.
  const selfName = await one(personTok + String.raw`,
    sample as (select 'PMU-S-286: ' || string_agg(initcap(w), ' ' order by w) as t
                 from (select w from tok where w ~ '^[a-z]{4,}$' and w !~* ${notName} order by w limit 3) x)
    select count(*) from (select t from sample union all values ('Procurement Specialist')) v(t),
      regexp_split_to_table(v.t, '\s*([:;()\[\],]|--|\s[-–]\s)\s*') s(seg)
     where s.seg ~ ${nameShape} and ${allPersonWords('s.seg')}`);
  if (selfName !== 1) add('self-test: person-name reading of titles', selfName, 1, false, 'the check cannot work: fix its reading');
  const namedTitles = (await sql.unsafe(personTok + String.raw`
    select r.record_id from ${S}.record r,
           regexp_split_to_table(concat_ws(' | ', r.title_en, r.package_no, r.description), '\s*([:;()\[\],|]|--|\s[-–]\s)\s*') s(seg)
     where r.record_id ~ '^(WN|WC|B|BN|MC|MN)-' and coalesce(r.title_en, r.package_no, r.description) is not null
       -- (an individual's method, or any method with a post and something in closing brackets:
       -- "RESIDENT COURT EXPERT (<NAME>)" was a Least Cost Selection)
       and (coalesce(r.procurement_method, '') ~* '(individual|\mindv\M|\mics\M|single source|direct|consultant)'
            or r.title_en ~* '\m(experts?|consultants?|specialists?|advis[eo]rs?|officers?|engineers?|managers?|coordinators?|leaders?)\M[^()]*\([^()]+\)\s*$')
       and s.seg ~ ${nameShape} and lower(s.seg) not in ('world vision', 'proshika muk')
       and ${allPersonWords('s.seg')}
     group by 1 order by 1`)) as Row[];
  add('R1 award titles, package numbers or descriptions with a part that is a person\'s name as the sources print persons', namedTitles.length, 0, namedTitles.length === 0,
    namedTitles.slice(0, 8).map((r) => String(r.record_id)).join(', ') || undefined);
  const namedOffices = (await sql.unsafe(personTok + String.raw`
    select r.record_id from ${S}.record r
     where r.record_id ~ '^(B|BN)-' and r.office_name is not null and r.office_name ~ ${nameShape}
       and (select count(*) from regexp_split_to_table(lower(r.office_name), '[^a-z]+') q(x) where length(q.x) >= 3) >= 2
       and ${allPersonWords('r.office_name')}
     order by 1`)) as Row[];
  add('R1 buying offices that are a person\'s name as the sources print persons', namedOffices.length, 0, namedOffices.length === 0,
    namedOffices.slice(0, 8).map((r) => String(r.record_id)).join(', ') || undefined);
  // titles that are not titles, and winners with nothing in them (third independent check of R1)
  const placeholder = await one(String.raw`select count(*) from ${S}.record
     where record_id ~ '^(WN|WC|B|BN|MC|MN)-'
       and (title_en ~* '^\W*(n\s*/?\s*a|not applicable|noa|contract signed|contract sign(ing)? completed|evaluation completed)\W*$'
            or title_en ~* '(singed|signed) contract is attached|has been selected as'
            -- (check of the stage-1 fixes: "Contract signed on <date>", "<firm> is recommended for
            -- contract sign", "Invitation / Notification / Letter for Contract Signing", a bare code)
            or title_en ~* '^\W*contract\s+signed\s+on\s+[0-9]|\mis\s+recommended\s+for\s+contract\s+sign\w*\W*$'
            or title_en ~* '^\W*(invitation|notification|letter)\s+(for|of)\s+contract\s+signing(\s+of\s+proposal\s+id\W*[0-9]+)?\W*$'
            or (record_id like 'BN-%' and btrim(title_en) ~ '^[A-Za-z0-9]+([/_.:-]+[A-Za-z0-9]+)+$' and title_en ~ '[0-9]'))`);
  add('R1 titles that are placeholders ("Contract signed", "N/A")', placeholder, 0, placeholder === 0);
  // Independent check of the stage-1 fixes (11 Dec 2026), each read with its own patterns:
  // individual consultants' titles of the shapes the rules missed - "<post>: <First Last>", "<Name>
  // is recommended by evaluation committee", "awarded to <Initials> <Name>" - and a BPPA report
  // whose title or description is the supplier it prints, a person (not shown as a firm).
  const shapes = (await sql.unsafe(String.raw`
    select r.record_id from ${S}.record r
     where r.record_id ~ '^(WN|WC|B|BN|MC|MN)-'
       and ((coalesce(r.procurement_method, '') ~* '(individual|\mindv\M|\mics\M|single source|direct)'
             and (exists (select 1 from unnest(array[r.title_en, r.package_no, r.description]) f(v)
                           where substring(f.v from ':\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*$') !~* ${notName}
                             and substring(f.v from ':\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*$')
                                   !~* '\m(institutional|strengthening|online|connectivity|country|status|analysis|practices|feasibility|review|report|preparation|capacity|building|baseline|impact|study|studies)\M')
                  or concat_ws(' | ', r.title_en, r.description) ~ '^[A-Z][A-Za-z.]*(\s+[A-Z][A-Za-z.]*){1,3}\s+is\s+recommended\s+by'))
            or concat_ws(' | ', r.title_en, r.description) ~* '\mawarded\s+to\s+([a-z]\.\s*){2,}[a-z]+'
            -- (second check of the stage-1 fixes: "Contract of <Name> for a period", "<Name> has signed
            -- Draft Negotiated Contract", "NAT'L:<NAME>-<subject>" as package number, "of the one part
            -- and Md. <Name>", an officer by rank as office)
            or concat_ws(' | ', r.title_en, r.description) ~ '^(The\s+)?Contract\s+of\s+[A-Z][a-z]+(\s+[A-Z][a-z]+){1,3}\s+for\s+(a|the)\s+(period|post|position)'
            or concat_ws(' | ', r.title_en, r.description) ~ '^[A-Z][a-z]+(\s+[A-Z][a-z]+){1,3}\s+has\s+signed\M'
            or r.package_no ~* '^\s*(int|nat)''?l\s*:\s*[a-z]+\s+[a-z]+(\s+[a-z]+)?\s*-'
            or r.description ~* '\mof\s+the\s+(one|first)\s+part\M.*\mand\s+(md|mr|mrs)\.?\s'
            or r.office_name ~* '^\s*(brig|gen|col|maj|lt|capt)\M.*\m(md|rtd|retd|ndc|psc)\M')
    union
    -- (the supplier a name of capitalised words none of which is a post's, a firm's or a work's)
    select 'B-' || b.record_id from src.bppa_contract_award b join ${S}.record r on r.record_id = 'B-' || b.record_id
     where r.detail ->> 'supplier' is null and length(btrim(b.supplier_name)) >= 8
       and btrim(b.supplier_name) ~ '^([A-Z]\.?\s*)*[A-Z][A-Za-z]+(\s+[A-Z][A-Za-z.]+){1,4}$' and b.supplier_name !~* ${notName}
       and (lower(btrim(r.title_en)) = lower(btrim(b.supplier_name)) or lower(btrim(r.description)) = lower(btrim(b.supplier_name)))
     order by 1`)) as Row[];
  add('R1 titles naming an individual consultant in the shapes of the check of the stage-1 fixes, or the person BPPA prints as supplier',
    shapes.length, 0, shapes.length === 0, shapes.slice(0, 8).map((r) => String(r.record_id)).join(', ') || undefined);
  const idOnly = await one(`select count(*) from ${S}.record r, jsonb_array_elements(case when jsonb_typeof(r.detail -> 'winners') = 'array' then r.detail -> 'winners' else '[]' end) w
     where w ? 'egp_tenderer_id' and not w ? 'name'`);
  add('R1 winners shown by their e-GP tenderer id with the name withheld (an individual)', idOnly, 0, idOnly === 0);
  const officials = (await sql.unsafe(String.raw`
    select record_id from ${S}.record
     where record_id ~ '^(B|BN)-' and (office_name ~* '\mID\s*No\M' or office_name ~ '^\s*(Md|MD|Mr|Dr|Engr|Prof)\.?\s'
           or office_name ~* ':\s*(md|mr|mrs|dr)\.'
           or (office_name ~ '^([A-Z]\.?\s*){0,3}[A-Z][a-z]+(\s+[A-Z][a-z]+){1,3}\s*,\s*(Executive|Superintending|Chief|Project|Deputy|Assistant|Additional)\s'
               and split_part(office_name, ',', 1) !~* ${notName}))
     order by 1`)) as Row[];
  add('R1 buying offices that begin with an official\'s name before the post', officials.length, 0, officials.length === 0,
    officials.slice(0, 8).map((r) => String(r.record_id)).join(', ') || undefined);
  const reps = (await sql.unsafe(String.raw`
    select r.record_id from ${S}.record r,
      lateral (select r.detail ->> 'supplier' as v union all select r.detail ->> 'winner' union all select r.detail ->> 'contractor') n
     where r.record_id ~ '^(WN|WC|B|BN|MC|MN)-'
       and n.v ~* '^\s*(mr|mrs|dr|engr)?\.?\s*[a-z][a-z.]*(\s+[a-z][a-z.]*){1,3}\s*,\s*[^,]*\m(director|consultant|manager|chairman|proprietor|representative)\M'
       and n.v !~* '^\s*m\s*/\s*s'
       and split_part(n.v, ',', 1) !~* ${notName} and split_part(n.v, ',', 1) !~* '\m(ltd|limited|inc|co|corp|engineering|associates|company|jv|sub)\M'
     order by 1`)) as Row[];
  add('R1 winners shown as a person and his post before the firm', reps.length, 0, reps.length === 0,
    reps.slice(0, 8).map((r) => String(r.record_id)).join(', ') || undefined);
  const lots = (await sql.unsafe(String.raw`
    select min(a.record_id) || '~' || min(b.record_id) as pair from ${S}.record a join ${S}.record b
      on b.work_id = a.work_id and b.kind = 'bppa_award' and b.record_id > a.record_id and round(b.value_taka) = round(a.value_taka)
      -- (an R1 work: two lots of one e-GP tender are one work by e-GP's own tender)
      join ${S}.work w on w.work_id = a.work_id and w.anchor_record_id ~ '^(WN|WC|B|BN|MC|MN)-'
     where a.kind = 'bppa_award' and a.value_taka >= 10000
       and lower(regexp_replace(coalesce(a.detail ->> 'delivery_location', ''), '[^A-Za-z]+', '', 'g'))
           <> lower(regexp_replace(coalesce(b.detail ->> 'delivery_location', ''), '[^A-Za-z]+', '', 'g'))
       -- (second check of the stage-1 fixes: a place printed on one copy only is no other place, and
       -- copies of one invitation reference are one report whatever place they print - lots carry
       -- references of their own)
       and coalesce(a.detail ->> 'delivery_location', '') <> '' and coalesce(b.detail ->> 'delivery_location', '') <> ''
       and ${refKey('a')} is distinct from ${refKey('b')}
     group by a.work_id order by 1`)) as Row[];
  add('works holding two BPPA reports of one value delivered to different places (lots joined as one)', lots.length, 0, lots.length === 0,
    lots.slice(0, 6).map((r) => String(r.pair)).join(', ') || undefined);
  const emptyWinner = await one(`select count(*) from ${S}.record
     where jsonb_typeof(detail -> 'winners') = 'array' and exists (select 1 from jsonb_array_elements(detail -> 'winners') w where w = '{}'::jsonb)`);
  add('R1 records with an empty winner in detail.winners', emptyWinner, 0, emptyWinner === 0);
  const letters = await one(String.raw`select count(*) from ${S}.record r
     where r.record_id ~ '^(A|E|WN|WC|B|BN|MC|MN|ER|R|DL|AP)-'
       and (concat_ws(' ', r.title_en, r.title_bn, r.description, r.detail ->> 'reference_description') ~* '[a-z0-9._%+-]+@[a-z0-9-]+\.[a-z]{2,}'
            or concat_ws(' ', r.title_en, r.title_bn, r.description, r.detail ->> 'reference_description') ~ '(\+\s?880|(^|[^0-9])01[3-9][0-9]{2}[-\s]?[0-9]{3}[-\s]?[0-9]{3}([^0-9]|$))'
            or (length(r.title_en) > 300 and r.kind in ('bppa_award', 'bppa_noa'))
            or (etl.kind_family(r.kind) = 'award' and (etl.letter_text(r.title_en) or etl.letter_text(r.description) or etl.letter_text(r.detail ->> 'reference_description'))))`);
  add('R1 titles or texts with an email, a mobile number or a letter in them', letters, 0, letters === 0);
  const staff = await one(`select count(*) from ${S}.record where kind = 'relief_local'
     and (title_bn ~ '(জনাব|অফিস আদেশ|পাসপোর্ট|এনওসি|যোগদান|ট্যাগ অফিসার|কার্যবিবরণী)' or not etl.relief_notice_kept(title_bn, true))`);
  add('R1 relief office notices that are staff or office matters', staff, 0, staff === 0);
  const relative = await one(`select count(*) from ${S}.record where record_id ~ '^(A|E|WN|WC|B|BN|MC|MN|ER|R|DL|AP)-'
     and source_url is not null and source_url !~ '^https?://'`);
  add('R1 source links that are not web addresses (they opened DeshMap\'s own 404)', relative, 0, relative === 0);
  // an amount the source prints is carried: taka, or as printed in its own currency
  const unshown = (await sql.unsafe(`
    select kind, count(*) as n from ${S}.record r
     where r.value_taka is null and not (r.detail ? 'amount_usd' or r.detail ? 'amount_foreign')
       and ((r.kind = 'bppa_award' and r.detail ? 'value_as_printed')
            or (r.kind = 'wb_award' and r.detail ? 'signed_price')
            or (r.kind = 'mdb_award' and r.detail ? 'contract_price'))
     group by 1`)) as Row[];
  const unshownN = unshown.reduce((a, r) => a + Number(r.n), 0);
  add('R1 awards whose printed amount the record does not carry', unshownN, 0, unshownN === 0, unshown.map((r) => `${r.kind} ${r.n}`).join(', '));
  const leaked = await one(`select count(*) from ${S}.record r, jsonb_object_keys(r.detail) k
     where etl.kind_family(r.kind) is not null and r.kind not in ('plan', 'tender', 'contract', 'local_work', 'project')
       and k ~ '^(text|notice_text|text_excerpt|officer_name|officer_designation|responsive_names.*|teammemfullname|contact_.*|consultant_address|supplier_address|rows)$'`);
  add('R1 detail keys from columns left out (text, officials, other bidders, contacts)', leaked, 0, leaked === 0);
  const places = (await sql.unsafe(`
    select w.best_precision as p, count(*) as n from ${S}.work w
     where w.anchor_record_id ~ '^(A|E|WN|WC|B|BN|MC|MN|ER|R|DL|AP)-' group by 1 order by 1`)) as Row[];
  add('R1 works of their own by best precision (P3..P6)', places.map((r) => `P${r.p} ${fmt(Number(r.n))}`).join(', '), '-', true);
}

// The steps in printed order (--only takes these names). A step of several parts runs them side by
// side; its checks still print in the order the parts are listed.
const STEPS: [string, (() => Promise<void>)[]][] = [
  ['counts', [counts]],
  ['contractValue', [contractValue]],
  ['openTenders', [openTenders]],
  ['placement', [placement]],
  ['integrity', [integrity]],
  ['placeHonesty', [placeHonesty, placeHonestyFarPins, placeHonestyFarTypedUpz, placeHonestyUnionRows, placeHonestyOtherUnion, placeHonestyRest]],
  ['locationEngine', [locationEngine]],
  // (a step of its own: a fault in the one above must not drop its lines, and --only can run it alone)
  ['aboutHere', [aboutHere]],
  ['otherSources', [otherSources]],
  ['stages', [stages]],
  ['linking', [linking]],
  ['excludedNames', [excludedNames]],
  ['publishedText', [publishedText]],
  ['sampleRecords', [sampleRecords]],
];
// Parts started before the others, longest first, so that no long part is left running alone at the
// end; the rest start in printed order. Measured on 25 Dec 2026, six at a time, the parts' checks
// took: otherSources 332 s (the R1 duplicate awards 221 s), placeHonesty's other parts about 250 s
// (road or project names 165 s), locationEngine 384 s less the agent site items' 222 s, linking 61 s.
// Card R4 took the typed-coordinate upazila check from 2,138 s to about 5, the loose union spelling
// from 339 s to about 8, and the agent site items' expected count off its row-by-row subquery.
const START_FIRST: string[] = ['otherSources', 'placeHonestyRest', 'locationEngine', 'placeHonesty', 'linking',
  'sampleRecords'];

async function main() {
  const t0 = Date.now();
  const exists = await one(`select count(*) from information_schema.schemata where schema_name = '${S}'`);
  if (!exists) throw new Error(`schema ${S} does not exist`);
  const known = new Set(STEPS.flatMap(([, parts]) => parts.map((f) => f.name)));
  for (const n of START_FIRST) if (!known.has(n)) throw new Error(`START_FIRST names no part: ${n}`);
  const units = STEPS.filter(([step]) => !ONLY || ONLY.includes(step)).flatMap(([step, parts]) => parts.map((fn) => ({ step, fn })));
  const rank = (i: number) => {
    const r = START_FIRST.indexOf(units[i]?.fn.name ?? '');
    return r < 0 ? START_FIRST.length : r;
  };
  const startOrder = units.map((_, i) => i).sort((a, b) => rank(a) - rank(b) || a - b);
  const results = await runLimited(
    units.map(({ step, fn }) => async (): Promise<UnitResult<Check>> => {
      const state: UnitState = { checks: [], step, last: performance.now(), whWait: 0 };
      return unitNow.run(state, async () => {
        try {
          await fn();
          return { step, checks: state.checks, failed: false };
        } catch (e) {
          add(step, 'error', '-', false, (e as Error).message.slice(0, 300));
          return { step, checks: state.checks, failed: true };
        }
      });
    }),
    POOL,
    startOrder,
  );
  checks.push(...joinInOrder(results));
  await sql.end();

  const rows = checks.filter((c) => !c.notice);
  const w0 = Math.max(...rows.map((c) => c.name.length), 5);
  const w1 = Math.max(...rows.map((c) => c.deshmap.length), 7);
  const w2 = Math.max(...rows.map((c) => c.warehouse.length), 9);
  const line = (a: string, b: string, c: string, d: string) =>
    `${a.padEnd(w0)} | ${b.padStart(w1)} | ${c.padStart(w2)} | ${d}`;
  console.log(`DeshMap reconciliation, schema ${S}, ${new Date().toISOString()}`);
  console.log(line('check', 'DeshMap', 'warehouse', 'result'));
  console.log('-'.repeat(w0 + w1 + w2 + 16));
  for (const c of rows) {
    console.log(line(c.name, c.deshmap, c.warehouse, c.ok ? 'ok' : 'FAIL'));
    if (c.note && (!c.ok || c.note.length < 400)) console.log(`${''.padEnd(w0)}   ${c.note}`);
  }
  // Seconds are wall time while other units ran beside it, so they add up to more than the run.
  console.log(`\nslowest checks (seconds since the previous check of the same step part; "wh" = of those, waiting for the warehouse queue), ${POOL} at a time:`);
  for (const c of slowest(rows, 15)) {
    const wait = c.whSeconds >= 0.5 ? `, wh ${c.whSeconds.toFixed(0)}` : '';
    console.log(`${c.seconds.toFixed(1).padStart(8)} s${wait.padEnd(8)}  ${c.step}: ${c.name}`);
  }
  console.log(`warehouse: ${whStats.queries} queries one at a time, ${whStats.seconds.toFixed(1)} s`);
  const { failed, notices, line: summary } = summarise(checks);
  if (notices.length) console.log(`\n${notices.join('\n')}`);
  console.log(`\n${summary}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
