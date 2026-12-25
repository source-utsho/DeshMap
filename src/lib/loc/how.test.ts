import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PlaceRef } from '@/lib/data/types';
import { translator } from '@/lib/i18n/messages';
import { aboutDetails, aboutLead, aboutLine, aboutName, basisOf, BASIS_BY_EVIDENCE, BASIS_SQL, howLine, howLines, kmText, parseHow, parseStretch, purchaseLines, type HowPlace } from './how';

const bn = translator('bn');
const en = translator('en');

const kapasia: PlaceRef = { placeId: 'U-1', tier: 'upazila', nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', slug: 'kapasia' };
const place = (over: Partial<HowPlace>): HowPlace => ({
  precision: 1,
  evidence: null,
  source: 'warehouse',
  method: null,
  how: null,
  roadCode: null,
  place: kapasia,
  ...over,
});

describe('basis of a pin or a line', () => {
  it('is typed for the record’s own coordinates and roads, null for an area', () => {
    expect(basisOf(1, 'gps_confirmed')).toBe('typed');
    expect(basisOf(1, 'gps_text')).toBe('typed');
    expect(basisOf(2, 'road_cited')).toBe('typed');
    expect(basisOf(1, 'site_gazetteer')).toBe('matched');
    expect(basisOf(1, 'site_compound')).toBe('compound');
    expect(basisOf(1, 'site_agent')).toBe('agent');
    expect(basisOf(1, 'site_confirmed')).toBe('confirmed');
    expect(basisOf(1, 'citizen_pin')).toBe('citizen');
    // method 9: a road found by its name in the title is drawn lighter than one the record gives
    expect(basisOf(2, 'road_named')).toBe('named');
    expect(basisOf(4, 'road_named')).toBeNull();
    expect(basisOf(3, 'site_gazetteer')).toBeNull();
    expect(basisOf(4, 'road_id_upazila')).toBeNull();
    // two visitors confirmed it (method 8): the stored facts say so, whatever the evidence
    expect(basisOf(1, 'gps_text', { method: 'typed_coords', confirm: { state: 'confirmed', yes: 2 } })).toBe('confirmed');
    expect(basisOf(2, 'road_cited', '{"confirm":{"state":"confirmed"}}')).toBe('confirmed');
    expect(basisOf(1, 'gps_text', { confirm: { state: 'disputed' } })).toBe('typed');
    expect(basisOf(1, 'gps_text', 'not json')).toBe('typed');
    expect(basisOf(4, 'gps_text', { confirm: { state: 'confirmed' } })).toBeNull();
  });
  it('says the same in SQL for the tiles', () => {
    for (const [evidence, basis] of Object.entries(BASIS_BY_EVIDENCE)) expect(BASIS_SQL).toContain(`when '${evidence}' then '${basis}'`);
    expect(BASIS_SQL).toMatch(/^case when \(wp\.how -> 'confirm' ->> 'state'\) = 'confirmed' then 'confirmed' else case wp\.evidence .* else 'typed' end end$/);
    expect(BASIS_SQL).not.toMatch(/;|--/);
  });
});

describe('parseHow', () => {
  it('reads the two built methods and refuses what is not a fact sheet', () => {
    expect(parseHow({ method: 'typed_coords', form: 'label', field: 'title', pair: 1, pairs: 2 })).toEqual({
      method: 'typed_coords', form: 'label', field: 'title', pair: 1, pairs: 2, not_drawn: null,
    });
    expect(parseHow('{"method":"road_cited","code":"413453012","road_name":"Kolatia GC Road","checked_by":"named_upazila"}')).toMatchObject({
      method: 'road_cited', code: '413453012', road_name: 'Kolatia GC Road', checked_by: 'named_upazila',
    });
    expect(parseHow({ method: 'road_cited', code: '4134' })).toBeNull();
    expect(parseHow({ code: '413453012' })).toBeNull();
    expect(parseHow('not json')).toBeNull();
    expect(parseHow(null)).toBeNull();
    expect(parseHow([1, 2])).toBeNull();
    expect(parseHow({ method: 'gazetteer', tier: 'A' })).toBeNull();
    expect(parseHow({ method: 'chainage_stretch', from_m: 1 })).toEqual({ method: 'chainage_stretch', from_m: 1 });
  });
});

describe('parseStretch', () => {
  it('reads an int4range as Postgres writes it', () => {
    expect(parseStretch('[100,2201)')).toEqual([100, 2200]);
    expect(parseStretch('[0,751)')).toEqual([0, 750]);
    expect(parseStretch('(5,10]')).toEqual([6, 10]);
    expect(parseStretch('empty')).toBeNull();
    expect(parseStretch(null)).toBeNull();
    expect(parseStretch('[10,10)')).toBeNull();
  });
});

describe('how we know where', () => {
  it('a pin DeshMap read from the title', () => {
    const p = place({ evidence: 'gps_text', source: 'title_gps', method: 'typed_coords', how: { method: 'typed_coords', field: 'title' } });
    expect(howLine(p, 'en', en)).toBe('The work’s title gives the coordinates (latitude and longitude); DeshMap read them and put the pin there.');
    expect(howLine(p, 'bn', bn)).toBe('কাজের শিরোনামে স্থানাঙ্ক (অক্ষাংশ ও দ্রাঘিমাংশ) লেখা আছে; দেশম্যাপ তা পড়ে পিন বসিয়েছে।');
    expect(howLine({ ...p, how: { method: 'typed_coords', field: 'description' } }, 'en', en)).toMatch(/^The work’s description gives/);
  });
  it('a typed pin that a pin check kept off the map says why', () => {
    const p = place({ precision: 3, evidence: 'coarse_point', source: 'title_gps', method: 'typed_coords', how: { method: 'typed_coords', not_drawn: 'coarse_point' } });
    // (C-685812 types "Longitude 90.5300": four decimals written, two that count; the sentence must
    // not say the record writes two only - second check of L1)
    expect(howLine(p, 'en', en)).toBe(
      'The record gives coordinates, but they are not shown as a pin: at least one of them stops at the second decimal place (as 90.53 or 90.5300 do), which is good only to about 1 km.',
    );
    expect(howLine(p, 'bn', bn)).toMatch(/অন্তত একটি স্থানাঙ্ক দশমিকের পর দ্বিতীয় ঘরেই শেষ \(যেমন ৯০\.৫৩ বা ৯০\.৫৩০০\)/);
    expect(howLine({ ...p, how: null, source: 'warehouse', method: null, evidence: 'shared_point' }, 'bn', bn)).toMatch(/^রেকর্ডে স্থানাঙ্ক লেখা আছে, কিন্তু পিন বসানো হয়নি: একই স্থানাঙ্ক/);
  });
  it('a typed pin far from the one upazila its text names says so (second check of L1, C-645593)', () => {
    const p = place({ precision: 4, evidence: 'point_far_from_named_upazila', source: 'title_gps', method: 'typed_coords', how: { method: 'typed_coords', not_drawn: 'point_far_from_named_upazila' } });
    expect(howLine(p, 'en', en)).toBe('The record gives coordinates, but they are not shown as a pin: they lie more than 2 km outside the upazila the record names.');
    expect(howLine(p, 'bn', bn)).toBe('রেকর্ডে স্থানাঙ্ক লেখা আছে, কিন্তু পিন বসানো হয়নি: স্থানাঙ্কটি রেকর্ডে লেখা উপজেলা থেকে ২ কিলোমিটারের বেশি দূরে।');
    expect(howLine({ ...p, how: null, source: 'warehouse', method: null, evidence: 'point_far_from_named_place' }, 'en', en)).toBe(
      'The record gives coordinates, but they are not shown as a pin: they lie more than 2 km outside the union the record names.',
    );
  });
  it('a pin far from the pourashava its text names, or refused on another record of the work, says so (check of the stage-1 fixes, 12 Dec 2026)', () => {
    const p = place({ precision: 4, evidence: 'point_far_from_named_pourashava', source: 'title_gps', method: 'typed_coords', how: { method: 'typed_coords', not_drawn: 'point_far_from_named_pourashava' } });
    expect(howLine(p, 'en', en)).toBe('The record gives coordinates, but they are not shown as a pin: they lie more than 2 km outside the pourashava (town) the record names.');
    expect(howLine(p, 'bn', bn)).toBe('রেকর্ডে স্থানাঙ্ক লেখা আছে, কিন্তু পিন বসানো হয়নি: স্থানাঙ্কটি রেকর্ডে লেখা পৌরসভা থেকে ২ কিলোমিটারের বেশি দূরে।');
    const twin = { ...p, precision: 3, how: null, source: 'warehouse', method: null, evidence: 'point_refused_in_work' };
    expect(howLine(twin, 'en', en)).toBe(
      'The record gives coordinates, but they are not shown as a pin: another record of this work gives the same coordinates, and they lie more than 2 km from the place that record names.',
    );
    expect(howLine(twin, 'bn', bn)).toMatch(/^রেকর্ডে স্থানাঙ্ক লেখা আছে, কিন্তু পিন বসানো হয়নি: একই কাজের আরেকটি রেকর্ডেও/);
    // and it is not counted as a pin of the record
    expect(howLines([twin, place({ evidence: 'gps_confirmed' })], 'en', en)).toHaveLength(2);
  });
  it('several pins from one title are one line, counted', () => {
    const pins = [1, 2, 3].map((i) => place({ evidence: 'gps_text', method: 'typed_coords', how: { method: 'typed_coords', field: 'title', pair: i, pairs: 3 } }));
    expect(howLines(pins, 'en', en)).toEqual(['The record gives the coordinates of 3 places; there is a pin at each.']);
    expect(howLines(pins, 'bn', bn)).toEqual(['রেকর্ডে ৩টি জায়গার স্থানাঙ্ক লেখা আছে; প্রতিটিতে একটি পিন।']);
    // with the warehouse's own pin of the same title: four pins, one line
    expect(howLines([place({ evidence: 'gps_confirmed' }), ...pins], 'en', en)).toEqual(['The record gives the coordinates of 4 places; there is a pin at each.']);
  });
  it('the warehouse’s own pins and roads', () => {
    expect(howLine(place({ evidence: 'gps_confirmed' }), 'en', en)).toBe('The record gives the coordinates (latitude and longitude); the pin is there.');
    expect(howLine(place({ precision: 2, evidence: 'road_code', roadCode: '333325073' }), 'en', en)).toBe(
      'LGED road 333325073: its name in LGED’s road map is the road the record names, and the line is that road.',
    );
    expect(howLine(place({ precision: 4, evidence: 'named_upazila' }), 'en', en)).toBeNull();
  });
  it('a road the record names whose line in LGED’s map is another road, or has no name, is not drawn and says so', () => {
    const differs = place({ precision: 4, evidence: 'road_name_differs', roadCode: '359745038' });
    expect(howLine(differs, 'en', en)).toBe(
      'The source links this work to LGED road 359745038, but LGED’s road map gives that number to a road with another name, so no line is drawn.',
    );
    expect(howLine(differs, 'bn', bn)).toBe(
      'তথ্যসূত্রে কাজটি এলজিইডির রাস্তা 359745038-এর সঙ্গে যুক্ত, কিন্তু এলজিইডির রাস্তার মানচিত্রে এই নম্বর অন্য নামের একটি রাস্তার, তাই কোনো রেখা আঁকা হয়নি।',
    );
    expect(howLine(place({ precision: 4, evidence: 'road_name_unchecked', roadCode: '359745038' }), 'en', en)).toBe(
      'The source links this work to LGED road 359745038, but that road has no name in LGED’s road map to check it against, so no line is drawn.',
    );
    // no code, no sentence
    expect(howLine(place({ precision: 4, evidence: 'road_name_differs', roadCode: null }), 'en', en)).toBeNull();
  });
  it('a cited road, its name and what its ID was checked against', () => {
    const p = place({
      precision: 2, evidence: 'road_cited', source: 'title_text', method: 'road_cited', roadCode: '326384090',
      how: { method: 'road_cited', code: '326384090', road_name: 'Fothya Nagar RHD-Kolatia GC Road', checked_by: 'named_upazila' },
    });
    expect(howLine(p, 'en', en)).toBe(
      'The title gives LGED road ID 326384090; the line is that road in LGED’s road map: Fothya Nagar RHD-Kolatia GC Road. The ID’s first five digits are the code of Kapasia Upazila, which the record names too.',
    );
    expect(howLine(p, 'bn', bn)).toBe(
      'শিরোনামে এলজিইডির রাস্তার আইডি 326384090 দেওয়া আছে; রেখাটি এলজিইডির রাস্তার মানচিত্রে সেই রাস্তা: Fothya Nagar RHD-Kolatia GC Road। আইডির প্রথম পাঁচ অঙ্ক কাপাসিয়া উপজেলার কোড; রেকর্ডেও সেই জায়গার নাম আছে।',
    );
    const office = { ...p, how: { method: 'road_cited', code: '326384090', checked_by: 'office_district' } as const };
    expect(howLine(office, 'en', en)).toBe('The title gives LGED road ID 326384090; the line is that road in LGED’s road map. The ID’s first five digits are the code of Kapasia Upazila.');
  });
  it('a renumbered code (method 1, card B5b): the cited ID, the 2014 map\'s ID and how far down the list', () => {
    const how = parseHow({ method: 'road_code_renumbered', code: '164864014', map_code: '164864019', k: 5,
      road_name: 'Testpur-Demohat Road.', road_type: 'VR-B', length_m: 1980, checked_by: 'named_upazila', prefix: '16486' });
    expect(how).toEqual({ method: 'road_code_renumbered', code: '164864014', map_code: '164864019', k: 5,
      road_name: 'Testpur-Demohat Road.', road_type: 'VR-B', length_m: 1980, checked_by: 'named_upazila', prefix: '16486' });
    const p = place({ precision: 2, evidence: 'road_code_renumbered', source: 'title_text', method: 'road_code_renumbered', roadCode: '164864019', how });
    expect(howLine(p, 'en', en)).toBe(
      'The title gives LGED road ID 164864014. LGED’s road map is from 2014 and numbers the roads of the time: there this road is 164864019, 5 places later in the list. The line is that road, Testpur-Demohat Road, because its name is the road the title names.',
    );
    expect(howLine(p, 'bn', bn)).toBe(
      'শিরোনামে এলজিইডির রাস্তার আইডি 164864014 দেওয়া আছে। এলজিইডির রাস্তার মানচিত্রটি ২০১৪ সালের, তাতে রাস্তার নম্বর তখনকার: সেখানে এই রাস্তা 164864019, তালিকায় ৫ ঘর পরে। রেখাটি সেই রাস্তা, Testpur-Demohat Road, কারণ এর নামই শিরোনামে লেখা রাস্তার নাম।',
    );
    // drawn by its name, so lighter like method 9's lines
    expect(basisOf(2, 'road_code_renumbered')).toBe('named');
    // not the map's code, no k, or no name: nothing to say
    expect(parseHow({ method: 'road_code_renumbered', code: '164864014', k: 5 })).toBeNull();
    expect(parseHow({ method: 'road_code_renumbered', code: '164864014', map_code: '164864019', k: 0 })).toBeNull();
    expect(howLine({ ...p, how: { method: 'road_code_renumbered', code: '164864014', map_code: '164864019', k: 5 } }, 'en', en)).toBeNull();
  });
  it('a derived code on an uncoded upazila\'s road (method 1, card RD1): the cited ID and the road, never the derived number', () => {
    const how = parseHow({ method: 'road_code_derived', code: '361521023', map_code: '361521025', k: 2,
      road_name: 'Testpur-Demohat Road.', road_type: 'VR-B', length_m: 1980, checked_by: 'named_upazila', prefix: '36152' });
    expect(how).toEqual({ method: 'road_code_derived', code: '361521023', map_code: '361521025', k: 2,
      road_name: 'Testpur-Demohat Road.', road_type: 'VR-B', length_m: 1980, checked_by: 'named_upazila', prefix: '36152' });
    const p = place({ precision: 2, evidence: 'road_code_derived', source: 'title_text', method: 'road_code_derived', roadCode: 'lged2014:0a1b2c3d:1025', how });
    expect(howLine(p, 'en', en)).toBe(
      'The title gives LGED road ID 361521023. LGED’s road map is from 2014 and gives the roads of this upazila no numbers, so DeshMap looked for the ID among the upazila’s roads in the order of the map. The line is the road whose name is the road the title names: Testpur-Demohat Road.',
    );
    expect(howLine(p, 'bn', bn)).toBe(
      'শিরোনামে এলজিইডির রাস্তার আইডি 361521023 দেওয়া আছে। এলজিইডির রাস্তার মানচিত্রটি ২০১৪ সালের, তাতে এই উপজেলার রাস্তাগুলোর কোনো নম্বর নেই; তাই দেশম্যাপ মানচিত্রের ক্রম ধরে উপজেলার রাস্তাগুলোর মধ্যে আইডিটি খুঁজেছে। রেখাটি সেই রাস্তা, যার নামই শিরোনামে লেখা রাস্তার নাম: Testpur-Demohat Road।',
    );
    // neither the derived number nor the map's key is said
    expect(howLine(p, 'en', en)).not.toMatch(/361521025|lged2014/);
    // k 0 is the cited number itself; drawn by its name, so lighter like method 9's lines
    expect(parseHow({ ...how, k: 0 })).toMatchObject({ method: 'road_code_derived', k: 0 });
    expect(basisOf(2, 'road_code_derived')).toBe('named');
    // no derived number, a negative k, or no name: nothing to say
    expect(parseHow({ method: 'road_code_derived', code: '361521023', k: 2 })).toBeNull();
    expect(parseHow({ method: 'road_code_derived', code: '361521023', map_code: '361521025', k: -1 })).toBeNull();
    expect(howLine({ ...p, how: { method: 'road_code_derived', code: '361521023', map_code: '361521025', k: 2 } }, 'en', en)).toBeNull();
  });
  it('an RHD package (method 6a, card K7): the package number and the road, credited to RHD', () => {
    const how = parseHow({ method: 'rhd_package', package_no: 'e-GP/01/PMP/Test/2022-23', roads: ['N3', 'bad'], n_parts: 2, division: 'Testpur' });
    expect(how).toEqual({ method: 'rhd_package', package_no: 'e-GP/01/PMP/Test/2022-23', roads: ['N3'], n_parts: 2, division: 'Testpur' });
    const p = place({ precision: 2, evidence: 'rhd_package', source: 'rhd_gis', method: 'rhd_package', roadCode: 'N3', how });
    expect(howLine(p, 'en', en)).toBe(
      'The record’s package number e-GP/01/PMP/Test/2022-23 is a package the Roads and Highways Department (RHD) draws on its own map of works; the line is that drawing, on RHD road N3.',
    );
    expect(howLine({ ...p, how: { method: 'rhd_package', package_no: 'P1', roads: ['N3', 'R281'], n_parts: 2 } }, 'bn', bn)).toBe(
      'রেকর্ডের প্যাকেজ নম্বর P1 সড়ক ও জনপথ অধিদপ্তর (সওজ) তাদের নিজেদের কাজের মানচিত্রে এঁকেছে; রেখাটি সেই আঁকা অংশ।',
    );
    // the record's own package: typed, drawn full
    expect(basisOf(2, 'rhd_package')).toBe('typed');
    expect(parseHow({ method: 'rhd_package', package_no: 'P1', n_parts: 0 })).toBeNull();
    // not a line: nothing to say
    expect(howLine({ ...p, precision: 4 }, 'en', en)).toBeNull();
  });
  it('an RHD km stretch (method 6b, card K7): the road, the km and the band', () => {
    const how = parseHow({ method: 'rhd_stretch', road_no: 'Z1412', road_name: 'Testpur-Demohat Road', band_m: 300,
      ranges: [{ from_km: 7.1, to_km: 7.41 }, { from_km: 12, to_km: 12 }] });
    expect(how).toEqual({ method: 'rhd_stretch', road_no: 'Z1412', road_name: 'Testpur-Demohat Road', band_m: 300,
      ranges: [{ from_km: 7.1, to_km: 7.41 }, { from_km: 12, to_km: 12 }] });
    const p = place({ precision: 2, evidence: 'road_stretch_rhd', source: 'rhd_gis', method: 'rhd_stretch', roadCode: 'Z1412', how });
    expect(howLine(p, 'en', en)).toBe(
      'The title gives RHD road Z1412 and km 7.1–7.41, 12; the line is that part of the road on RHD’s own road map, 300 m longer at each end because a km figure is not exact.',
    );
    expect(howLine(p, 'bn', bn)).toBe(
      'শিরোনামে সওজের সড়ক Z1412 ও কিলোমিটার ৭.১–৭.৪১, ১২ দেওয়া আছে; রেখাটি সওজের নিজের সড়ক মানচিত্রে সড়কের সেই অংশ, দুই প্রান্তে ৩০০ মিটার করে বাড়ানো, কারণ কিলোমিটারের হিসাব হুবহু নয়।',
    );
    expect(basisOf(2, 'road_stretch_rhd')).toBe('typed');
    // a range that runs backwards, no range, or not an RHD number: not a known shape
    expect(parseHow({ method: 'rhd_stretch', road_no: 'Z1412', band_m: 300, ranges: [{ from_km: 9, to_km: 8 }] })).toBeNull();
    expect(parseHow({ method: 'rhd_stretch', road_no: 'Z1412', band_m: 300, ranges: [] })).toBeNull();
    expect(parseHow({ method: 'rhd_stretch', road_no: '333325073', band_m: 300, ranges: [{ from_km: 1, to_km: 2 }] })).toBeNull();
    // the fallback for a P2 code says nothing of LGED for an RHD number
    expect(howLine({ ...p, how: null, method: null }, 'en', en)).toBeNull();
  });
  it('an LGED urban scheme (method 11, card LG1): the engineer’s drawing, the copy, the three checks, the photo', () => {
    const raw = {
      method: 'lgcrrp_scheme', scheme_id: 101, scheme_name: 'Construction of RCC Road from Testpur Bazar to Demo School',
      town: 'Testpur Paurashava', package_no: 'LGCRRP/TESTPUR/2022-23/W-03', sector: 'Road', drawing: 'line',
      stated_m: 1200, drawn_m: 1180, length: 'agrees', photo_tier: 'A', photo_m: 35, parts: 3, parts_drawn: 3, copied: '2026-12-25',
    };
    const how = parseHow(raw);
    expect(how).toEqual(raw);
    const p = place({ precision: 2, evidence: 'lgcrrp_scheme', source: 'lgcrrp_mis', method: 'lgcrrp_scheme', how });
    expect(howLine(p, 'en', en)).toBe(
      'The town’s engineer drew this line for “Construction of RCC Road from Testpur Bazar to Demo School” (package LGCRRP/TESTPUR/2022-23/W-03, Testpur Paurashava) on the website of LGED’s urban programme, LGCRRP. That website was due to close on 31 December 2026; DeshMap copied the drawing on 25 December 2026. DeshMap checked it three ways: the engineer marked it as correct, it lies inside Kapasia Upazila, and its length on the map, 1,180 m, is close to the 1,200 m the scheme states. One of the engineer’s photos of the work was taken 35 m from it.',
    );
    expect(howLine(p, 'bn', bn)).toBe(
      'এই রেখাটি শহরের প্রকৌশলী এঁকেছেন এলজিইডির নগর কর্মসূচি LGCRRP-এর ওয়েবসাইটে, “Construction of RCC Road from Testpur Bazar to Demo School” কাজের জন্য (প্যাকেজ LGCRRP/TESTPUR/2022-23/W-03, Testpur Paurashava)। ওয়েবসাইটটি ৩১ ডিসেম্বর ২০২৬ বন্ধ হওয়ার কথা ছিল; দেশম্যাপ আঁকাটি ২৫ ডিসেম্বর ২০২৬ কপি করে রেখেছে। দেশম্যাপ তিনভাবে মিলিয়ে দেখেছে: প্রকৌশলী আঁকাটিকে সঠিক বলে চিহ্নিত করেছেন, এটি কাপাসিয়া উপজেলার ভেতরে, আর মানচিত্রে এর দৈর্ঘ্য ১,১৮০ মিটার, প্রকল্পে লেখা ১,২০০ মিটারের কাছাকাছি। প্রকৌশলীর তোলা কাজের একটি ছবির অবস্থান এখান থেকে ৩৫ মিটারের মধ্যে।',
    );
    // the source's own drawing for the record's own package: typed, like RHD's
    expect(basisOf(2, 'lgcrrp_scheme')).toBe('typed');
  });
  it('an LGED urban scheme marker: no length to compare, no photo position, no name; listed under a union', () => {
    const how = parseHow({ method: 'lgcrrp_scheme', scheme_id: 7, town: 'Testpur Paurashava', package_no: 'LGCRRP/TESTPUR/2022-23/W-04',
      drawing: 'marker', length: 'agrees', photo_tier: 'B', photo_m: 12, copied: '2026-12-25' });
    // (a length "agrees" with no figures to show is not said; tier B has no photo distance)
    expect(how).toMatchObject({ length: 'not_stated', photo_m: null, scheme_name: null });
    const union: PlaceRef = { placeId: 'N-1', tier: 'union', nameBn: 'ঘাগটিয়া', nameEn: 'Ghagotia', slug: 'ghagotia' };
    const p = place({ precision: 1, evidence: 'lgcrrp_scheme', source: 'lgcrrp_mis', method: 'lgcrrp_scheme', how, place: union });
    expect(howLine(p, 'en', en)).toBe(
      'The town’s engineer marked this point for package LGCRRP/TESTPUR/2022-23/W-04 (Testpur Paurashava) on the website of LGED’s urban programme, LGCRRP. That website was due to close on 31 December 2026; DeshMap copied the drawing on 25 December 2026. DeshMap checked it: the engineer marked it as correct, and it lies inside Ghagotia Union. No length is stated to compare. The engineer’s photos give no position.',
    );
    expect(howLine(p, 'bn', bn)).toContain('ঘাগটিয়া ইউনিয়নের ভেতরে');
  });
  it('an LGED urban scheme: a photo on the drawing, and the parts of the package not drawn here', () => {
    const how = parseHow({ method: 'lgcrrp_scheme', scheme_id: 11, town: 'Testpur Paurashava', package_no: 'LGCRRP/TESTPUR/2022-23/W-05',
      drawing: 'line', stated_m: 300, drawn_m: 310, length: 'agrees', photo_tier: 'A', photo_m: 4, parts: 5, parts_drawn: 2, copied: '2026-12-25' });
    const p = place({ precision: 2, evidence: 'lgcrrp_scheme', source: 'lgcrrp_mis', method: 'lgcrrp_scheme', how });
    const en1 = howLine(p, 'en', en)!;
    expect(en1).toContain('One of the engineer’s photos of the work was taken on it. This package has 5 parts in the programme’s list; 2 are drawn here.');
    expect(en1).not.toContain('4 m');
    const bn1 = howLine(p, 'bn', bn)!;
    expect(bn1).toContain('ছবির অবস্থান ঠিক এর ওপরেই। কর্মসূচির তালিকায় এই প্যাকেজের ৫টি অংশ আছে; এখানে আঁকা আছে ২টি।');
    // 10 m is said in metres; all parts drawn, or the counts missing, says nothing of parts
    const at10 = parseHow({ ...(how as object), photo_m: 10, parts_drawn: 5 });
    const l10 = howLine(place({ precision: 2, method: 'lgcrrp_scheme', evidence: 'lgcrrp_scheme', how: at10 }), 'en', en)!;
    expect(l10).toContain('taken 10 m from it.');
    expect(l10).not.toContain('parts');
    const noCount = parseHow({ ...(how as object), parts: null, parts_drawn: null });
    expect(howLine(place({ precision: 2, method: 'lgcrrp_scheme', evidence: 'lgcrrp_scheme', how: noCount }), 'en', en)).not.toContain('parts');
  });
  it('an LGED urban scheme: a long name is cut at a word; a farther photo is said as the nearest; bad shapes say nothing', () => {
    const long = `Construction of drain ${'and road works at ward '.repeat(10)}end`;
    const how = parseHow({ method: 'lgcrrp_scheme', scheme_id: 9, scheme_name: long, town: 'Testpur Paurashava', package_no: 'P-1',
      drawing: 'line', photo_tier: 'C', photo_m: 240, copied: '2026-12-25' });
    const line = howLine(place({ precision: 2, method: 'lgcrrp_scheme', evidence: 'lgcrrp_scheme', how }), 'en', en)!;
    expect(line).toMatch(/“Construction of drain and road works at ward [a-z ]+…”/);
    expect(line.indexOf('…') - line.indexOf('“')).toBeLessThanOrEqual(141);
    expect(line).toContain('The engineer’s nearest photo of the work was taken 240 m from it.');
    // no package, no town, an unknown drawing or tier, or no copy date: not a known shape
    expect(parseHow({ method: 'lgcrrp_scheme', scheme_id: 9, town: 'T', drawing: 'line', photo_tier: 'A', copied: '2026-12-25' })).toBeNull();
    expect(parseHow({ method: 'lgcrrp_scheme', scheme_id: 9, package_no: 'P', drawing: 'line', photo_tier: 'A', copied: '2026-12-25' })).toBeNull();
    expect(parseHow({ method: 'lgcrrp_scheme', scheme_id: 9, town: 'T', package_no: 'P', drawing: 'polygon', photo_tier: 'A', copied: '2026-12-25' })).toBeNull();
    expect(parseHow({ method: 'lgcrrp_scheme', scheme_id: 9, town: 'T', package_no: 'P', drawing: 'line', photo_tier: 'E', copied: '2026-12-25' })).toBeNull();
    expect(parseHow({ method: 'lgcrrp_scheme', scheme_id: 9, town: 'T', package_no: 'P', drawing: 'line', photo_tier: 'A', copied: 'Dec 25' })).toBeNull();
    // an area row of the method (none is written) says nothing
    expect(howLine(place({ precision: 4, method: 'lgcrrp_scheme', how }), 'en', en)).toBeNull();
  });
  it('km text: three decimals at most, a point once, the page’s digits', () => {
    expect(kmText([{ from_km: 0.3, to_km: 1.23456 }], 'en')).toBe('0.3–1.235');
    expect(kmText([{ from_km: 5, to_km: 5 }], 'bn')).toBe('৫');
  });
  it('a road the title names by its ends (method 9): the ends, the road, the upazila it is drawn in', () => {
    const how = parseHow({ method: 'road_named', road_name: 'Dharla bridge-Awliarhat G.C. Rd.', road_type: 'UZR', length_m: 5210, n_ends: 2,
      ends: ['Dharla bridge', 'Awliarhat G.C. Rd.'] });
    expect(how).toEqual({ method: 'road_named', road_name: 'Dharla bridge-Awliarhat G.C. Rd.', road_type: 'UZR', length_m: 5210, n_ends: 2,
      ends: ['Dharla bridge', 'Awliarhat G.C. Rd.'] });
    const p = place({ precision: 2, evidence: 'road_named', source: 'title_text', method: 'road_named', roadCode: '152553023', how });
    expect(howLine(p, 'en', en)).toBe(
      'The title names Dharla bridge and Awliarhat G.C. Rd.; LGED’s road between them is Dharla bridge-Awliarhat G.C. Rd. The line is that road inside Kapasia Upazila.',
    );
    expect(howLine(p, 'bn', bn)).toBe(
      'শিরোনামে Dharla bridge ও Awliarhat G.C. Rd.-এর নাম আছে; এলজিইডির রাস্তার মানচিত্রে এদের মধ্যের রাস্তা Dharla bridge-Awliarhat G.C. Rd। রেখাটি কাপাসিয়া উপজেলার ভেতরে সেই রাস্তা।',
    );
    // three ends: "A, B and C"; no ends kept: the road alone; no road name or no place: nothing to say
    const three = parseHow({ method: 'road_named', road_name: 'Haibatpur UP-Ambottola via Kamalpur', ends: ['Haibatpur UP', 'Ambottola', 'Kamalpur'] });
    expect(howLine({ ...p, how: three }, 'en', en)).toMatch(/^The title names Haibatpur UP, Ambottola and Kamalpur; /);
    expect(howLine({ ...p, how: { method: 'road_named', road_name: 'Arail-Bihigram Road', ends: [] } }, 'en', en)).toBe(
      'The title names LGED’s road Arail-Bihigram Road. The line is that road inside Kapasia Upazila.',
    );
    expect(howLine({ ...p, how: parseHow({ method: 'road_named', ends: ['A', 'B'] }) }, 'en', en)).toBeNull();
    expect(howLine({ ...p, place: null }, 'en', en)).toBeNull();
    // the ends are words a reader knows; anything else in the array is dropped
    expect((parseHow({ method: 'road_named', road_name: 'X', ends: ['Rampur ', 3, '', null] }) as { ends: string[] }).ends).toEqual(['Rampur']);
  });
  it('a cited road that is not drawn gives its upazila and says why', () => {
    const p = place({
      precision: 4, evidence: 'road_id_upazila', source: 'title_text', method: 'road_cited',
      how: { method: 'road_cited', code: '257474040', drawn: false, why_not_drawn: 'not_in_map', checked_by: 'named_district' },
    });
    expect(howLine(p, 'en', en)).toBe(
      'The title gives LGED road ID 257474040, but the road is not drawn (the ID is not in LGED’s road map). The ID’s first five digits are the code of Kapasia Upazila, so the work is shown there.',
    );
    expect(howLine({ ...p, how: { method: 'road_cited', code: '257474040', why_not_drawn: 'something_else' } }, 'en', en)).toBeNull();
  });
  it('a site two agent readings agreed on (method 7)', () => {
    const how = parseHow({ method: 'agent_site', task: 'site', readers: 2,
      feature: { id: 'lged_edu:aa11', name_en: 'Kharkhari High School', name_bn: 'খড়খড়ী উচ্চ বিদ্যালয়', source_title: 'LGED education facilities' } });
    const p = place({ evidence: 'site_agent', source: 'agent_session', method: 'agent_site', how });
    expect(howLine(p, 'en', en)).toBe('Two separate machine readings of this work each chose the same entry for it, Kharkhari High School, in LGED education facilities; the pin is there.');
    expect(howLine(p, 'bn', bn)).toContain('খড়খড়ী উচ্চ বিদ্যালয়');
    expect(howLine(place({ evidence: 'site_agent', method: 'agent_site', how: parseHow({ method: 'agent_site' }) }), 'en', en)).toMatch(/in an open map; the pin is there/);
    expect(basisOf(1, 'site_agent')).toBe('agent');
  });

  it('a citizen’s pin', () => {
    expect(howLine(place({ evidence: 'citizen_pin', source: 'citizen' }), 'en', en)).toBe('A visitor marked the place; a moderator approved it.');
  });
  it('a pin two visitors said is wrong, taken off the map by the build (method 8)', () => {
    const p = place({ precision: 6, evidence: 'site_disputed', method: 'citizen_confirm', place: null, how: { method: 'typed_coords', confirm: { state: 'disputed', no: 2 } } as never });
    expect(howLine(p, 'en', en)).toBe('Two visitors said a pin of this work was in the wrong place; it is no longer shown.');
    expect(howLine(p, 'bn', bn)).toContain('দুজন দর্শক');
  });
  it('a method the page does not know yet adds nothing', () => {
    expect(howLine(place({ method: 'gazetteer', how: { method: 'gazetteer', tier: 'A' }, evidence: 'site_gazetteer' }), 'en', en)).toBeNull();
  });
  it('the same sentence once', () => {
    expect(howLines([place({ evidence: 'gps_confirmed' }), place({ precision: 2, evidence: 'road_code', roadCode: '333325073' })], 'en', en)).toHaveLength(2);
    expect(howLines([place({ precision: 3, evidence: 'coarse_point' }), place({ precision: 3, evidence: 'coarse_point' })], 'en', en)).toHaveLength(1);
  });
});

describe('a purchase', () => {
  it('has no building site, and says who bought it and where the office is', () => {
    expect(purchaseLines({ name: 'Upazila Health Complex, Kapasia' }, kapasia, 'en', en)).toEqual([
      'This is a purchase; it has no building site.',
      'Bought by Upazila Health Complex, Kapasia, whose office is in Kapasia Upazila.',
    ]);
    expect(purchaseLines({ name: 'উপজেলা স্বাস্থ্য কমপ্লেক্স' }, kapasia, 'bn', bn)).toEqual([
      'এটি একটি কেনাকাটা; এর কোনো নির্মাণস্থল নেই।',
      'যে অফিস কিনেছে: উপজেলা স্বাস্থ্য কমপ্লেক্স। অফিসটি কাপাসিয়া উপজেলায়।',
    ]);
    // an office with no Bangla name stands after the colon, not inside a Bangla sentence
    expect(purchaseLines({ name: 'Planning and Development (PnD)' }, null, 'bn', bn)).toEqual([
      'এটি একটি কেনাকাটা; এর কোনো নির্মাণস্থল নেই।',
      'যে অফিস কিনেছে: Planning and Development (PnD)।',
    ]);
    expect(purchaseLines({ name: 'DGHS' }, null, 'en', en)).toEqual(['This is a purchase; it has no building site.', 'Bought by DGHS.']);
    expect(purchaseLines(null, null, 'en', en)).toEqual(['This is a purchase; it has no building site.']);
  });
});

describe('a matched institution (method 3)', () => {
  const gz = {
    method: 'gazetteer',
    tier: 'A',
    phrase: 'Kharkhari High School',
    feature: { id: 'osm:w123', name_en: 'Kharkhari High School', name_bn: 'খড়খড়ী উচ্চ বিদ্যালয়', kind: 'school_secondary', source: 'osm', year: 2025 },
    alike_place: { name_en: 'Paba', name_bn: 'পবা' },
    n_alike_in_upazila: 1,
    sources: ['osm'],
    village_in_title: false,
  };
  it('reads the stored facts and refuses a broken row', () => {
    const h = parseHow(gz);
    expect(h?.method).toBe('gazetteer');
    expect(parseHow({ ...gz, tier: 'C' })).toBeNull();
    expect(parseHow({ ...gz, feature: { ...gz.feature, source: '' } })).toBeNull();
  });
  it('names the phrase, the entry, its source and that no other of that name is known in the upazila, in both languages', () => {
    const p = place({ evidence: 'site_gazetteer', source: 'gazetteer', method: 'gazetteer_a', how: parseHow(gz) });
    const e = howLine(p, 'en', en)!;
    expect(e).toContain('“Kharkhari High School”');
    expect(e).toContain('OpenStreetMap');
    expect(e).toContain('the open datasets DeshMap uses have no other high school of that name in Paba Upazila');
    // (never "the only one": uniqueness is measured only in the open datasets)
    expect(e).not.toContain('the only');
    expect(e).toContain('© OpenStreetMap contributors');
    const b = howLine(p, 'bn', bn)!;
    expect(b).toContain('খড়খড়ী উচ্চ বিদ্যালয়');
    expect(b).toContain('পবা উপজেলায়');
    expect(b).toContain('উচ্চ বিদ্যালয়');
    expect(e).not.toMatch(/\d+\.\d{3,}/);
  });
  it('claims uniqueness only within the open datasets DeshMap uses, for every source, with or without a place, in both languages', () => {
    for (const source of ['osm', 'deshmap_pin', 'lged_edu', 'banbeis']) {
      for (const alike of [gz.alike_place, null]) {
        const h = parseHow({ ...gz, alike_place: alike, feature: { ...gz.feature, source, year: 2006 } });
        const e = howLine(place({ evidence: 'site_gazetteer', how: h }), 'en', en)!;
        const b = howLine(place({ evidence: 'site_gazetteer', how: h }), 'bn', bn)!;
        expect(e).toContain('the open datasets DeshMap uses have no other');
        expect(e).not.toMatch(/\bthe only\b|\bunique\b/i);
        expect(b).toContain('দেশম্যাপ যে খোলা তথ্য ব্যবহার করে, তাতে');
        expect(b).toContain('আর কোনো');
        expect(b).not.toContain('একমাত্র');
        for (const s of [e, b]) expect(s).not.toContain('{');
      }
    }
  });
  it('says a DeshMap pin is another record’s coordinates, and the LGED survey its year', () => {
    const pin = parseHow({ ...gz, feature: { ...gz.feature, source: 'deshmap_pin', kind: 'mosque' } });
    expect(howLine(place({ evidence: 'site_gazetteer', how: pin }), 'en', en)).toContain('Another government record gives the coordinates');
    const lged = parseHow({ ...gz, feature: { ...gz.feature, source: 'lged_edu', year: 2006 } });
    expect(howLine(place({ evidence: 'site_gazetteer', how: lged }), 'en', en)).toContain('LGED’s school survey of 2006 has');
    expect(howLine(place({ evidence: 'site_gazetteer', how: lged }), 'bn', bn)).toContain('এলজিইডির ২০০৬ সালের স্কুল জরিপে');
  });
  it('a survey row with no date says no year (no double space, no empty year)', () => {
    const noYear = parseHow({ ...gz, feature: { ...gz.feature, source: 'lged_edu', year: null } });
    const e = howLine(place({ evidence: 'site_gazetteer', how: noYear }), 'en', en)!;
    const b = howLine(place({ evidence: 'site_gazetteer', how: noYear }), 'bn', bn)!;
    expect(e).toContain('LGED’s school survey has');
    expect(b).toContain('এলজিইডির স্কুল জরিপে আছে');
    for (const s of [e, b]) {
      expect(s).not.toMatch(/ {2}/);
      expect(s).not.toContain('{');
    }
    expect(b).not.toContain('সালের');
  });
  it('names a city corporation as a city corporation, not as an upazila', () => {
    const cc = parseHow({ ...gz, alike_place: { name_en: 'Dhaka North City Corporation', name_bn: 'ঢাকা উত্তর সিটি কর্পোরেশন', tier: 'city_corporation' } });
    const e = howLine(place({ evidence: 'site_gazetteer', how: cc }), 'en', en)!;
    const b = howLine(place({ evidence: 'site_gazetteer', how: cc }), 'bn', bn)!;
    expect(e).toContain('in Dhaka North City Corporation.');
    expect(e).not.toContain('Upazila');
    expect(b).toContain('ঢাকা উত্তর সিটি কর্পোরেশনে');
    expect(b).not.toContain('উপজেলা');
    // a row stored before the tier was kept is an upazila
    const old = parseHow(gz);
    expect(old?.method === 'gazetteer' && (old as { alike_place: { tier: string } }).alike_place.tier).toBe('upazila');
  });
  it('says when the title names several places, once', () => {
    const a = parseHow({ ...gz, part: 1, parts: 2 });
    const b2 = parseHow({ ...gz, phrase: 'Rampur High School', part: 2, parts: 2, feature: { ...gz.feature, id: 'osm:w9', name_en: 'Rampur High School' } });
    const lines = howLines([place({ evidence: 'site_gazetteer', how: a }), place({ evidence: 'site_gazetteer', how: b2 })], 'en', en);
    expect(lines).toHaveLength(3);
    expect(lines.filter((l) => l === 'The title names 2 places; each was found and has its own pin.')).toHaveLength(1);
    expect(lines.some((l) => l.includes('“Kharkhari High School”'))).toBe(true);
    expect(lines.some((l) => l.includes('“Rampur High School”'))).toBe(true);
    const bnLines = howLines([place({ evidence: 'site_gazetteer', how: a })], 'bn', bn);
    expect(bnLines).toContain('শিরোনামে ২টি জায়গার নাম আছে; প্রতিটিই পাওয়া গেছে, প্রতিটিতে আলাদা পিন।');
    expect(howLines([place({ evidence: 'site_gazetteer', how: parseHow(gz) })], 'en', en)).toHaveLength(1);
  });
  it('adds a second source or the village when the tier rests on it', () => {
    const two = parseHow({ ...gz, tier: 'B', sources: ['osm', 'lged_edu'] });
    expect(howLine(place({ evidence: 'site_gazetteer', how: two }), 'en', en)).toContain('A second, separate source shows the same place.');
    const vil = parseHow({ ...gz, tier: 'B', village_in_title: true });
    expect(howLine(place({ evidence: 'site_gazetteer', how: vil }), 'en', en)).toContain('The title also names its village.');
  });
  it('names the Survey of Bangladesh’s map as a source, in both languages', () => {
    const h = parseHow({ ...gz, feature: { ...gz.feature, id: 'nsdi:education:12', source: 'nsdi' } });
    const e = howLine(place({ evidence: 'site_gazetteer', how: h }), 'en', en)!;
    const b = howLine(place({ evidence: 'site_gazetteer', how: h }), 'bn', bn)!;
    expect(e).toContain('The Survey of Bangladesh’s map (NSDI) has Kharkhari High School');
    expect(e).not.toContain('OpenStreetMap contributors');
    expect(b).toContain('বাংলাদেশ জরিপ অধিদপ্তরের মানচিত্রে (এনএসডিআই) আছে');
    for (const s of [e, b]) expect(s).not.toContain('{');
  });
  it('says which second list shows the same place and how far away (the two-list rule)', () => {
    const h = parseHow({ ...gz, sources: ['osm', 'nsdi'], second: { source: 'nsdi', m: 42 } });
    const e = howLine(place({ evidence: 'site_gazetteer', how: h }), 'en', en)!;
    const b = howLine(place({ evidence: 'site_gazetteer', how: h }), 'bn', bn)!;
    expect(e).toMatch(/The pin is there \(map data © OpenStreetMap contributors\)\. The Survey of Bangladesh’s map \(NSDI\) shows it too, 42 m away\.$/);
    expect(b).toContain('বাংলাদেশ জরিপ অধিদপ্তরের মানচিত্র (এনএসডিআই)-এও এটি আছে, ৪২ মিটার দূরে।');
    const fromNsdi = parseHow({ ...gz, feature: { ...gz.feature, source: 'nsdi' }, second: { source: 'osm', m: null } });
    expect(howLine(place({ evidence: 'site_gazetteer', how: fromNsdi }), 'en', en)).toMatch(/OpenStreetMap shows it too\.$/);
    // a second "list" that is the point's own source, or no list at all, falls back to the older words
    const same = parseHow({ ...gz, second: { source: 'osm', m: 3 } });
    expect(howLine(place({ evidence: 'site_gazetteer', how: same }), 'en', en)).not.toContain('shows it too');
    const odd = parseHow({ ...gz, second: { source: 'lged_edu', m: 3 } });
    expect(howLine(place({ evidence: 'site_gazetteer', how: odd }), 'en', en)).not.toContain('shows it too');
  });
  it('names DGHS’s facility list as the point’s source or as the second list (card K2d)', () => {
    const h = parseHow({ ...gz, feature: { ...gz.feature, id: 'dghs_loc:1234', source: 'dghs_loc', kind: 'uhc' }, second: { source: 'nsdi', m: 61 } });
    const e = howLine(place({ evidence: 'site_gazetteer', how: h }), 'en', en)!;
    const b = howLine(place({ evidence: 'site_gazetteer', how: h }), 'bn', bn)!;
    expect(e).toContain('The health directorate’s (DGHS) list of facilities gives the position of');
    expect(e).toMatch(/The Survey of Bangladesh’s map \(NSDI\) shows it too, 61 m away\.$/);
    expect(b).toContain('স্বাস্থ্য অধিদপ্তরের (ডিজিএইচএস) স্বাস্থ্যকেন্দ্রের তালিকায়');
    for (const s of [e, b]) expect(s).not.toContain('{');
    const second = parseHow({ ...gz, sources: ['osm', 'dghs_loc'], second: { source: 'dghs_loc', m: 35 } });
    expect(howLine(place({ evidence: 'site_gazetteer', how: second }), 'en', en)).toMatch(/The health directorate’s \(DGHS\) facility list shows it too, 35 m away\.$/);
    expect(howLine(place({ evidence: 'site_gazetteer', how: second }), 'bn', bn)).toContain('স্বাস্থ্য অধিদপ্তরের (ডিজিএইচএস) স্বাস্থ্যকেন্দ্রের তালিকা-এও এটি আছে, ৩৫ মিটার দূরে।');
  });
  it('an unknown kind is a place, and with no upazila stored it says nearby', () => {
    const odd = parseHow({ ...gz, alike_place: null, feature: { ...gz.feature, kind: 'shrine' } });
    expect(howLine(place({ evidence: 'site_gazetteer', how: odd }), 'en', en)).toContain('no other place of that name nearby');
  });
  it('names a cyclone shelter as one, in both languages (card K2b)', () => {
    const h = parseHow({ ...gz, alike_place: null, feature: { ...gz.feature, kind: 'cyclone_shelter' } });
    expect(howLine(place({ evidence: 'site_gazetteer', how: h }), 'en', en)).toContain('no other cyclone shelter of that name nearby');
    expect(howLine(place({ evidence: 'site_gazetteer', how: h }), 'bn', bn)).toContain('ঘূর্ণিঝড় আশ্রয়কেন্দ্র');
  });
});

describe('a government compound (method 10)', () => {
  const how = {
    method: 'compound',
    phrase: 'District Jail',
    compound: { id: 'cmp:jail:D-1', kind: 'jail', name_en: 'Natore District Jail', name_bn: 'নাটোর জেলা কারাগার', feature_id: 'osm:w1', source: 'osm', outline: true },
    area: { place_id: 'D-1', tier: 'district' },
  };
  const at = (h: unknown, precision = 1) => place({ precision, evidence: 'site_compound', source: 'gazetteer', method: 'compound', how: parseHow(h) });

  it('reads the stored facts, and refuses a row without the compound', () => {
    const h = parseHow(how);
    expect(h).toMatchObject({ method: 'compound', phrase: 'District Jail', compound: { kind: 'jail', feature_id: 'osm:w1', outline: true } });
    expect(parseHow({ ...how, compound: undefined })).toBeNull();
    expect(parseHow({ ...how, phrase: '' })).toBeNull();
    expect(parseHow({ ...how, compound: { ...how.compound, feature_id: null } })).toBeNull();
    expect(parseHow({ ...how, compound: { ...how.compound, outline: 'yes' } })).toMatchObject({ compound: { outline: false } });
  });
  it('says the title names it, which compound it is, that the work is somewhere inside, and credits the map', () => {
    const e = howLine(at(how), 'en', en)!;
    expect(e).toBe('The title names “District Jail”, a jail. OpenStreetMap shows one such compound here: Natore District Jail. The work is somewhere inside it; the pin marks the compound, not a building (map data © OpenStreetMap contributors).');
    const b = howLine(at(how), 'bn', bn)!;
    expect(b).toContain('নাটোর জেলা কারাগার');
    expect(b).toContain('কারাগার');
    expect(b).toContain('ওপেনস্ট্রিটম্যাপ');
  });
  it('falls back to the other name, a generic kind and source, and says nothing for a row that is not a pin', () => {
    const noBn = { ...how, compound: { ...how.compound, name_bn: null, kind: 'something_new', source: 'other_map' } };
    expect(howLine(at(noBn), 'bn', bn)).toContain('Natore District Jail');
    expect(howLine(at(noBn), 'en', en)).toContain('a government compound. An open dataset shows');
    expect(howLine(at(how, 4), 'en', en)).toBeNull();
  });
  it('every kind the build writes has its words in both languages', () => {
    const sql = readFileSync(new URL('../../../etl/build/00_rules.sql', import.meta.url), 'utf8');
    const kinds = [...sql.matchAll(/when '([a-z_]+)' then/g)].map((m) => m[1]);
    for (const k of ['dc_office', 'judge_court', 'jail', 'circuit_house', 'police_lines', 'district_hospital', 'uhc', 'upazila_parishad', 'medical_college']) {
      expect(kinds).toContain(k);
      const line = howLine(at({ ...how, compound: { ...how.compound, kind: k } }), 'en', en)!;
      expect(line).not.toContain('compoundKind');
      expect(howLine(at({ ...how, compound: { ...how.compound, kind: k } }), 'bn', bn)).not.toContain('compoundKind');
    }
  });
});

describe('the LGED survey as a source (etl/gz/build_feature.sql)', () => {
  // the title the source list and the "how" line show: the rows' own dates, not a survey year
  // nobody wrote (independent review of L2-fix)
  const sql = readFileSync(new URL('../../../etl/gz/build_feature.sql', import.meta.url), 'utf8');
  const title = /select 'lged_edu', '([^']+)'/.exec(sql)?.[1];
  it('names the dates its rows carry', () => {
    expect(title).toBe('LGED education facilities (school survey, rows dated 2001-2007, mostly 2006; via HDX)');
    expect(title).not.toMatch(/2005/);
  });
});

