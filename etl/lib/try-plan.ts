// The SQL side of etl/try.sh: one build step run on private schemas instead of pub_next, bld and
// etl, so a rule change can be tried without a refresh and without touching the live build.
//
//   tsx etl/lib/try-plan.ts rewrite <tag> <files…>    the files, every pub_next / bld / etl moved to the tag's schemas
//                                                    (a build step after the first file: its functions only)
//   tsx etl/lib/try-plan.ts functions <tag> <steps…>   the functions those build steps define, rewritten
//   tsx etl/lib/try-plan.ts tables <tag> <step> <rule files…>   what to put in the private schemas first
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
function statements(sql: string): string[] {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^[ \t]*\\[^\n]*$/gm, ';')
    .replace(/\\gset\b[^\n]*/g, ';')
    .split(';')
    .map((x) => x.replace(/\s+/g, ' ').trim().toLowerCase())
    .filter(Boolean);
}

const ident = String.raw`[a-z_][a-z0-9_]*`;
const qname = String.raw`${ident}\.${ident}`;
// The statement forms that change a table, each followed by the table(s) it changes. A list
// ("drop table a, b", "analyze a, b", "truncate a, b") names several.
const WRITE = new RegExp(
  String.raw`\b(insert into|update(?: only)?|delete from(?: only)?|truncate(?: table)?(?: only)?|alter table(?: if exists)?(?: only)?` +
    String.raw`|drop table(?: if exists)?|create (?:unlogged )?table(?: if not exists)?|create (?:unique )?index(?: concurrently)?(?: if not exists)?(?: ${ident})? on(?: only)?` +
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

/** Statements that would change a live schema even after the rewrite (a write into pub, src, gz,
 *  app or public, or a schema-level change of one): try.sh refuses to run a step that has any. */
export function liveWrites(sqlTexts: string[]): string[] {
  const live = /^(pub|src|gz|app|public)\./;
  const out: string[] = [];
  for (const text of sqlTexts) {
    for (const st of statements(text)) {
      if (/\b(drop|alter|create) schema(?: if (?:not )?exists)? (pub|src|gz|app|public)\b/.test(st)) out.push(st.slice(0, 200));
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
  const texts = files.map((f, i) => {
    const t = rewriteSchemas(readFileSync(f, 'utf8'), s);
    return i > 0 && /(^|\/)\d\d_[a-z0-9_]+\.sql$/.test(f) ? stepFunctions(t).join('\n\n') : t;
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
  } else if (cmd === 'unsafe') {
    for (const st of liveWrites(texts)) process.stdout.write(`${st}\n`);
  } else {
    process.stderr.write('usage: try-plan.ts rewrite|functions|tables|unsafe <tag> <files…>\n');
    process.exit(2);
  }
}
