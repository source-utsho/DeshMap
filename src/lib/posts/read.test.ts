// The SQL of read.ts, read as text: where exactly a photo was taken (`spot`) is opened by the
// moderator's console and by nothing else (docs/specs/network-3-posts, C12, C14), and the clear
// picture kept beside a blurred one is served to the moderator alone (C48). So no read of a screen
// names either column, or a whole row that would hold them. And the titles of a post's page are the
// ones the page itself shows.

import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { workHeadline } from '@/components/work/WorkCard';
import { LANGS } from '../i18n';

vi.mock('../db', () => ({ sql: () => Promise.resolve([]) }));
const { photoVersion, workTitle } = await import('./read');

/** The strings and templates of a file, without its comments. */
function strings(text: string): string[] {
  const source = ts.createSourceFile('read.ts', text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) found.push(node.getText());
    else ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** What a query may not name: the two columns, `*`, and a photo's row handed over whole. */
const SECRET = /\bspot\b|\bclear_name\b|(?:\bselect\s+|\bdistinct\s+|,\s*|\.)\*|\b(?:row_to_json|to_jsonb?)\s*\(|\breturning\b/i;
const secrets = (text: string) => strings(text).filter((s) => SECRET.test(s));

describe('the SQL of read.ts', () => {
  const text = readFileSync(new URL('./read.ts', import.meta.url), 'utf8');

  it('names neither the spot of a photo nor its clear picture', () => {
    expect(strings(text).filter((s) => s.includes('app.post_photo')).length).toBeGreaterThan(0);
    expect(secrets(text)).toEqual([]);
  });

  it('would be seen to', () => {
    for (const code of [
      'sql`select f.photo_id, f.spot from app.post_photo f`',
      'sql`select f.* from app.post_photo f`',
      'sql`select * from app.post_photo`',
      'sql`select f.photo_id, * from app.post_photo f`',
      'sql`select to_jsonb(f) from app.post_photo f`',
      "sql`select 1 from app.post p where ${mine ? sql`f.clear_name = 'x'` : sql``}`",
    ])
      expect(secrets(code), code).toHaveLength(1);
    for (const code of ['// the spot\nsql`select count(*) from app.post_comment c`', '/* f.spot */ const x = 1;']) expect(secrets(code), code).toEqual([]);
  });
});

describe('the title of a work', () => {
  it('is its page’s heading, in both languages', () => {
    for (const [headlineBn, headlineEn, title] of [
      ['রাস্তা পাকা করা', 'Road paving', 'Improvement of a road by BC'],
      ['রাস্তা পাকা করা', null, null],
      [null, 'Road paving', 'Improvement of a road by BC'],
      ['', '', 'চরপুরের ঘাট'],
      [null, null, null],
    ] as const) {
      const heading = LANGS.map((lang) => workHeadline({ headlineBn, headlineEn, title }, lang));
      expect(LANGS.map((lang) => workTitle({ headlineBn, headlineEn, title }, lang))).toEqual(heading);
    }
  });
});

describe('photoVersion', () => {
  it('is a few letters that change with the file and do not give its name away', () => {
    const name = `ab/${'ab_-'.repeat(8)}`;
    expect(photoVersion(name)).toMatch(/^[A-Za-z0-9_-]{8}$/);
    expect(photoVersion(name)).toBe(photoVersion(name));
    expect(photoVersion(name)).not.toBe(photoVersion(`ab/${'ab_-'.repeat(7)}ab_A`));
  });
});
