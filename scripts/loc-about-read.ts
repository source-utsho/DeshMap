// The measured read behind the gate agent_site_about (docs/specs/about-here/SPEC.md section 9): draws
// the sample of would-draw markers for two fresh readers, and scores what they answered.
//
//   pnpm loc:about sample --seed dm-about-read-1 --n 200 --floor 30 --exclude <file> [--exclude <file> …]
//   pnpm loc:about score <dir> [--record | --allow-missing]
//   … --test-db --dir loc-about-test        # dry run on the test database
//
// `sample` reads bld.about_would (step 65 writes it at every build) and writes
//   $DESHMAP_EXPORT_DIR/loc/about/<seed>/a/<seed>-a.jsonl    reader a's file; b's likewise
//   $DESHMAP_EXPORT_DIR/loc/about-keys/<seed>.key.json       which item is which work: never shown to a reader
// It leaves out the items of the --exclude files (one `record_id<TAB>part` a line, # for comments) and
// every marker of a work any of whose records a file names (pub.record), the records of app.loc_audit
// and the works of the samples drawn before; lines that are no candidate now go to
// loc/about-keys/<seed>.unmatched.tsv. A reader answers in <seed>-a.answers.jsonl beside its
// file (docs/specs/about-here/READ-SHEET.md).
//
// The second seed is drawn and recorded only on the first one's failure recorded in app.loc_gate_eval.
//
// `score <dir>` takes the <seed> folder. Run it when both readers are done: the first score fixes the
// answers by their sha256 (loc/about-keys/<seed>.answers.json) and changed files are refused after it.
// Files with answers missing are refused; --allow-missing scores them dry (missing = wrong), fixing nothing. The bar is judged by etl/build/loc_gate_eval.sh alone:
// without --record it is run with LOC_GATE_ROLLBACK=1 (judges, prints, records nothing), with
// --record it stores the measurement and opens or closes the gate.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import {
  ABOUT_FLOOR, ABOUT_METHOD, ABOUT_N, ABOUT_SEEDS, aboutLine, drawSample, excludeFileTests, excluder, gateArgs, HALVES, KeySchema, NotShowable, parseAnswers, parseExclude, perList, readerId,
  readerItems, readerOrder, sampleExcluder, scoreRead, seedProblem, sizeProblem, splitMatched, WouldRowSchema, type AboutAnswer, type Half, type ItemRef, type Key, type RecordedRead, type WouldRow,
} from '../src/lib/loc/about-read.ts';
import { locDir } from '../src/lib/loc/files.ts';
import type { CandidateRow } from '../src/lib/loc/item.ts';
import { gateThreshold, toRow } from '../src/lib/loc/store.ts';
import type { Sql } from '../src/lib/db/index.ts';
import { COMMON_OPTIONS, candidatesTable, openDb, run } from './loc-common.ts';

const GATE_SCRIPT = fileURLToPath(new URL('../etl/build/loc_gate_eval.sh', import.meta.url));
const ThresholdSchema = z.object({ lists: z.array(z.string().min(1)).min(1), });

const keysDir = (locFolder: string) => join(locFolder, 'about-keys');
const readerFile = (dir: string, seed: string, half: Half) => join(dir, half, `${seed}-${half}.jsonl`);
const answerFile = (dir: string, seed: string, half: Half) => join(dir, half, `${seed}-${half}.answers.jsonl`);
const databaseOf = async (db: Sql) => (await db<{ name: string }[]>`select current_database() as name`)[0].name;
/** Live unless it is a --test-db run on a database that is not the live one. */
const isLive = async (db: Sql, testDb: boolean) => !testDb || (await databaseOf(db)) === 'deshmap';
/** The reads of this gate on record; the seed is in the detail and starts the note. */
const recordedReads = async (db: Sql): Promise<RecordedRead[]> =>
  db<RecordedRead[]>`select coalesce(detail ->> 'seed', split_part(note, ':', 1), '') as seed, passed from app.loc_gate_eval where method = ${ABOUT_METHOD}`;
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
  const keys = await Promise.all((await names(keysDir(locFolder))).filter((f) => f.endsWith('.key.json')).map((f) => readKey(join(keysDir(locFolder), f))));
  const lost = (await names(join(locFolder, 'about'))).filter((d) => !keys.some((k) => k.seed === d));
  if (lost.length) throw new Error(`${join(locFolder, 'about', lost[0])} has no key in ${keysDir(locFolder)}: which items it held is not known`);
  return keys;
}

