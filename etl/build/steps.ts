// What each build step reads, makes and changes, worked out from its SQL. `etl/refresh.sh from NN`
// skips the steps before NN and reuses what they left; etl/build/from.sh holds, written out, which
// tables those steps leave for the later ones and how each is brought back. steps.test.ts holds
// that table to what this reads from the SQL, so a step that starts reading another table, or
// changing one, cannot be skipped by `from` without the table saying so.
//
// The reading is deliberately simple and errs towards "needed": every table a statement names is
// read, every insert/update/delete/alter/truncate changes its target, a drop or a plain create makes
// it, and a function the build itself defines counts as its body wherever it is called.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Schemas whose tables the build reads or writes. */
const REF = /\b(bld|pub_next|pub|src|gz|app)\.([a-z_][a-z0-9_]*)\b(?!\s*\()/g;
const CALL = /\b(etl|bld|app|public|pg_temp)\.([a-z_][a-z0-9_]*)\s*\(/g;
const TABLE = String.raw`((?:bld|pub_next|pub|src|gz|app)\.[a-z_][a-z0-9_]*)`;

export type Effects = {
  /** bld / pub_next tables the step reads or changes as an earlier step left them */
  needs: Set<string>;
  /** the subset of `needs` the step changes in place (rows, columns or the table itself) */
  changes: Set<string>;
  /** bld / pub_next tables the step makes afresh (dropped or created before any other use) */
  makes: Set<string>;
  /** inputs from outside the build: `src`, `gz`, `app.<table>`, `gate:<method>` */
  outside: Set<string>;
};

type Event = { table: string; kind: 'read' | 'change' | 'make' };

/** The SQL without `--` comments (not inside a quoted string) and with the psql variables of
 * 37_compound.sql / 37_rhd.sql (:b, :pn, :sx, :gzs) written as the schemas they default to. */
export function normalise(sql: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (inString) {
      out += c;
      if (c === "'") inString = false;
      continue;
    }
    if (c === "'") {
      inString = true;
      out += c;
      continue;
    }
    if (c === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      out += '\n';
      continue;
    }
    out += c;
  }
  return out
    .replace(/:b\./g, 'bld.')
    .replace(/:pn\./g, 'pub_next.')
    .replace(/:sx\./g, 'src.')
    .replace(/:gzs\./g, 'gz.')
    .toLowerCase();
}

/** Statements of normalised SQL: split at `;` outside strings and dollar quotes, and at psql's
 * backslash commands (`\if`, `\echo`, `\gset` …), which are dropped. */
export function statements(sql: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inString = false;
  let dollar: string | null = null;
  const push = () => {
    const s = cur.replace(/\s+/g, ' ').trim();
    if (s) out.push(s);
    cur = '';
  };
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (inString) {
      cur += c;
      if (c === "'") inString = false;
      continue;
    }
    if (c === "'") {
      inString = true;
      cur += c;
      continue;
    }
    if (c === '$') {
      const m = /^\$([a-z_][a-z0-9_]*)?\$/.exec(sql.slice(i));
      if (m) {
        if (dollar === null) dollar = m[0];
        else if (dollar === m[0]) dollar = null;
        cur += m[0];
        i += m[0].length - 1;
        continue;
      }
    }
    if (dollar !== null) {
      cur += c;
      continue;
    }
    if (c === ';') {
      push();
      continue;
    }
    if (c === '\\') {
      push();
      while (i < sql.length && sql[i] !== '\n') i++;
      continue;
    }
    cur += c;
  }
  push();
  return out;
}

export type FunctionBody = { body: string; mutatesArg: boolean };

/** Functions the build defines (`create or replace function schema.name … as $tag$ … $tag$`). A
 * function that alters or updates the table it is given as text (etl.loc_hash_candidates) changes
 * whatever table its caller names. */
