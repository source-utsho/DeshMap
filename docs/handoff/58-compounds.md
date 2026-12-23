# 58 — Card K4: government compounds, and the works inside them

Branch `k4-compounds`, from `main` a7c278a. Migration 304 applied on `deshmap` and `deshmap_test`
(gate row `compound`, method 10, seeded closed). Every build and measurement ran in a private
schema `k4` (copies of the 23 Dec nightly's `bld.record_place` and `bld.place_up`, the rules
installed as `k4.compound_*`); nothing was written to `pub`, `pub_next`, `bld` or `gz`, no `etl.*`
function was installed in the live database (the hourly tenders job checks their hash), no
warehouse read. The gate `compound` was opened on 23 Dec by `loc_gate_eval.sh` on a passing hand
read; it produces nothing until this branch's step 37 runs in the nightly build. The repository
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
  `compound_multi_site` (several sites, or a numbered list "(1) … (2) …"), `compound_lead_ok`.
  36 cases in `test_rules.sql`.
- **`etl/build/37_compound.sql`**: method 10. Reads the title and the three location texts of
  records with no pin or line, site work types only, no purchases; one compound only; P1 row,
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

Records: 115,926 read, 57,410 accepted for **33,970 works** (Housing and Public Works 29,826, Health
3,198, others 946; under way 24,159, planned 6,717, completed 2,681, tender closed 244, cancelled
124, tender open 45). Not placed: no compound 49,476; next to 3,422; other district 1,345; several
sites 1,252; named after 1,077; being built 890; residence 269; two districts 201; two compounds 192.

## Measurements

- **Hand read** (eval `hand_read_100`): 100 random accepted records, 96 right (Wilson 90.2%). Wrong:
  "Collectorate Public School" (named after; `school` with a word between is not refused), an
  officer's Banani home named by his Sarak Bhaban office, a house on Baily Road "under DMCH", the MP
  hostel "of" the Parliament. Borderline counted right: NICVD doctors' quarters; a gate of the
  Gopalganj medical college campus.
- **Typed back-test**: 4 matched, 0 conflicts. Too few to show a 5% share; one conflict would be 25%.
- **Gold**: dev 6/6 placed right (recall 2.3%); holdout run once: 7/7 (recall 2.6%), eval
  `gold:holdout`. Far below 100 cases: no verdict from the gold set.
- **Gate**: open on 96/100 and 0/4. If the reviewer wants a larger back-test first, record a failing
  measurement or close it by hand.

## Open items

- The four misses suggest two rules: a school or college named after a compound with words
  between ("Collectorate Public School"), and a residence or hostel *of* or *under* a compound
  elsewhere ("house at Baily Road under DMCH", "MP Hostel of the Parliament"). Re-sample after.
- No OSM compound for Azimpur, Motijheel Colony, Eskaton, BSMMU, Mitford: their works stay unplaced.
- Circuit houses fit in only 12 districts; upazila parishads (57) were not read by hand.
- The Secretariat is a point only in OSM; the compound outline at high zoom is not drawn.
- "Sohrawardy"-style spellings lose some Suhrawardy works.
- The typed back-test is tiny; the gold set has few compound works.
- `drop schema k4 cascade` removes the private build.
