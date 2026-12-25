// The rule of ./visible.ts holds only where it is used. This test reads the code, not the database:
// in every query under src and worker, each read of a post has a shownWhere() of its own and each read
// of a comment a commentShownWhere(), under the name the query gives the table, and each read of a
// photo the shownWhere() of its post; or the query stands in MAY_READ with the reason
// (docs/specs/network-3-posts, C36, C74; cards/00-build.md, item 17). So does every query that reads
// the clear photo beside a blurred one (C48), whatever rule it carries.
//
// What a text does not tell is left to whoever reads the query: whether the rule decides or is only
// read (`as shown`), and whether a photo belongs to the post whose rule stands there. Nor does this
// test see what no code here uses: a table named without its schema, a name put together in any way
// but `app.${…}`, `copy`, `merge`, and a view or function of the database that gives out posts.

import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../../', import.meta.url);

/**
 * Queries that read posts without the rule, or the clear photo beside a blurred one, and why that
 * shows nobody what they may not see. Each is named by a piece of its own text, so that the other
 * queries of its file are still checked; without one, every query of a file that no request runs.
 * Keep it short: a line that is no longer needed fails the last test below.
 */
const MAY_READ: { file: string; query?: string; why: string }[] = [
  { file: 'src/lib/posts/visible.ts', query: 'post_of_comment', why: 'the rule itself' },
  { file: 'src/lib/posts/testing.ts', why: 'test helpers: they find what a test made, to remove it' },
  { file: 'src/lib/posts/store.ts', query: 'and client_key = ', why: 'a second try of a member’s own post: its id and state, for that member alone' },
  { file: 'src/lib/posts/comments.ts', query: 'and client_key = ', why: 'a second try of a member’s own comment: its id, for that member alone' },
  { file: 'src/lib/posts/photos.ts', query: 'where account_id = ${accountId} and post_id is null', why: 'a member’s own uploads that are in no post yet: how many, for their limit' },
  { file: 'src/lib/posts/photos.ts', query: ' as waits', why: 'the worker that destroys files: whether an upload has been in no post for a day' },
];

/** Files that build a table's name at run time, which this test cannot follow. */
const MAY_NAME_ANY_TABLE: Record<string, string> = {
  'src/lib/auth/testing/in-clear.ts': 'a test helper: it searches every column of every table for a value kept in clear',
};

/** After an update or a delete: its `returning` gives words back, or a photo's file, or every column. Ids and counts are no words. */
const GIVES_WORDS = String.raw`(?=[\s\S]*\breturning\b(?:[^()]|\([^()]*\))*(?:\*|\b(?:body|title_bn|title_en|removed_note|stored_name)\b))`;
/**
 * The three tables in a place where a query reads them, with the word that follows (often the name the
 * query gives the table): after from (but not `delete from`), join, using or `table`; in a list or a
 * bracket; at the start of a string, which keeps the name for another query; and in a write that gives
 * words back.
 */
const READS = new RegExp(
  String.raw`(?:(?:(?<!\bdelete\s+)\bfrom|\bjoin|\busing|\btable|\b(?:update|delete\s+from)${GIVES_WORDS})\s+(?:only\s+)?|[,(\`'"]\s*)app\.(post|post_comment|post_photo)\b(?!\.)(?:\s+(?:as\s+)?(\w+))?`,
  'gi',
);
/** A write to the photos up to what it gives back: `clear_name` in it is set, not read. */
const PHOTO_WRITE = /\b(?:insert\s+into|update)\s+app\.post_photo\b(?:(?!\breturning\b)[^;])*/gi;
/** Every column of the photos, `clear_name` with them: `select *`, `f.*`, or the row itself made into json. */
const allColumns = (name = 'post_photo') =>
  new RegExp(String.raw`\bselect\s+\*\s+from\b[^()]*\bapp\.post_photo\b|\breturning\s+\*|\b(?:post_photo|${name})\.\*|_(?:agg|jsonb?)\(\s*${name}\b(?!\.)`, 'i');
