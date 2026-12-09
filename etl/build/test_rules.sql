-- Tests for the rules in 00_rules.sql. Run by build.sh before anything is built; any failing case
-- stops the build (and so the nightly refresh) with the case printed.
\set ON_ERROR_STOP on

create temp table stage_case (
  name text, n_contract int, n_completed int, has_tender bool, cancelled bool,
  closes_at timestamp, ongoing bool, expected text);
insert into stage_case values
  ('plan only',                                 0, 0, false, false, null,                    false, 'planned'),
  ('plan with portal "under way"',              0, 0, false, false, null,                    true,  'under_way'),
  ('portal says done',                          0, 1, false, false, null,                    false, 'completed'),
  ('tender closes tomorrow',                    0, 0, true,  false, '2026-12-10 12:00',      false, 'tender_open'),
  ('tender closes in one minute',               0, 0, true,  false, '2026-12-09 12:01',      false, 'tender_open'),
  ('tender closed one minute ago',              0, 0, true,  false, '2026-12-09 11:59',      false, 'tender_closed'),
  ('tender closing time exactly now',           0, 0, true,  false, '2026-12-09 12:00',      false, 'tender_closed'),
  ('tender closing time not printed',           0, 0, true,  false, null,                    false, 'tender_closed'),
  ('tender cancelled while open',               0, 0, true,  true,  '2026-12-20 12:00',      false, 'cancelled'),
  ('tender cancelled after closing',            0, 0, true,  true,  '2026-11-01 12:00',      false, 'cancelled'),
  ('contract signed, no completion published',  1, 0, true,  false, '2026-01-01 12:00',      false, 'under_way'),
  ('contract signed, tender notice missing',    1, 0, false, false, null,                    false, 'under_way'),
  ('contract completed',                        1, 1, true,  false, '2025-01-01 12:00',      false, 'completed'),
  ('contract beats a cancelled re-tender',      1, 0, true,  true,  '2026-12-20 12:00',      false, 'under_way'),
  ('two contracts, one completed',              2, 1, true,  false, null,                    false, 'under_way'),
  ('two contracts, both completed',             2, 2, false, false, null,                    false, 'completed');

do $$
declare r record; got text; bad int := 0;
begin
  for r in select * from stage_case loop
    got := etl.work_stage(r.n_contract, r.n_completed, r.has_tender, r.cancelled, r.closes_at,
                          '2026-12-09 12:00'::timestamp, r.ongoing);
    if got is distinct from r.expected then
      raise warning 'stage case "%": expected %, got %', r.name, r.expected, got; bad := bad + 1;
    end if;
  end loop;
  if bad > 0 then raise exception '% stage case(s) failed', bad; end if;
end $$;

