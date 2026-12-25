// The measured read behind the gate agent_site_about (docs/specs/about-here/SPEC.md section 9): draws
// the sample of would-draw markers for two fresh readers, and scores what they answered.
//
//   pnpm loc:about sample --seed dm-about-read-1 --n 200 --floor 30 --exclude <file> [--exclude <file> …]
//   pnpm loc:about score <dir> [--record]
//   … --test-db --dir loc-about-test        # dry run on the test database
//
// `sample` reads bld.about_would (step 65 writes it at every build) and writes
//   $DESHMAP_EXPORT_DIR/loc/about/<seed>/a/<seed>-a.jsonl    reader a's file; b's likewise
//   $DESHMAP_EXPORT_DIR/loc/about-keys/<seed>.key.json       which item is which work: never shown to a reader
// It leaves out the items of the --exclude files (one `record_id<TAB>part` a line, # for comments), of
// app.loc_audit and of the samples drawn before. A reader answers in <seed>-a.answers.jsonl beside its
// file (docs/specs/about-here/READ-SHEET.md).
//
// `score <dir>` takes the <seed> folder. The bar is judged by etl/build/loc_gate_eval.sh alone:
// without --record it is run with LOC_GATE_ROLLBACK=1 (judges, prints, records nothing), with
// --record it stores the measurement and opens or closes the gate.

import { spawnSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import {
  ABOUT_METHOD, ABOUT_TEST_SET, aboutLine, drawSample, excluder, gateArgs, HALVES, KeySchema, NotShowable, parseAnswers, parseExclude, perList, readerOrder,
  scoreRead, seedProblem, WouldRowSchema, type AboutAnswer, type Half, type ItemRef, type Key, type WouldRow,
} from '../src/lib/loc/about-read.ts';
import { locDir } from '../src/lib/loc/files.ts';
import type { CandidateRow } from '../src/lib/loc/item.ts';
import { gateThreshold, toRow } from '../src/lib/loc/store.ts';
import type { Sql } from '../src/lib/db/index.ts';
import { COMMON_OPTIONS, candidatesTable, openDb, run } from './loc-common.ts';

const GATE_SCRIPT = fileURLToPath(new URL('../etl/build/loc_gate_eval.sh', import.meta.url));
const ThresholdSchema = z.object({ lists: z.array(z.string().min(1)).min(1), n_min: z.number().int().optional(), stratum_n_min: z.number().int().optional() });

const keysDir = (locFolder: string) => join(locFolder, 'about-keys');
const readerFile = (dir: string, seed: string, half: Half) => join(dir, half, `${seed}-${half}.jsonl`);
const answerFile = (dir: string, seed: string, half: Half) => join(dir, half, `${seed}-${half}.answers.jsonl`);
const databaseOf = async (db: Sql) => (await db<{ name: string }[]>`select current_database() as name`)[0].name;
const threshold = async (db: Sql) => ThresholdSchema.parse(await gateThreshold(db, ABOUT_METHOD));

async function readKey(path: string): Promise<Key> {
  try {
    return KeySchema.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch (e) {
    throw new Error(`the key ${path} cannot be read: ${(e as Error).message}`);
  }
}

const names = async (dir: string) => {
  try {
    return await readdir(dir);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
};

/** The keys of every sample drawn before. A reader folder with no key stops the draw: its items are not known. */
async function earlierKeys(locFolder: string): Promise<Key[]> {
  const keys = await Promise.all((await names(keysDir(locFolder))).map((f) => readKey(join(keysDir(locFolder), f))));
  const lost = (await names(join(locFolder, 'about'))).filter((d) => !keys.some((k) => k.seed === d));
  if (lost.length) throw new Error(`${join(locFolder, 'about', lost[0])} has no key in ${keysDir(locFolder)}: which items it held is not known`);
  return keys;
}

const Count = z.string().regex(/^[1-9][0-9]{0,4}$/).transform(Number);

async function sample(argv: string[], holder: { current?: Sql }): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: { ...COMMON_OPTIONS, seed: { type: 'string' }, n: { type: 'string', default: '200' }, floor: { type: 'string', default: '30' }, exclude: { type: 'string', multiple: true } },
  });
  const testDb = values['test-db'];
  const seed = values.seed ?? '';
  if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(seed)) throw new Error('--seed is needed: small letters, digits and dashes');
  const [n, floor] = ([['--n', values.n], ['--floor', values.floor]] as const).map(([name, v]) => {
    const r = Count.safeParse(v);
    if (!r.success) throw new Error(`${name} must be a whole number above 0`);
    return r.data;
  });
  if (testDb === (values.dir === COMMON_OPTIONS.dir.default)) throw new Error('the live read uses the folder loc, a --test-db run another one (--dir loc-<name>)');
  if (!values.exclude?.length) throw new Error('--exclude is needed: the item lists of the earlier audits and reads (the read must be fresh)');
  const lists: { file: string; items: ItemRef[] }[] = [];
  for (const file of values.exclude) lists.push({ file, items: parseExclude(await readFile(file, 'utf8'), file) });

  const locFolder = locDir(values.dir);
  const earlier = await earlierKeys(locFolder);
  const drawn = earlier.map((k) => k.seed);
  const problem = testDb ? (drawn.includes(seed) ? `a sample with the seed ${seed} was already drawn` : null) : seedProblem(seed, drawn);
  if (problem) throw new Error(problem);

  const db = (holder.current = await openDb(testDb));
  const table = await candidatesTable(db, values.candidates);
  const [{ ok }] = await db<{ ok: boolean }[]>`select to_regclass('bld.about_would') is not null as ok`;
  if (!ok) throw new Error('bld.about_would does not exist: no build with step 65 yet');

  // one read-only snapshot, so that the markers, the items and the gate's lists are of one moment
  const { s, lines, unshown, out } = await db.begin('isolation level repeatable read read only', async (t) => {
    const tx = t as unknown as Sql;
    const gate = await threshold(tx);
    if (n < (gate.n_min ?? 0) || floor < (gate.stratum_n_min ?? 0)) {
      throw new Error(`the gate needs at least ${gate.n_min ?? 0} items and ${gate.stratum_n_min ?? 0} from each list; a sample of ${n} with a floor of ${floor} could not pass`);
    }
    const rows: WouldRow[] = (await tx`select work_id::text as work_id, part::int as part, record_id, feature_id, list, how from bld.about_would`).map((r) => WouldRowSchema.parse(r));
    const anchors = new Map((await tx<{ record_id: string; work_id: string }[]>`
      select distinct record_id, work_id from ${tx(table)} where work_id is not null`).map((r) => [r.record_id, r.work_id]));
    const audits = (await tx<{ record_id: string }[]>`select distinct record_id from app.loc_audit`).map((r) => r.record_id);
    const sources = [
      ...lists.map((l) => ({ what: `${l.file} (${l.items.length} items)`, items: l.items, records: [] as string[] })),
      { what: `app.loc_audit (${audits.length} records)`, items: [], records: audits },
      ...earlier.map((k) => ({ what: `the sample ${k.seed} (${k.n} items)`, items: k.items.map((i) => ({ recordId: i.record_id, part: i.part })), records: [] })),
    ].map((x) => ({ what: x.what, test: excluder({ items: x.items, records: x.records, anchors }) }));
    const excluded = (r: WouldRow) => sources.some((x) => x.test(r));

    // an item whose texts cannot be shown without a coordinate gives way to the next of its list
    const left = new Map<WouldRow, string>();
    const cands = new Map<string, CandidateRow>();
    const asked = new Set<string>();
    for (;;) {
      const s = drawSample({ rows, seed, n, floor, lists: gate.lists, excluded: (r) => excluded(r) || left.has(r) });
      const want = [...new Set(s.items.map((i) => i.row.record_id))].filter((id) => !asked.has(id));
      for (const r of await tx`select * from ${tx(table)} where task = 'site' and record_id = any(${want})`) {
        cands.set(`${r.record_id} ${r.part}`, toRow(r as never));
      }
      for (const id of want) asked.add(id);
      const lines = new Map<string, string>();
      const before = left.size;
      for (const { item, row } of s.items) {
        const cand = cands.get(`${row.record_id} ${row.part}`);
        if (!cand) throw new Error(`${row.record_id} part ${row.part} has a marker and no item in ${table} (two different builds?)`);
        try {
          lines.set(item, JSON.stringify(aboutLine(item, row, cand)));
        } catch (e) {
          if (!(e instanceof NotShowable)) throw e;
          left.set(row, e.message);
        }
      }
      if (left.size === before) return { s, lines, unshown: [...left.values()], out: sources.map((x) => `${x.what}: ${rows.filter(x.test).length} would-draw items left out`) };
    }
  });

  const key: Key = {
    seed, database: await databaseOf(db), n, floor, lists: Object.keys(s.counts),
    items: s.items.map(({ item, row }) => ({ item, work_id: row.work_id, record_id: row.record_id, part: row.part, feature_id: row.feature_id, list: row.list })),
  };
  const dir = join(locFolder, 'about', seed);
  // the key first, and never over another one: readers' files without a key could not be scored
  await mkdir(keysDir(locFolder), { recursive: true, mode: 0o700 });
  const keyPath = join(keysDir(locFolder), `${seed}.key.json`);
  await writeFile(keyPath, `${JSON.stringify(KeySchema.parse(key), null, 1)}\n`, { flag: 'wx', mode: 0o600 });
  for (const half of HALVES) {
    await mkdir(join(dir, half), { recursive: true, mode: 0o700 });
    await writeFile(readerFile(dir, seed, half), readerOrder(s.items, seed, half).map((i) => `${lines.get(i.item)}\n`).join(''), { flag: 'wx', mode: 0o600 });
  }
  console.log([`would draw: ${perList(s.counts)}`, ...out, `left to draw from: ${perList(s.eligible)}`,
    ...(unshown.length ? [`left out, not showable without a coordinate: ${unshown.length}`] : []),
    `drawn with ${seed}: ${perList(s.shares)}`,
    ...HALVES.map((h) => `reader ${h}: ${readerFile(dir, seed, h)}\n  answers: ${answerFile(dir, seed, h)}`),
    `key, never for a reader: ${keyPath}`].join('\n'));
}

