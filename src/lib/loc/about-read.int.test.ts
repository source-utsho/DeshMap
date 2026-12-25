// `pnpm loc:about` end to end on a throwaway database (made and dropped here): the migrations of this
// tree, so the real gate row and guard, with a mock bld.about_would and pub.loc_candidate. The gate
// script runs with LOC_GATE_DB naming that database; nothing here reaches `deshmap` or deshmap_test.

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testDatabaseUrl } from '../../test/db';
import { inputHash, type SitePayload } from './item';
import { SITE } from './test-fixtures';

const DB = `deshmap_test_ah4_${process.pid}`;
const url = (name: string) => Object.assign(new URL(testDatabaseUrl()), { pathname: `/${name}` }).toString();
const admin = postgres(url('postgres'), { max: 1, onnotice: () => {} });
let db: ReturnType<typeof postgres>;
const base = mkdtempSync(join(tmpdir(), 'loc-about-'));
const loc = join(base, 'loc-about-test');
const S1 = 'dm-about-read-1';
const dir = (seed: string) => join(loc, 'about', seed);

const cli = (args: string[], env: Record<string, string> = {}) => {
  const clean = { ...process.env };
  delete clean.LOC_GATE_DB;
  delete clean.LOC_GATE_ROLLBACK;
  const r = spawnSync('pnpm', ['-s', 'loc:about', ...args, '--test-db'], { env: { ...clean, DESHMAP_TEST_DB: DB, DESHMAP_EXPORT_DIR: base, ...env }, encoding: 'utf8' });
  return { status: r.status, out: r.stdout, err: r.stderr };
};
const exclude = join(base, 'audit.tsv');
const sample = (seed: string, ...more: string[]) => cli(['sample', '--seed', seed, '--exclude', exclude, '--dir', 'loc-about-test', ...more]);

interface KeyItem { item: string; a: string; b: string; work_id: string; record_id: string; part: number; feature_id: string; list: string }
const key = (seed: string) => JSON.parse(readFileSync(join(loc, 'about-keys', `${seed}.key.json`), 'utf8')) as { items: KeyItem[] };
const lines = (seed: string, half: string) => readFileSync(join(dir(seed), half, `${seed}-${half}.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);
/** Writes a reader's answers: yes / no, but for the items `wrong` names. */
const answer = (seed: string, half: string, wrong: string[] = []) =>
  writeFileSync(join(dir(seed), half, `${seed}-${half}.answers.jsonl`), lines(seed, half).map((l) => `${JSON.stringify({ item: l.item, q1: wrong.includes(l.item as string) ? 'no' : 'yes', q2: 'no', note: '' })}\n`).join(''));
const answers = (seed: string, half: string) => join(dir(seed), half, `${seed}-${half}.answers.jsonl`);
/** The answers as fixed at the first score: taken away only to test another set on the same sample. */
const unfix = (seed: string) => rmSync(join(loc, 'about-keys', `${seed}.answers.json`));
const gate = async () => (await db`select enabled, (select count(*)::int from app.loc_gate_eval) as evals from app.loc_gate where method = 'agent_site_about'`)[0];

const COUNTS = { nsdi: 700, osm: 90, dghs_loc: 85 };

beforeAll(async () => {
  await admin.unsafe(`create database ${DB}`);
  execFileSync('pnpm', ['exec', 'tsx', 'scripts/migrate.ts'], { env: { ...process.env, DATABASE_URL: url(DB) }, stdio: ['ignore', 'ignore', 'inherit'] });
  db = postgres(url(DB), { max: 1, onnotice: () => {} });
  await db.unsafe(`
    create extension if not exists postgis;
    create schema if not exists bld; create schema if not exists pub;
    create table bld.about_would (work_id text not null, part smallint not null, n_parts smallint not null, record_id text not null, feature_id text not null,
      list text not null, licence text not null, geom geometry(Point, 4326) not null, place_id text, union_id text, upazila_id text, district_id text, how jsonb not null,
      primary key (work_id, part));
    create table pub.loc_candidate (record_id text not null, work_id text, task text not null, part smallint not null default 0, n_parts smallint not null default 1,
      priority integer not null, payload jsonb not null, input_hash text, primary key (record_id, task, part));
    create table pub.record (record_id text primary key, work_id bigint not null);`);
  let i = 0;
  const would: object[] = [];
  const cand: object[] = [];
  for (const [list, n] of Object.entries(COUNTS)) for (let k = 0; k < n; k++) {
    i++;
    const [rec, feature] = [`AB-${i}`, `${list}:zz${i}`];
    const payload: SitePayload = { ...SITE, candidates: [{ ...SITE.candidates[0], feature_id: feature, between_m: {} }] };
    // one title in ten has a typed position (made up, in the sea)
    if (i % 10 === 0) payload.work = { ...SITE.work, title_en: `${SITE.work.title_en} Lat 20.00011 Long 90.00011` };
    cand.push({ record_id: rec, work_id: rec, task: 'site', part: 0, n_parts: 1, priority: 1, payload, input_hash: inputHash(rec, 0, payload) });
    // the list's own name of every 40th item holds a position: it cannot be shown
    const name = i % 40 === 0 ? 'Kharkhari High School 20.00011' : 'Kharkhari High School';
    would.push({ work_id: String(5000 + i), part: 0, n_parts: 1, record_id: rec, feature_id: feature, list, licence: 'x', how: { method: 'agent_site_about',
      feature: { name_en: name, name_bn: null, kind: 'school_secondary', union: 'Rampur', upazila: 'Sadar', village: null, source: list, source_title: `List ${list.length}` } } });
  }
  await db`insert into pub.loc_candidate select * from jsonb_populate_recordset(null::pub.loc_candidate, ${db.json(cand as never)})`;
  await db`insert into bld.about_would select (jsonb_populate_record(null::bld.about_would, r || '{"geom":"SRID=4326;POINT(90.00012 20.00012)"}')).* from jsonb_array_elements(${db.json(would as never)}) r`;
  // every record's work; AC-81 is a second record of AB-81's work that is no candidate
  await db`insert into pub.record select record_id, work_id::bigint from bld.about_would union all select 'AC-81', 5081`;
  await db`insert into app.loc_audit (record_id, input_hash, task, method, auditor, verdict)
           select record_id, input_hash, 'site', 'agent_site', 'x', 'right' from pub.loc_candidate where record_id in ('AB-1', 'AB-2', 'AB-3')`;
  writeFileSync(exclude, `# an earlier audit\n${Array.from({ length: 60 }, (_, k) => `AB-${k + 4}\t0`).join('\n')}\nAB-701\t0\nAB-5\t7\nZZ-1\t0\nAC-81\t0\n`);
}, 120_000);

