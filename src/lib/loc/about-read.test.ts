import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  aboutLine, allocate, answerProblems, drawSample, excludeFileTests, excluder, gateArgs, lookAlikes, nameLikeness, NotShowable, OTHERS_MAX, otherCandidates, parseAnswers, parseExclude, readerItems,
  readerOrder, sampleExcluder, scoreRead, seedProblem, sizeProblem, splitMatched, worksOf,
  type AboutAnswer, type SampleItem, type WouldRow,
} from './about-read';
import type { Candidate } from './item';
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
  it('leaves out, for an earlier sample, every work it read: other parts, other records, a work whose id changed', () => {
    const out = sampleExcluder({ items: [{ record_id: 'T-1', work_id: '1' }, { record_id: 'T-3', work_id: '30' }] }, new Map([['T-2', 'T-1']]));
    expect(out(would(1, 'nsdi', { record_id: 'T-1', part: 2 }))).toBe(true); // another part
    expect(out(would(1, 'nsdi', { record_id: 'T-7', part: 0 }))).toBe(true); // another record, by work id
    expect(out(would(2, 'nsdi', { record_id: 'T-2', part: 1 }))).toBe(true); // another record, by anchor
    expect(out(would(3, 'nsdi', { record_id: 'T-3', part: 0 }))).toBe(true); // the same record under a new work id
    expect(out(would(4, 'nsdi'))).toBe(false);
  });
  it('leaves out every marker of a work any of whose records the file names, whatever the part (by work)', () => {
    // T-2 and T-5 are records of work 1 that are no candidates now; only pub.record knows their work
    const workOf = new Map([['T-2', '1'], ['T-5', '1'], ['T-3', '3']]);
    const items = parseExclude('T-5\t4\nT-3\t0\nT-9\t0\n', 'f');
    expect(worksOf(items, workOf)).toEqual(new Set(['1', '3']));
    const { item, all } = excludeFileTests(items, new Map(), workOf);
    const markers = [
      would(1, 'nsdi', { record_id: 'T-1', part: 1 }), would(1, 'nsdi', { record_id: 'T-2', part: 2 }), // work 1 through other records and parts
      would(3, 'osm', { record_id: 'T-3', part: 0 }), would(3, 'osm', { record_id: 'T-3', part: 2 }), // the listed item, and another part of it
      would(9, 'osm', { record_id: 'T-9', part: 1 }), // a record pub does not know: still every part of that record
      would(4, 'osm'),
    ];
    expect(markers.map(all)).toEqual([true, true, true, true, true, false]);
    expect(markers.map(item)).toEqual([false, false, true, false, false, false]);
    // the work's records the candidates know count as well, through their anchors
    expect(excludeFileTests(parseExclude('T-7\t0\n', 'f'), new Map([['T-7', 'T-6'], ['T-8', 'T-6']]), new Map()).all(would(8, 'nsdi', { record_id: 'T-8', part: 3 }))).toBe(true);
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
      // (changed by AH4b: the line now carries the item's other candidates)
      others: [
        { names: ['Kharkhari Govt Primary School'], kind: 'school_primary', village: null, union: 'Rampur', upazila: 'Sadar', list: 'LGED education facilities' },
        { names: ['Kharkhari High School', 'খড়খড়ী উচ্চ বিদ্যালয়'], kind: 'school_secondary', village: null, union: 'Rampur', upazila: 'Sadar', list: 'OpenStreetMap' },
      ],
      look_alikes: [{ name: 'Kharkhari Girls High School', list: 'BANBEIS' }],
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
    expect(line.others).toEqual([]);
    expect(line).not.toHaveProperty('others_more');
    expect(line.look_alikes).toEqual([]);
  });
});

