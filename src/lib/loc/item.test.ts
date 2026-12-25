import { describe, expect, it } from 'vitest';
import { candidateIds, distanceWords, hashBasis, inputHash, looksLikeCoordinates, maskCoordinates, renderItem, startIsEnd1 } from './item';
import { row, SITE, STRETCH } from './test-fixtures';

describe('distanceWords', () => {
  it('rounds, so a distance is never a precise number', () => {
    expect(distanceWords(0)).toBe('under 50 m');
    expect(distanceWords(49)).toBe('under 50 m');
    expect(distanceWords(312)).toBe('about 300 m');
    expect(distanceWords(980)).toBe('about 1.0 km');
    expect(distanceWords(1449)).toBe('about 1.4 km');
    expect(distanceWords(23456)).toBe('about 23.5 km');
    expect(() => distanceWords(-1)).toThrow();
  });
});

describe('coordinates in texts', () => {
  it('are found in the forms titles use, Bangla digits too', () => {
    for (const t of ['Lat 23.8103, Long 90.4125', 'GPS 22.30688,89.98986', '(90. 988044)', "23°45'12\" N", 'অক্ষাংশ ২৩.৮১০৩', 'Latitude:24,834111'])
      expect(looksLikeCoordinates(t), t).toBe(true);
    for (const t of ['Ch. 1100-2100 m', 'Road ID 152334057', '4 storied building', 'Tk 23.5 lakh', 'Ward No. 09', 'chainage 0+250 km'])
      expect(looksLikeCoordinates(t), t).toBe(false);
  });

  it('are masked without moving the rest of the text', () => {
    expect(maskCoordinates('Mosque at Rampur (Lat: 23.8103, Lon: 90.4125) repair')).toBe('Mosque at Rampur (Lat: [coordinate removed], Lon: [coordinate removed]) repair');
    expect(maskCoordinates('অক্ষাংশ ২৩.৮১০৩ দ্রাঘিমাংশ')).toBe('অক্ষাংশ [coordinate removed] দ্রাঘিমাংশ');
    expect(maskCoordinates(null)).toBeNull();
  });

  it('are not ordinary decimals: lengths, amounts and chainages stay (independent check of L4)', () => {
    for (const t of ['Bridge 24.38 m', 'Tk 25.50 lakh', 'Ch. 22.500-24.000 km', 'chainage 20.125 km to 21.500 km', 'RCC bridge 21.34m, 2 lane', 'cost 89.25 lakh'])
      expect([t, looksLikeCoordinates(t), maskCoordinates(t)]).toEqual([t, false, t]);
    // a pair to two decimals, either order, and full-width digits are still coordinates
    for (const t of ['22.39, 91.81', '23.81 N 90.41 E', '90.41 E / 23.81 N', '２３.８１０３', 'Long ９０．４１２５'])
      expect(looksLikeCoordinates(t), t).toBe(true);
    expect(maskCoordinates('Lat ２３.８１０３ x')).toBe('Lat [coordinate removed] x');
  });

  it('are masked after the word latitude or longitude, with or without a colon or comma (review of L4-c)', () => {
    const cases: [string, string][] = [
      ['Mosque at Rampur [Latitude: 23.4512,Longitude,88.20656.] repair', 'Mosque at Rampur [Latitude: [coordinate removed],Longitude,[coordinate removed].] repair'],
      ['Road from Hat to Bazar (Latitude:22.81, Longitude:88.994)', 'Road from Hat to Bazar (Latitude:[coordinate removed], Longitude:[coordinate removed])'],
      ['Graveyard wall, Latitude 28.8217 Longitude 9.0', 'Graveyard wall, Latitude [coordinate removed] Longitude 9.0'],
      ['Lat-23.81 Long 90.41', 'Lat-[coordinate removed] Long [coordinate removed]'],
    ];
    for (const [t, masked] of cases) expect(maskCoordinates(t), t).toBe(masked);
    // a road's length after "long" is not a longitude; neither is a word that only starts like one
    for (const t of ['a road 2 km long, 12.50 m wide', 'Long 12.50 km road', 'Platform 23.50 m', 'latrine 23.50 sqm'])
      expect([t, looksLikeCoordinates(t)]).toEqual([t, false]);
  });

  it('leave no long decimal in a back-test item', () => {
    const item = row('C-9', { ...SITE, work: { ...SITE.work, title_en: 'Bridge at Ch. 22.500 km on Rampur road' } });
    expect(() => renderItem(item, 's')).not.toThrow();
    expect(() => renderItem(item, 's', { backtest: true })).toThrow(/long decimal/);
  });

  it('leave an item with a bridge length or an amount in its phrase on the queue', () => {
    const bridge = row('C-9', { ...SITE, phrase: { ...SITE.phrase, text: 'Bridge 24.38 m at Kharkhari' }, work: { ...SITE.work, title_en: 'Bridge 24.38 m, Tk 25.50 lakh' } });
    expect(JSON.stringify(renderItem(bridge, 's'))).toContain('Bridge 24.38 m, Tk 25.50 lakh');
  });
});

