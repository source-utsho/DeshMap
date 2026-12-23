// Invented place names only (the repository is public).
import { describe, expect, it } from 'vitest';
import { translator } from '@/lib/i18n/messages';
import { chosenPlace, HINT_LIST_MAX, hintCase, placeCredit, placeHints, type HintRow } from './hint';

const row = (over: Partial<HintRow>): HintRow => ({
  part: 0,
  nParts: 1,
  phrase: 'Tilpara Govt. Primary School',
  nPlaces: 1,
  rank: 1,
  featureId: 'osm:n1',
  source: 'osm',
  kind: 'primary_school',
  name: 'Tilpara Government Primary School',
  nameBn: 'তিলপাড়া সরকারি প্রাথমিক বিদ্যালয়',
  unionName: 'Tilpara',
  upazilaName: 'Moynakhali',
  point: [90.1, 23.9],
  otherWork: null,
  ...over,
});

describe('placeHints: which places a work page names', () => {
  it('one place: listed, with its own name in the page language', () => {
    const [h] = placeHints([row({})], 'en');
    expect(h.nPlaces).toBe(1);
    expect(h.places.map((p) => p.name)).toEqual(['Tilpara Government Primary School']);
    expect(h.places[0].where).toBe('Tilpara, Moynakhali');
    expect(hintCase(h)).toBe('one');
    expect(placeHints([row({})], 'bn')[0].places[0].name).toBe('তিলপাড়া সরকারি প্রাথমিক বিদ্যালয়');
    expect(placeHints([row({ nameBn: null })], 'bn')[0].places[0].name).toBe('Tilpara Government Primary School');
  });

  it('two or three places: best name first, all listed', () => {
    const rows = [row({ rank: 2, featureId: 'osm:n2', nPlaces: 3 }), row({ rank: 3, featureId: 'osm:n3', nPlaces: 3 }), row({ rank: 1, nPlaces: 3 })];
    const [h] = placeHints(rows, 'en');
    expect(h.places.map((p) => p.featureId)).toEqual(['osm:n1', 'osm:n2', 'osm:n3']);
    expect(hintCase(h)).toBe('some');
  });

  it(`more than ${HINT_LIST_MAX} places: a count only, no list and no point`, () => {
    const rows = [1, 2, 3].map((r) => row({ rank: r, featureId: `osm:n${r}`, nPlaces: 6 }));
    const [h] = placeHints(rows, 'en');
    expect(h.nPlaces).toBe(6);
    expect(h.places).toEqual([]);
    expect(hintCase(h)).toBe('many');
    expect(chosenPlace([h], 'osm:n1')).toBeNull();
  });

  it('another work’s pin: a link to that work, never a point', () => {
    const [h] = placeHints([row({ source: 'deshmap_pin', featureId: 'deshmap_pin:T-1-1', point: [90, 24], otherWork: 'T-1' })], 'en');
    expect(h.places[0].point).toBeNull();
    expect(h.places[0].otherWork).toBe('T-1');
  });

  it('a survey place without a point: named, nothing to draw; a stray link is dropped', () => {
    const [h] = placeHints([row({ source: 'lged_edu', featureId: 'lged_edu:7', point: null, otherWork: 'T-9' })], 'en');
    expect(h.places[0].point).toBeNull();
    expect(h.places[0].otherWork).toBeNull();
    expect(chosenPlace([h], 'lged_edu:7')).toBeNull();
  });

  it('several institutions: one hint each, in the title’s order', () => {
    const rows = [row({ part: 2, nParts: 2, phrase: 'Kashbon Jame Mosque', featureId: 'osm:n9' }), row({ part: 1, nParts: 2 })];
    expect(placeHints(rows, 'en').map((h) => h.phrase)).toEqual(['Tilpara Govt. Primary School', 'Kashbon Jame Mosque']);
  });

  it('the count agrees with the list when a place was lost on the way', () => {
    const [two] = placeHints([row({ nPlaces: 3 }), row({ rank: 2, featureId: 'osm:n2', nPlaces: 3 })], 'en');
    expect(two.nPlaces).toBe(2);
    expect(two.places).toHaveLength(2);
    const [one] = placeHints([row({ nPlaces: 2 })], 'en');
    expect(one.nPlaces).toBe(1);
    expect(hintCase(one)).toBe('one');
    // more than three remain: still a count only
    const [many] = placeHints([1, 2, 3].map((r) => row({ rank: r, featureId: `osm:n${r}`, nPlaces: 5 })), 'en');
    expect(many.nPlaces).toBe(5);
    expect(hintCase(many)).toBe('many');
  });

  it('no rows, no hint', () => {
    expect(placeHints([], 'en')).toEqual([]);
  });
});

describe('chosenPlace: ?place= after a reload of the lists', () => {
  const hints = placeHints([row({})], 'en');
  it('finds a listed place with a point', () => {
    expect(chosenPlace(hints, 'osm:n1')?.name).toBe('Tilpara Government Primary School');
  });
  it('an id that no longer exists (ids change across reloads) shows nothing', () => {
    expect(chosenPlace(hints, 'deshmap_pin:T-5-2')).toBeNull();
    expect(chosenPlace(hints, undefined)).toBeNull();
    expect(chosenPlace(hints, '')).toBeNull();
  });
  it('OpenStreetMap places carry the credit', () => {
    expect(placeCredit(chosenPlace(hints, 'osm:n1'))).toBe('osm');
    expect(placeCredit(null)).toBeNull();
  });
  it('an NSDI place names the Survey of Bangladesh; a place without a point needs no credit', () => {
    const nsdi = { featureId: 'nsdi:edu:7', source: 'nsdi', name: 'Rampur High School', where: null, point: [90.1, 23.1] as [number, number], otherWork: null };
    expect(placeCredit(nsdi)).toBe('nsdi');
    expect(placeCredit({ ...nsdi, point: null })).toBeNull();
    expect(placeCredit({ ...nsdi, source: 'lged_edu' })).toBeNull();
  });
  it('a DGHS facility point names DGHS', () => {
    const dghs = { featureId: 'dghs_loc:1234', source: 'dghs_loc', name: 'Rampur Community Clinic', where: null, point: [90.1, 23.1] as [number, number], otherWork: null };
    expect(placeCredit(dghs)).toBe('dghs_loc');
    expect(placeCredit({ ...dghs, point: null })).toBeNull();
    expect(placeCredit({ ...dghs, source: 'dghs' })).toBeNull();
  });
});

describe('words', () => {
  const words = (lang: 'bn' | 'en') => {
    const t = translator(lang);
    return [t('loc.hint.lead', { phrase: 'X' }), t('loc.hint.one'), t('loc.hint.some', { n: 3 }), t('loc.hint.many', { n: 6 }), t('loc.hint.caveat')].join(' ');
  };
  it('say the place is not confirmed and the work is not placed there, without jargon', () => {
    expect(words('en')).toMatch(/Nobody has checked/);
    expect(words('en')).toMatch(/not placed there/);
    expect(words('bn')).toMatch(/যাচাই করেনি/);
    expect(words('bn')).toContain('৩টি');
    for (const lang of ['bn', 'en'] as const) expect(words(lang)).not.toMatch(/candidate|tier|gazetteer/i);
  });
});