describe('the look-alikes a reader sees', () => {
  const alikes = [{ name: 'Rampur Girls High School', list: 'banbeis' }, { name: 'Amtali Union Health Centre', list: 'dghs' }, { name: 'Amtali Union Health Centre', list: 'banbeis' }] as const;
  const payload = (a: typeof SITE.alikes) => row('T-1', { ...SITE, alikes: a });
  const want = [{ name: 'Amtali Union Health Centre', list: 'BANBEIS' }, { name: 'Amtali Union Health Centre', list: 'DGHS' }, { name: 'Rampur Girls High School', list: 'BANBEIS' }];

  it('are the payload’s, by name then list, whatever their order and whichever candidate was drawn', () => {
    for (const order of [[...alikes], [...alikes].reverse(), [alikes[1], alikes[0], alikes[2]]]) {
      for (const c of SITE.candidates.slice(0, 2)) {
        expect(aboutLine('q1', would(1, 'nsdi', { feature_id: c.feature_id }), payload(order)).look_alikes).toEqual(want);
      }
    }
    expect(lookAlikes([])).toEqual([]);
  });
  it('carry a name and a list only: no id or position, whatever else the payload has', () => {
    const placed = [{ ...alikes[0], id: 'bb:9911', feature_id: 'banbeis:9911', lat: 20.12345, lon: 90.54321 }] as unknown as typeof SITE.alikes;
    const line = aboutLine('q1', would(1, 'nsdi', { feature_id: 'nsdi:aa11' }), payload(placed));
    expect(line.look_alikes).toEqual([{ name: 'Rampur Girls High School', list: 'BANBEIS' }]);
    for (const hidden of ['9911', 'feature_id', '"id"', 'lat', 'lon', '12345', '54321']) expect(JSON.stringify(line.look_alikes)).not.toContain(hidden);
  });
  it('make the item not showable when a name holds a coordinate', () => {
    expect(() => aboutLine('q1', would(1, 'nsdi', { feature_id: 'nsdi:aa11' }), payload([{ name: 'School 20.00012', list: 'banbeis' }]))).toThrow(NotShowable);
  });
});