/** Problem lines printed for one reader's file. */
const SHOWN = 20;
const Count = z.string().regex(/^[1-9][0-9]{0,4}$/).transform(Number);

async function sample(argv: string[], holder: { current?: Sql }): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: { ...COMMON_OPTIONS, seed: { type: 'string' }, n: { type: 'string', default: String(ABOUT_N) }, floor: { type: 'string', default: String(ABOUT_FLOOR) }, exclude: { type: 'string', multiple: true } },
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
  if (earlier.some((k) => k.seed === seed)) throw new Error(`a sample with the seed ${seed} was already drawn: a read is never drawn twice`);

  const db = (holder.current = await openDb(testDb));
  const live = await isLive(db, testDb);
  const problem = sizeProblem(n, floor, live) ?? seedProblem(seed, await recordedReads(db), live)
    ?? (seed === ABOUT_SEEDS[1] && !earlier.some((k) => k.seed === ABOUT_SEEDS[0]) ? `${seed} leaves out the first read's items, and its key is not in ${keysDir(locFolder)}` : null);
  if (problem) throw new Error(problem);
  const table = await candidatesTable(db, values.candidates);
  const [{ ok }] = await db<{ ok: boolean }[]>`select to_regclass('bld.about_would') is not null as ok`;
  if (!ok) throw new Error('bld.about_would does not exist: no build with step 65 yet');

  // one read-only snapshot, so that the markers, the items and the gate's lists are of one moment
  const { s, lines, unshown, out, unmatched } = await db.begin('isolation level repeatable read read only', async (t) => {
    const tx = t as unknown as Sql;
    const gate = await threshold(tx);
    const rows: WouldRow[] = (await tx`select work_id::text as work_id, part::int as part, record_id, feature_id, list, how from bld.about_would`).map((r) => WouldRowSchema.parse(r));
    const anchors = new Map((await tx<{ record_id: string; work_id: string }[]>`
      select distinct record_id, work_id from ${tx(table)} where work_id is not null`).map((r) => [r.record_id, r.work_id]));
    const audits = (await tx<{ record_id: string }[]>`select distinct record_id from app.loc_audit`).map((r) => r.record_id);
    const candidates = new Set((await tx<{ record_id: string; part: number }[]>`select record_id, part from ${tx(table)} where task = 'site'`).map((r) => `${r.record_id} ${r.part}`));
    const split = lists.map((l) => ({ ...l, ...splitMatched(l.items, candidates) }));
    const strange = split.find((l) => !l.matched.length);
    if (strange) throw new Error(`${strange.file}: none of its ${strange.items.length} lines is an item of ${table}: the wrong list?`);
    // the work of every record the exclude files name, so that no record or part of a judged work comes back
    const named = [...new Set(lists.flatMap((l) => l.items.map((i) => i.recordId)))];
    const workOf = new Map((await tx<{ record_id: string; work_id: string }[]>`
      select record_id, work_id::text as work_id from pub.record where record_id = any(${named})`).map((r) => [r.record_id, r.work_id]));
    const files = split.map((l) => ({ ...l, ...excludeFileTests(l.items, anchors, workOf) }));
    type Rule = (r: WouldRow) => boolean;
    const sources: { what: string; test: Rule; item?: Rule }[] = [
      ...files.map((l) => ({ what: `${l.file} (${l.items.length} lines: ${l.matched.length} matched an item, ${l.unmatched.length} did not)`, test: l.all, item: l.item })),
      { what: `app.loc_audit (${audits.length} records)`, test: excluder({ items: [], records: audits, anchors }) },
      ...earlier.map((k) => ({ what: `the sample ${k.seed} (${k.n} items)`, test: sampleExcluder(k, anchors) })),
    ];
    const excluded = (r: WouldRow) => sources.some((x) => x.test(r));
    // every count by list, the gate's lists all named, so that a list a rule empties shows as 0
    const byList = (some: WouldRow[]) => perList(Object.fromEntries([...gate.lists].sort().map((l) => [l, some.filter((r) => r.list === l).length])));
    const split2 = (all: WouldRow[], item: Rule) => `by item ${byList(all.filter(item))}; by work ${byList(all.filter((r) => !item(r)))} more`;
    const leftOut = (x: (typeof sources)[number]) => {
      const all = rows.filter(x.test);
      return `${x.what}: ${byList(all)} would-draw items left out${x.item ? ` (${split2(all, x.item)})` : ''}`;
    };
    const fromFiles = rows.filter((r) => files.some((l) => l.all(r)));
    const together = `the exclude files together: ${split2(fromFiles, (r) => files.some((l) => l.item(r)))} (another part, or another record, of a work they name)`;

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
      const lines = new Map<string, ReturnType<typeof aboutLine>>();
      const before = left.size;
      for (const { item, row } of s.items) {
        const cand = cands.get(`${row.record_id} ${row.part}`);
        if (!cand) throw new Error(`${row.record_id} part ${row.part} has a marker and no item in ${table} (two different builds?)`);
        try {
          lines.set(item, aboutLine(item, row, cand));
        } catch (e) {
          if (!(e instanceof NotShowable)) throw e;
          left.set(row, e.message);
        }
      }
      if (left.size === before) {
        const out = [...sources.map(leftOut), together];
        return { s, lines, unshown: [...left.values()], out, unmatched: split.filter((l) => l.unmatched.length) };
      }
    }
  });

  const key: Key = {
    seed, database: await databaseOf(db), n, floor, lists: Object.keys(s.counts),
    items: s.items.map(({ item, row }) => ({
      item, a: readerId(seed, 'a', item), b: readerId(seed, 'b', item), work_id: row.work_id, record_id: row.record_id, part: row.part, feature_id: row.feature_id, list: row.list,
    })),
  };
  const dir = join(locFolder, 'about', seed);
  // the key first, and never over another one: readers' files without a key could not be scored
  await mkdir(keysDir(locFolder), { recursive: true, mode: 0o700 });
  const keyPath = join(keysDir(locFolder), `${seed}.key.json`);
  await writeFile(keyPath, `${JSON.stringify(KeySchema.parse(key), null, 1)}\n`, { flag: 'wx', mode: 0o600 });
  const unmatchedPath = join(keysDir(locFolder), `${seed}.unmatched.tsv`);
  if (unmatched.length) {
    await writeFile(unmatchedPath, unmatched.map((l) => `# ${l.file}\n${l.unmatched.map((i) => `${i.recordId}\t${i.part}\n`).join('')}`).join(''), { flag: 'wx', mode: 0o600 });
  }
  for (const half of HALVES) {
    await mkdir(join(dir, half), { recursive: true, mode: 0o700 });
    await writeFile(readerFile(dir, seed, half), readerOrder(s.items, seed, half).map((i) => `${JSON.stringify({ ...lines.get(i.item), item: readerId(seed, half, i.item) })}\n`).join(''), { flag: 'wx', mode: 0o600 });
  }
  console.log([`would draw: ${perList(s.counts)}`, ...out,
    ...(unmatched.length ? [`exclude lines that match no item: ${unmatchedPath}`] : []), `left to draw from, after every exclusion: ${perList(s.eligible)}`,
    ...(unshown.length ? [`left out, not showable without a coordinate: ${unshown.length}`] : []),
    `drawn with ${seed}: ${perList(s.shares)}`,
    ...HALVES.map((h) => `reader ${h}: ${readerFile(dir, seed, h)}\n  answers: ${answerFile(dir, seed, h)}`),
    `key, never for a reader: ${keyPath}`].join('\n'));
}

