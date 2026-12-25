import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  aboutLine, allocate, answerProblems, drawSample, excluder, gateArgs, NotShowable, parseAnswers, parseExclude, readerItems, readerOrder, scoreRead, seedProblem, sizeProblem,
  splitMatched,
  type AboutAnswer, type SampleItem, type WouldRow,
} from './about-read';
import { MULTI_PARTS, row, SITE } from './test-fixtures';

const SEED = 'dm-about-read-1';
const LISTS = ['nsdi', 'osm', 'dghs_loc'];

const feature = {
  name_en: 'Kharkhari High School', name_bn: 'খড়খড়ী উচ্চ বিদ্যালয়', kind: 'school_secondary', village: 'Kharkhari', union: 'Rampur', upazila: 'Sadar',
  source: 'nsdi', source_title: 'Survey of Bangladesh NSDI named points',
};
const would = (i: number, list: string, o: Partial<WouldRow> = {}): WouldRow => {
  const how = { feature: { ...feature, source: list } };
  return { work_id: String(i), part: 0, record_id: `T-${i}`, feature_id: `${list}:f${i}`, list, how, ...o };
};
const many = (counts: Record<string, number>): WouldRow[] => {
  let i = 0;
  return Object.entries(counts).flatMap(([list, n]) => Array.from({ length: n }, () => would(++i, list)));
};
const none = () => false;
const ids = (s: SampleItem[]) => s.map((x) => x.row.record_id).sort();

describe('the share of each list', () => {
  it('is proportional, with the floor for the small lists', () => {
    expect(allocate({ nsdi: 14000, osm: 1500, dghs_loc: 1400 }, 200, 30)).toEqual({ nsdi: 140, osm: 30, dghs_loc: 30 });
    expect(allocate({ nsdi: 500, osm: 300, dghs_loc: 200 }, 200, 30)).toEqual({ nsdi: 100, osm: 60, dghs_loc: 40 });
  });
  it('adds up to n when the shares are not whole', () => {
    for (const c of [{ a: 333, b: 333, c: 334 }, { a: 1001, b: 777, c: 31 }, { a: 7000, b: 6999, c: 1 }]) {
      const s = allocate(c, 200, 30);
      expect(Object.values(s).reduce((x, y) => x + y, 0)).toBe(200);
      expect(Math.min(...Object.values(s))).toBeGreaterThanOrEqual(30);
    }
  });
  it('refuses a sample too small for the floors', () => {
    expect(() => allocate({ a: 100, b: 100, c: 100 }, 80, 30)).toThrow(/floor/);
  });
});

