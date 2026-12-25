import { describe, expect, it } from 'vitest';
import { candidateIds, startIsEnd1, type Candidate, type SitePayload } from './item';
import { row, MULTI_PARTS, SITE, STRETCH } from './test-fixtures';
import { freeTextProblems, hasWords, latinSkeleton, modelProblems, namedAsOtherKind, numbersOf, pickable, sameNameRespelt, shortWords, validateAnswer, type Checked } from './validate';

const SALT = 'loc-queue-site-20261211-1405-001-a';
const r = row('C-1', SITE);
const ids = candidateIds(SALT, SITE.candidates.map((c) => c.feature_id));
const HS = ids.get('nsdi:aa11')!; // the high school, village Kharkhari, two sources
const OSM = ids.get('osm:n7')!; // the same school in OpenStreetMap
const PRIMARY = ids.get('lged_edu:bb22')!; // a primary school 1.2 km outside the union

const line = (pick: string, reason: string, extra: Record<string, unknown> = {}) =>
  ({ record_id: 'C-1', input_hash: r.inputHash, task: 'site', pick, reason, note: '', model: 'test', ...extra });
const rules = (c: Checked) => (c.ok ? [] : c.problems.map((p) => `${p.rule}: ${p.message}`));

describe('a site answer', () => {
  it('maps the file’s id to the feature it stands for', () => {
    const c = validateAnswer(line(HS, 'name_and_type_match'), r, SALT);
    expect(rules(c)).toEqual([]);
    expect(c.ok && c.answer).toMatchObject({ pick: HS, featureId: 'nsdi:aa11', coarserPlaceId: null, note: null });
  });

  it('is refused when its id belongs to the other reader’s file', () => {
    const other = candidateIds('loc-queue-site-20261211-1405-001-b', SITE.candidates.map((c) => c.feature_id)).get('nsdi:aa11')!;
    expect(rules(validateAnswer(line(other, 'name_and_type_match'), r, SALT))[0]).toMatch(/^pick: .* none of this item's candidate ids/);
  });

  it('is stale when the hash is no longer current, and then nothing else is checked', () => {
    expect(rules(validateAnswer(line(HS, 'name_and_type_match', { input_hash: 'b'.repeat(32) }), r, SALT))).toEqual([
      'stale: stale: this item is not in the current candidates (the facts or the candidates changed); drop the line',
    ]);
    expect(rules(validateAnswer(line(HS, 'name_and_type_match'), null, SALT))[0]).toMatch(/^stale/);
  });

  it('cannot pick a candidate of a kind the phrase rules out, or one outside the area, never a site, or flagged', () => {
    expect(rules(validateAnswer(line(PRIMARY, 'only_candidate_in_union'), r, SALT))).toContain('candidate: ' + `${PRIMARY} is a school_primary, a kind the phrase rules out`);
    const out = row('C-1', { ...SITE, candidates: SITE.candidates.map((c) => ({ ...c, inside_area: false, site_ok: c.feature_id !== 'osm:n7', flags: ['duplicate_point'] })) });
    const p = rules(validateAnswer(line(OSM, 'two_sources_agree'), out, SALT)).join('\n');
    expect(p).toContain('outside the area');
    expect(p).toContain('never a site');
    expect(p).toContain('flagged (duplicate_point)');
  });

  it('checks each reason against the facts', () => {
    expect(rules(validateAnswer(line(HS, 'village_matches'), r, SALT))).toEqual([]);
    expect(rules(validateAnswer(line(OSM, 'village_matches'), r, SALT))).toEqual([`reason: "village_matches" does not hold: ${OSM} has no village`]);
    expect(rules(validateAnswer(line(HS, 'two_sources_agree'), r, SALT))).toEqual([]);
    // two candidates lie in the union: not the only one
    expect(rules(validateAnswer(line(HS, 'only_candidate_in_union'), r, SALT))).toEqual(['reason: "only_candidate_in_union" does not hold: 2 candidates lie inside the named union']);
    const alone = row('C-1', { ...SITE, candidates: SITE.candidates.filter((c) => c.feature_id !== 'osm:n7') });
    const aloneId = candidateIds(SALT, alone.payload.task === 'site' ? alone.payload.candidates.map((c) => c.feature_id) : []).get('nsdi:aa11')!;
    expect(rules(validateAnswer({ ...line(aloneId, 'only_candidate_in_union'), input_hash: alone.inputHash }, alone, SALT))).toEqual([]);
    // (a name of its own: the same name respelt would carry it, below)
    const weak = row('C-1', { ...SITE, candidates: SITE.candidates.map((c) => ({ ...c, s_name: 0.5, names: ['Kharkhari Adarsha High School'] })) });
    // the refusal does not tell the hidden score, only that the facts do not carry the reason
    expect(rules(validateAnswer({ ...line(HS, 'name_and_type_match'), input_hash: weak.inputHash }, weak, SALT))).toEqual(['reason: "name_and_type_match" does not hold: the facts of this item do not support it']);
    expect(rules(validateAnswer(line(HS, 'several_alike'), r, SALT))[0]).toMatch(/a candidate takes one of name_and_type_match/);
  });

  it('never takes a candidate without the institution\'s name, whatever the reason (independent check of L4)', () => {
    // s_name 0.1 and a compatible kind: two_sources_agree used to carry it
    const far = row('C-1', { ...SITE, candidates: SITE.candidates.map((c) => (c.feature_id === 'nsdi:aa11' ? { ...c, s_name: 0.1, type_match: 'compatible' as const } : c)) });
    for (const reason of ['two_sources_agree', 'village_matches', 'name_and_type_match']) {
      const p = rules(validateAnswer({ ...line(HS, reason), input_hash: far.inputHash }, far, SALT));
      expect(p).toContain(`candidate: ${HS} does not have the name of "Kharkhari High School" (sheet rule: same name), whatever the reason`);
    }
    const alone = row('C-1', { ...SITE, candidates: [{ ...SITE.candidates[0], s_name: 0.3 }] });
    const id = candidateIds(SALT, ['nsdi:aa11']).get('nsdi:aa11')!;
    expect(rules(validateAnswer({ ...line(id, 'only_candidate_in_union'), input_hash: alone.inputHash }, alone, SALT))[0]).toMatch(/does not have the name/);
  });

  it('takes none, ambiguous and coarser only with reasons the line supports', () => {
    expect(rules(validateAnswer(line('none', 'type_mismatch'), r, SALT))).toEqual([]); // the primary school
    expect(rules(validateAnswer(line('none', 'names_differ'), r, SALT))[0]).toMatch(/same name in the named place/);
    expect(rules(validateAnswer(line('none', 'road_landmark_not_site'), r, SALT))[0]).toMatch(/names no road/);
    expect(rules(validateAnswer(line('ambiguous', 'several_alike'), r, SALT))).toEqual([]);
    expect(rules(validateAnswer(line('coarser', 'type_mismatch', { coarser_place_id: 'z-sadar' }), r, SALT))).toEqual([]);
    const c = validateAnswer(line('coarser', 'type_mismatch', { coarser_place_id: 'u-rampur' }), r, SALT);
    expect(c.ok && c.answer.coarserPlaceId).toBe('u-rampur');
    expect(rules(validateAnswer(line('coarser', 'type_mismatch', { coarser_place_id: 'u-elsewhere' }), r, SALT))[0]).toMatch(/not one of the record's places/);
    expect(rules(validateAnswer(line('coarser', 'type_mismatch'), r, SALT))[0]).toMatch(/needs coarser_place_id/);
    expect(rules(validateAnswer(line('none', 'type_mismatch', { coarser_place_id: 'u-rampur' }), r, SALT))[0]).toMatch(/only with pick "coarser"/);
  });

  it('takes multi_site only for a work naming several, and never on one of its parts', () => {
    expect(rules(validateAnswer(line('multi_site', 'several_sites'), r, SALT))).toEqual(['reason: "several_sites" does not hold: the work names one institution']);
    const part = row('C-2', MULTI_PARTS[0], 1, 2);
    const ask = { record_id: 'C-2', input_hash: part.inputHash };
    expect(rules(validateAnswer({ ...line('multi_site', 'several_sites'), ...ask }, part, SALT))).toEqual(['pick: this item is part 1 of 2: answer for its one institution']);
    const mosque = candidateIds(SALT, ['osm:n100']).get('osm:n100')!;
    expect(rules(validateAnswer({ ...line(mosque, 'name_and_type_match'), ...ask }, part, SALT))).toEqual([]);
  });

  it('refuses notes with coordinates, links or too many letters, and a shape it does not know', () => {
    expect(rules(validateAnswer(line(HS, 'two_sources_agree', { note: 'pin at 23.8103 90.4125' }), r, SALT))).toEqual(['note: the note has something that looks like a position']);
    expect(rules(validateAnswer(line(HS, 'two_sources_agree', { note: 'see https://example.org' }), r, SALT))).toEqual(['note: the note has a link']);
    expect(rules(validateAnswer(line(HS, 'two_sources_agree', { note: 'x'.repeat(201) }), r, SALT))).toEqual(['note: the note has 201 characters; at most 200']);
    expect(rules(validateAnswer(line(HS, 'two_sources_agree', { feature_id: 'osm:n7' }), r, SALT))[0]).toMatch(/^shape/);
    expect(rules(validateAnswer(line(HS, 'it_is_obvious'), r, SALT)).join()).toMatch(/not a reason on the sheet/);
    expect(rules(validateAnswer({ ...line(HS, 'name_and_type_match'), task: 'stretch' }, r, SALT))).toEqual(['shape: the item is a site item']);
  });

  it('refuses every form of position and link the independent check of L4 got through, in notes and model ids', () => {
    const position = 'note: the note has something that looks like a position';
    for (const note of ['site at N 23 48 37 E 90 24 45', '２３.８１０３ ９０.４１２５', '7MMG+QC Dhaka', 'at 23.81, 90.41', '২৩.৮১০৩']) {
      expect(rules(validateAnswer(line(HS, 'two_sources_agree', { note }), r, SALT)), note).toEqual([position]);
    }
    for (const note of ['see maps.app.goo.gl/abc', 'on x.io', 'ftp://host/x', 'www.example']) {
      expect(rules(validateAnswer(line(HS, 'two_sources_agree', { note }), r, SALT)), note).toEqual(['note: the note has a link']);
    }
    // ordinary notes stay
    for (const note of ['Same school, two sources; Govt. Primary is another kind', 'the bridge is 24.38 m long', 'class 6-10, 2 km from the bazar']) {
      expect(rules(validateAnswer(line(HS, 'two_sources_agree', { note }), r, SALT)), note).toEqual([]);
    }
    expect(rules(validateAnswer(line(HS, 'two_sources_agree', { model: '23.8103,90.4125' }), r, SALT)).join()).toMatch(/model has something that looks like a position/);
    expect(rules(validateAnswer(line(HS, 'two_sources_agree', { model: 'https://x.example.com/p' }), r, SALT)).join()).toMatch(/model has a link/);
    expect(rules(validateAnswer(line(HS, 'two_sources_agree', { model: 'my model' }), r, SALT))).toEqual(['shape: a model id has letters, digits and . _ : @ - only']);
    expect(rules(validateAnswer(line(HS, 'two_sources_agree', { model: 'claude-opus-5-5' }), r, SALT))).toEqual([]);
    expect(modelProblems('gpt-5.1')).toEqual([]);
    expect(freeTextProblems('note', 'fine')).toEqual([]);
  });
});

// Items shaped like the K11b import faults (25 Dec 2026); names and places invented.
describe('the K11b import faults', () => {
  const at = (payload: SitePayload) => {
    const rw = row('C-7', payload);
    const id = (f: string) => candidateIds(SALT, payload.candidates.map((c) => c.feature_id)).get(f)!;
    const ask = (pick: string, reason: string, extra: Record<string, unknown> = {}) =>
      rules(validateAnswer({ record_id: 'C-7', input_hash: rw.inputHash, task: 'site', pick, reason, model: 'test', ...extra }, rw, SALT));
    return { id, ask };
  };
  const base = SITE.candidates[0];

  // C-183415: the only same-name candidate is an LGED survey point (flagged legacy_converted)
  const lgedOnly: SitePayload = {
    ...SITE,
    work: { ...SITE.work, title_en: 'Repair of Purba Rampur GPS, Rampur Union' },
    phrase: { text: 'Purba Rampur GPS', inst_type: 'school_primary', core: 'Purba Rampur', village: null, union: 'Rampur', ward: null },
    candidates: [
      { ...base, feature_id: 'lged_edu:901', names: ['PURBA RAMPUR', 'Purba Rampur'], kind: 'school_primary', source: 'lged_edu', source_title: 'LGED education facilities', flags: ['legacy_converted'], same_place: [], between_m: {} },
      { ...base, feature_id: 'nsdi:902', names: ['Rampur Govt Primary School'], kind: 'school_primary', source: 'nsdi', s_name: 0.45, village: null, same_place: [], between_m: {} },
    ],
  };

  it('lets an item whose only same-name candidate cannot be picked be answered "no site"', () => {
    const { id, ask } = at(lgedOnly);
    expect(ask(id('lged_edu:901'), 'name_and_type_match').join('\n')).toMatch(/flagged \(legacy_converted\)[\s\S]*LGED's school survey, a name aid only/);
    expect(ask('none', 'names_differ')).toEqual([]);
    expect(ask('coarser', 'names_differ', { coarser_place_id: 'u-rampur' })).toEqual([]);
  });

  it('never takes a pick of an LGED survey point, flagged or not', () => {
    const unflagged = { ...lgedOnly, candidates: lgedOnly.candidates.map((c) => ({ ...c, flags: [] })) };
    const { id, ask } = at(unflagged);
    for (const reason of ['name_and_type_match', 'only_candidate_in_union', 'two_sources_agree']) {
      expect(ask(id('lged_edu:901'), reason), reason).toContain(`candidate: ${id('lged_edu:901')} is from LGED's school survey, a name aid only: its points are never a site`);
    }
    expect(ask('none', 'names_differ')).toEqual([]);
  });

  it('still refuses "names differ" when a same-name candidate could be picked', () => {
    const both: SitePayload = { ...lgedOnly, candidates: [...lgedOnly.candidates, { ...base, feature_id: 'osm:n903', names: ['Purba Rampur Govt. Primary School'], kind: 'school_primary', source: 'osm', same_place: [], between_m: {} }] };
    expect(at(both).ask('none', 'names_differ')[0]).toMatch(/same name in the named place/);
    // outside the search area or flagged, it could not be picked: no refusal
    for (const cut of [{ inside_area: false }, { flags: ['duplicate_point'] }]) {
      const gone = { ...both, candidates: both.candidates.map((c) => (c.feature_id === 'osm:n903' ? { ...c, ...cut } : c)) };
      expect(at(gone).ask('none', 'names_differ'), JSON.stringify(cut)).toEqual([]);
    }
  });

  // C-103456: a list tags a girls' high school a college, for a women's college
  const college: SitePayload = {
    ...SITE,
    work: { ...SITE.work, title_en: 'Construction of academic building at Rampur Govt. Women College' },
    phrase: { text: 'Rampur Govt. Women College', inst_type: 'college', core: 'Rampur', village: null, union: null, ward: null },
    places: [{ place_id: 'z-sadar', tier: 'upazila', name_en: 'Sadar', name_bn: 'সদর', precision: 4, ancestors: ['d-x', 'v-y'] }],
    candidates: [{ ...base, feature_id: 'osm:w904', names: ['Rampur Government Girls High School'], kind: 'college', source: 'osm', outside_union_m: null, village: null, same_place: [], between_m: {} }],
  };

  it('takes "type mismatch" when a candidate\'s own name is another kind, and then no pick of it, whatever the reason', () => {
    const { id, ask } = at(college);
    expect(ask('none', 'type_mismatch')).toEqual([]);
    expect(ask('coarser', 'type_mismatch', { coarser_place_id: 'z-sadar' })).toEqual([]);
    // exactly one honest answer: the full-score name still refutes "names differ"
    expect(ask('none', 'names_differ')[0]).toMatch(/same name in the named place/);
    const said = `candidate: ${id('osm:w904')}'s name says it is another kind than "Rampur Govt. Women College"`;
    expect(ask(id('osm:w904'), 'name_and_type_match')).toEqual([said]);
    // the reasons that do not test the kind used to carry it
    const carried = { ...college, work: { ...college.work, title_en: `${college.work.title_en}, village Kharkhari` },
      candidates: [{ ...college.candidates[0], village: 'Kharkhari', same_place: ['Survey of Bangladesh NSDI named points'] }] };
    for (const reason of ['two_sources_agree', 'village_matches']) expect(at(carried).ask(id('osm:w904'), reason), reason).toEqual([said]);
  });

  it('keeps refusing "type mismatch" for a candidate whose name has the phrase\'s kind', () => {
    for (const name of ['Rampur Govt. Women College', 'Rampur Girls School and College', 'Rampur Mohila College', 'Rampur Women']) {
      const same = { ...college, candidates: [{ ...college.candidates[0], names: [name] }] };
      expect(at(same).ask('none', 'type_mismatch'), name).toEqual(['reason: "type_mismatch" does not hold: every candidate is of the kind the phrase names, by its list and by its name']);
    }
  });

  // C-351646: one madrasa, its name spelt two ways
  const respelt: SitePayload = {
    ...SITE,
    work: { ...SITE.work, title_en: 'Construction of academic building of Kolapara Abdul Karim Dhakhil Madrasha' },
    phrase: { text: 'Kolapara Abdul Karim Dhakhil Madrasha', inst_type: 'madrasa', core: 'Kolapara Abdul Karim Dhakhil', village: null, union: null, ward: null },
    candidates: [{ ...base, feature_id: 'nsdi:905', names: ['Kalapara Abdul Karim Dakhil Madrasha'], kind: 'madrasa', source: 'nsdi', s_name: 0.548, outside_union_m: null, village: null, same_place: [], between_m: {} }],
  };

  it('takes "name and type match" for the whole name respelt, above the pick floor and of the exact kind only', () => {
    const { id, ask } = at(respelt);
    expect(ask(id('nsdi:905'), 'name_and_type_match')).toEqual([]);
    const variants: [string, Partial<Candidate>][] = [
      ['another name', { names: ['Kalapara Abdur Rahim Dakhil Madrasha'] }],
      ['a word after', { names: ['Kalapara Abdul Karim Dakhil Madrasha Bazar'] }],
      ['a word more', { names: ['Kalapara Abdul Karim Girls Dakhil Madrasha'] }],
      ['a compatible kind', { type_match: 'compatible' }],
    ];
    for (const [what, v] of variants) {
      const off = { ...respelt, candidates: [{ ...respelt.candidates[0], ...v }] };
      expect(at(off).ask(id('nsdi:905'), 'name_and_type_match'), what).toEqual([expect.stringMatching(/^reason: "name_and_type_match" does not hold/)]);
    }
    const low = { ...respelt, candidates: [{ ...respelt.candidates[0], s_name: 0.45 }] };
    expect(at(low).ask(id('nsdi:905'), 'name_and_type_match').join()).toMatch(/does not have the name of/);
    // a vowel more in a word: "Pilot" and "Poilot"
    const pilot = { ...respelt, phrase: { ...respelt.phrase, text: 'Kolapara Poilot High School', inst_type: 'school_secondary', core: 'Kolapara Poilot' },
      candidates: [{ ...respelt.candidates[0], names: ['Kalapara Pilot High School'], kind: 'school_secondary' }] };
    expect(at(pilot).ask(id('nsdi:905'), 'name_and_type_match')).toEqual([]);
  });

  // review of K11c: a respelt whole name must be the same institution, not a sibling or a namesake
  const school = (text: string, core: string, name: string, s = 0.55): SitePayload => ({
    ...respelt,
    phrase: { ...respelt.phrase, text, core, inst_type: 'school_primary' },
    candidates: [{ ...respelt.candidates[0], names: [name], kind: 'school_primary', s_name: s }],
  });
  const refusedAsRespelt = (pl: SitePayload) => at(pl).ask(at(pl).id('nsdi:905'), 'name_and_type_match');
  const NO = ['reason: "name_and_type_match" does not hold: the facts of this item do not support it'];

  it('refuses a respelt name whose core is under three consonants ("Aralia" / "Aral", C-744018)', () => {
    expect(refusedAsRespelt(school('Aralia High School', 'Aralia', 'Aral High School', 0.5))).toEqual(NO);
  });

  it('refuses a numbered sibling ("Kodalpur-2" / "Kodalpur-5"), and takes the same number written another way', () => {
    expect(refusedAsRespelt(school('Kodalpur-2 Govt. Primary School', 'Kodalpur 2', 'Kodalpur-5 Govt. Primary School', 0.563))).toEqual(NO);
    expect(refusedAsRespelt(school('Kodalpur-2 Govt. Primary School', 'Kodalpur 2', 'Kodalpur 02 Govt Primary School'))).toEqual([]);
    expect(refusedAsRespelt(school('Kodalpur Govt. Primary School', 'Kodalpur', 'Kodalpur-1 Govt. Primary School'))).toEqual(NO);
  });

  it('refuses a sibling told apart by a short word ("(Ka)" / "(Kha)")', () => {
    expect(refusedAsRespelt(school('Rampur (Ka) Govt. Primary School', 'Rampur Ka', 'Rampur (Kha) Govt. Primary School'))).toEqual(NO);
    expect(refusedAsRespelt(school('Rampur (Ka) Govt. Primary School', 'Rampur Ka', 'Rampoor (Ka) Govt Primary School'))).toEqual([]);
  });

  it('refuses a respelt pick when another candidate of the exact kind has a near-perfect name (C-260033)', () => {
    const one = school('Kolapara Poilot Govt. Primary School', 'Kolapara Poilot', 'Kalapara Pilot Govt. Primary School');
    const better = { ...one, candidates: [...one.candidates, { ...one.candidates[0], feature_id: 'osm:n906', names: ['Kolapara Poilot Govt. Primary School'], source: 'osm', s_name: 0.9 }] };
    expect(refusedAsRespelt(one)).toEqual([]);
    expect(refusedAsRespelt(better)).toEqual(NO);
    // only of the exact kind: a near-perfect name of another kind does not stand in the way
    const otherKind = { ...better, candidates: better.candidates.map((x) => (x.feature_id === 'osm:n906' ? { ...x, type_match: 'compatible' as const } : x)) };
    expect(refusedAsRespelt(otherKind)).toEqual([]);
  });
});

describe('the name rules', () => {
  const c = (names: string[]): Candidate => ({ ...SITE.candidates[0], names });

  it('latinSkeleton keeps the consonants two romanisations share (public.dm_skel)', () => {
    expect(latinSkeleton('Keorjori')).toBe(latinSkeleton('Keyarjor'));
    expect(latinSkeleton('Kapasia')).toBe('kps');
    expect(latinSkeleton('Nolchira Dhakhil')).toBe(latinSkeleton('Nalchira Dakhil'));
    expect(latinSkeleton('Phulbari Chhatak')).toBe(latinSkeleton('Fulbari Chatak'));
    expect(latinSkeleton('Rampur')).not.toBe(latinSkeleton('Rajpur'));
    expect(latinSkeleton('খড়খড়ী উচ্চ বিদ্যালয়')).toBe('');
  });

  it('sameNameRespelt compares whole names and never an empty skeleton', () => {
    const at = (text: string, core: string, cand: Candidate) => ({ ...SITE, phrase: { ...SITE.phrase, text, core }, candidates: [cand] });
    const k = c(['x', 'Kalapara Dakhil Madrasha']);
    expect(sameNameRespelt(at('Kolapara Dhakhil Madrasha', 'Kolapara Dhakhil', k), k)).toBe(true);
    const bazar = c(['Kalapara Dakhil Madrasha Bazar']);
    expect(sameNameRespelt(at('Kolapara Dhakhil Madrasha', 'Kolapara Dhakhil', bazar), bazar)).toBe(false);
    const bn = c(['খড়খড়ী উচ্চ বিদ্যালয়']);
    expect(sameNameRespelt(at('খড়খড়ী উচ্চ বিদ্যালয়', 'খড়খড়ী', bn), bn)).toBe(false);
  });

  it('numbersOf reads numbers as numbers, Bangla digits too; shortWords keeps Ka and Kha apart', () => {
    expect(numbersOf('Kodalpur No-02 GPS')).toEqual([2]);
    expect(numbersOf('Kodalpur No. 2 GPS')).toEqual([2]);
    expect(numbersOf('কোদালপুর ০২ নং')).toEqual([2]);
    expect(numbersOf('Rampur GPS')).toEqual([]);
    expect(shortWords('Rampur (Ka) GPS')).toEqual(['gps', 'ka']);
    expect(shortWords('Rampur (Kha) GPS')).not.toEqual(shortWords('Rampur (Ka) GPS'));
    expect(shortWords('Rampur Primary School')).toEqual([]);
  });

  it('namedAsOtherKind reads school, college and madrasa words only', () => {
    expect(namedAsOtherKind('college', c(['Rampur Girls High School']))).toBe(true);
    expect(namedAsOtherKind('college', c(['Rampur Girls High School', 'রামপুর বালিকা কলেজ']))).toBe(false);
    expect(namedAsOtherKind('school_secondary', c(['Rampur Degree College']))).toBe(true);
    expect(namedAsOtherKind('school_college', c(['Rampur High School']))).toBe(false);
    expect(namedAsOtherKind('school_primary', c(['Rampur GPS']))).toBe(false);
    expect(namedAsOtherKind('madrasa', c(['Rampur Dakhil Madrasah']))).toBe(false);
    expect(namedAsOtherKind('madrasa', c(['Rampur Govt. Primary School']))).toBe(true);
    expect(namedAsOtherKind('school_secondary', c(['Rampur']))).toBe(false); // no kind word: nothing said
    expect(namedAsOtherKind('mosque', c(['Rampur High School']))).toBe(false); // a kind it does not read
    // Bangla, other spellings and glued words
    expect(namedAsOtherKind('college', c(['রামপুর স্কুল']))).toBe(true);
    expect(namedAsOtherKind('college', c(['রামপুর উচ্চবিদ্যালয়']))).toBe(true);
    expect(namedAsOtherKind('school_secondary', c(['Rampur Degreecollege']))).toBe(true);
    expect(namedAsOtherKind('school_secondary', c(['Rampur Madrassah']))).toBe(true);
    expect(namedAsOtherKind('school_secondary', c(['রামপুর দাখিল মাদ্রাছা']))).toBe(true);
    expect(namedAsOtherKind('madrasa', c(['রামপুর আলিম মাদরাসা']))).toBe(false);
    // a school and college is both
    expect(namedAsOtherKind('college', c(['রামপুর স্কুল এন্ড কলেজ']))).toBe(false);
    expect(namedAsOtherKind('school_primary', c(['রামপুর স্কুল এন্ড কলেজ']))).toBe(false);
    expect(namedAsOtherKind('madrasa', c(['রামপুর স্কুল এন্ড কলেজ']))).toBe(true);
    // a place named after a school is no school ("Schoolpara")
    expect(namedAsOtherKind('college', c(['Schoolpara']))).toBe(false);
  });

  it('pickable is every pick check but the name and the reason', () => {
    expect(pickable(SITE.candidates[0])).toBe(true);
    for (const v of [{ type_match: 'rejected' as const }, { site_ok: false }, { inside_area: false }, { flags: ['generic_name'] }, { source: 'lged_edu' }]) {
      expect(pickable({ ...SITE.candidates[0], ...v }), JSON.stringify(v)).toBe(false);
    }
  });
});

describe('a stretch answer', () => {
  const s = row('C-3', STRETCH);
  const salt = 'loc-queue-stretch-20261211-1405-001-a';
  // In this file, which label does the line's end (the Upazila Road end, Rampur) carry?
  const rampur = startIsEnd1(salt, 'C-3') ? 'end2' : 'end1';
  const kashipur = rampur === 'end1' ? 'end2' : 'end1';
  const ask = (pick: string, reason: string) => ({ record_id: 'C-3', input_hash: s.inputHash, task: 'stretch', pick, reason, model: 'test' });

  it('is stored with end1 meaning the line’s start, whatever this file called it', () => {
    const c = validateAnswer(ask(rampur, 'meets_higher_class_road'), s, salt);
    expect(rules(c)).toEqual([]);
    expect(c.ok && c.answer.pick).toBe('end2'); // the Rampur end is the line's end
    expect(rules(validateAnswer(ask(rampur, 'end_name_matches'), s, salt))).toEqual([]);
  });

  it('checks the reason at the end it names', () => {
    expect(rules(validateAnswer(ask(kashipur, 'meets_higher_class_road'), s, salt))[0]).toMatch(/meets no higher-class road/);
    expect(rules(validateAnswer(ask(kashipur, 'end_name_matches'), s, salt))[0]).toMatch(/nothing at .* has the name of the road's first end \(Rampur Bazar\)/);
    expect(rules(validateAnswer(ask('unknown', 'ends_unclear'), s, salt))).toEqual([]);
    expect(rules(validateAnswer(ask('unknown', 'end_name_matches'), s, salt))[0]).toMatch(/takes ends_unclear/);
    expect(rules(validateAnswer(ask('none', 'ends_unclear'), s, salt))[0]).toMatch(/end1, end2 or unknown/);
  });

  it('takes end_name_matches only when the name tells the two ends apart (independent check of L4)', () => {
    // both ends lie in union Rampur, the first end's name is "Rampur Bazar": neither end is told apart
    const same = row('C-3', { ...STRETCH, ends: { start: { ...STRETCH.ends.start, union: 'Rampur', features: [] }, end: { ...STRETCH.ends.end, features: [] } } });
    const a = (pick: string) => ({ ...ask(pick, 'end_name_matches'), input_hash: same.inputHash });
    for (const pick of ['end1', 'end2']) expect(rules(validateAnswer(a(pick), same, salt))[0], pick).toMatch(/both ends have the name/);
    // a feature called just "Bazar" at the start is not "Rampur Bazar"
    const generic = row('C-3', { ...STRETCH, ends: { start: { ...STRETCH.ends.start, union: 'Kashipur', features: [{ name: 'Bazar', kind: 'market', m: 30 }] }, end: { ...STRETCH.ends.end, features: [], union: null } } });
    const startPick = startIsEnd1(salt, 'C-3') ? 'end1' : 'end2';
    expect(rules(validateAnswer({ ...ask(startPick, 'end_name_matches'), input_hash: generic.inputHash }, generic, salt))[0]).toMatch(/nothing at .* has the name/);
  });
});

describe('hasWords', () => {
  it('matches whole words in Latin and Bangla, ignoring case and punctuation', () => {
    expect(hasWords('at Kharkhari, Rampur Union', 'kharkhari')).toBe(true);
    expect(hasWords('at Kharkharia, Rampur', 'Kharkhari')).toBe(false);
    expect(hasWords('খড়খড়ী উচ্চ বিদ্যালয়', 'খড়খড়ী')).toBe(true);
    expect(hasWords('anything', '')).toBe(false);
  });
});
