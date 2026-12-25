// The rule of ./visible.ts holds only where it is used. This test reads the code, not the database:
// every query under src and worker that reads a post, a comment or a photo carries shownWhere() or
// commentShownWhere() itself, or stands in MAY_READ with the reason (docs/specs/network-3-posts, C36,
// C74; cards/00-build.md, item 17).

import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../../', import.meta.url);

/**
 * Queries that read posts without the rule, and why that shows nobody a post they may not see. Each
 * is named by a piece of its own text, so that the other queries of its file are still checked;
 * without one, every query of a file that no request runs. Keep it short: a line that is no longer
 * needed fails the last test below.
 */
const MAY_READ: { file: string; query?: string; why: string }[] = [
  { file: 'src/lib/posts/visible.ts', query: 'post_of_comment', why: 'the rule itself' },
  { file: 'src/lib/posts/testing.ts', why: 'test helpers: they find what a test made, to remove it' },
  { file: 'src/lib/posts/store.ts', query: 'and client_key = ', why: 'a second try of a member’s own post: its id and state, for that member alone' },
];

/** Files that build a table's name at run time, which this test cannot follow. */
const MAY_NAME_ANY_TABLE: Record<string, string> = {
  'src/lib/auth/testing/in-clear.ts': 'a test helper: it searches every column of every table for a value kept in clear',
};

/** The three tables in a place where a query reads them: from (but not `delete from`), join, using, or a list. */
const READS = /(?:(?<!\bdelete\s+)\bfrom\s+(?:only\s+)?|\bjoin\s+|\busing\s+|,\s*)app\.post(?:_comment|_photo)?\b/i;
const RULE = /\b(?:shownWhere|commentShownWhere)\(/;
const ANY_TABLE = /\bapp\.\$\{/;

/** The strings and templates of a file, each whole: a template with everything inside its ${…}. */
function strings(file: string, text: string): { line: number; text: string }[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: { line: number; text: string }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
      found.push({ line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, text: node.getText() });
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The queries of a file that read posts and do not carry the rule. */
const without = (file: string, text: string) => strings(file, text).filter((s) => READS.test(s.text) && !RULE.test(s.text));
const allowed = (file: string, query: string) => MAY_READ.some((e) => e.file === file && query.includes(e.query ?? ''));

const FILES = ['src', 'worker'].flatMap((dir) =>
  (readdirSync(new URL(`${dir}/`, ROOT), { recursive: true }) as string[])
    .filter((f) => /\.(?:[cm]?[jt]s|[jt]sx)$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => `${dir}/${f}`),
).map((file) => ({ file, text: readFileSync(new URL(file, ROOT), 'utf8') }));

describe('who may see a post is decided in one place', () => {
  it('every query that reads posts, comments or photos carries the rule', () => {
    const wrong = FILES.filter(({ text }) => text.includes('app.post')).flatMap(({ file, text }) =>
      without(file, text)
        .filter((q) => !allowed(file, q.text))
        .map((q) => `${file}:${q.line}`),
    );
    expect(wrong, 'put ${shownWhere(…)} or ${commentShownWhere(…)} in the same query, or name it in MAY_READ with the reason').toEqual([]);
  });

  it('no query builds the name of an app table, but where it is said why', () => {
    const wrong = FILES.filter(({ file, text }) => !(file in MAY_NAME_ANY_TABLE) && ANY_TABLE.test(text)).map(({ file }) => file);
    expect(wrong).toEqual([]);
  });

  it('every exception is still needed', () => {
    const textOf = (file: string) => FILES.find((f) => f.file === file)?.text ?? '';
    expect(MAY_READ.filter(({ file, query = '' }) => !without(file, textOf(file)).some((q) => q.text.includes(query)))).toEqual([]);
    expect(Object.keys(MAY_NAME_ANY_TABLE).filter((file) => !ANY_TABLE.test(textOf(file)))).toEqual([]);
  });
});

describe('the reading of the code itself', () => {
  const flagged = (code: string) => without('sample.ts', code).length;

  it('sees a read of each table, however it is written', () => {
    expect(flagged('sql`select body from app.post where post_id = ${id}`')).toBe(1);
    expect(flagged('sql`select 1 from app.account a\n  left join app.post_comment c on c.account_id = a.account_id`')).toBe(1);
    expect(flagged('sql`select 1 from pub.record r, app.post_photo f`')).toBe(1);
    expect(flagged('sql`delete from app.follow f using app.post p where p.page_id = f.target_id`')).toBe(1);
    expect(flagged('sql`update app.post p set like_count = (select count(*) from app.post_comment c)`')).toBe(1);
    expect(flagged("tx.unsafe('select body from app.post')")).toBe(1);
  });

  it('lets a query through that carries the rule, also in a part of it', () => {
    expect(flagged("sql`select body from app.post p where ${shownWhere('p')}`")).toBe(0);
    expect(flagged("sql`select p.*, ${shownWhere('p')} as shown from app.post p where p.post_id = ${id}`")).toBe(0);
    expect(flagged("sql`select 1 from app.post p where ${mine ? sql`p.account_id = ${me}` : shownWhere('p')}`")).toBe(0);
    expect(flagged("sql`select count(*) from app.post_comment c where ${commentShownWhere('c')}`")).toBe(0);
  });

  it('counts the rule only in the same query', () => {
    expect(flagged("const a = sql`select 1 from app.post p where ${shownWhere('p')}`; const b = sql`select body from app.post`")).toBe(1);
  });

  it('leaves writes, other tables and comments alone', () => {
    expect(flagged('sql`insert into app.post (post_id) values (${id})`')).toBe(0);
    expect(flagged('sql`update app.post set state = ${state} where post_id = ${id}`')).toBe(0);
    expect(flagged('sql`delete from app.post where post_id = ${id}`')).toBe(0);
    expect(flagged('sql`select n from app.post_tally join app.post_like using (post_id)`')).toBe(0);
    expect(flagged('// read from app.post\n/* join app.post_photo */ const x = 1;')).toBe(0);
  });
});