afterAll(async () => {
  await db?.end();
  await admin.unsafe(`drop database if exists ${DB} with (force)`);
  await admin.end();
  rmSync(base, { recursive: true, force: true });
});

describe('pnpm loc:about sample', () => {
  it('stops at an exclude list it cannot read, at none, and at a list under the floor; and writes nothing', async () => {
    const bad = join(base, 'bad.tsv');
    writeFileSync(bad, '# nothing\n');
    expect(sample(S1, '--exclude', bad)).toMatchObject({ status: 1, err: expect.stringContaining('names no item') });
    expect(sample(S1, '--exclude', join(base, 'gone.tsv'))).toMatchObject({ status: 1, err: expect.stringContaining('ENOENT') });
    expect(cli(['sample', '--seed', S1, '--dir', 'loc-about-test'])).toMatchObject({ status: 1, err: expect.stringContaining('--exclude is needed') });
    expect(cli(['sample', '--seed', S1, '--exclude', exclude]).err).toContain('another one');
    const strange = join(base, 'strange.tsv');
    writeFileSync(strange, 'ZZ-1\t0\nZZ-2\t0\n');
    expect(sample(S1, '--exclude', strange).err).toContain('none of its 2 lines');
    await db`create table bld.kept as select * from bld.about_would where list = 'dghs_loc'`;
    await db`delete from bld.about_would where list = 'dghs_loc' and work_id not in (select work_id from bld.kept order by work_id limit 20)`;
    expect(sample(S1).err).toMatch(/dghs_loc \(\d+\) has fewer/);
    await db`insert into bld.about_would select * from bld.kept on conflict do nothing`;
    expect(readdirSync(base).filter((f) => f.startsWith('loc-'))).toEqual([]);
  }, 60_000);

  it('writes two reader files and a private key, and nothing a reader may not see', () => {
    const r = sample(S1);
    expect(r.err).toBe('');
    expect(r.out).toContain('app.loc_audit (3 records): 3 (dghs_loc 0, nsdi 3, osm 0) would-draw items left out');
    // AC-81 is no item, but its work is AB-81's: left out by work (AH4b)
    expect(r.out).toContain('(64 lines: 61 matched an item, 3 did not): 62 (dghs_loc 0, nsdi 61, osm 1) would-draw items left out '
      + '(by item 61 (dghs_loc 0, nsdi 60, osm 1); by work 1 (dghs_loc 0, nsdi 1, osm 0) more)');
    expect(r.out).toContain('the exclude files together: by item 61 (dghs_loc 0, nsdi 60, osm 1); by work 1 (dghs_loc 0, nsdi 1, osm 0) more');
    expect(r.out).toMatch(/left to draw from, after every exclusion: \d+ \(dghs_loc \d+, nsdi \d+, osm \d+\)/);
    expect(readFileSync(join(loc, 'about-keys', `${S1}.unmatched.tsv`), 'utf8')).toBe(`# ${exclude}\nAB-5\t7\nZZ-1\t0\nAC-81\t0\n`);
    const items = key(S1).items;
    expect(items).toHaveLength(200);
    for (const l of Object.keys(COUNTS)) expect(items.filter((x) => x.list === l).length).toBeGreaterThanOrEqual(30);
    const num = (x: KeyItem) => Number(x.record_id.slice(3));
    expect(items.filter((x) => num(x) <= 63 || num(x) === 701 || num(x) === 81 || num(x) % 40 === 0)).toEqual([]);

    const [a, b] = [lines(S1, 'a'), lines(S1, 'b')];
    const listOf = new Map(items.flatMap((x) => [[x.a, x.list], [x.b, x.list]]));
    const itemOf = new Map(items.flatMap((x) => [[x.a, x.item], [x.b, x.item]]));
    expect(a.map((x) => itemOf.get(x.item as string))).not.toEqual(b.map((x) => itemOf.get(x.item as string)));
    for (const [half, file] of [['a', a], ['b', b]] as const) {
      expect(file.map((x) => x.item as string).sort()).toEqual(items.map((x) => x[half]).sort());
      expect(file.filter((x, i) => i > 0 && listOf.get(x.item as string) !== listOf.get(file[i - 1].item as string)).length).toBeGreaterThan(50);
      for (const x of file) {
        // (changed by AH4b: `others`, here always empty, since each mock item has one candidate, and `look_alikes`)
        expect(Object.keys(x)).toEqual(['item', 'work', 'places', 'institution', 'others', 'look_alikes']);
        expect(x.others).toEqual([]);
        expect(x.look_alikes).toEqual([{ name: 'Kharkhari Girls High School', list: 'BANBEIS' }]);
        expect(Object.keys(x.work as object)).toEqual(['title', 'title_bn', 'description', 'location_words']);
        expect(Object.keys(x.institution as object)).toEqual(['names', 'kind', 'village', 'union', 'upazila', 'list']);
      }
      const text = JSON.stringify(file);
      expect(text).toContain('Lat [coordinate removed]');
      for (const hidden of [/\d{2}\.\d{3,}/, /:zz/, /AB-\d/, /s_name/, /"(nsdi|osm|dghs_loc)"/, /_m"/]) expect(text).not.toMatch(hidden);
    }
    // the key is outside the folder of the readers' files, for the owner's eyes only
    expect(readdirSync(dir(S1), { recursive: true }).filter((f) => String(f).endsWith('l')).sort()).toEqual([`a/${S1}-a.jsonl`, `b/${S1}-b.jsonl`]);
    expect(statSync(join(loc, 'about-keys', `${S1}.key.json`)).mode & 0o077).toBe(0);
  }, 60_000);

  it('never draws a seed twice, nor the second while the first is not recorded', () => {
    expect(sample(S1)).toMatchObject({ status: 1, err: expect.stringContaining('already drawn') });
    expect(sample('dm-about-read-2')).toMatchObject({ status: 1, err: expect.stringContaining('not recorded') });
  }, 60_000);

  it('stops when a reader folder has no key', () => {
    mkdirSync(join(loc, 'about', 'lost'));
    expect(sample('dm-about-read-3').err).toContain('has no key');
    rmSync(join(loc, 'about', 'lost'), { recursive: true });
  });
});

describe('pnpm loc:about score', () => {
  const S2 = 'dm-about-read-2';
  it('waits for both readers, and sends a broken line back', async () => {
    answer(S1, 'a');
    expect(cli(['score', dir(S1)]).err).toContain('reader b has no answers yet');
    const path = answers(S1, 'b');
    writeFileSync(path, '{"item":"q0","q1":"yes","q2":"no"}\n');
    expect(cli(['score', dir(S1)])).toMatchObject({ status: 1, err: expect.stringContaining('reader b, line 1: q0 is not an item') });
    // reader a's answers under b's name: the same file, then the same answers with a byte more
    const a = readFileSync(answers(S1, 'a'), 'utf8');
    writeFileSync(path, a);
    expect(cli(['score', dir(S1)])).toMatchObject({ status: 1, err: expect.stringContaining('the same answer file') });
    writeFileSync(path, `${a}\n`);
    expect(cli(['score', dir(S1)])).toMatchObject({ status: 1, err: expect.stringContaining("is not an item of this reader's file") });
    expect(readdirSync(join(loc, 'about-keys')).filter((f) => f.endsWith('.answers.json'))).toEqual([]);
    expect(await gate()).toEqual({ enabled: false, evals: 0 });
  }, 60_000);

  it('prints the gate script’s own verdict and records nothing without --record', async () => {
    const osm = key(S1).items.filter((x) => x.list === 'osm').map((x) => x.b);
    answer(S1, 'b', osm.slice(0, 2));
    const r = cli(['score', dir(S1)]);
    expect(r).toMatchObject({ status: 0 });
    expect(r.out).toContain('198 of 200 right');
    expect(r.out).toMatch(/osm: \d+ read, 2 wrong/);
    expect(r.out).toMatch(/agent_site_about \| t .*hand_read_200.*\| t\s*$/m);
    expect(r.err).toContain(`ROLLED BACK: nothing recorded (database ${DB})`);
    expect(await gate()).toEqual({ enabled: false, evals: 0 });
    expect(cli(['score', dir(S1)]).status).toBe(0); // the same files again
    answer(S1, 'b', osm.slice(0, 3));
    for (const more of [[], ['--record']]) expect(cli(['score', dir(S1), ...more])).toMatchObject({ status: 1, err: expect.stringContaining('reader b changed after the first score') });
    expect(await gate()).toEqual({ enabled: false, evals: 0 });
    unfix(S1);
    expect(cli(['score', dir(S1)]).out).toMatch(/agent_site_about \| f .*\| f\s*$/m);
  }, 60_000);

  describe('with answers missing', () => {
    const cut = () => {
      answer(S1, 'b');
      const all = readFileSync(answers(S1, 'b'), 'utf8').trim().split('\n');
      writeFileSync(answers(S1, 'b'), `${all.slice(7).join('\n')}\n`);
      rmSync(join(loc, 'about-keys', `${S1}.answers.json`), { force: true });
      return all.slice(0, 7).map((l) => (JSON.parse(l) as { item: string }).item);
    };
    const nothingKept = async () => {
      expect(readdirSync(join(loc, 'about-keys')).filter((f) => f.endsWith('.answers.json'))).toEqual([]);
      expect(await gate()).toEqual({ enabled: false, evals: 0 });
    };

    it('is refused, naming how many and the first few, and remembers nothing; so is an item not in the sample', async () => {
      const gone = cut();
      const r = cli(['score', dir(S1)]);
      expect(r).toMatchObject({ status: 1, out: '' });
      expect(r.err).toContain('reader b: no answer for 7 of 200 items');
      expect(gone.filter((id) => r.err.includes(id))).toHaveLength(5);
      answer(S1, 'b');
      writeFileSync(answers(S1, 'b'), `${readFileSync(answers(S1, 'b'), 'utf8')}{"item":"b00000000","q1":"yes","q2":"no"}\n`);
      for (const more of [[], ['--allow-missing']]) {
        const x = cli(['score', dir(S1), ...more]);
        expect(x).toMatchObject({ status: 1, out: '' });
        expect(x.err).toMatch(/reader b: 1 line .*\n.*b00000000/);
      }
      await nothingKept();
    }, 60_000);

    it('runs dry with --allow-missing, counts them as wrong and fixes no hash', async () => {
      cut();
      const r = cli(['score', dir(S1), '--allow-missing']);
      expect(r.status).toBe(0);
      expect(r.out).toContain('193 of 200 right');
      expect(r.err).toContain('ROLLED BACK');
      await nothingKept();
    }, 60_000);

    it('is never recorded, with the flag or without', async () => {
      cut();
      for (const more of [[], ['--allow-missing']]) {
        expect(cli(['score', dir(S1), '--record', ...more])).toMatchObject({ status: 1, out: '', err: expect.stringContaining('no answer for 7 of 200') });
      }
      await nothingKept();
      answer(S1, 'b', key(S1).items.filter((x) => x.list === 'osm').slice(0, 3).map((x) => x.b));
    }, 60_000);
  });

  it('refuses settings that would send the verdict elsewhere, and lists that changed', async () => {
    expect(cli(['score', dir(S1), '--record'], { LOC_GATE_ROLLBACK: '1' }).err).toContain('do not go together');
    expect(cli(['score', dir(S1)], { LOC_GATE_DB: 'deshmap_test' }).err).toContain('LOC_GATE_DB');
    await db`update app.loc_gate set threshold = jsonb_set(threshold, '{lists}', '["nsdi","osm"]') where method = 'agent_site_about'`;
    expect(cli(['score', dir(S1), '--record']).err).toContain('takes a new sample');
    expect(sample('dm-about-read-4').err).toContain('dghs_loc');
    await db`update app.loc_gate set threshold = jsonb_set(threshold, '{lists}', '["nsdi","osm","dghs_loc"]') where method = 'agent_site_about'`;
    expect(await gate()).toEqual({ enabled: false, evals: 0 });
  }, 60_000);

  it('records a failing read and leaves the gate closed, once; a passing second read opens it', async () => {
    expect(cli(['score', dir(S1), '--record'])).toMatchObject({ status: 0, err: expect.stringContaining(`recorded in ${DB}, not live`) });
    expect(await gate()).toEqual({ enabled: false, evals: 1 });
    expect(cli(['score', dir(S1), '--record']).err).toContain('already recorded');
    // a folder that knows nothing of the first read: the database does
    expect(cli(['sample', '--seed', S1, '--exclude', exclude, '--dir', 'loc-about-other']).err).toContain('already recorded');
    expect(cli(['sample', '--seed', S2, '--exclude', exclude, '--dir', 'loc-about-other']).err).toContain('its key is not in');

    expect(sample(S2).out).toMatch(new RegExp(`the sample ${S1} \\(200 items\\): 200 \\(dghs_loc \\d+, nsdi \\d+, osm \\d+\\) would-draw items left out`));
    const first = new Set(key(S1).items.map((x) => x.record_id));
    expect(key(S2).items.filter((x) => first.has(x.record_id))).toEqual([]);
    answer(S2, 'a');
    answer(S2, 'b');
    // the first read's row gone, or a passing one: the second cannot be recorded
    await db`update app.loc_gate_eval set method = 'agent_site'`;
    expect(cli(['score', dir(S2), '--record']).err).toContain('not recorded');
    await db`update app.loc_gate_eval set method = 'agent_site_about', passed = true`;
    expect(cli(['score', dir(S2), '--record']).err).toContain('which passed');
    expect(await gate()).toEqual({ enabled: false, evals: 1 });
    await db`update app.loc_gate_eval set passed = false`;
    expect(cli(['score', dir(S2), '--record']).status).toBe(0);
    expect(await gate()).toEqual({ enabled: true, evals: 2 });
    const [e] = await db`select n_eval, n_hit, detail from app.loc_gate_eval order by eval_id desc limit 1`;
    expect(e).toMatchObject({ n_eval: 200, n_hit: 200 });
    expect(Object.keys((e.detail as { strata: object }).strata).sort()).toEqual(['dghs_loc', 'nsdi', 'osm']);
    const sha = (h: string) => createHash('sha256').update(readFileSync(answers(S2, h))).digest('hex');
    expect(e.detail).toMatchObject({ seed: S2, answers_sha256: { a: sha('a'), b: sha('b') } });
  }, 120_000);

  it('takes another size and seed on a test database only', () => {
    const r = sample('dry-run', '--n', '60', '--floor', '10');
    expect(r).toMatchObject({ status: 0, err: '' });
    expect(key('dry-run').items).toHaveLength(60);
  }, 60_000);
});
