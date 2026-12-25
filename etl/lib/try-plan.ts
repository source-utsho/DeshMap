// The SQL side of etl/try.sh: one build step run on private schemas instead of pub_next, bld and
// etl, so a rule change can be tried without a refresh and without touching the live build.
//
//   tsx etl/lib/try-plan.ts rewrite <tag> <files…>    the files, every pub_next / bld / etl moved to the tag's schemas
//                                                    (a build step after the first file: its functions only)
//   tsx etl/lib/try-plan.ts functions <tag> <steps…>   the functions those build steps define, rewritten
//   tsx etl/lib/try-plan.ts tables <tag> <step> <rule files…>   what to put in the private schemas first
//   tsx etl/lib/try-plan.ts later <tag> <step> <rule files…> -- <later steps…>   what the later steps
//                                                    did to the seeds, and the deletes that undo it
//   tsx etl/lib/try-plan.ts unsafe <tag> <files…>     statements that would still change a live schema (must be none)
//
// Live pub, src, gz, app and public keep their names: the step reads them as the build does.

import { readFileSync } from 'node:fs';

export type TrySchemas = { pub: string; bld: string; etl: string };

/** The private schemas of a try tag: try_<tag>_pub stands for pub_next, and so on. */
export function trySchemas(tag: string): TrySchemas {
  if (!/^[a-z][a-z0-9]{0,20}$/.test(tag)) throw new Error('the try tag is lower-case letters and digits, starting with a letter');
  return { pub: `try_${tag}_pub`, bld: `try_${tag}_bld`, etl: `try_${tag}_etl` };
}

/** The step's SQL with every pub_next, bld and etl, as a whole word anywhere (names, strings,
 *  `create schema bld`, `nspname = 'etl'`), replaced by the private schema. A whole-word rewrite
 *  leaves no way to name a live build schema by accident; comments change too, which is harmless.
 *  37_rhd.sql and 37_compound.sql name their schemas through psql variables (:b., :pn.): those
 *  are spelled out first, so they are rewritten and seen like the rest. */
export function rewriteSchemas(sql: string, s: TrySchemas): string {
  return sql
    .replace(/(?<![:\w]):b\./g, 'bld.')
    .replace(/(?<![:\w]):pn\./g, 'pub_next.')
    .replace(/\bpub_next\b/g, s.pub)
    .replace(/\bbld\b/g, s.bld)
    .replace(/\betl\b/g, s.etl);
}

// Comments out, then statements split on ";". A ";" inside a function body splits the body into
// its own statements, which is what the search for writes wants. A psql command (a line starting
// with a backslash, or a query ended by \gset) ends a statement too, so "\if …" lines are not
// read as the start of the next one.
// The first statement of a function body is read as itself, not as part of "create function …
// as $f$ begin", so a drop or a delete there counts like one outside a function.
function statements(sql: string, keepCase = false): string[] {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^[ \t]*\\[^\n]*$/gm, ';')
    .replace(/\\gset\b[^\n]*/g, ';')
    .split(';')
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .map((x) => x.replace(/^create (?:or replace )?function [\s\S]*? as \$\w*\$ ?/i, ''))
    .map((x) => x.replace(/^(?:(?:declare|begin|then|else|elsif|loop|end if|end loop)\b ?)+/i, ''))
    .map((x) => (keepCase ? x : x.toLowerCase()))
    .filter(Boolean);
}