/** Writes the hashes of the answers at the first score; later scores must be of the same files. */
async function fixAnswers(path: string, sha256: Record<Half, string>): Promise<void> {
  try {
    await writeFile(path, `${JSON.stringify(sha256)}\n`, { flag: 'wx', mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    const first = JSON.parse(await readFile(path, 'utf8')) as Record<Half, string>;
    const changed = HALVES.filter((h) => first[h] !== sha256[h]);
    if (changed.length) throw new Error(`not scored: the answers of reader ${changed.join(' and ')} changed after the first score (${path})`);
  }
}

async function score(argv: string[], holder: { current?: Sql }): Promise<void> {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { 'test-db': COMMON_OPTIONS['test-db'], record: { type: 'boolean', default: false }, 'allow-missing': { type: 'boolean', default: false } } });
  if (positionals.length !== 1) throw new Error('score takes one folder: the one `sample` wrote the readers’ files under');
  const dir = resolve(positionals[0]);
  const key = await readKey(join(keysDir(dirname(dirname(dir))), `${basename(dir)}.key.json`));
  if (key.seed !== basename(dir)) throw new Error(`the key is of the sample ${key.seed}`);

  const sha256 = {} as Record<Half, string>;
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
    sha256[half] = createHash('sha256').update(text, 'utf8').digest('hex');
    const r = parseAnswers(text, readerItems(key.items, key.seed, half));
    if (r.problems.length) bad.push(`reader ${half}: ${r.problems.length} line${r.problems.length > 1 ? 's' : ''} with a problem`);
    bad.push(...r.problems.slice(0, SHOWN).map((p) => `reader ${half}, ${p}`), ...(r.problems.length > SHOWN ? [`reader ${half}: ${r.problems.length - SHOWN} more lines`] : []));
    answers[half] = r.answers;
  }
  if (sha256.a === sha256.b) throw new Error('not scored: both readers have the same answer file');
  if (bad.length) throw new Error(`not scored: these lines go back to their reader\n  ${bad.join('\n  ')}`);
  const missing = HALVES.flatMap((h) => {
    const ids = key.items.filter((i) => !answers[h].has(i.item)).map((i) => i[h]);
    return ids.length ? [`reader ${h}: no answer for ${ids.length} of ${key.n} items (${ids.slice(0, 5).join(', ')}${ids.length > 5 ? ', …' : ''})`] : [];
  });
  if (missing.length && (values.record || !values['allow-missing'])) {
    throw new Error(`not scored${values.record ? ' (a read with answers missing is never recorded)' : ''}:\n  ${missing.join('\n  ')}`);
  }

  const db = (holder.current = await openDb(values['test-db']));
  const database = await databaseOf(db);
  if (key.database !== database) throw new Error(`the sample was drawn from ${key.database}, not from ${database}`);
  if (process.env.LOC_GATE_DB !== undefined && process.env.LOC_GATE_DB !== database) throw new Error(`LOC_GATE_DB is ${process.env.LOC_GATE_DB}, but this run is on ${database}`);
  if (values.record && process.env.LOC_GATE_ROLLBACK !== undefined) throw new Error('--record and LOC_GATE_ROLLBACK do not go together: unset it');
  const s = scoreRead(key.items, (await threshold(db)).lists, answers.a, answers.b);
  if (values.record) {
    const live = await isLive(db, values['test-db']);
    const problem = sizeProblem(key.n, key.floor, live) ?? seedProblem(key.seed, await recordedReads(db), live);
    if (problem) throw new Error(problem);
  }
  // before anything of the result is shown, so that no answer can be changed after seeing it
  if (!missing.length) await fixAnswers(join(keysDir(dirname(dirname(dir))), `${key.seed}.answers.json`), sha256);

  const where = new Map(key.items.map((i) => [i.item, `${i.record_id} part ${i.part}, ${i.a} and ${i.b}`]));
  const said = (a: AboutAnswer | null) => (a ? `${a.q1}/${a.q2}${a.note ? ` "${a.note}"` : ''}` : 'no answer');
  console.log([`${key.seed}: ${s.right} of ${s.n} right (both readers: 1 yes, 2 no)`,
    ...Object.entries(s.strata).map(([l, x]) => `  ${l}: ${x.n} read, ${x.wrong} wrong`),
    ...(s.missing.a + s.missing.b ? [`  answers missing, counted as wrong: reader a ${s.missing.a}, reader b ${s.missing.b}`] : []),
    ...s.wrong.map((w) => `  wrong ${where.get(w.item)} (${w.list}): a ${said(w.a)}; b ${said(w.b)}`)].join('\n'));

  // the gate script's own verdict, on the database this run read; it says itself what it did
  const env: NodeJS.ProcessEnv = { ...process.env, LOC_GATE_DB: database, LOC_GATE_ROLLBACK: values.record ? '0' : '1' };
  const r = spawnSync(GATE_SCRIPT, gateArgs(key.seed, s, sha256), { env, stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error(`loc_gate_eval.sh failed (${r.error?.message ?? `exit ${r.status}`}): nothing was judged`);
}

run(async (holder) => {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'sample') return sample(rest, holder);
  if (command === 'score') return score(rest, holder);
  throw new Error('pnpm loc:about sample --seed <seed> --exclude <file> … | pnpm loc:about score <dir> [--record | --allow-missing]');
});