describe('the drawn sample', () => {
  const rows = many({ nsdi: 900, osm: 100, dghs_loc: 90 });
  const draw = (o: Partial<Parameters<typeof drawSample>[0]> = {}) => drawSample({ rows, seed: SEED, n: 200, floor: 30, lists: LISTS, excluded: none, ...o });

  it('is the same for the same seed, whatever order the rows come in, and another for another seed', () => {
    expect(ids(draw({ rows: [...rows].reverse() }).items)).toEqual(ids(draw().items));
    expect(ids(draw({ seed: 'dm-about-read-2' }).items)).not.toEqual(ids(draw().items));
  });
  it('takes the first of each list by md5(seed:work_id:part:feature_id)', async () => {
    const { createHash } = await import('node:crypto');
    const h = (r: WouldRow) => createHash('md5').update(`${SEED}:${r.work_id}:${r.part}:${r.feature_id}`).digest('hex');
    const s = draw();
    const osm = rows.filter((r) => r.list === 'osm').sort((a, b) => (h(a) < h(b) ? -1 : 1)).slice(0, s.shares.osm);
    expect(ids(s.items.filter((x) => x.row.list === 'osm'))).toEqual(osm.map((r) => r.record_id).sort());
  });
  it('meets the floors', () => {
    expect(draw().shares).toEqual({ nsdi: 140, osm: 30, dghs_loc: 30 });
    expect(draw().items).toHaveLength(200);
  });
  it('is disjoint from the first when the first is excluded', () => {
    const first = new Set(ids(draw().items));
    const second = draw({ seed: 'dm-about-read-2', excluded: (r) => first.has(r.record_id) });
    expect(second.items).toHaveLength(200);
    expect(second.items.filter((x) => first.has(x.row.record_id))).toEqual([]);
  });
  it('refuses while a list has fewer items than the floor, and names it', () => {
    expect(() => draw({ rows: many({ nsdi: 900, osm: 100, dghs_loc: 29 }) })).toThrow(/dghs_loc \(29\) has .*floor of 30/);
    expect(() => draw({ rows: many({ nsdi: 900, osm: 100 }) })).toThrow(/dghs_loc \(0\)/);
    // counted after the exclusions
    expect(() => draw({ excluded: (r) => r.list === 'osm' && Number(r.work_id) > 929 })).toThrow(/osm \(29\)/);
  });
  it('refuses rows of a list the gate does not name: the build is older than the gate', () => {
    expect(() => draw({ lists: ['nsdi', 'osm'] })).toThrow(/dghs_loc/);
  });
  it('keeps both items of a two-part work: it never de-duplicates by work', () => {
    const parts = Array.from({ length: 100 }, (_, i) => [1, 2].map((part) => would(i + 1, 'nsdi', { part, feature_id: `nsdi:f${i}p${part}` }))).flat();
    const s = draw({ rows: parts, lists: ['nsdi'] });
    expect(s.counts).toEqual({ nsdi: 200 });
    expect(new Set(s.items.map((x) => `${x.row.work_id} ${x.row.part}`)).size).toBe(200);
    expect(new Set(s.items.map((x) => x.row.work_id)).size).toBe(100);
  });
  it('gives each item its own opaque id', () => {
    const s = draw().items;
    expect(new Set(s.map((x) => x.item)).size).toBe(200);
    for (const x of s) expect(x.item).toMatch(/^q[0-9a-f]{8}$/);
  });
  it('is put in another order for each reader, neither grouped by list', () => {
    const s = draw().items;
    const [a, b] = (['a', 'b'] as const).map((h) => readerOrder(s, SEED, h));
    expect(a.map((x) => x.item)).not.toEqual(b.map((x) => x.item));
    expect(a.map((x) => x.item).sort()).toEqual(b.map((x) => x.item).sort());
    for (const o of [a, b]) {
      // 200 items grouped by list change list twice; a mixed order changes about 90 times
      expect(o.filter((x, i) => i > 0 && x.row.list !== o[i - 1].row.list).length).toBeGreaterThan(50);
      // each list turns up in both halves of the file
      for (const l of LISTS) for (const half of [o.slice(0, 100), o.slice(100)]) expect(half.some((x) => x.row.list === l)).toBe(true);
    }
  });
});

describe('an exclude file', () => {
  it('is record_id<TAB>part a line, with # comments', () => {
    expect(parseExclude('# audit\nT-1\t0\nC-2\t3\n', 'f')).toEqual([{ recordId: 'T-1', part: 0 }, { recordId: 'C-2', part: 3 }]);
  });
  it.each([
    ['empty', ''], ['only comments', '# nothing\n'], ['no part', 'T-1\n'], ['spaces for the tab', 'T-1 0\n'], ['a third column', 'T-1\t0\tx\n'],
    ['a part that is no number', 'T-1\tone\n'], ['no record id', '\t0\n'], ['a blank line', 'T-1\t0\n\nT-2\t0\n'], ['Windows line ends', 'T-1\t0\r\n'], ['a header', 'record_id\tpart\n'],
  ])('is refused when it has %s', (_, text) => {
    expect(() => parseExclude(text, 'list.tsv')).toThrow(/list\.tsv/);
  });
  it('leaves out that part, the same part of the work through another of its records, and every part of an audited record', () => {
    const anchors = new Map([['T-1', 'T-1'], ['T-2', 'T-1'], ['T-3', 'T-3'], ['T-4', 'T-4']]);
    const out = excluder({ items: [{ recordId: 'T-1', part: 1 }], records: ['T-3'], anchors });
    expect(out(would(1, 'osm', { part: 1 }))).toBe(true);
    expect(out(would(1, 'osm', { part: 2 }))).toBe(false);
    expect(out(would(2, 'osm', { part: 1 }))).toBe(true);
    expect(out(would(3, 'osm', { part: 2 }))).toBe(true);
    expect(out(would(4, 'osm'))).toBe(false);
  });
});