describe('input_hash', () => {
  it('is stable: the order of candidates and of keys does not change it', () => {
    const shuffled = { ...SITE, candidates: [...SITE.candidates].reverse() };
    const reverse = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(reverse) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reverse(x)])) : v;
    const reKeyed = reverse(SITE) as typeof SITE;
    expect(Object.keys(reKeyed)[0]).not.toBe(Object.keys(SITE)[0]);
    expect(inputHash('C-1', 0, shuffled)).toBe(inputHash('C-1', 0, SITE));
    expect(inputHash('C-1', 0, reKeyed)).toBe(inputHash('C-1', 0, SITE));
    expect(inputHash('C-1', 0, SITE)).toMatch(/^[0-9a-f]{32}$/);
  });

  it('changes with the facts the answer rests on, and not with the rest', () => {
    const h = inputHash('C-1', 0, SITE);
    const renamed = { ...SITE, candidates: SITE.candidates.map((c, i) => (i === 0 ? { ...c, names: [...c.names, 'Kharkhari HS'] } : c)) };
    const added = { ...SITE, candidates: [...SITE.candidates, { ...SITE.candidates[0], feature_id: 'osm:n8' }] };
    expect(inputHash('C-1', 0, renamed)).not.toBe(h);
    expect(inputHash('C-1', 0, added)).not.toBe(h); // a new candidate changes uniqueness
    expect(inputHash('C-1', 0, { ...SITE, gz_snapshot: '2027-01-01' })).not.toBe(h);
    expect(inputHash('C-1', 0, SITE, 'dm-loc-9')).not.toBe(h);
    expect(inputHash('C-2', 0, SITE)).not.toBe(h);
    expect(inputHash('C-1', 1, SITE)).not.toBe(h);
    // a distance re-measured after an outline change is not a new question
    const moved = { ...SITE, candidates: SITE.candidates.map((c) => ({ ...c, outside_union_m: 5 })) };
    expect(inputHash('C-1', 0, moved)).toBe(h);
  });

  it('changes with every shown fact of a candidate, the phrase kind and the record\'s places (independent check of L4)', () => {
    const h = inputHash('C-1', 0, SITE);
    const first = (c: Partial<(typeof SITE.candidates)[0]>) => ({ ...SITE, candidates: SITE.candidates.map((x, i) => (i === 0 ? { ...x, ...c } : x)) });
    for (const changed of [first({ kind: 'school_college' }), first({ union: 'Kashipur' }), first({ village: 'Uttarpara' }), first({ ward: '4' }), first({ upazila: 'Other' }),
      { ...SITE, phrase: { ...SITE.phrase, inst_type: 'college' } },
      { ...SITE, places: [...SITE.places, { place_id: 'z-sadar', tier: 'upazila', name_en: 'Sadar', name_bn: null, precision: 4, ancestors: [] }] }]) {
      expect(inputHash('C-1', 0, changed)).not.toBe(h);
    }
    // flags and hidden scores are not shown facts of the question (step 37 checks flags at every build)
    expect(inputHash('C-1', 0, first({ s_name: 0.7, flags: ['x'] }))).toBe(h);
    // the order of the record's places does not matter
    const two = { ...SITE, places: [...SITE.places, { place_id: 'z-sadar', tier: 'upazila', name_en: 'Sadar', name_bn: null, precision: 4, ancestors: [] }] };
    expect(inputHash('C-1', 0, { ...two, places: [...two.places].reverse() })).toBe(inputHash('C-1', 0, two));
  });

  it('for a stretch, reads the road, the chainage and both ends', () => {
    const h = inputHash('C-3', 0, STRETCH);
    expect(inputHash('C-3', 0, { ...STRETCH, ends: { start: STRETCH.ends.end, end: STRETCH.ends.start } })).not.toBe(h);
    expect(inputHash('C-3', 0, { ...STRETCH, chainage: { ...STRETCH.chainage, text: '0-1000 m' } })).not.toBe(h);
    expect(hashBasis('C-3', 0, STRETCH).split('\x1f')).toHaveLength(13);
  });
});