describe('about here (docs/specs/about-here)', () => {
  // a whole marker, its point included: none of it may reach the words
  const row = {
    part: 0, nParts: 1, list: 'dghs_loc' as const, licence: 'dghs-site', point: [90.12345, 23.54321] as [number, number],
    nameEn: 'Made-up Clinic', nameBn: 'বানানো ক্লিনিক', kind: 'community_clinic', unionName: 'Rampur', unionNameBn: 'রামপুর', upazilaName: 'Sadar', upazilaNameBn: null,
  };
  it("the about line names the list's name, never a coordinate", () => {
    expect(aboutLine(row, 'en', en)).toBe(
      'Two separate machine readings of the work’s texts chose the same institution: Made-up Clinic. Only the health directorate’s list (DGHS) gives its position, so the mark says “about here”, not a pin.',
    );
    expect(aboutLine(row, 'bn', bn)).toContain('বানানো ক্লিনিক। প্রতিষ্ঠানটির জায়গা শুধু স্বাস্থ্য অধিদপ্তরের তালিকা (ডিজিএইচএস)-এ আছে');
    for (const list of ['nsdi', 'osm', 'dghs_loc'] as const) {
      for (const [lang, t] of [['bn', bn], ['en', en]] as const) {
        const text = `${aboutLine({ ...row, list }, lang, t)} ${aboutLead({ ...row, list }, lang, t)}`;
        expect(text).not.toMatch(/[\d০-৯]{2}\.[\d০-৯]{2}|loc\.about|[{}]/);
      }
    }
  });
  it('speaks of no mark where none is drawn', () => {
    expect(aboutLine(row, 'en', en, false)).toBe(
      'Two separate machine readings of the work’s texts chose the same institution: Made-up Clinic. Only the health directorate’s list (DGHS) gives its position, so we do not call it the exact place.',
    );
    expect(aboutLine(row, 'bn', bn, false)).not.toMatch(/চিহ্ন|পিন/);
  });
  it('the lead starts its second sentence with a capital', () => {
    expect(aboutLead(row, 'en', en)).toBe('The work is at Made-up Clinic. The health directorate’s list (DGHS) shows the institution here.');
  });
  it('the kind and places are in the page’s language where the list has it', () => {
    expect(aboutDetails(row, 'en', en)).toBe('community clinic · Rampur · Sadar');
    expect(aboutDetails(row, 'bn', bn)).toBe('কমিউনিটি ক্লিনিক · রামপুর · Sadar');
    expect(aboutDetails({ kind: null, unionName: 'Sadar', unionNameBn: null, upazilaName: 'Sadar', upazilaNameBn: null }, 'en', en)).toBe('Sadar');
  });
  it('uses the other language’s name, then the kind, when the list has no name', () => {
    expect(aboutName({ ...row, nameBn: null }, 'bn', bn)).toBe('Made-up Clinic');
    expect(aboutName({ ...row, nameEn: null }, 'en', en)).toBe('বানানো ক্লিনিক');
    expect(aboutName({ ...row, nameEn: null, nameBn: null }, 'en', en)).toBe('community clinic');
    expect(aboutName({ nameEn: null, nameBn: null, kind: 'something_new' }, 'en', en)).toBe('place');
  });
});