describe('the seeds of the read', () => {
  const [one, two, other] = ['dm-about-read-1', 'dm-about-read-2', 'dm-about-read-3'];
  it('are live only the two pre-registered ones, whatever is recorded', () => {
    expect(seedProblem(one, [], true)).toBeNull();
    for (const r of [[], [{ seed: one, passed: false }], [{ seed: one, passed: false }, { seed: two, passed: false }]]) expect(seedProblem(other, r, true)).toMatch(/pre-registered/);
    expect(seedProblem(other, [], false)).toBeNull();
  });
  it.each([true, false])('are each used once, and the second only on the first one’s recorded failure (live: %s)', (live) => {
    expect(seedProblem(one, [{ seed: one, passed: false }], live)).toMatch(/already recorded/);
    expect(seedProblem(two, [{ seed: one, passed: false }, { seed: two, passed: false }], live)).toMatch(/already recorded/);
    expect(seedProblem(two, [{ seed: one, passed: false }], live)).toBeNull();
    expect(seedProblem(two, [], live)).toMatch(/not recorded/);
    expect(seedProblem(two, [{ seed: one, passed: true }], live)).toMatch(/passed/);
    expect(seedProblem(two, [{ seed: one, passed: false }, { seed: one, passed: true }], live)).toMatch(/passed/);
  });
  it('go live with the registered size and floor only', () => {
    expect(sizeProblem(200, 30, true)).toBeNull();
    for (const [n, f] of [[201, 30], [400, 30], [200, 31], [200, 29], [199, 30]]) {
      expect(sizeProblem(n, f, true)).toMatch(/200.*30/);
      expect(sizeProblem(n, f, false)).toBeNull();
    }
  });
});

describe('the lines of an exclude file against the candidates', () => {
  it('are split into matched and not, by record and part', () => {
    const items = parseExclude('T-1\t0\nT-1\t2\nT-9\t0\n', 'f');
    expect(splitMatched(items, new Set(['T-1 0', 'T-2 0']))).toEqual({ matched: [items[0]], unmatched: [items[1], items[2]] });
  });
});

describe('the line a reader sees', () => {
  const c = row('T-1', SITE);
  const w = would(1, 'nsdi', { feature_id: 'nsdi:aa11' });

  it('has the work’s texts, its places and the institution as the list gives it, and nothing else', () => {
    const line = aboutLine('q00000001', w, c);
    expect(line).toEqual({
      item: 'q00000001',
      work: { title: SITE.work.title_en, title_bn: SITE.work.title_bn, description: null, location_words: ['Rampur, Sadar'] },
      places: [{ name: 'Rampur (রামপুর)', tier: 'union' }],
      institution: {
        names: ['Kharkhari High School', 'খড়খড়ী উচ্চ বিদ্যালয়'], kind: 'school_secondary', village: 'Kharkhari', union: 'Rampur', upazila: 'Sadar',
        list: 'Survey of Bangladesh NSDI named points',
      },
    });
  });
  it('shows no feature id, score, distance, stratum, record or work id', () => {
    const text = JSON.stringify(aboutLine('q00000001', w, c));
    for (const hidden of ['nsdi:', 'osm:n7', 'aa11', 'lged_edu', 's_name', 'type_match', 'between_m', 'outside', 'about ', 'T-1', c.inputHash, '"nsdi"', 'stratum', 'u-rampur', 'P3']) {
      expect(text).not.toContain(hidden);
    }
  });
  it('masks a typed coordinate in the work’s texts', () => {
    const typed = row('T-1', { ...SITE, work: { ...SITE.work, title_en: 'School Lat 20.0001 Long 90.0001', location_words: ['২০.০০০১, ৯০.০০০১'] } });
    const text = JSON.stringify(aboutLine('q1', w, typed));
    expect(text).toContain('Lat [coordinate removed] Long [coordinate removed]');
    expect(text).not.toMatch(/0001|০০০১/);
  });
  it('is refused when the list’s name holds a coordinate', () => {
    const bad = { ...w, how: { feature: { ...feature, name_en: 'School 20.00012' } } };
    expect(() => aboutLine('q00000001', bad, c)).toThrow(NotShowable);
  });
  it('is refused, not skipped, when the row and the candidates are of two builds', () => {
    const at = (f: () => unknown) => { try { f(); } catch (e) { return e; } return null; };
    for (const e of [
      at(() => aboutLine('q1', { ...w, feature_id: 'nsdi:other' }, c)),
      at(() => aboutLine('q1', w, row('T-2', SITE))),
      at(() => aboutLine('q1', { ...w, part: 1 }, c)),
    ]) {
      expect(e).toBeInstanceOf(Error);
      expect(e).not.toBeInstanceOf(NotShowable);
    }
  });
  it('is one institution of a work that names several', () => {
    const p2 = row('T-9', MULTI_PARTS[1], 2, 2);
    const line = aboutLine('q1', would(9, 'osm', { part: 2, feature_id: 'osm:n200', how: { feature: { ...feature, name_en: 'Rampur Eidgah', name_bn: null } } }), p2);
    expect(line.institution.names).toEqual(['Rampur Eidgah']);
  });
});