create temp table check_case (name text, got text, expected text);
insert into check_case values
  ('overdue: under way, planned end passed, status published', etl.work_overdue('under_way', '2026-06-30', true, '2026-12-09')::text, 'true'),
  ('overdue: no status source -> never',                       etl.work_overdue('under_way', '2020-06-30', false, '2026-12-09')::text, 'false'),
  ('overdue: planned end today -> not yet',                    etl.work_overdue('under_way', '2026-12-09', true, '2026-12-09')::text, 'false'),
  ('overdue: completed -> never',                              etl.work_overdue('completed', '2020-06-30', true, '2026-12-09')::text, 'false'),
  ('overdue: no planned end',                                  etl.work_overdue('under_way', null, true, '2026-12-09')::text, 'false'),
  ('overdue: extension (later eCMS end) not yet passed', etl.work_overdue('under_way', greatest('2026-06-30'::date, '2027-01-31'::date), true, '2026-12-09')::text, 'false'),
  ('status: Ongoing whose end passed 3 months ago is current', etl.status_unfinished_current('2026-09-01', '2026-12-09')::text, 'true'),
  ('status: Ongoing whose end passed 2 years ago is stale',    etl.status_unfinished_current('2024-11-01', '2026-12-09')::text, 'false'),
  ('status: Ongoing with no end is not evidence',              etl.status_unfinished_current(null, '2026-12-09')::text, 'false'),
  ('stage: contract terminated -> cancelled', etl.work_stage(1, 0, true, false, null, '2026-12-09 12:00', false, true), 'cancelled'),
  ('stage: terminated but completed -> completed', etl.work_stage(1, 1, true, false, null, '2026-12-09 12:00', false, true), 'completed'),
  ('cancelled on: back-filled first day -> unknown', coalesce(etl.cancelled_on('2026-08-12 10:00+06', '2014-12-08 12:00+06', '2026-08-12')::text, 'null'), 'null'),
  ('cancelled on: seen a week before closing', etl.cancelled_on('2026-11-20 10:00+06', '2026-11-27 12:00+06', '2026-08-12')::text, '2026-11-20'),
  ('cancelled on: first seen two months after closing -> unknown', coalesce(etl.cancelled_on('2026-11-20 10:00+06', '2026-09-01 12:00+06', '2026-08-12')::text, 'null'), 'null'),
  ('nid: labelled number masked', etl.mask_nid('House 12, Road 3, Dhamrai, Dhaka, NID: 1111222233'), 'House 12, Road 3, Dhamrai, Dhaka, NID: [number removed]'),
  ('nid: phone kept', etl.mask_nid('Mirpur, Dhaka-1216 Proprietor nid 4444555566 Mob 01700000000'), 'Mirpur, Dhaka-1216 Proprietor nid [number removed] Mob 01700000000'),
  ('nid: Bangla label', etl.mask_nid('জাতীয় পরিচয়পত্র নং ১৯৮৫২৬৯৪৮১২৩৪৫৬৭৮'), 'জাতীয় পরিচয়পত্র নং [number removed]'),
  ('nid: road id is not an nid', etl.has_nid('Road ID No: 333325073 Under Upazila: Kaliakoir')::text, 'false'),
  ('nid: smart card with spaces', etl.mask_nid('Smart Card No. 1234 5678 90'), 'Smart Card No. [number removed]'),
  ('nid: jsonb strings only', etl.mask_nid_jsonb('{"a": "NID 1234567890", "n": 1234567890123, "o": {"b": ["x nid:1234567890123"]}}')::text,
                              '{"a": "NID [number removed]", "n": 1234567890123, "o": {"b": ["x nid:[number removed]"]}}'),
  ('fy: 1 July starts a year',        etl.fy('2026-07-01'), '2026-27'),
  ('fy: 30 June ends one',            etl.fy('2026-06-30'), '2025-26'),
  ('fy: century',                     etl.fy('2099-08-01'), '2099-00'),
  ('fy text',                         etl.fy_text('2025-2026'), '2025-26'),
  ('fy text: not a year pair',        coalesce(etl.fy_text('2025-2027'), 'null'), 'null'),
  ('clean title: id and closing date', etl.clean_title('ID : 194610 Rehabilitation of X Road. 08-Oct-2023 11:00'), 'Rehabilitation of X Road'),
  ('clean title: memo prefix',        etl.clean_title('Memo-37.07.0000.015.14.039.19.28 Dt: 26.02.19 Construction of Y'), 'Construction of Y'),
  ('stable id is stable',             etl.stable_id('P-1')::text, ('x' || substr(md5('P-1'), 1, 13))::bit(52)::bigint::text),
  ('threshold far from estimate',     etl.threshold('far_from_estimate_share')::text, '0.20'),
  ('headline bn upazila',  etl.headline('road', 'Works', 'upazila', 'কাপাসিয়া', 'Kapasia', 0, 'bn'), 'কাপাসিয়া উপজেলায় সড়কের কাজ'),
  ('headline en upazila',  etl.headline('road', 'Works', 'upazila', 'কাপাসিয়া', 'Kapasia', 0, 'en'), 'Road work in Kapasia upazila'),
  ('headline bn union',    etl.headline('bridge_culvert', 'Works', 'union', 'ভদ্রাসন', 'Bhadrasan', 0, 'bn'), 'ভদ্রাসন ইউনিয়নে সেতু বা কালভার্টের কাজ'),
  ('headline en union',    etl.headline('bridge_culvert', 'Works', 'union', 'ভদ্রাসন', 'Bhadrasan', 0, 'en'), 'Bridge or culvert work in Bhadrasan union'),
  ('headline bn pourashava', etl.headline('water_sanitation', 'Works', 'pourashava', 'ঠাকুরগাঁও পৌরসভা', 'Thakurgaon Paurashava', 0, 'bn'), 'ঠাকুরগাঁও পৌরসভায় পানি ও পয়ঃনিষ্কাশনের কাজ'),
  ('headline en pourashava', etl.headline('water_sanitation', 'Works', 'pourashava', 'ঠাকুরগাঁও পৌরসভা', 'Thakurgaon Paurashava', 0, 'en'), 'Water and sanitation work in Thakurgaon Paurashava'),
  ('headline bn city corp',  etl.headline('road', 'Works', 'city_corporation', 'খুলনা সিটি কর্পোরেশন', 'Khulna City Corporation', 0, 'bn'), 'খুলনা সিটি কর্পোরেশনে সড়কের কাজ'),
  ('headline en district',   etl.headline('medical_supplies', 'Goods', 'district', 'গাজীপুর', 'Gazipur', 0, 'en'), 'Purchase of medicine and medical supplies in Gazipur district'),
  ('headline bn several',    etl.headline('road', 'Works', 'upazila', 'কাপাসিয়া', 'Kapasia', 2, 'bn'), 'কাপাসিয়া ও আরও ২টি উপজেলায় সড়কের কাজ'),
  ('headline en several',    etl.headline('road', 'Works', 'upazila', 'কাপাসিয়া', 'Kapasia', 1, 'en'), 'Road work in Kapasia and 1 other upazila'),
  ('headline bn unplaced goods', etl.headline('other', 'Goods', null, null, null, 0, 'bn'), 'সরকারি কেনাকাটা'),
  ('headline en unplaced',   etl.headline('road', 'Works', null, null, null, 0, 'en'), 'Road work'),
  ('type: school connecting road', etl.work_type('Improvement of Sadar Para Govt. Primary School Connecting Road Ch. 00-400m', 'Works'), 'road'),
  ('type: bridge on a road',       etl.work_type('Construction of 45.00m long RCC Girder Bridge on Uttar Pachabahala Road at Chainage: 3000m', 'Works'), 'bridge_culvert'),
  ('type: wall at a school',       etl.work_type('Construction of Boundary Wall & Gate for Hoteya GPS under PEDP-4', 'Works'), 'building_education'),
  ('type: repair at a hospital',   etl.work_type('Repair & Maintenance works of OPD Building at Rangunia Upazila Health Complex', 'Works'), 'repair_maintenance'),
  ('type: road maintenance stays road', etl.work_type('Periodic Maintenance of Kumira R&H Road-Boga GC Road', 'Works'), 'road'),
  ('type: drain from a house to a road', etl.work_type('Construction of RCC Drain at Razab Ali Khan road', 'Works'), 'water_sanitation'),
  ('type: mosque',                 etl.work_type('Improvement of Vajonkanda Jame Mosque under Kodalia Union', 'Works'), 'religious_community'),
  ('type: medicine',               etl.work_type('Procurement of Medicine and Surgical Requisite (MSR)', 'Goods'), 'medical_supplies'),
  ('type: unknown goods',          etl.work_type('Anti Friction Bearing - 06 items', 'Goods'), 'other'),
  ('type: bn road repair',         etl.work_type('গেদ্দ বালাপাড়া হতে হরিশ্বর পর্যন্ত রাস্তা সংস্কার', null), 'road'),
  ('type: bn drain',               etl.work_type('বড়বিল ইউনিয়নের রাস্তায় পানি নিষ্কাশনের জন্য আরসিসি পাইপ স্থাপন', null), 'water_sanitation'),
  ('type: bn mosque road',         etl.work_type('গ্রামের ব্লকের রাস্তা হইতে মসজিদের সম্মুখমুখী রাস্তা সিসি করণ', null), 'road'),
  ('type: bn programme name only', etl.work_type('টিআর', null), 'other'),
  -- cases the independent check found wrong (9 Dec 2026)
  ('type: goods for a health complex are not a building', etl.work_type('Procurement of Linen for the F.Y. 2022-2023 at Upazila Health Complex, Mirzapur, Tangail', 'Goods'), 'other'),
  ('type: 4 laning of a highway', etl.work_type('4 laning of Comilla (Tomsom Bridge )-Noakhali (Begumganj Regional Highway ch. 11+100 km to 28+100 km', null), 'road'),
  ('type: bn CC casting is a road', etl.work_type('তাজপুর মিলনের বাড়ী হইতে সিদ্দিকের বাড়ী পর্যন্ত সিসি ঢালাই।', null), 'road'),
  ('type: buried pipe for an LLP scheme', etl.work_type('Construction of uPVC burried pipe for 5-cusec electric LLP scheme ( 315mm dia, 2200m each) at any upazila', 'Works'), 'irrigation_embankment'),
  ('type: buried pipe line for a cusec scheme', etl.work_type('Construction of Buried Pipe line 600m each for 1 cuseece scheme under project area', 'Works'), 'irrigation_embankment'),
  ('type: sanitary and electrical repair of quarters', etl.work_type('Repair, Maintenance and renovation of Sanitary and Electrical works at 50 Bed Thanci UZHC''s Quater buildings', 'Works'), 'repair_maintenance'),
  ('type: numbered list, first item a road', etl.work_type('1. Estimate of Madhom Kazirbag Gius Uddiner Bari From Haque Saheb Barir Road Soling under Kazirbag, Feni Sadar, Feni. 2. Estimate of U-Drain for Malipur. 5. Suppying of Furniture for Kazirbag Islamia Madrasha', 'Works'), 'road'),
  ('type: academic building with foundation', etl.work_type('Construction of single storied academic building with 4-storied foundation including sanitary and water supply', 'Works'), 'building_education'),
  -- second independent check (9 Dec 2026)
  ('type: office equipment', etl.work_type('Procurement of Office Equipment for PIU & PMU (Laptop & Desktop Computer with Accessories, Leaser Printer, Flat Bed Scanner)', 'Goods'), 'it_office_supplies'),
  ('type: printer cart', etl.work_type('Computer Printer Scanner Printer Cart', 'Goods'), 'it_office_supplies'),
  ('type: calendars and envelopes', etl.work_type('500 pcs Wall Calender-2026, 500 pcs envelope, 1000 pcs note book with box', 'Goods'), 'it_office_supplies'),
  ('type: floors incl. electrical works', etl.work_type('Construction of 2nd and 3rd floor of Sadar Police Fari of Chuadanga District in/c Civil Sanitary and Electrical Works', null), 'building_other'),
  ('type: doors of a sub-station building', etl.work_type('Repair and replacement of wooden doors of the pump house and sub-station building of the Deputy Commissioner''s Office', 'Works'), 'repair_maintenance'),
  ('type: culvert on a school road', etl.work_type('Construction of RCC Top slab at Kismot karimpur School raod Existing Culvert at ward no-07', 'Works'), 'bridge_culvert'),
  ('title: package token',     etl.clean_title('Oil/4thQ/ 2025-2026 Procurement of Vitamin A-rich Edible Oil for ration'), 'Procurement of Vitamin A-rich Edible Oil for ration'),
  ('title: memo number',       etl.clean_title('No:35.01.0000.157.07.001.24-246 Procurement of necessary M.S. Plates'), 'Procurement of necessary M.S. Plates'),
  ('title: package no prefix', etl.clean_title('& Package No. CAFDRIRP/W-35 Rehabilitation of Kirtipasha Road'), 'Rehabilitation of Kirtipasha Road'),
  ('title: mojibake dash',     etl.clean_title('Widening of Lama â?? Suwalac Road'), 'Widening of Lama - Suwalac Road'),
  ('title: mojibake apostrophe', etl.clean_title('Deputy Commissionerâ??s Office'), 'Deputy Commissioner''s Office'),
  ('title: no letters',        coalesce(etl.clean_title('77777777777777777'), 'null'), 'null'),
  ('title: one slash is kept', etl.clean_title('11/0.4 kv 250 KVA Distribution Transformer'), '11/0.4 kv 250 KVA Distribution Transformer'),
  ('strip package number',     etl.strip_package('CHP/OWN/2018/071 Construction of brick drain', 'CHP/OWN/ 2018/071'), 'Construction of brick drain'),
  ('strip package: title is the number', etl.strip_package('Furniture', 'Furniture'), 'Furniture'),
  ('address: bare 13 digits',  etl.mask_address('Kotwali, Chittagong.1500000000001'), 'Kotwali, Chittagong.[number removed]'),
  ('address: 880 phone kept',  etl.mask_address('PATUAKHALI 01800000000 8802400000000'), 'PATUAKHALI 01800000000 8802400000000'),
  ('feed stage: overdue',      etl.feed_stage('under_way', true, true, '2026-01-01', '2026-12-09'), 'overdue'),
  ('feed stage: unpublished',  etl.feed_stage('under_way', false, false, '2026-01-01', '2026-12-09'), 'completion_unpublished'),
  ('feed stage: undated council line under way', etl.feed_stage('under_way', false, false, null, '2026-12-09', true), 'completion_unpublished'),
  ('feed stage: undated contract under way', etl.feed_stage('under_way', false, false, null, '2026-12-09', false), 'under_way'),
  ('feed stage: dated council line ahead', etl.feed_stage('under_way', false, true, '2027-06-30', '2026-12-09', true), 'under_way'),
  ('feed stage: not yet due',  etl.feed_stage('under_way', false, false, '2027-01-01', '2026-12-09'), 'under_way'),
  ('feed stage: no due date',  etl.feed_stage('under_way', false, false, null, '2026-12-09'), 'under_way'),
  ('feed stage: published',    etl.feed_stage('under_way', false, true, '2026-01-01', '2026-12-09'), 'under_way'),
  -- third independent check (9 Dec 2026)
  ('nid: identity card no.',   etl.mask_nid('Prop. Abdul Karim, National Identity Card No. 1234567890123, Bogura'), 'Prop. Abdul Karim, National Identity Card No. [number removed], Bogura'),
  ('nid: NID Number',          etl.mask_nid('NID Number- 19901234567890123'), 'NID Number- [number removed]'),
  ('nid: Bangla card number',  etl.mask_nid('এনআইডি কার্ড নম্বর: ১২৩৪৫৬৭৮৯০'), 'এনআইডি কার্ড নম্বর: [number removed]'),
  ('nid: a masked number then a phone is left alone', etl.mask_nid('Proprietor nid [number removed] Mob 01700000000'), 'Proprietor nid [number removed] Mob 01700000000'),
  ('nid: a contract number after a label far away is kept', etl.mask_nid('NID and trade licence copies required, contract no 1234567890123'), 'NID and trade licence copies required, contract no 1234567890123'),
  ('type: goods furniture for a library building', etl.work_type('Supply of furniture Administrative Building, Library Building, Medical Center & Treasurer Banglaow', 'Goods'), 'it_office_supplies'),
  ('type: goods stationeries at a port', etl.work_type('Supply of Office Stationeries at Payra Port', 'Goods'), 'it_office_supplies'),
  ('type: goods sports items for highway police', etl.work_type('Procurement of Packaged Sports goods (code-3256107) for the financial Year 2026-2027 at Highway Police', 'Goods'), 'other'),
  ('type: goods asphalt for roads stays road', etl.work_type('Supplying of Asphalt Materials for Departmental maintenance work at different roads of section-3', 'Goods'), 'road'),
  ('type: goods geobags stay embankment', etl.work_type('Supply of 175 kg weight (polyester) geobags for use in emergency situations', 'Goods'), 'irrigation_embankment'),
  ('type: works package filed as goods stays a building', etl.work_type('Vertical Extension work 2nd & 3rd Floor of Academic Building including Sanitary Water Supply', 'Goods'), 'building_education'),
  ('rate: linen washing',      etl.is_rate_or_hire('Supply of Linen Washing for Dohazari 31 Bed Hospital')::text, 'true'),
  ('rate: framework contract', etl.is_rate_or_hire('Framework Contract for procurement of required POL (Fuel)')::text, 'true'),
  ('rate: labour supply',      etl.is_rate_or_hire('Supplying of regular skilled and irregular unskilled Labor under Framework Contract')::text, 'true'),
  ('rate: a building is a total', etl.is_rate_or_hire('Construction of 3 storied Medical Center with 5 storied foundation')::text, 'false'),
  ('rate: "different" is not rent', etl.is_rate_or_hire('Supply of Electrical Goods at different stores')::text, 'false'),
  ('test notice: invalid tender', etl.is_test_notice('This is an Invalid Tender.This is used to explain corrigendum process in egp system')::text, 'true'),
  ('test notice: test tube well is real', etl.is_test_notice('Construction of 05 (Five) nos 2" dia Test Tubewell at different MOD division')::text, 'false'),
  ('plan stale: 2022-23 plan, no tender, in 2026-27', etl.plan_stale('planned', 1, 0, 0, '2022-23', '2026-12-09')::text, 'true'),
  ('plan stale: 2024-25 plan is not yet stale', etl.plan_stale('planned', 1, 0, 0, '2024-25', '2026-12-09')::text, 'false'),
  ('plan stale: an old plan with a tender is not', etl.plan_stale('planned', 1, 1, 0, '2019-20', '2026-12-09')::text, 'false'),
  ('chainage: metres',         etl.stated_length_m('Rehabilitation of Foylahat - Chaksree G.C Road from Ch: 00m - 7140m [Road ID: 201732004]')::text, '7140'),
  ('chainage: unit at the end', etl.stated_length_m('Improvement of Kundapukur UP - Balapara Road from Ch: 1000-1750m')::text, '750'),
  ('chainage: km plus metres', etl.stated_length_m('4 laning of Comilla - Noakhali Regional Highway ch. 11+100 km to 28+100 km')::text, '17000'),
  ('chainage: none stated',    coalesce(etl.stated_length_m('Periodic Maintenance of Kumira R&H Road-Boga GC Road')::text, 'null'), 'null'),
  ('plan stale: a portal line is not a plan', etl.plan_stale('planned', 0, 0, 0, '2019-20', '2026-12-09')::text, 'false'),
  -- review round 2 (9 Dec 2026): either encoding of য়, council lines with no later news, redaction marks
  ('council status: য় as one code point', etl.council_status(U&'বাস্তবা\09DFিত'), 'বাস্তবায়িত'),
  ('council status: য় as য + nukta', etl.council_status(U&'বাস্তবা\09AF\09BCিত'), 'বাস্তবায়িত'),
  ('council status: under way, one code point', etl.council_status(U&'বাস্তবা\09DFনাধীন'), 'বাস্তবায়নাধীন'),
  ('council status: proposed', etl.council_status('প্রস্তাবিত'), 'প্রস্তাবিত'),
  ('council status: other text', coalesce(etl.council_status('চলমান?'), 'null'), 'null'),
  ('council done: implemented, one code point', etl.council_done(U&'বাস্তবা\09DFিত', null)::text, 'true'),
  ('council done: progress 100%', etl.council_done(null, '১০০%')::text, 'true'),
  ('council done: progress 50', etl.council_done(null, '50')::text, 'false'),
  ('either: pattern matches both spellings', (U&'জাতী\09DF' ~ etl.bn_either('জাতীয়') and U&'জাতী\09AF\09BC' ~ etl.bn_either('জাতীয়'))::text, 'true'),
  ('nid: Bangla label with য় as one code point', etl.mask_nid(U&'জাতী\09DF পরিচ\09DFপত্র নং ১৯৮৫২৬৯৪৮১২৩৪৫৬৭৮'), U&'জাতী\09DF পরিচ\09DFপত্র নং [number removed]'),
  ('council stale: FY 2021-22 line, no status', etl.council_plan_stale('planned', true, '2021-22', '2022-01-20', '2026-12-09')::text, 'true'),
  ('council stale: last year, its end passed', etl.council_plan_stale('planned', true, '2025-26', '2026-06-30', '2026-12-09')::text, 'true'),
  ('council stale: this year, end ahead', etl.council_plan_stale('planned', true, '2026-27', '2027-06-30', '2026-12-09')::text, 'false'),
  ('council stale: under way is never stale', etl.council_plan_stale('under_way', true, '2019-20', '2020-06-30', '2026-12-09')::text, 'false'),
  ('council stale: no date at all', etl.council_plan_stale('planned', true, null, null, '2026-12-09')::text, 'true'),
  ('council stale: not a council line', etl.council_plan_stale('planned', false, '2019-20', '2020-06-30', '2026-12-09')::text, 'false'),
  ('redaction: mark inside a latitude', etl.unredact('Latitude: 23.[redacted-mobile] Longitude: 90.68'), 'Latitude: 23.[…] Longitude: 90.68'),
  ('redaction: nested roster mark', etl.unredact('[রোস্টার অপসারিত — ব্যক্তিগত তথ্য (নাম/[ব্যক্তিগত তথ্য অপসারিত — PDPO-2025/RTI-7]/গ্রাম) PDPO-2025/RTI-7]'), '[…]'),
  ('redaction: a field of marks only is dropped', etl.unredact_jsonb('{"programme": "[ব্যক্তিগত তথ্য অপসারিত — PDPO-2025/RTI-7]", "ward": "৩ [redacted]", "n": 1}')::text, '{"n": 1, "ward": "৩ […]"}'),
  -- fourth independent check (9 Dec 2026)
  ('title norm: case, spaces and punctuation', etl.title_norm('Supply of  Toner (1).'), 'supplyoftoner1'),
  ('title contained: package code before the title', etl.title_contained('Construction of 13.00m RCC Girder Bridge on Rajapur Bazar', 'IBRP/Jha/Raja /Brg-31 Construction of 13.00m RCC Girder Bridge on Rajapur B')::text, 'true'),
  ('title contained: alike is not contained', etl.title_contained('Supply of Indigenous Buffalo', 'Supply of Murrah Buffalo')::text, 'false'),
  ('title contained: no title', etl.title_contained(null, 'Supply of Murrah Buffalo')::text, 'false'),
  ('material grade: Sylhet sand', ('Earth filling with Sylhet sand (FM 2.5) and local sand' ~* etl.material_grade_re())::text, 'true'),
  ('material grade: Sylhet coarse sand', ('Supplying of Sylhet coarse sand for RCC work' ~* etl.material_grade_re())::text, 'true'),
  ('material grade: words run together', ('Chips 20mm down gradedCoarse sandSylhet sandlocal sand' ~* etl.material_grade_re())::text, 'true'),
  ('material grade: Sylhet Sadar is a place', ('Construction of road at Sylhet Sadar Upazila, sand filling' ~* etl.material_grade_re())::text, 'false'),
  ('type: multilevel car parking is a building', etl.work_type('Construction of Multilevel Car Parking System-1 at Rajarbagh Police Line Rajarbagh Dhaka', 'Works'), 'building_other'),
  ('type: potato storage houses are buildings', etl.work_type('Procurement of Potato Storage House for farmers group under TCDP of DAE. The works would be: A. Civil works; B. Internal Electrical works.', 'Works'), 'building_other'),
  ('type: sluice lift gates are irrigation', etl.work_type('Manufacturing, supplying & installation of M.S vertical lift gate; Repair works of Gate Control System of different Flood control & Drainage Sluice', 'Works'), 'irrigation_embankment'),
  ('type: water house connections', etl.work_type('Construction of house connection at Tungipara Pourashava', 'Works'), 'water_sanitation'),
  ('type: Bangla, a solar panel after a road', etl.work_type('উত্তর পাড়া হইতে বাজার পর্যন্ত রাস্তা মাটি দ্বারা পুনঃ নির্মান ও মসজিদে সোলার প্যানেল স্থাপন ।', null), 'road'),
  ('type: Bangla, a landmark in the first clause is not the work', etl.work_type('সরকারি প্রাথমিক বিদ্যালয় হতে বাজার পর্যন্ত মাটি ভরাট ও ইট সলিং', null), 'road'),
  ('type: Bangla, a solar panel alone is electricity', etl.work_type('মসজিদে সোলার প্যানেল স্থাপন', null), 'electricity'),
  ('type: Bangla, one work with a soling verb', etl.work_type('প্রাথমিক বিদ্যালয় হইতে মসজিদ পর্যন্ত রাস্তা সোলিং করন', null), 'road');

do $$
declare r record; bad int := 0;
begin
  for r in select * from check_case loop
    if r.got is distinct from r.expected then
      raise warning 'rule case "%": expected %, got %', r.name, r.expected, r.got; bad := bad + 1;
    end if;
  end loop;
  if bad > 0 then raise exception '% rule case(s) failed', bad; end if;
end $$;

select (select count(*) from stage_case) as stage_cases, (select count(*) from check_case) as other_cases, 'all pass' as result;