const ident = String.raw`[a-z_][a-z0-9_]*`;
const qname = String.raw`${ident}\.${ident}`;
// The statement forms that change a table or another object, each followed by what it changes. A
// list ("drop table a, b", "analyze a, b", "truncate a, b") names several.
const OBJ = String.raw`(?:table|index|view|materialized view|sequence|function)`;
const WRITE = new RegExp(
  String.raw`\b(insert into|update(?: only)?|delete from(?: only)?|truncate(?: table)?(?: only)?|alter ${OBJ}(?: if exists)?(?: only)?` +
    String.raw`|drop ${OBJ}(?: concurrently)?(?: if exists)?|create (?:unlogged )?table(?: if not exists)?|create (?:unique )?index(?: concurrently)?(?: if not exists)?(?: ${ident})? on(?: only)?` +
    String.raw`|create (?:or replace )?(?:view|materialized view|sequence|function)(?: if not exists)?` +
    String.raw`|analy[sz]e(?: verbose)?|vacuum(?: \w+)*|comment on (?:table|column)|cluster(?: verbose)?|copy|merge into|refresh materialized view(?: concurrently)?` +
    String.raw`|into)\s+((?:${qname}(?:\s*,\s*)?)+)`,
  'g',
);
const MADE = /^(drop table|create (?:unlogged )?table(?! if not exists))/;

export type TableUse = { schema: 'pub' | 'bld'; table: string; written: boolean; made: boolean };

/** Every table of the private pub and bld the SQL names, and how: written (changed by some
 *  statement) or only read; made (its first mention drops or creates it, so the live copy is not
 *  needed). try.sh copies every table that is not made (a plain copy, never a view of the live one). */
export function tableUses(sqlTexts: string[], s: TrySchemas): TableUse[] {
  const uses = new Map<string, TableUse>();
  const key = (schema: string, table: string) => `${schema}.${table}`;
  const kind = (schema: string): 'pub' | 'bld' | null => (schema === s.pub ? 'pub' : schema === s.bld ? 'bld' : null);
  for (const text of sqlTexts) {
    for (const st of statements(text)) {
      const writes = new Set<string>();
      for (const m of st.matchAll(WRITE)) {
        for (const q of (m[2] ?? '').split(',').map((x) => x.trim()).filter(Boolean)) writes.add(q);
      }
      const made = MADE.test(st);
      for (const m of st.matchAll(new RegExp(String.raw`\b(${ident})\.(${ident})\b`, 'g'))) {
        const k = kind(m[1] as string);
        if (!k) continue;
        const table = m[2] as string;
        const q = `${m[1]}.${table}`;
        const u = uses.get(key(k, table));
        if (!u) uses.set(key(k, table), { schema: k, table, written: writes.has(q), made: made && writes.has(q) });
        else if (writes.has(q)) u.written = true;
      }
    }
  }
  return [...uses.values()].sort((a, b) => key(a.schema, a.table).localeCompare(key(b.schema, b.table)));
}

/** Statements that would change a live schema even after the rewrite (a write, truncate, or a
 *  table, index, view, sequence or function made, changed or dropped in pub, src, gz, app or
 *  public; a grant on one; a schema-level change of one): try.sh refuses to run a step that has any.
 *  Truncate and DDL leave the row counters try.sh checks afterwards untouched, so this is their guard. */
export function liveWrites(sqlTexts: string[]): string[] {
  const live = /^(pub|src|gz|app|public)\./;
  const out: string[] = [];
  for (const text of sqlTexts) {
    // (statements() reads a function's body without its "create function" head: the head is checked here)
    const flat = text.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    for (const m of flat.matchAll(/\bcreate (?:or replace )?function (pub|src|gz|app|public)\.[a-z0-9_]+/g)) out.push(m[0]);
    for (const st of statements(text)) {
      if (/\b(drop|alter|create) schema(?: if (?:not )?exists)? (pub|src|gz|app|public)\b/.test(st)) out.push(st.slice(0, 200));
      if (/\b(grant|revoke)\b.*\bon\b(?: table| schema| all \w+ in schema| function| sequence)? (pub|src|gz|app|public)\b/.test(st)) out.push(st.slice(0, 200));
      for (const m of st.matchAll(WRITE)) {
        // (a bare "into" also catches plpgsql's "select … into var": never schema-qualified)
        const targets = (m[2] ?? '').split(',').map((x) => x.trim());
        if (targets.some((t) => live.test(t))) out.push(st.slice(0, 200));
      }
    }
  }
  return [...new Set(out)];
}