describe('the two readers’ ids', () => {
  const s = drawSample({ rows: many({ nsdi: 900, osm: 100, dghs_loc: 90 }), seed: SEED, n: 200, floor: 30, lists: LISTS, excluded: none }).items;
  it('are never the same, so an answer file belongs to one side', () => {
    const [a, b] = [readerItems(s, SEED, 'a'), readerItems(s, SEED, 'b')];
    for (const [h, m] of [['a', a], ['b', b]] as const) {
      expect([...m.values()].sort()).toEqual(s.map((x) => x.item).sort());
      for (const id of m.keys()) expect(id).toMatch(new RegExp(`^${h}[0-9a-f]{8}$`));
    }
    const text = [...b.keys()].map((item) => JSON.stringify({ item, q1: 'yes', q2: 'no' })).join('\n');
    expect(parseAnswers(text, b).problems).toEqual([]);
    expect(parseAnswers(text, a).answers.size).toBe(0);
    expect(parseAnswers(text, a).problems).toHaveLength(200);
  });
});

describe('an answer file', () => {
  const known = new Map([['a1', 'q1'], ['a2', 'q2']]);
  const l = (o: object) => JSON.stringify(o);
  it('is one line an item', () => {
    const r = parseAnswers(`${l({ item: 'a1', q1: 'yes', q2: 'no', note: '' })}\n${l({ item: 'a2', q1: 'unsure', q2: 'yes' })}\n`, known);
    expect(r.problems).toEqual([]);
    expect(r.answers.get('q2')).toEqual({ item: 'a2', q1: 'unsure', q2: 'yes' });
  });
  it.each([
    ['another word', l({ item: 'a1', q1: 'Yes', q2: 'no' })], ['a missing question', l({ item: 'a1', q1: 'yes' })], ['an unknown field', l({ item: 'a1', q1: 'yes', q2: 'no', x: 1 })],
    ['an item not in the read', l({ item: 'q9', q1: 'yes', q2: 'no' })], ['broken JSON', '{"item":'],
    ['a note with a position', l({ item: 'a1', q1: 'no', q2: 'no', note: 'at 20.0001, 90.0001' })], ['a note with a link', l({ item: 'a1', q1: 'no', q2: 'no', note: 'see www.example.org' })],
    ['a note over 200 characters', l({ item: 'a1', q1: 'no', q2: 'no', note: 'x'.repeat(201) })],
  ])('is sent back for %s', (_, text) => {
    expect(parseAnswers(text, known).problems).toHaveLength(1);
  });
  it('is sent back for an item answered twice', () => {
    const one = l({ item: 'a1', q1: 'yes', q2: 'no' });
    expect(parseAnswers(`${one}\n${one}`, known).problems[0]).toMatch(/line 2.*twice/);
  });
  it('reads notes by the readers’ rules', () => {
    expect(answerProblems({ item: 'q1', q1: 'no', q2: 'no', note: 'another union' })).toEqual([]);
  });
});

