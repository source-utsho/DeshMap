import { describe, expect, it } from 'vitest';
import { candidateIds, startIsEnd1 } from './item';
import { row, MULTI_PARTS, SITE, STRETCH } from './test-fixtures';
import { freeTextProblems, hasWords, modelProblems, validateAnswer, type Checked } from './validate';

const SALT = 'loc-queue-site-20261211-1405-001-a';
const r = row('C-1', SITE);
const ids = candidateIds(SALT, SITE.candidates.map((c) => c.feature_id));
const HS = ids.get('lged_edu:aa11')!; // the high school, village Kharkhari, two sources
const OSM = ids.get('osm:n7')!; // the same school in OpenStreetMap
const PRIMARY = ids.get('lged_edu:bb22')!; // a primary school 1.2 km outside the union

const line = (pick: string, reason: string, extra: Record<string, unknown> = {}) =>
  ({ record_id: 'C-1', input_hash: r.inputHash, task: 'site', pick, reason, note: '', model: 'test', ...extra });
const rules = (c: Checked) => (c.ok ? [] : c.problems.map((p) => `${p.rule}: ${p.message}`));

describe('a site answer', () => {
  it('maps the file’s id to the feature it stands for', () => {
    const c = validateAnswer(line(HS, 'name_and_type_match'), r, SALT);
    expect(rules(c)).toEqual([]);
    expect(c.ok && c.answer).toMatchObject({ pick: HS, featureId: 'lged_edu:aa11', coarserPlaceId: null, note: null });
  });

  it('is refused when its id belongs to the other reader’s file', () => {
    const other = candidateIds('loc-queue-site-20261211-1405-001-b', SITE.candidates.map((c) => c.feature_id)).get('lged_edu:aa11')!;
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
    const aloneId = candidateIds(SALT, alone.payload.task === 'site' ? alone.payload.candidates.map((c) => c.feature_id) : []).get('lged_edu:aa11')!;
    expect(rules(validateAnswer({ ...line(aloneId, 'only_candidate_in_union'), input_hash: alone.inputHash }, alone, SALT))).toEqual([]);
    const weak = row('C-1', { ...SITE, candidates: SITE.candidates.map((c) => ({ ...c, s_name: 0.5 })) });
    // the refusal does not tell the hidden score, only that the facts do not carry the reason
    expect(rules(validateAnswer({ ...line(HS, 'name_and_type_match'), input_hash: weak.inputHash }, weak, SALT))).toEqual(['reason: "name_and_type_match" does not hold: the facts of this item do not support it']);
    expect(rules(validateAnswer(line(HS, 'several_alike'), r, SALT))[0]).toMatch(/a candidate takes one of name_and_type_match/);
  });

  it('never takes a candidate without the institution\'s name, whatever the reason (independent check of L4)', () => {
    // s_name 0.1 and a compatible kind: two_sources_agree used to carry it
    const far = row('C-1', { ...SITE, candidates: SITE.candidates.map((c) => (c.feature_id === 'lged_edu:aa11' ? { ...c, s_name: 0.1, type_match: 'compatible' as const } : c)) });
    for (const reason of ['two_sources_agree', 'village_matches', 'name_and_type_match']) {
      const p = rules(validateAnswer({ ...line(HS, reason), input_hash: far.inputHash }, far, SALT));
      expect(p).toContain(`candidate: ${HS} does not have the name of "Kharkhari High School" (sheet rule: same name), whatever the reason`);
    }
    const alone = row('C-1', { ...SITE, candidates: [{ ...SITE.candidates[0], s_name: 0.3 }] });
    const id = candidateIds(SALT, ['lged_edu:aa11']).get('lged_edu:aa11')!;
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
