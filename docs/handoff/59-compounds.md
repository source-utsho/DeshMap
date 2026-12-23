# 59 — Card K4: government compounds, and the works inside them

Branch `k4-compounds`, from `main` a7c278a; `main` 3e77b3a (K1, K1b) merged in for the fix round
(`how.ts` keeps both `compound` and `named`; K1b took handoff 58, so this is 59). Migration 304 applied on `deshmap` and `deshmap_test`
(gate row `compound`, method 10, seeded closed). Every build and measurement ran in a private
schema `k4` (copies of the 23 Dec nightly's `bld.record_place` and `bld.place_up`, the rules
installed as `k4.compound_*`); nothing was written to `pub`, `pub_next`, `bld` or `gz`, no `etl.*`
function was installed in the live database (the hourly tenders job checks their hash), no
warehouse read. The gate `compound` is open (23 Dec, `loc_gate_eval.sh`, the 98/100 hand read of the final
rules); it produces nothing until this branch's step 37 runs in the nightly build. The repository
holds compound ids, OSM feature ids and name patterns only, no coordinates.

## What was built

- **`etl/gz/build_compound.sql`** (+ `compound_named.tsv`, `compound_review.tsv`, `load.sql`,
  `run.sh`, `check.sql`): `gz.compound`, kind group `compound`. Per district: DC office, judge
  court, jail, circuit house, police lines, district hospital; per upazila: UHC, upazila parishad;
  medical colleges by name; 21 hand-named Dhaka compounds (patterns only). A compound is accepted
  only when the fitting OSM features of its kind in its area form one cluster; geometry is the
  outline, else the point. `source_id = 'osm'`, `licence = 'ODbL-1.0'` on every row;
  `checked_by = 'reader'` with the reason where the review file decides.
- **`etl/build/00_rules.sql`**: `compound_kind_re`, `compound_feature_kind`, `compound_rest`,
  `compound_fold`, `compound_hits`, `compound_refusal` (next to, named after — including a place of
  worship a few words after the phrase —, being built, residence, another officer's office),
  `compound_multi_site` (several sites, "and other locations", a numbered or lettered list),
  `compound_lead_ok`. 53 cases in `test_rules.sql`.
- **`etl/build/37_compound.sql`**: method 10. Reads the title and the three location texts of
  records whose work has no pin or line on any of its records (`m10_work_drawn`), site work types only, no purchases; one compound only; P1 row,
  evidence `site_compound`, basis `compound`, `how` with phrase, compound, feature and source. Keeps
  every phrase, candidate and decision in `bld.m10_*`; back-test against typed pins
  (`bld.m10_conflict`). Writes rows only while the gate is on; does nothing until `gz.compound`
  exists (build it with `etl/gz/run.sh` first).
- **Speed**: the first full run took 59 minutes; now about 5. An index on `m10_cand(record_id)`;
  word lists split once (`m10_ws`, `m10_tw`, only words that are a place name); each record's area
  as a key with each distinct area's geometry built once (`m10_areas`). Same output, checked with
  `except` against the slow tables.
- **Screens**: `how.ts` line ("Inside this compound" / "এই চত্বরের ভেতরে", the compound's name, the
  phrase, the source and licence) + tests; bn/en messages; `data-layers.ts`: `compound` added to
  `DOTTED_BASES` (the dotted ring). No change to `40_work_place.sql` or `style.ts`.
- **Checks**: `reconcile.ts` (five compound checks); `loc_gate_eval.sh` judges
  `typed_conflict_max` from the detail; `loc-eval.ts --gold --method compound` (reads
  `<LOC_BLD_SCHEMA>.m10_judged`).
- docs/LOCATE.md "Method 10 — compounds"; docs/ARCHITECTURE.md migrations row.

## The numbers (23 Dec, private build `k4`)

| kind | accepted | works served |
|---|---|---|
| named (Dhaka) | 21 | 10,518 |
| medical_college | 83 | 8,667 |
| district_hospital | 47 | 4,323 |
| jail | 33 | 2,842 |
| uhc | 244 | 2,817 |
| dc_office | 34 | 2,374 |
| judge_court | 21 | 1,168 |
| police_lines | 19 | 648 |
| circuit_house | 12 | 561 |
| upazila_parishad | 57 | 129 |

571 accepted, 18 rejected. The top 300 by works served were read by hand before acceptance (308
reader decisions: 299 accepted, 9 rejected; Bhumi Bhaban rejected, two buildings share the name).

Records (final rules): 56,956 accepted for **33,673 works** (Housing and Public Works 29,566,
Health 3,198, others 909; under way 23,938, planned 6,664, completed 2,659, tender closed 243,
cancelled 124, tender open 45). Not placed: no compound 49,233; next to 3,422; several sites 1,395;
other district 1,335; named after 1,056; being built 817; residence 706; two districts 201; two
compounds 188. The kind table above is the first round's (works served now: named 10,411, medical
college 8,540, district hospital 4,308, others within 2%).

## Measurements

- **First round** (eval `hand_read_100`, seed 0.423): 96/100, 57,410 records, 33,970 works.
- **Fix round** (reviewer: FIX): (A) a work with a typed pin or road line on another record also got
  a compound row; now the whole work is checked (0 such records in this build; the guard stays).
  The back-test is per work too: 4 matched, 0 conflicts. (B) "Collectorate Public School": up to two
  words before school/college/madrasa, not for a medical college: −60 records / 31 works. (C)
  house/hostel of or under a compound: the reviewer's pattern refused 1,029 accepted records in 685
  works, mostly the compound's own hostels, messes and rest or pump houses, so it was narrowed to a
  house *at or in another place* of/under the compound, plus the MP hostel ("quarters" only in
  that form): −334 / −259 with the residence-wins rule.
- **Hand read seed 0.871** (rules B, C): 92/100, recorded; the gate closed. Misses: three
  several-site lists ("and other locations", "A. … B. …", a list of offices), two houses away from
  the compound, a residential building at Mohakhali "of DMCH", a proposed new hospital, a temporary
  campus. Added: "and other locations", lettered lists, "proposed construction of" a named
  hospital, residence refusal wins (−66 records / −49 works in all).
- **Hand read seed 0.517** (final rules): **98/100**, Wilson 93.0%, recorded; the gate is open.
  Misses (doubtful): Netrokona MC temporary campus; an Ansar barrack "in front of CMC".
- **Gold**: dev 6/6; holdout run once in the first round: 7/7, eval `gold:holdout`. Not rerun.

## Open items

- Still read as one place: a list of offices without a "different"/"(1)" marker; a hostel named
  for another place ("Bagmara hostel of Mymensingh MC"); doctors' quarters away from a hospital.
- No OSM compound for Azimpur, Motijheel Colony, Eskaton, BSMMU, Mitford: their works stay unplaced.
- Circuit houses fit in only 12 districts; upazila parishads (57) were not read by hand.
- The Secretariat is a point only in OSM; the compound outline at high zoom is not drawn.
- "Sohrawardy"-style spellings lose some Suhrawardy works.
- The typed back-test is tiny; the gold set has few compound works.
- `drop schema k4 cascade` removes the private build.
