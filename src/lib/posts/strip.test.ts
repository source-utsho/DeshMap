// What the strip under a post may read (docs/specs/network-3-posts, C50), and what it makes of the
// answers. The database is a stand-in that keeps the text of every query: the list of columns below
// is held against the queries themselves. The words beside the real pages: strip.int.test.ts.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StageKey } from '../i18n';
import { translator } from '../i18n/messages';
import type { StripPost } from './strip';
import type { PageKind } from './types';

const db = vi.hoisted(() => ({ sent: [] as string[], rows: {} as Record<string, object[]> }));
vi.mock('../db', () => ({
  sql: (parts: TemplateStringsArray) => {
    const query = parts.join('?');
    db.sent.push(query);
    return Promise.resolve(db.rows[/\bfrom\s+pub\.(\w+)/.exec(query)?.[1] ?? ''] ?? []);
  },
}));

const { stripsOf } = await import('./strip');

beforeEach(() => {
  db.sent.length = 0;
  db.rows = {};
});

const post = (kind: PageKind, id: string, stageThen: StageKey | null = null, planStaleThen: StripPost['planStaleThen'] = false): StripPost => ({ page: { kind, id }, stageThen, planStaleThen });
const stripOf = async (one: ReturnType<typeof post>, lang: 'bn' | 'en' = 'en', now?: Date) => (await stripsOf([one], { lang, t: translator(lang), now }))[0];

/* ───────────── which columns ───────────── */

/**
 * Every column of `pub` the strip reads, and where a page's header shows it. A column that no header
 * shows does not belong here: the strip says nothing the page itself does not say (C22).
 */
const MAY_READ: Record<string, string> = {
  'record.record_id': 'the page a post names',
  'record.work_id': 'the work of that page',
  'work.work_id': 'the same',
  'work.anchor_record_id': 'the work’s own address; and which words an old plan has (toCard)',
  'work.work_type': 'the type',
  'work.stage': 'the stage',
  'work.overdue': 'the stage: overdue',
  'work.status_published': 'the stage: completion not published',
  'work.planned_completion': 'the stage: completion not published',
  'work.closes_at': 'the stage: a tender past its closing day',
  'work.plan_stale': 'the stage: an old plan',
  'place.place_id': 'the page a post names; its address; the place it is in',
  'place.status': 'a replaced place stands for its successor',
  'place.successor_id': 'the same',
  'place.slug': 'its address',
  'place.tier': 'what kind of place it is, and the one it is in',
  'place.parent_id': 'the place it is in',
  'place.name_bn': 'the name of the place it is in; of an office’s district',
  'place.name_en': 'the same',
  'place.population': 'its population',
  'office.office_id': 'the page a post names; its address',
  'office.name': 'its name, where the header has no fact',
  'office.organization': 'its organisation',
  'office.district_id': 'its district',
  'firm.firm_id': 'the page a post names; its address',
  'firm.name': 'its name, where the header has no fact',
  'firm.address': 'its address',
};

const SQL_WORDS = new Set('select from join left on where and or not is null case when then else end any as'.split(' '));

/**
 * What a query reads, as "table.column". A name that this cannot place (a column without its table, a
 * star, a function, a table outside `pub`) comes back as it stands, so it is in no list.
 */
function reads(query: string): string[] {
  const tables = new Map<string, string>();
  const rest = query
    .replace(/--.*$/gm, ' ')
    .replace(/'[^']*'/g, ' ')
    .replace(/::\w+(?:\[\])?/g, ' ')
    .replace(/\bas\s+\w+/g, ' ')
    .replace(/\b(from|join)\s+pub\.(\w+)\s+(\w+)/g, (_all, word: string, table: string, alias: string) => {
      tables.set(alias, table);
      return ` ${word} `;
    });
  return (rest.match(/[a-z_]\w*(?:\.(?:\w+|\*))*|\*/gi) ?? []).filter((name) => !SQL_WORDS.has(name)).map((name) => {
    const [alias, column, more] = name.split('.');
    return column && !more && tables.has(alias) ? `${tables.get(alias)}.${column}` : name;
  });
}