describe('the other candidates a reader sees', () => {
  // invented institutions; the numbers are made-up metres and a made-up position in the sea
  const other = (i: number, o: Partial<Candidate> = {}): Candidate => ({
    ...SITE.candidates[2], feature_id: `gz_x:id${7000 + i}`, names: [`Other Place ${i}`], kind: 'school_primary', village: `Village ${i}`, union: 'Rampur', upazila: 'Sadar',
    source: 'gz_x', source_title: 'Invented list', source_year: 2001, outside_union_m: 4321, between_m: { 'nsdi:aa11': 8765 }, kind_in_union: 3, ...o,
  });
  const payload = (cands: Candidate[]) => row('T-1', { ...SITE, candidates: cands });
  const drawn = SITE.candidates[0];
  const w = would(1, 'nsdi', { feature_id: drawn.feature_id });

  it('are every candidate of the item but the drawn one', () => {
    const line = aboutLine('q1', w, payload([drawn, other(1), other(2)]));
    expect(line.others.map((o) => o.names[0])).toEqual(['Other Place 1', 'Other Place 2']);
    expect(aboutLine('q1', w, payload([drawn])).others).toEqual([]);
  });

  it('carry names, kind, village, union, upazila and list only: no id, distance, score or position', () => {
    // a candidate as a later build might write it, with a position beside the shown facts
    const placed = [drawn, other(1), other(2), { ...other(3), lat: 20.12345, lon: 90.54321, geom: 'POINT(90.54321 20.12345)' } as Candidate];
    const line = aboutLine('q1', w, payload(placed));
    for (const o of line.others) expect(Object.keys(o)).toEqual(['names', 'kind', 'village', 'union', 'upazila', 'list']);
    const text = JSON.stringify(line);
    for (const c of placed) {
      expect(text).not.toContain(c.feature_id);
      expect(text).not.toContain(c.feature_id.split(':')[1]);
    }
    for (const hidden of ['feature_id', 'between_m', 'outside_union_m', 'kind_in_union', 's_name', 'type_match', 'site_ok', 'inside_area', 'same_place', 'flags', 'source_year',
      '"source"', 'ward', 'lat', 'lon', 'geom', '4321', '8765', '2001', '12345', '54321']) {
      expect(text).not.toContain(hidden);
    }
  });

  it('are in one order by name, then union, whatever order the payload has and whichever was drawn', () => {
    const cands = [other(5, { names: ['Bara School'], union: 'Kashipur' }), other(6, { names: ['Bara School'], union: 'Dhanpur' }), other(7, { names: ['Amtali School'] }), drawn];
    const want = [['Amtali School', 'Rampur'], ['Bara School', 'Dhanpur'], ['Bara School', 'Kashipur']];
    for (const order of [cands, [...cands].reverse(), [cands[2], cands[0], cands[3], cands[1]]]) {
      expect(aboutLine('q1', w, payload(order)).others.map((o) => [o.names[0], o.union])).toEqual(want);
    }
    // drawing another of the same item shows the rest in the same order
    const all = otherCandidates([...cands, other(8, { names: ['Chhota School'] })], cands[0].feature_id, ['Bara School']).others;
    expect(all.map((o) => [o.names[0], o.union])).toEqual([...want.filter((x) => x[1] !== 'Kashipur'), ['Chhota School', 'Rampur'], ['Kharkhari High School', 'Rampur']]);
  });

  it(`are at most ${OTHERS_MAX}, the ones with names most like the institution's, with the count of the rest`, () => {
    const like = Array.from({ length: 5 }, (_, i) => other(i, { names: [`Kharkhari High School ${i + 1}`] }));
    const unlike = Array.from({ length: 10 }, (_, i) => other(20 + i, { names: [`Zz Bazar Mosque ${i}`] }));
    const line = aboutLine('q1', w, payload([...unlike, drawn, ...like]));
    expect(line.others).toHaveLength(OTHERS_MAX);
    expect(line).toHaveProperty('others_more', 3);
    for (const o of like) expect(line.others.map((x) => x.names[0])).toContain(o.names[0]);
    // still in the order by name, so the cut does not tell which is most like
    const shown = line.others.map((x) => x.names[0]);
    expect(shown).toEqual([...shown].sort());
    // twelve exactly: no cut, no count
    expect(aboutLine('q1', w, payload([drawn, ...unlike.slice(0, OTHERS_MAX)]))).not.toHaveProperty('others_more');
  });

  it('measures how like two names are by their character pairs, in either script', () => {
    expect(nameLikeness('Kharkhari High School', 'Kharkhari High School')).toBe(1);
    expect(nameLikeness('Kharkhari High School', 'KHARKHARI HIGH SCHOOL.')).toBe(1);
    expect(nameLikeness('খড়খড়ী উচ্চ বিদ্যালয়', 'খড়খড়ী উচ্চ বিদ্যালয়')).toBe(1);
    expect(nameLikeness('Kharkhari High School', 'Karkhari High Scool')).toBeGreaterThan(nameLikeness('Kharkhari High School', 'Rampur Bazar Mosque'));
    expect(nameLikeness('Kharkhari High School', 'Kharkhari Girls High School')).toBeGreaterThan(0.7);
    expect(nameLikeness('abc', 'xyz')).toBe(0);
    expect(nameLikeness('Rampur', 'Kashipur')).toBe(nameLikeness('Kashipur', 'Rampur'));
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
    // (AH4b) the sheet tells of the other candidates and holds the rules for judging them
    expect(read('READ-SHEET.md')).toMatch(/^- `others` \(added 25 Dec 2026, before any read was drawn\)/m);
    expect(read('READ-SHEET.md')).toMatch(/## How to judge\n\n\(added 25 Dec 2026, before any read was drawn\)\n[\s\S]*\*The general rule\.\* If another entry fits/);
    // ruling G: the same institution in another list is no rival, and the sheet names the key to compare
    expect(read('READ-SHEET.md')).toContain('its `list` differs from the `list` of\n    `institution`');
    expect(read('SPEC.md')).toMatch(/\(G\) The clear\ncases of E/);
    // the fix round: the clear cases of the others, and the look-alikes
    for (const words of ['*Listed twice, not a rival.*', '*Another of several, not a rival.*', '*A rival.*', "*A union inside the institution's own name.*", '*Place names.*', '*Status words*', '*Level words of one stream*', '*A different kind stays different:*', 'because a union can have both', '**A part of the institution.**', 'A rival is not ignored:', '*Another of several* comes before', 'name an upazila and the institution lies in none of', '*Anything else:* judge by the general rule.', '**Look-alikes.**', '- `look_alikes` (added 25 Dec 2026']) {
      expect(read('READ-SHEET.md')).toContain(words);
    }
    const example = /^\{"item".+\}$/m.exec(read('READ-SHEET.md'))![0];
    expect(parseAnswers(example, new Map([[(JSON.parse(example) as { item: string }).item, 'q1']])).problems).toEqual([]);
  });
});