describe('the score', () => {
  const ans = (item: string, q1: AboutAnswer['q1'] = 'yes', q2: AboutAnswer['q2'] = 'no'): [string, AboutAnswer] => [item, { item, q1, q2 }];
  const key = (n: number, list = 'nsdi', from = 0) => Array.from({ length: n }, (_, i) => ({ item: `q${from + i}`, list }));

  it('is right only when both say yes to 1 and no to 2: every other combination is wrong', () => {
    const q1s = ['yes', 'no', 'unsure', null] as const;
    const q2s = ['no', 'yes', 'unsure'] as const;
    let right = 0;
    for (const a1 of q1s) for (const a2 of q2s) for (const b1 of q1s) for (const b2 of q2s) {
      const s = scoreRead([{ item: 'q0', list: 'nsdi' }], ['nsdi'], new Map(a1 ? [ans('q0', a1, a2)] : []), new Map(b1 ? [ans('q0', b1, b2)] : []));
      const want = a1 === 'yes' && a2 === 'no' && b1 === 'yes' && b2 === 'no';
      expect(s.right).toBe(want ? 1 : 0);
      expect(s.strata.nsdi.wrong).toBe(want ? 0 : 1);
      right += s.right;
    }
    expect(right).toBe(1);
  });
  it('counts each list, and the lists add up to the whole', () => {
    const k = [...key(140), ...key(30, 'osm', 140), ...key(30, 'dghs_loc', 170)];
    const a = new Map(k.map((x) => ans(x.item)));
    const b = new Map(a);
    b.set(...ans('q3', 'unsure'));
    a.set(...ans('q150', 'yes', 'yes'));
    b.delete('q171');
    const s = scoreRead(k, LISTS, a, b);
    expect(s).toMatchObject({ n: 200, right: 197, strata: { nsdi: { n: 140, wrong: 1 }, osm: { n: 30, wrong: 1 }, dghs_loc: { n: 30, wrong: 1 } } });
    expect(s.missing).toEqual({ a: 0, b: 1 });
    expect(s.wrong.map((x) => x.item)).toEqual(['q3', 'q150', 'q171']);
  });
  it('is refused when the gate’s lists are no longer those of the sample', () => {
    expect(() => scoreRead(key(3), ['nsdi', 'osm'], new Map(), new Map())).toThrow(/lists/);
    expect(() => scoreRead([...key(3), ...key(3, 'osm', 3)], ['nsdi'], new Map(), new Map())).toThrow(/lists/);
  });
  it('goes to the gate script as whole numbers a list', () => {
    const s = scoreRead([...key(2), ...key(1, 'osm', 2)], ['osm', 'nsdi'], new Map([ans('q0'), ans('q2')]), new Map([ans('q0'), ans('q2')]));
    expect(gateArgs(SEED, s, { a: 'x', b: 'y' })).toEqual(['agent_site_about', 'hand_read_200', '3', '2', expect.stringMatching(/^dm-about-read-1: /),
      '{"strata":{"nsdi":{"n":2,"wrong":1},"osm":{"n":1,"wrong":0}},"seed":"dm-about-read-1","answers_sha256":{"a":"x","b":"y"}}']);
  });
});

describe('the readers’ sheet', () => {
  it('has the two questions and the right/wrong rule word for word from the spec', () => {
    const read = (p: string) => readFileSync(new URL(`../../../docs/specs/about-here/${p}`, import.meta.url), 'utf8');
    const spec = /\*\*What each reader answers, per item:\*\*\n([\s\S]*?)\n\n\*\*The bar/.exec(read('SPEC.md'))?.[1];
    expect(spec).toContain('**Right** =');
    expect(spec).toContain('added 25 Dec 2026, before any read was drawn');
    expect(read('READ-SHEET.md')).toContain(spec!);
    const example = /^\{"item".+\}$/m.exec(read('READ-SHEET.md'))![0];
    expect(parseAnswers(example, new Map([[(JSON.parse(example) as { item: string }).item, 'q1']])).problems).toEqual([]);
  });
});
