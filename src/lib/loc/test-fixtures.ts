// Made-up items for the tests of the agent-session path, in the shape step 36 writes
// (pub.loc_candidate.payload). Names are invented; no real feature or record is described.

import { inputHash, type Candidate, type CandidateRow, type SitePayload, type StretchPayload } from './item';

const cand = (c: Partial<Candidate> & Pick<Candidate, 'feature_id' | 'names'>): Candidate => ({
  kind: 'school_secondary',
  source: 'lged_edu',
  source_title: 'LGED education facilities',
  source_year: 2005,
  village: null,
  ward: null,
  union: 'Rampur',
  upazila: 'Sadar',
  outside_union_m: 0,
  between_m: {},
  same_place: [],
  flags: [],
  kind_in_union: 2,
  s_name: 1,
  type_match: 'exact',
  site_ok: true,
  inside_area: true,
  ...c,
});

export const SITE: SitePayload = {
  task: 'site',
  gz_snapshot: '2026-12-01',
  work: {
    title_en: 'Construction of 4 storied academic building at Kharkhari High School, Kharkhari, Rampur Union',
    title_bn: 'খড়খড়ী উচ্চ বিদ্যালয়ের একাডেমিক ভবন নির্মাণ',
    description: null,
    location_words: ['Rampur, Sadar'],
    office: 'Office of the Executive Engineer, EED',
    office_address: 'Sadar',
    n_named: 1,
  },
  phrase: { text: 'Kharkhari High School', inst_type: 'school_secondary', core: 'kharkhari', village: 'Kharkhari', union: 'Rampur', ward: null },
  part: null,
  places: [
    { place_id: 'u-rampur', tier: 'union', name_en: 'Rampur', name_bn: 'রামপুর', precision: 3, ancestors: ['z-sadar', 'd-x', 'v-y'] },
  ],
  candidates: [
    // (an NSDI point: LGED's survey, the source of bb22, is a name aid a reader never picks)
    cand({ feature_id: 'nsdi:aa11', names: ['Kharkhari High School'], source: 'nsdi', source_title: 'Survey of Bangladesh NSDI named points', source_year: null, village: 'Kharkhari', between_m: { 'osm:n7': 40, 'lged_edu:bb22': 2300 }, same_place: ['OpenStreetMap'] }),
    cand({ feature_id: 'osm:n7', names: ['Kharkhari High School', 'খড়খড়ী উচ্চ বিদ্যালয়'], source: 'osm', source_title: 'OpenStreetMap', source_year: 2026, between_m: { 'nsdi:aa11': 40, 'lged_edu:bb22': 2310 }, same_place: ['Survey of Bangladesh NSDI named points'] }),
    cand({ feature_id: 'lged_edu:bb22', names: ['Kharkhari Govt Primary School'], kind: 'school_primary', outside_union_m: 1200, s_name: 0.7, type_match: 'rejected', between_m: { 'nsdi:aa11': 2300, 'osm:n7': 2310 } }),
  ],
  alikes: [{ name: 'Kharkhari Girls High School', list: 'banbeis' }],
};

export const MULTI_PARTS: SitePayload[] = [1, 2].map((n) => ({
  ...SITE,
  work: { ...SITE.work, title_en: 'Repair of Rampur Jame Mosque and Rampur Eidgah, Rampur Union', title_bn: null, n_named: 2 },
  phrase: n === 1
    ? { text: 'Rampur Jame Mosque', inst_type: 'mosque', core: 'rampur', village: null, union: 'Rampur', ward: null }
    : { text: 'Rampur Eidgah', inst_type: 'eidgah', core: 'rampur', village: null, union: 'Rampur', ward: null },
  part: { n, of: 2 },
  candidates: n === 1
    ? [cand({ feature_id: 'osm:n100', names: ['Rampur Jame Masjid'], kind: 'mosque', source: 'osm', source_title: 'OpenStreetMap', source_year: 2026 })]
    : [cand({ feature_id: 'osm:n200', names: ['Rampur Eidgah'], kind: 'eidgah', source: 'osm', source_title: 'OpenStreetMap', source_year: 2026 })],
  alikes: [],
}));

export const STRETCH: StretchPayload = {
  task: 'stretch',
  gz_snapshot: '2026-12-01',
  work: { title_en: 'Improvement of Rampur Bazar - Kashipur GC Road Ch. 1100-2100 m (Road ID 152334057)', title_bn: null, description: null },
  road: { code: '152334057', name: 'Rampur Bazar - Kashipur GC Road', length_m: 4210 },
  chainage: { text: '1100-2100 m', from_m: 1100, to_m: 2100 },
  ends: {
    start: { joins: 'Village Road A', joins_higher: false, features: [{ name: 'Kashipur Bazar', kind: 'market', m: 120 }], union: 'Kashipur' },
    end: { joins: 'Upazila Road', joins_higher: true, features: [{ name: 'Rampur Bazar', kind: 'market', m: 60 }], union: 'Rampur' },
  },
  first_end: ['Rampur Bazar'],
};

export function row(recordId: string, payload: SitePayload | StretchPayload, part = 0, nParts = 1): CandidateRow {
  return { recordId, workId: recordId, task: payload.task, part, nParts, priority: 1, inputHash: inputHash(recordId, part, payload), payload };
}