export function functionBodies(sql: string): Map<string, FunctionBody> {
  const out = new Map<string, FunctionBody>();
  const re = /create (?:or replace )?function ((?:etl|bld|app|public|pg_temp)\.[a-z_][a-z0-9_]*)\s*\([\s\S]*?\bas\s+(\$[a-z_0-9]*\$)([\s\S]*?)\2/g;
  for (const m of normalise(sql).matchAll(re)) {
    const body = m[3];
    const mutatesArg = /execute\s+format\s*\(\s*'\s*(alter table|update|insert into|delete from|truncate)\s+%[si]/.test(body);
    const prev = out.get(m[1]);
    out.set(m[1], { body: (prev ? prev.body + ';\n' : '') + body, mutatesArg: mutatesArg || !!prev?.mutatesArg });
  }
  return out;
}

function statementEvents(stmt: string, fns: Map<string, FunctionBody>, gates: string[], outside: Set<string>, depth: number): Event[] {
  // (inside a function body the first statement follows `begin`, others `then` or `else`)
  const st = stmt.replace(/^(?:(?:declare|begin|then|else|elsif|loop|end if|end loop)\s+)+/, '');
  if (/^create (or replace )?(function|procedure|trigger|type|schema|extension|aggregate)\b/.test(st)) return [];
  // (a view of the build's own is made by the step, and reads what it selects from whenever it is read)
  if (/^create (or replace )?view /.test(st) && !new RegExp(String.raw`^create (?:or replace )?view (bld|pub_next)\.`).test(st)) return [];
  if (/^drop (schema|view|function|procedure|index|type|trigger)\b/.test(st)) return [];
  if (/^(analyze|vacuum|comment on|set|reset|begin|commit|rollback)\b/.test(st)) return [];

  const ev: Event[] = [];
  let made: string | null = null;
  const drop = new RegExp(String.raw`^drop table (?:if exists )?(.*?)(?: cascade)?$`).exec(st);
  if (drop) {
    for (const t of drop[1].split(',').map((x) => x.trim())) if (/^(bld|pub_next)\./.test(t)) ev.push({ table: t, kind: 'make' });
    return ev;
  }
  const create = new RegExp(String.raw`^create (?:or replace )?(?:unlogged )?(?:table|view) (if not exists )?${TABLE}`).exec(st);
  if (create && !create[1]) {
    made = create[2];
    ev.push({ table: made, kind: 'make' });
  }

  for (const m of st.matchAll(REF)) {
    const t = `${m[1]}.${m[2]}`;
    if (t === made) continue;
    if (m[1] === 'bld' || m[1] === 'pub_next') ev.push({ table: t, kind: 'read' });
    else if (m[1] === 'src' || m[1] === 'gz') outside.add(m[1]);
    else if (m[1] === 'app' && t !== 'app.loc_gate') outside.add(t);
  }
  // A gate read by its name is that gate; one read by a name the query works out (36_locate.sql:
  // `method = a.coords_gate`), or with no name at all, may be any gate.
  if (/\bapp\.loc_gate\b/.test(st)) {
    for (const g of gates) if (st.includes(`'${g}'`)) outside.add(`gate:${g}`);
    const named = [...st.matchAll(/\bmethod\s*=\s*(\S+)/g)];
    if (named.length === 0 || named.some((m) => !/^('|case\b)/.test(m[1]))) outside.add('gate:*');
  }

  const writes = new RegExp(String.raw`\b(?:insert into|update(?: only)?|delete from(?: only)?|truncate(?: table)?|alter table(?: if exists)?(?: only)?)\s+${TABLE}`, 'g');
  for (const m of st.matchAll(writes)) if (/^(bld|pub_next)\./.test(m[1]) && m[1] !== made) ev.push({ table: m[1], kind: 'change' });

  for (const m of st.matchAll(CALL)) {
    const f = fns.get(`${m[1]}.${m[2]}`);
    if (!f || depth > 6) continue;
    if (f.mutatesArg) {
      // the table is the call's text argument: 'pub_next.loc_candidate'
      const arg = new RegExp(String.raw`${m[1]}\.${m[2]}\s*\(\s*'${TABLE}'`).exec(st);
      if (arg && /^(bld|pub_next)\./.test(arg[1])) ev.push({ table: arg[1], kind: 'change' });
    }
    for (const s of statements(f.body)) ev.push(...statementEvents(s, fns, gates, outside, depth + 1));
  }
  return ev;
}

/** The effects of one step file's SQL. `fns`: every function the build defines; `gates`: the
 * location gates' method names (app.loc_gate). */
export function stepEffects(sql: string, fns: Map<string, FunctionBody>, gates: string[]): Effects {
  const eff: Effects = { needs: new Set(), changes: new Set(), makes: new Set(), outside: new Set() };
  const seen = new Map<string, 'input' | 'made'>();
  for (const st of statements(normalise(sql))) {
    for (const e of statementEvents(st, fns, gates, eff.outside, 0)) {
      const state = seen.get(e.table);
      if (state === undefined) {
        seen.set(e.table, e.kind === 'make' ? 'made' : 'input');
        if (e.kind === 'make') eff.makes.add(e.table);
        else eff.needs.add(e.table);
        if (e.kind === 'change') eff.changes.add(e.table);
      } else if (state === 'input' && e.kind !== 'read') {
        // changed, or dropped and made again: either way no longer as the earlier step left it
        eff.changes.add(e.table);
      }
    }
  }
  return eff;
}

export type Step = { name: string; effects: Effects };

/** How `from NN` brings back each table the steps before NN leave for the steps from NN on:
 *  copy    a pub_next table no step from NN on changes: copied from the live pub
 *  reuse   a bld table no step from NN on changes: used as it is
 *  keep    a table a step from NN on changes: restored from the copy the build kept before NN
 *          (bld.keep<NN>_<schema>_<table>) */
export type StartPlan = { copy: string[]; reuse: string[]; keep: string[] };

export function startPlan(steps: Step[], start: string): StartPlan {
  const before = steps.filter((s) => s.name.slice(0, 2) < start);
  const after = steps.filter((s) => s.name.slice(0, 2) >= start);
  const fromEarlier = new Set(before.flatMap((s) => [...s.effects.makes, ...s.effects.needs]));
  const madeLater = new Set(after.flatMap((s) => [...s.effects.makes]));
  // (every pub_next table an earlier step makes is part of the result, read later or not, unless
  // a later step makes it again)
  const needed = new Set<string>([...fromEarlier].filter((t) => t.startsWith('pub_next.') && !madeLater.has(t)));
  const madeSoFar = new Set<string>();
  for (const s of after) {
    for (const t of s.effects.needs) if (!madeSoFar.has(t) && fromEarlier.has(t)) needed.add(t);
    for (const t of s.effects.makes) madeSoFar.add(t);
  }
  const changedLater = new Set(after.flatMap((s) => [...s.effects.changes, ...s.effects.makes]));
  const plan: StartPlan = { copy: [], reuse: [], keep: [] };
  for (const t of [...needed].sort()) {
    if (changedLater.has(t)) plan.keep.push(t);
    else if (t.startsWith('pub_next.')) plan.copy.push(t);
    else plan.reuse.push(t);
  }
  return plan;
}

/** The files build.sh runs before the steps that define rules the steps call. */
export const PRELUDE = ['00_rules.sql', 'loc_agent_rules.sql', 'hooks/site_place_key.sql', 'hooks/site_confirm.sql'];

/** The location gates' names, from the migrations that add them to app.loc_gate. */
export function gateNames(migrationsDir: string): string[] {
  const out = new Set<string>();
  for (const f of readdirSync(migrationsDir).sort()) {
    const t = readFileSync(join(migrationsDir, f), 'utf8');
    if (t.includes('insert into app.loc_gate')) for (const m of t.matchAll(/^\s*\('([a-z_]+)',\s*\d+\s*,/gm)) out.add(m[1]);
  }
  return [...out].sort();
}

/** Every step of etl/build in the order build.sh runs them, read from their SQL; first the place
 * spine (etl/places/run.sh, or places_copy.sql), which makes the place tables from src. */
export function loadSteps(buildDir: string, migrationsDir: string): Step[] {
  const files = readdirSync(buildDir).filter((f) => /^\d\d_.*\.sql$/.test(f) && f !== '00_rules.sql').sort();
  const fns = new Map<string, FunctionBody>();
  for (const f of [...PRELUDE, ...files]) for (const [k, v] of functionBodies(readFileSync(join(buildDir, f), 'utf8'))) fns.set(k, v);
  const gates = gateNames(migrationsDir);
  // (what etl/places/swap.sql renames into pub_next; road_unit since card RD1)
  const places: Step = {
    name: '00_places',
    effects: {
      needs: new Set(),
      changes: new Set(),
      makes: new Set(['pub_next.place', 'pub_next.place_alias', 'pub_next.road', 'pub_next.road_unit']),
      outside: new Set(['src']),
    },
  };
  return [
    places,
    ...files.map((f) => ({ name: f.replace(/\.sql$/, ''), effects: stepEffects(readFileSync(join(buildDir, f), 'utf8'), fns, gates) })),
  ];
}

/** The table etl/build/from.sh holds, as it should read for these steps and starts. */
export function renderTable(steps: Step[], starts: string[]): string {
  const lines: string[] = [];
  const add = (head: string, items: Iterable<string>) => {
    const list = [...items].sort();
    if (list.length) lines.push(`${head} ${list.join(' ')}`);
  };
  // every step by name, so that from.sh can refuse a step file the table was not made with
  lines.push(`steps ${steps.map((s) => s.name).join(' ')}`);
  for (const s of steps) {
    add(`${s.name} needs`, s.effects.needs);
    add(`${s.name} changes`, s.effects.changes);
    add(`${s.name} outside`, s.effects.outside);
  }
  for (const n of starts) {
    const p = startPlan(steps, n);
    add(`start ${n} copy`, p.copy);
    add(`start ${n} keep`, p.keep);
    add(`start ${n} reuse`, p.reuse);
  }
  return lines.join('\n');
}

/** The table between the markers in etl/build/from.sh, and the starts it names. */
export function declaredTable(fromSh: string): { table: string; starts: string[] } {
  const m = /^STEP_TABLE="\$\(cat <<'TABLE'\n([\s\S]*?)\nTABLE\n\)"$/m.exec(fromSh);
  if (!m) throw new Error('etl/build/from.sh: no STEP_TABLE block');
  const table = m[1].trim();
  const starts = [...new Set([...table.matchAll(/^start (\d\d) /gm)].map((x) => x[1]))];
  return { table, starts };
}

// `pnpm exec tsx etl/build/steps.ts`: the table for the starts etl/build/from.sh names, to paste
if (import.meta.url === `file://${process.argv[1]}`) {
  const here = new URL('.', import.meta.url).pathname;
  const { starts } = declaredTable(readFileSync(join(here, 'from.sh'), 'utf8'));
  console.log(renderTable(loadSteps(here, join(here, '../../db/migrations')), starts));
}