/** The function definitions in a build step (35_sharpen.sql defines etl.read_place, which step 36
 *  calls; 60_firm_office.sql etl.firm_key): try.sh loads those of every other step with the rules,
 *  so a step that calls one finds it in the private etl. */
export function stepFunctions(sql: string): string[] {
  const out: string[] = [];
  const head = /create (?:or replace )?function [a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*\s*\(/gi;
  for (const m of sql.matchAll(head)) {
    const rest = sql.slice(m.index);
    // the body is dollar-quoted: from the first $tag$ after the head to the same tag again
    const open = /\$([a-z_]*)\$/i.exec(rest);
    if (!open) continue;
    const close = rest.indexOf(open[0], open.index + open[0].length);
    if (close < 0) continue;
    const end = rest.indexOf(';', close + open[0].length);
    if (end < 0) continue;
    out.push(rest.slice(0, end + 1));
  }
  return out;
}

export type LaterEffect =
  /** a later step clears the rows it adds to the table (`delete from … where method …`):
   *  the same delete brings the seed back to what the step under trial finds in a build */
  | { kind: 'undo'; table: string; step: string; sql: string }
  /** a later step changes the table in a way the seed cannot be taken back from */
  | { kind: 'kept'; table: string; step: string; what: string };

/** The marks an in-place change leaves, so try.sh can say how many seeded rows carry it:
 *  hooks/site_confirm.sql (step 38) writes `how.confirm` into every row it changes, and only step 36
 *  sets `corroborated_by`. */
export const IN_PLACE_MARK: Record<string, Record<string, string>> = {
  record_place: { '36_locate': 'corroborated_by is not null', '38_site_confirm': "how ? 'confirm'" },
};

/** What the steps after the one under trial do to the tables it is seeded with. The seeds are the
 *  live tables after the whole build, so rows a later step added would be input the step never
 *  sees in a build (on 25 Dec 2026 step 36 tried on such a seed made 930 fewer site items). Every
 *  step that adds rows to a shared table first deletes its own rows by method (`delete from … where
 *  method in (…)`, the methods only it writes); those deletes undo the later step's rows. Anything else a later step does (an update in place, rows added or
 *  removed without such a delete, the table remade) cannot be undone and is reported. A table the
 *  step under trial drops or creates itself is skipped: it does not depend on the seed.
 *  `target` is the step's SQL and the rule texts it calls; `later` each later step with the rule
 *  texts it calls. */
export function laterEffects(target: string[], later: { step: string; texts: string[] }[], s: TrySchemas): LaterEffect[] {
  const name = (u: TableUse) => `${u.schema === 'pub' ? s.pub : s.bld}.${u.table}`;
  const remade = new Set<string>();
  for (const text of target) {
    for (const st of statements(text)) {
      if (!MADE.test(st)) continue;
      for (const m of st.matchAll(WRITE)) for (const q of (m[2] ?? '').split(',')) remade.add(q.trim());
    }
  }
  const seeded = new Set(tableUses(target, s).filter((u) => !u.made).map(name).filter((q) => !remade.has(q)));
  const out: LaterEffect[] = [];
  const seen = new Set<string>();
  const push = (e: LaterEffect) => {
    const k = JSON.stringify(e);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(e);
  };
  for (const { step, texts } of later) {
    const raw = texts.flatMap((t) => statements(t, true));
    const undone = new Set<string>();
    for (const rawSt of raw) {
      const st = rawSt.toLowerCase();
      for (const m of st.matchAll(WRITE)) {
        const verb = (m[1] ?? '').split(' ')[0] as string;
        // (an index, statistics or a comment change no rows)
        if (['analyze', 'analyse', 'vacuum', 'comment', 'cluster'].includes(verb) || /^create (unique )?index/.test(m[1] ?? '')) continue;
        for (const q of (m[2] ?? '').split(',').map((x) => x.trim())) {
          if (!seeded.has(q)) continue;
          if (verb === 'delete' && new RegExp(String.raw`^delete from ${q.replace('.', '\\.')} where method (=|in) `).test(st)) {
            undone.add(q);
            push({ kind: 'undo', table: q, step, sql: rawSt });
          } else if (!((verb === 'insert' || verb === 'copy' || verb === 'merge') && undone.has(q))) {
            // (an insert after the step's own delete by method adds only the rows that delete clears)
            const what =
              verb === 'update' ? 'changes rows in place'
              : verb === 'insert' || verb === 'copy' || verb === 'merge' || verb === 'into' ? 'adds rows it does not clear first'
              : verb === 'delete' || verb === 'truncate' ? 'removes rows'
              : 'alters or remakes the table';
            push({ kind: 'kept', table: q, step, what });
          }
        }
      }
    }
  }
  return out;
}

/** The rule files whose tables count for a step: those defining a function the step calls
 *  (hooks/site_confirm.sql writes bld.record_place, but only step 38 calls it). */
export function rulesCalled(step: string, rules: string[], s: TrySchemas): string[] {
  return rules.filter((r) => {
    const defined = [...r.matchAll(new RegExp(String.raw`create (?:or replace )?function ${s.etl}\.(${ident})\s*\(`, 'gi'))].map((m) => m[1]);
    return defined.some((f) => new RegExp(String.raw`\b${s.etl}\.${f}\s*\(`, 'i').test(step));
  });
}

if (process.argv[1] && /try-plan\.ts$/.test(process.argv[1])) {
  const [cmd, tag, ...files] = process.argv.slice(2);
  const s = trySchemas(tag ?? '');
  // another build step counts only for the functions it defines
  const cut = files.indexOf('--');
  const texts = (cut < 0 ? files : files.slice(0, cut)).map((f, i) => {
    const t = rewriteSchemas(readFileSync(f, 'utf8'), s);
    // (00_rules.sql is a rule file, read whole)
    return i > 0 && /(^|\/)(?!00_)\d\d_[a-z0-9_]+\.sql$/.test(f) ? stepFunctions(t).join('\n\n') : t;
  });
  if (cmd === 'functions') {
    // the functions the given build steps define, rewritten
    for (const f of files) process.stdout.write(stepFunctions(rewriteSchemas(readFileSync(f, 'utf8'), s)).join('\n\n') + '\n');
  } else if (cmd === 'rewrite') {
    process.stdout.write(texts.join('\n'));
  } else if (cmd === 'tables') {
    // the step first, then the rule files; one line per table: schema, table, written / read / none (made)
    const [step = '', ...rules] = texts;
    for (const u of tableUses([step, ...rulesCalled(step, rules, s)], s)) {
      process.stdout.write(`${u.schema}\t${u.table}\t${u.made ? 'none' : u.written ? 'written' : 'read'}\n`);
    }
  } else if (cmd === 'later') {
    // later <tag> <step> <rule and other-step files…> -- <later steps…>: one line per effect,
    // undo <table> <step> <delete statement> | kept <table> <step> <what> <where of IN_PLACE_MARK or ->
    const [step = '', ...rules] = texts;
    const later = files.slice(cut + 1).map((f) => {
      const t = rewriteSchemas(readFileSync(f, 'utf8'), s);
      return { step: f.replace(/^.*\//, '').replace(/\.sql$/, ''), texts: [t, ...rulesCalled(t, rules, s)] };
    });
    for (const e of laterEffects([step, ...rulesCalled(step, rules, s)], later, s)) {
      if (e.kind === 'undo') process.stdout.write(`undo\t${e.table}\t${e.step}\t${e.sql}\n`);
      else {
        const mark = IN_PLACE_MARK[e.table.replace(/^.*\./, '')]?.[e.step] ?? '-';
        process.stdout.write(`kept\t${e.table}\t${e.step}\t${e.what}\t${mark}\n`);
      }
    }
  } else if (cmd === 'unsafe') {
    for (const st of liveWrites(texts)) process.stdout.write(`${st}\n`);
  } else {
    process.stderr.write('usage: try-plan.ts rewrite|functions|tables|later|unsafe <tag> <files…>\n');
    process.exit(2);
  }
}