const ANY_TABLE = /\bapp"?\."?\$\{/;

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

/** What a query reads with no rule of its own, in its own words (`from app.post p`), or `clear_name`. Empty when all is covered. */
function uncovered(query: string): string[] {
  const text = query.replace(/\\?"(\w+)\\?"/g, '$1'); // "app"."post" is app.post
  const reads = [...text.matchAll(READS)].map(([read, table, name]) => ({ read: read.trim(), table: table.toLowerCase(), name }));
  const readsOf = (table: string) => reads.filter((r) => r.table === table);
  /** The reads without a call of the rule. One call serves one read: that of the name it is given, the table's own where the query gives none. */
  const bare = (table: string, rule: string) => {
    const calls = [...text.matchAll(new RegExp(String.raw`\b${rule}\('?(\w+)'?\)`, 'g'))].map((m) => m[1]);
    return readsOf(table).filter(({ name }) => {
      const at = calls.indexOf(calls.includes(name) ? name : table);
      if (at >= 0) calls.splice(at, 1);
      return at < 0;
    });
  };
  const posts = bare('post', 'shownWhere');
  const photos = readsOf('post_photo').slice(readsOf('post').length - posts.length); // each goes with a post that is shown
  const clear = /\bclear_name\b/i.test(text.replace(PHOTO_WRITE, '')) || readsOf('post_photo').some(({ name }) => allColumns(name).test(text));
  const open = [...posts, ...bare('post_comment', 'commentShownWhere'), ...photos].map((r) => r.read);
  return clear ? [...open, 'clear_name'] : open;
}

/** The queries of a file that read posts without the rule, and what they read so. */
const without = (file: string, text: string) =>
  strings(file, text)
    .map((s) => ({ ...s, open: uncovered(s.text) }))
    .filter((s) => s.open.length > 0);
const allowed = (file: string, query: string) => MAY_READ.some((e) => e.file === file && query.includes(e.query ?? ''));

const FILES = ['src', 'worker'].flatMap((dir) =>
  (readdirSync(new URL(`${dir}/`, ROOT), { recursive: true }) as string[])
    .filter((f) => /\.(?:[cm]?[jt]s|[jt]sx)$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => `${dir}/${f}`),
).map((file) => ({ file, text: readFileSync(new URL(file, ROOT), 'utf8') }));

describe('who may see a post is decided in one place', () => {
  it('every read of a post, a comment or a photo has its own rule in the same query, and nobody reads the clear photo', () => {
    const wrong = FILES.filter(({ text }) => /\bapp\W{1,5}post|clear_name/i.test(text)).flatMap(({ file, text }) =>
      without(file, text)
        .filter((q) => !allowed(file, q.text))
        .map((q) => `${file}:${q.line}: ${q.open.join(' + ')}`),
    );
    expect(wrong, 'give each read its own ${shownWhere(…)} or ${commentShownWhere(…)} in the same query, or name the query in MAY_READ with the reason').toEqual([]);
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
  /** What a query reads without the rule. */
  const open = (code: string) => without('sample.ts', code).flatMap((q) => q.open);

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

  it('wants the rule of each read: another table’s, or the other half’s, does not do', () => {
    // The comments of a post that is shown, hidden and removed ones with them.
    expect(open("sql`select c.body from app.post_comment c join app.post p using (post_id) where c.post_id = ${id} and ${shownWhere('p')}`")).toEqual(['from app.post_comment c']);
    // A list with the number of comments: the rule on the posts alone, then on the comments alone.
    expect(open("sql`select p.body, (select count(*)::int from app.post_comment c where c.post_id = p.post_id) as comments from app.post p where ${shownWhere('p')}`")).toEqual(['from app.post_comment c']);
    expect(open("sql`select p.body, (select count(*)::int from app.post_comment c where c.post_id = p.post_id and ${commentShownWhere('c')}) as comments from app.post p`")).toEqual(['from app.post p']);
    // Two halves, the rule in one of them; under one name, too, and for photos.
    expect(open("sql`select p.body from app.post p where ${shownWhere('p')} union all select w.body from app.post w where w.page_id = ${id}`")).toEqual(['from app.post w']);
    expect(open("sql`select p.body from app.post p where ${shownWhere('p')} union all select p.body from app.post p where p.page_id = ${id}`")).toEqual(['from app.post p']);
    expect(open("sql`select f.photo_id from app.post_photo f join app.post p using (post_id) where ${shownWhere('p')} union all select f.photo_id from app.post_photo f`")).toEqual(['from app.post_photo f']);
    // The rule twice for one post, and never for the other; the same with photos.
    expect(open("sql`select q.body, ${shownWhere('p')} as shown from app.post p, app.post q where ${shownWhere('p')} or p.account_id = ${me}`")).toEqual([', app.post q']);
    expect(open("sql`select f.photo_id, ${shownWhere('p')} as shown from app.post_photo f join app.post p using (post_id) where ${shownWhere('p')} union all select g.photo_id, true from app.post_photo g`")).toEqual(['from app.post_photo g']);
  });

  it('lets a query through whose every read has its own', () => {
    expect(open("sql`select p.body, (select count(*)::int from app.post_comment c where c.post_id = p.post_id and ${commentShownWhere('c')}) as comments from app.post p where ${shownWhere('p')}`")).toEqual([]);
    expect(open("sql`select p.body from app.post p where ${shownWhere('p')} union all select p.body from app.post p where ${shownWhere('p')}`")).toEqual([]);
    expect(open("sql`select f.stored_name from app.post_photo f join app.post as post using (post_id) where f.photo_id = ${id} and (${shownWhere('post')} or post.account_id = ${me})`")).toEqual([]);
    expect(open("sql`select body from app.post where post_id = ${id} and ${shownWhere('post')}`")).toEqual([]);
  });

  it('sees a table’s name kept for another query', () => {
    expect(flagged('for (const table of [sql`app.post`, sql`app.post_comment`]) await sql`select body from ${table} where post_id = ${id}`')).toBe(2);
    expect(flagged("const FROM = sql`app.post p join app.account a using (account_id)`; const TABLE = 'app.post_photo';")).toBe(2);
  });

  it('sees the rarer ways to read a table, and quoted names', () => {
    expect(flagged('sql`table app.post`')).toBe(1);
    expect(flagged('sql`select p.body from (app.post p join app.account a using (account_id))`')).toBe(1);
    expect(flagged('sql`select body from "app"."post" where post_id = ${id}`')).toBe(1);
    expect(flagged('tx.unsafe("select body from \\"app\\".\\"post_comment\\"")')).toBe(1);
    expect(flagged("sql`select p.body from \"app\".\"post\" p where ${shownWhere('p')}`")).toBe(0);
    expect(ANY_TABLE.test('sql`select 1 from "app"."${table}"`')).toBe(true);
  });

  it('sees a write that gives words back, and leaves one that gives ids and counts', () => {
    expect(open('sql`update app.post set like_count = like_count + 1 where post_id = ${id} returning like_count, body`')).toEqual(['update app.post set']);
    expect(flagged('sql`delete from app.post_comment where comment_id = ${id} returning *`')).toBe(1);
    expect(flagged('sql`update app.post_photo set at_site = true where photo_id = ${id} returning stored_name`')).toBe(1);
    expect(flagged("sql`update app.post p set like_count = p.like_count + 1 where p.post_id = ${id} and ${shownWhere('p')} returning p.like_count, p.body`")).toBe(0);
    expect(flagged('sql`update app.post set like_count = like_count + 1 where post_id = ${id} returning like_count`')).toBe(0);
    expect(flagged('sql`with gone as (delete from app.post where post_id = ${id} returning post_id) insert into app.audit_log (body) select post_id from gone`')).toBe(0);
  });

  it('sees every read of the clear photo beside a blurred one, with the rule too, and leaves the writes', () => {
    const photo = (columns: string) => `sql\`select ${columns} from app.post_photo f join app.post p using (post_id) where f.photo_id = \${id} and \${shownWhere('p')}\``;
    expect(open(photo('f.stored_name'))).toEqual([]);
    for (const columns of ['f.stored_name, f.clear_name', 'coalesce(f.clear_name, f.stored_name) as file', 'f.*', '*', 'to_jsonb(f)', 'json_agg(f order by f.seq)']) expect(open(photo(columns)), columns).toEqual(['clear_name']);
    expect(open('const FILES = sql`f.stored_name, f.clear_name`')).toEqual(['clear_name']);
    expect(open('sql`update app.post_photo set clear_name = null where photo_id = ${id} returning clear_name`')).toEqual(['clear_name']);
    expect(open('sql`update app.post_photo set stored_name = clear_name, clear_name = null where photo_id = ${id}`')).toEqual([]);
    expect(open('sql`insert into app.post_photo (photo_id, stored_name, clear_name) values (${id}, ${name}, ${clear})`')).toEqual([]);
  });

  it('leaves writes, other tables and comments alone', () => {
    expect(flagged('sql`insert into app.post (post_id) values (${id})`')).toBe(0);
    expect(flagged('sql`update app.post set state = ${state} where post_id = ${id}`')).toBe(0);
    expect(flagged('sql`delete from app.post where post_id = ${id}`')).toBe(0);
    expect(flagged('sql`select n from app.post_tally join app.post_like using (post_id)`')).toBe(0);
    expect(flagged('// read from app.post\n/* join app.post_photo */ const x = 1;')).toBe(0);
  });
});