describe('a queue line', () => {
  const r = row('C-1', SITE);

  it('has short ids that differ between the two readers’ files', () => {
    const a = candidateIds('loc-queue-site-20261211-1405-001-a', SITE.candidates.map((c) => c.feature_id));
    const b = candidateIds('loc-queue-site-20261211-1405-001-b', SITE.candidates.map((c) => c.feature_id));
    expect([...a.values()].every((id) => /^c[0-9a-f]{3,12}$/.test(id))).toBe(true);
    expect(new Set(a.values()).size).toBe(3);
    expect([...a.values()]).not.toEqual([...b.values()]);
  });

  it('shows names, kinds and distances in words, never a feature id, a score or a coordinate', () => {
    const line = renderItem(r, 'loc-queue-site-20261211-1405-001-a');
    const text = JSON.stringify(line);
    for (const hidden of ['lged_edu:', 'nsdi:', 'osm:n7', 's_name', 'type_match', 'inside_area', 'site_ok', 'between_m']) expect(text).not.toContain(hidden);
    const cands = line.candidates as { id: string; from_named_union: string; to_other_candidates: Record<string, string> }[];
    expect(cands.map((c) => c.from_named_union).sort()).toEqual(['about 1.2 km outside', 'inside', 'inside']);
    expect(Object.values(cands[0].to_other_candidates).every((d) => /^(under|about) /.test(d))).toBe(true);
    expect(line.record_id).toBe('C-1');
    expect(line.input_hash).toBe(r.inputHash);
  });

  it('masks typed coordinates in the work’s text', () => {
    const typed = row('C-9', { ...SITE, work: { ...SITE.work, title_en: `${SITE.work.title_en} Lat 23.8103 Long 90.4125` } });
    expect(JSON.stringify(renderItem(typed, 's'))).toContain('Lat [coordinate removed] Long [coordinate removed]');
  });

  it('refuses an item whose names would show a coordinate', () => {
    const bad = row('C-9', { ...SITE, candidates: [{ ...SITE.candidates[0], names: ['School 23.81034'] }] });
    expect(() => renderItem(bad, 's')).toThrow(/coordinate/);
  });

  it('shows a stretch’s two ends in an order drawn from the file', () => {
    const s = row('C-3', STRETCH);
    const salts = Array.from({ length: 12 }, (_, i) => `loc-queue-stretch-20261211-1405-00${i}-a`);
    const flips = salts.map((salt) => startIsEnd1(salt, 'C-3'));
    expect(new Set(flips).size).toBe(2);
    for (const salt of salts) {
      const line = renderItem(s, salt) as unknown as { end1: { union: string } };
      expect(line.end1.union).toBe(startIsEnd1(salt, 'C-3') ? 'Kashipur' : 'Rampur');
    }
  });
});