async function score(argv: string[], holder: { current?: Sql }): Promise<void> {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { 'test-db': COMMON_OPTIONS['test-db'], record: { type: 'boolean', default: false } } });
  if (positionals.length !== 1) throw new Error('score takes one folder: the one `sample` wrote the readers’ files under');
  const dir = resolve(positionals[0]);
  const key = await readKey(join(keysDir(dirname(dirname(dir))), `${basename(dir)}.key.json`));
  if (key.seed !== basename(dir)) throw new Error(`the key is of the sample ${key.seed}`);

  const known = new Set(key.items.map((i) => i.item));
  const answers = {} as Record<Half, Map<string, AboutAnswer>>;
  const bad: string[] = [];
  for (const half of HALVES) {
    const path = answerFile(dir, key.seed, half);
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch {
      throw new Error(`reader ${half} has no answers yet: ${path}`);
    }
    const r = parseAnswers(text, known);
    bad.push(...r.problems.map((p) => `reader ${half}, ${p}`));
    answers[half] = r.answers;
  }
  if (bad.length) throw new Error(`not scored: these lines go back to their reader\n  ${bad.join('\n  ')}`);

  const db = (holder.current = await openDb(values['test-db']));
  const database = await databaseOf(db);
  if (key.database !== database) throw new Error(`the sample was drawn from ${key.database}, not from ${database}`);
  if (process.env.LOC_GATE_DB !== undefined && process.env.LOC_GATE_DB !== database) throw new Error(`LOC_GATE_DB is ${process.env.LOC_GATE_DB}, but this run is on ${database}`);
  if (values.record && process.env.LOC_GATE_ROLLBACK !== undefined) throw new Error('--record and LOC_GATE_ROLLBACK do not go together: unset it');
  const s = scoreRead(key.items, (await threshold(db)).lists, answers.a, answers.b);
  if (values.record) {
    const [done] = await db`select 1 from app.loc_gate_eval where method = ${ABOUT_METHOD} and test_set = ${ABOUT_TEST_SET} and starts_with(note, ${`${key.seed}: `})`;
    if (done) throw new Error(`${key.seed} is already recorded: the same sample is never scored again (docs/specs/about-here/SPEC.md section 9)`);
  }

  const where = new Map(key.items.map((i) => [i.item, `${i.record_id} part ${i.part}`]));
  const said = (a: AboutAnswer | null) => (a ? `${a.q1}/${a.q2}${a.note ? ` "${a.note}"` : ''}` : 'no answer');
  console.log([`${key.seed}: ${s.right} of ${s.n} right (both readers: 1 yes, 2 no)`,
    ...Object.entries(s.strata).map(([l, x]) => `  ${l}: ${x.n} read, ${x.wrong} wrong`),
    ...(s.missing.a + s.missing.b ? [`  answers missing, counted as wrong: reader a ${s.missing.a}, reader b ${s.missing.b}`] : []),
    ...s.wrong.map((w) => `  wrong ${w.item} (${w.list}, ${where.get(w.item)}): a ${said(w.a)}; b ${said(w.b)}`)].join('\n'));

  // the gate script's own verdict, on the database this run read; it says itself what it did
  const env: NodeJS.ProcessEnv = { ...process.env, LOC_GATE_DB: database, LOC_GATE_ROLLBACK: values.record ? '0' : '1' };
  const r = spawnSync(GATE_SCRIPT, gateArgs(key.seed, s), { env, stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error(`loc_gate_eval.sh failed (${r.error?.message ?? `exit ${r.status}`}): nothing was judged`);
}

run(async (holder) => {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'sample') return sample(rest, holder);
  if (command === 'score') return score(rest, holder);
  throw new Error('pnpm loc:about sample --seed <seed> --exclude <file> … | pnpm loc:about score <dir> [--record]');
});