const ONE_OF_EACH = [post('work', 'T-1'), post('place', 'U-1'), post('office', '1'), post('firm', '1')];
/** A name of anything the warehouse holds about elections and those elected (CLAUDE.md, "Never export or show"). */
const ofElections = (name: string) => name.split(/[._]/).some((part) => /^(?:mps?|reps?|elect\w*|candidates?|constituenc\w*|parliament\w*|vot\w*|councill?ors?|chairm[ae]n|mayors?)$/i.test(part));

/** An answer for each of them, so that a query that is sent only once something is found is seen too. */
const ANSWERS = {
  record: [{ page_id: 'T-1', anchor_record_id: 'T-1', work_type: 'road', stage: 'planned', overdue: false, status_published: false, closes_at: null, planned_completion: null, plan_stale: true }],
  place: [{ page_id: 'U-1', place_id: 'U-1', slug: 'u', tier: 'upazila', population: 7, named_id: 'D-1', named_tier: 'district', named_bn: 'ক', named_en: 'K', named_slug: 'k' }],
  office: [{ page_id: '1', name: 'Office', organization: 'LGED', named_id: 'D-1', named_tier: 'district', named_bn: 'ক', named_en: 'K', named_slug: 'k' }],
  firm: [{ page_id: '1', name: 'Firm', address: 'Road 1' }],
};
/** The tables the strip reads. A name in this list is a table of MAY_READ, so no other can hide behind an alias. */
const tablesOf = (query: string) => [...query.matchAll(/\b(?:from|join)\s+([\w.]+)/gi)].map((m) => m[1]);

describe('what the strip reads', () => {
  it('is what the headers show, and no more', async () => {
    db.rows = ANSWERS;
    expect(await stripsOf(ONE_OF_EACH, { lang: 'en', t: translator('en') })).not.toContain(null);
    expect(db.sent).toHaveLength(4);
    expect([...new Set(db.sent.flatMap(tablesOf))].sort()).toEqual([...new Set(Object.keys(MAY_READ).map((name) => `pub.${name.split('.')[0]}`))].sort());
    // Both ways: a column the strip no longer reads leaves the list too.
    expect([...new Set(db.sent.flatMap(reads))].sort()).toEqual(Object.keys(MAY_READ).sort());
  });

  it('is nothing of an election, whatever is added to the list', async () => {
    await stripsOf(ONE_OF_EACH, { lang: 'en', t: translator('en') });
    expect([...db.sent.flatMap(reads), ...Object.keys(MAY_READ)].filter(ofElections)).toEqual([]);
    const some = ['union_reps', 'work.union_reps', 'union_reps.name', 'place.mps', 'place.mp_name', 'place.election_id', 'record.candidate'];
    expect(some.filter(ofElections)).toEqual(some);
  });

  it('is asked of the database once for each kind of page there is', async () => {
    await stripsOf([...ONE_OF_EACH, ...ONE_OF_EACH, post('firm', '2')], { lang: 'en', t: translator('en') });
    expect(db.sent).toHaveLength(4);
    db.sent.length = 0;
    expect(await stripsOf([], { lang: 'en', t: translator('en') })).toEqual([]);
    expect(db.sent).toHaveLength(0);
    await stripsOf([post('office', '1')], { lang: 'en', t: translator('en') });
    expect(db.sent).toHaveLength(1);
  });
});

describe('the reading of the queries itself', () => {
  it('names each column by its table', () => {
    expect(reads('select w.stage, w.closes_at::text as closing from pub.record r join pub.work w on w.work_id = r.work_id where r.record_id = any(?::text[])')).toEqual([
      'work.stage', 'work.closes_at', 'work.work_id', 'record.work_id', 'record.record_id',
    ]);
    expect(reads("select case when p.status <> 'mps' then p.slug else null end as x from pub.place p")).toEqual(['place.status', 'place.slug']);
  });

  it('lets no column through that it cannot place', () => {
    expect(reads('select n_works from pub.office o')).toEqual(['n_works']);
    expect(reads('select o.* from pub.office o')).toEqual(['office.*']);
    expect(reads('select * from pub.office o')).toEqual(['*']);
    expect(reads("select to_jsonb(p) ->> 'union_reps' as reps from pub.place p")).toEqual(['to_jsonb', 'p']);
    expect(reads('select a.name from app.account a')).toEqual(['a.name', 'app.account', 'a']);
  });
});

/* ───────────── what it makes of the answers ───────────── */

const workRow = { anchor_record_id: 'T-1', work_type: 'road', stage: 'tender_open', overdue: false, status_published: false, closes_at: null, planned_completion: null, plan_stale: false };

describe('a work', () => {
  it('has the stage of its own card: a tender past its closing day is closed', async () => {
    db.rows.record = [{ ...workRow, page_id: 'T-1', closes_at: new Date('2026-12-09T11:45:00Z') }];
    expect(await stripOf(post('work', 'T-1'), 'en', new Date('2026-12-09T12:00:00Z'))).toEqual({ kind: 'work', href: '/w/T-1', stage: 'tender_open', workType: 'road' });
    expect(await stripOf(post('work', 'T-1', 'tender_open'), 'en', new Date('2026-12-10T12:00:00Z'))).toEqual({
      kind: 'work', href: '/w/T-1', stage: 'tender_closed', workType: 'road', thatDay: { stage: 'tender_open' },
    });
  });

  it('is read against today in Dhaka, where the next day begins at six in the evening UTC', async () => {
    db.rows.record = [{ ...workRow, page_id: 'T-1', closes_at: new Date('2026-12-09T11:45:00Z') }];
    expect(await stripOf(post('work', 'T-1'), 'en', new Date('2026-12-09T17:59:00Z'))).toMatchObject({ stage: 'tender_open' });
    expect(await stripOf(post('work', 'T-1'), 'en', new Date('2026-12-09T18:01:00Z'))).toMatchObject({ stage: 'tender_closed' });
  });

  it('leads to the work’s own address, whichever of its records the post names', async () => {
    db.rows.record = [{ ...workRow, page_id: 'P-7', anchor_record_id: 'C-9' }];
    expect((await stripOf(post('work', 'P-7')))?.href).toBe('/w/C-9');
  });

  it('gives two posts of one work each its own day', async () => {
    db.rows.record = [{ ...workRow, page_id: 'T-1' }];
    const posts = [post('work', 'T-1', 'planned'), post('work', 'T-1', 'tender_open'), post('work', 'T-1', 'planned', true)];
    expect((await stripsOf(posts, { lang: 'en', t: translator('en') })).map((s) => s?.kind === 'work' && s.thatDay)).toEqual([{ stage: 'planned' }, undefined, { stage: 'planned', planStale: true }]);
  });

  it('says an old plan of that day in the words it is given, whatever the page’s own record is now', async () => {
    db.rows.record = [{ ...workRow, page_id: 'G-1', anchor_record_id: 'G-1' }];
    for (const planStale of [true, 'council'] as const) {
      expect(await stripOf(post('work', 'G-1', 'planned', planStale))).toMatchObject({ stage: 'tender_open', thatDay: { stage: 'planned', planStale } });
    }
  });
});

describe('a page whose header has no fact', () => {
  it('is named, as its header names it', async () => {
    db.rows.firm = [{ page_id: '7', name: 'Test Traders', address: null }];
    expect(await stripOf(post('firm', '7'))).toEqual({ kind: 'name', href: '/firm/7', name: 'Test Traders' });
    // An agency that its source names in Bangla only reads in English on an English page, as in its header.
    const agency = { page_id: '8', name: 'সড়ক ও জনপথ অধিদপ্তর', organization: null, named_id: null };
    db.rows.office = [agency];
    expect(await stripOf(post('office', '8'), 'bn')).toEqual({ kind: 'name', href: '/office/8', name: agency.name });
    expect(await stripOf(post('office', '8'), 'en')).toEqual({ kind: 'name', href: '/office/8', name: 'Roads and Highways Department' });
  });
});
