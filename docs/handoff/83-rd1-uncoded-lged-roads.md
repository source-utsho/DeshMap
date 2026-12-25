# 83 — RD1: the roads of the 2014 file's uncoded upazilas

Branch `rd1-uncoded-lged-roads` from `main` 7f8311d. Nothing applied to the live database: no
migration, no gate, no refresh, no build step run. The dry run lived in the private schema `rd1_out`
(and the rule functions in `rd1_rules` while tested); only `rd1_out.sample_cited` and
`rd1_out.sample_named` are left. What is true now is in docs/LOCATE.md "Roads of the uncoded
upazilas" (method 1), docs/DATA.md `road` / `road_unit`, and the gates table.

## 1. Plan (from the code, before building)

**How `pub.road` is built and keyed.** `etl/places/build_road.sql` (places step, `etl/places/run.sh
pub_next` in the nightly, before every build step) builds `road__build`, `road_code text primary key`,
from `src.lged_road_segments` with `road_code ~ '^[0-9]{9}$'`; `swap.sql` renames it; dev builds copy
it (`etl/build/places_copy.sql`). `road_code` is the key everything joins on.

**Every consumer, and what a road with a derived or no code would do there:**

| Consumer | Reads | With an uncoded road in `pub.road` | Decision |
|---|---|---|---|
| `30_place.sql` (warehouse lines) | `src.work_location.road_code` = `road.road_code` | a `lged2014:` key never matches a warehouse code | nothing to do |
| `36_locate.sql` `bld.road_prefix` | `left(road_code, 5)` of every road | a `lged2014` "prefix" row; a derived prefix would turn `prefix_unknown` citations into `not_in_map` and, if `road_cited` ever opened, into P4 `road_id_upazila` rows not under the new gate | `code_basis = 'file'` only |
| `36_locate.sql` method 1 (`road_cite_judged`) | citation code = `road_code` | no match (key is not nine digits) | nothing to do |
| `36_locate.sql` renumbered (`road_renum_cand`) | text range on `road_code` | outside the range by construction | `code_basis = 'file'` stated anyway |
| `52_work_road.sql` method 9 | every road's ends in its `upazila_ids` | new links, and `n_roads` 1→2 for works that also name a file road (they would stop being drawn) | read all, but links / `n_roads` / drawing of uncoded roads only under `road_named_uncoded` |
| `/api/roads` (`roadTile`, camera) | every road in the tile, with its code | the key would be shown and sent as an "LGED road" | nine-digit keys only |
| open reports (`checkOpenWhere`, `roadNames`) | road exists | `ROAD_CODE` allows `[A-Za-z0-9_-]`; `lged2014:` has colons, so already refused, but the DB check made explicit | nine-digit keys only |
| work page (`how.ts`) | `p.roadCode` printed only when nine digits | never printed | new `road_code_derived` text that never says the derived number |
| tiles of works, story facts | `work_place.road_code` shape | `roadNoCode` kind for non-nine-digit codes | nothing to do |
| reconcile (`etl/check/reconcile.ts`) | `work_road` / `work_place` codes exist in `road`; prefix checks on `left(road_code, 5)` | keys exist; prefix checks only for `road_id_upazila` | not edited (another builder); checks to add in §5 |
| `etl/places/check.sql` | count of roads ≥ 99% of nine-digit codes | still true | counts split by basis, new checks |
| `scripts/loc-pilot.ts` (agent pilot) | roads within 20 m of a line's ends | sees the real neighbouring roads in uncoded upazilas | left alone (dev script; more truth) |

**Which location methods read roads:** method 1 (cited ID with the name check, `road_cited` off),
renumbered codes (`road_code_renumbered`, on), method 9 (`road_named`, on). Their gates measured: a
hand read of cited lines (failed 4/14); 100 seeded renumbered rows (98 right); 50 one-road named links
(47 right). None of them saw a road of these upazilas.

**Decisions.**
1. **Key**: every uncoded road gets `lged2014:<8 hex of md5(district|upazila)>:<lgedcode>`, derived or
   not. The derived number goes in a separate column `code_derived`, never in `road_code`: nothing that
   joins on `road_code` by number can pick such a road up by accident, and a collision with a file code
   cannot merge two roads.
2. **The derivation is in the build, from `src` and the build's own tables**: the geometry part (majority
   upazila, share, census prefix) in the places step; the titles' confirmation in step 36, where this
   build's titles and the `etl` rules exist (the places step runs before `00_rules.sql`). Step 36 writes
   the verdict into `pub_next.road_unit` and the codes into `pub_next.road` (reset first: a copied road
   map keeps last night's). LGED's current road list (`lged_rsdms_road`) is not in DeshMap's database,
   so the "confirmed by the current list" of the brief is replaced by "the titles of works placed in
   that upazila cite it most"; the hand-over (which used the current list) is the cross-check.
3. **Bar** (`etl.road_unit_status`): share inside the majority upazila ≥ 0.8; the census prefix not a
   file prefix; no other uncoded unit on it; the titles there cite it most, ≥ 20 times and ≥ half their
   citations. Else no derived code.
4. **Two gates** (migration 311), both closed, bar 200 read at 95% and Wilson ≥ 0.92 each:
   `road_code_derived` (method 1 here rests on the prefix) and `road_named_uncoded` (method 9 rests on
   names only, but these roads were outside what `road_named` measured). One gate would let a wrong
   prefix hold back the name links, or a good name read open the number method.
5. **Refused units' roads serve method 9** (under `road_named_uncoded`): method 9 reads where a line
   lies (`upazila_ids` from its geometry) and never the unit's label, which is the weak part of a split
   unit. They never get a number.
6. **In `pub.road` while closed** (yes: they are in the table, flagged): the places check, the copy
   path and the reads stay one table, and opening a gate needs no rebuild of the place spine. Every
   public consumer is filtered (table above), so nothing a visitor sees changes; counts of `pub.road`
   rows (internal only) go from 70,377 to 86,873.

## 2. What changed

- `etl/places/build_road.sql`: uncoded segments keyed by unit + `lgedcode`; columns `code_basis`
  (`file` | `none` | `derived`, check constraints tie it to the key's shape), `code_derived`,
  `unit_district`, `unit_upazila`; new table `road_unit__build` (every unit, coded or not: majority
  upazila, share, census prefix). `swap.sql`, `places_copy.sql` (adds the columns to a pre-RD1 pub,
  copies `road_unit` when there is one), `check.sql` (uncoded count, key shape, nothing derived before
  step 36, the census prefix still reproduces ≥ 85% of coded units).
- `etl/build/00_rules.sql`: `etl.road_unit_status`, `etl.road_code_derived`; 20 cases in
  `test_rules.sql` (all 869 cases pass, run in a private schema).
- `etl/build/36_locate.sql`: `road_prefix` and renumbered candidates keep to file roads; new block
  (unit verdicts, derived codes, `bld.road_unit_cite`, `bld.road_derived_cand`, `bld.road_derived`,
  rows under `road_code_derived`); skipped with a notice on a road map from before RD1.
- `etl/build/52_work_road.sql`: `bld.wr_link` (all links, `n_all`, `n_file`); `work_road` and drawing
  keep to file roads unless `road_named_uncoded`; `bld.wr_uncoded` kept after the step for the read.
- `db/migrations/311_uncoded_road_gates.sql`; `etl/build/loc_gate_eval.sh` judges `wilson_lo`
  when a threshold names it (no existing gate does).
- `src/lib/data/capture.ts` (`roadTile`), `src/lib/data/open-reports.ts` (`checkOpenWhere`): nine-digit
  keys only (by shape, so a pub from before RD1 reads the same); int test asserts it.
- `src/lib/loc/how.ts` (+ test), i18n `loc.how.road.derived` bn/en; basis `named`.
- Docs: LOCATE (method table, new section, method 9 roads, gates), DATA (`road`, `road_unit`, the
  `road_code_derived` row), ARCHITECTURE (migration 311).

## 3. Dry run (25 Dec 2026, read-only on pub/src/gz; pub of that night, 7f8311d)

(The first round's numbers; the fix round's dry run, §7, replaces the would-draw counts, the "lost"
row and the samples.)

`build_road.sql` itself was run into `rd1_out` (copy of `pub.place` as `place__build`, foreign keys
left out): 110 s (69 s before). The 70,377 file roads are identical to `pub.road` in every field and
line. `etl/places/check.sql` passes on the result. Step 36's block and step 52 were run from the files
with their tables moved into `rd1_out` (record places from `pub.record_place`, so "already has a pin
or line" is the final one; the record_place insert removed).

**Units** (88): 78 derived, 7 split (share < 0.8), 2 titles cite another prefix, 1 prefix in the file
(Lohajang; 100 of its 135 roads would take a file road's number: the only collisions). **Roads added**
16,496: 14,918 derived (8,633 named, 6,285 unnamed), 1,578 key only (1,265 named, 313 unnamed).

**Control** (my numbers): census prefix = file prefix on 349 of 380 coded units; the full rule on
coded units gives 345 a prefix, 336 the file's (97.4%); classes in LOCATE.

**Comparison with the hand-over's unit table (private records), unit by unit**: same majority upazila for all
88. Shares differ by at most 0.011 in 71 units (another point per segment; segment counts differ by
1-3 in 10 units), identical in 17. Prefix: identical wherever both give one (78 units). The hand-over gives
a prefix where this bar refuses in 6 units: Amtali (share 0.61), Charbhadrasan (0.76), Phulpur (0.53),
Nazirpur (0.75), Mahalchhari (0.75) — all `unit_split`, and in all five the titles do cite that prefix —
and Lohajang (35944, `prefix_in_file`). Its 4 no-prefix units (Taltali, Cumilla Sadar Dakkhin,
Kamalnagar, Zianagar) are refused here too (2 split, 2 titles citing LGED's own number). Its estimate of
16,042 coded roads becomes 14,918 for that reason.

| | Method 1 derived (`road_code_derived`) | Method 9 uncoded (`road_named_uncoded`) | Both |
|---|---|---|---|
| would draw | 10,995 citations, 10,782 records, **5,806 works** | **5,152 works** (4,593 derived roads, 559 key-only) | **8,187 works** |
| of them undrawn today | 5,799 | 5,152 | 8,181 |
| lost today | 0 | 38 works drawn on a file road (their title also names an uncoded road) | 38 |

Method 1 statuses: `road_code_derived` 10,995, `derived_none` 23,790, `derived_item_unclear` 4,303,
`derived_several` 2,425, `derived_name_weak` 1,998, `road_network` 93, `derived_not_a_road_class` 23,
`derived_other_upazila` 2. k: 0 1,972; 1-5 3,052; 6-20 3,232; 21-60 2,739. By stage (both): under way
4,049, completed 3,030, planned 1,035, tender closed 46, cancelled 16, tender open 11. Where both
methods reach a work (2,758), the same road for 2,687 (97.4%).

Top upazilas, method 1 (works): Muksudpur 242, Shailkupa 221, Mathbaria 208, Jhenaidah Sadar 189,
Bhandaria 175, Raipura 170, Kaliganj 166, Maheshpur 165, Harinakundu 161, Kotalipara 149, Kahaloo 146,
Lakshmipur Sadar 142, Trishal 138, Muktagachha 136, Barguna Sadar 134 (all undrawn today but 7 in
all). Method 9: Bakerganj 267, Shailkupa 197, Jhenaidah Sadar 172, Maheshpur 165, Muksudpur 159,
Mathbaria 157, Kotalipara 149, Lakshmipur Sadar 149, Raipura 143, Kahaloo 141, Haluaghat 130,
Harinakundu 126, Barguna Sadar 122, Gafargaon 117, Kaliganj 115.

**Name-check pass rate** (one road of k 0-60 agrees firmly, item clear): derived 28.2% (11,088 of
39,301) against 26.1% for the same rule on file roads (4,438 of 16,976; a seeded tenth, `hashtext
('rd1-ctl:'…)`, of the coded upazilas' citations on records placed in the prefix's upazila, whether
drawn today or not — a first try that left out drawn records measured 0.5%, because the warehouse and
renumbered lines had already taken the passing ones). 18 derived units have no named road (0%, nothing
to check: Gopalganj Sadar, Kasiani, Panchagarh Sadar, Atwari, Boda, Debiganj, Tetulia, Narsingdi
Sadar, Shibpur, Belabo, Kuliarchar, Tarail, Katiadi, Ramganj, Chauddagram, Sreepur (Magura),
Khagrachhari Sadar, Matiranga): their roads can be drawn by neither method. Over the 60 with names,
38.0% (p10 25%, median 40%, p90 58%); flagged low with mostly named roads: **Nikli 13%** (72 of 80
named), **Lakshmipur Sadar 18.5%** (279 of 476 named).

**Exact derived code but name check fails**: of 21,378 citations whose code is itself a derived code
(item clear), 1,972 are drawn on that road and 19,406 are not (4,964 on another road of k > 0,
11,483 none agreeing, 1,544 several, 1,333 weak, 82 network). Ten, titles only (seeded
`md5('rd1-fail:'…)`): "Construction of 30.00m long RCC Girder Bridge on Boyalia Gudaraghat Denga
fakirbari … via Arolia GPS Road … Gazaria upazila"; "Periodic Maintenance of Nandail Bazar-Jahangairpur
U.P Road … Nandail Upazila … Road ID No. 361723011" (weak); "Periodic Maintenance of Vitorchar-Dumuria
purba para-Hossanpur Bridge-Gajaria-Dharmapur Road … Chouddagram"; "Improvement of Mymensingh Netrokona
at Rashidpur - Mymensingh Kishoregonj at Rajgonj Bazar Road …"; "Emergency Maintenance of Bayeshpur
(Biswanathpur) R&H-Joynagar GC Road … [Kasiani]"; "Improvement of Porabari - Alongi (Mothbari … to Alongi
via Varar Khal) Road … Trishal"; "Periodic Maintenance of Dariapur Kalibari to Moheshpur via Malainagar
Road … Sreepur Upazila Dist. Magura"; "(a) Improvement of BC road from Mathbaria Masua RHD - Dondhoa
Culvert …"; "1. Improvement of Sarderpara Idgah Sarderpara Mosque BC Road … Tetulia"; "Package
IRIDP-2/LAX/DW-122 Improvement of Changirgaon Hospital to Pucca road … Ramgonj". Several are in the
unnamed units.

**Gate closed = today**: step 52 with `road_named_uncoded` off gives, over the 233 upazilas these
roads touch, the 6,263 named links of today's `pub.work_road` exactly (work, road, ends, `n_roads`) and
the 3,707 drawn works of today's `road_named` lines, road for road; no uncoded link enters
`work_road`. Step 36 adds no row with its gate closed (the insert is gated like renumbered codes').

**Cost**: the method 1 candidate search is about 536,000 pairs through `road_name_agrees`, about 5
minutes on one core (4 × 82 s chunks in the dry run); unit verdicts and codes 1 s; step 52 about 30 s
more (more ends to look for); places step +40 s.

**Samples** (not read by me): `rd1_out.sample_cited` and `rd1_out.sample_named`, 200 rows each, seed
`rd1-read-20261225`, ordered by `md5(seed || ':' || record_id || ':' || road key)` (cited: the citing
record and the road's `lged2014:` key; named: the work's anchor record and the key). Columns: work and
record titles, office, the work's upazila, cited ID and serials later (cited), the road's 2014 name,
district / upazila as the file spells them, type, length, the unit's basis, prefix, titles citing it
and share inside, the name-check score (`{ends found, ends, termini}` / ends in the title), up to 8
gazetteer names within 300 m by distance, unions crossed. No coordinates. 11 and 8 rows have no
gazetteer name within 300 m.

## 4. Open points (orchestrator / owner)

- **Read the two samples** (200 each), then `loc_gate_eval.sh road_code_derived hand_read_200 …` and
  `road_named_uncoded …` after migration 311 is applied. The bar is about 192 of 200.
- The 2014 lines are displaced (median about 147 m): not addressed, as asked. It matters more here,
  where these lines would be the only ones.
- 18 derived units have no road names at all; neither method can place their works (about 10,000
  citations). Only another source of names (LGED's current road list, by code) would help.
- The 5 split units and Lohajang: their titles do cite the census prefix; a rule that assigns each
  road of a split unit by where it lies (not the unit) could give most of them a number. Not done.
- Kamalnagar and Zianagar: the titles cite LGED's own number (45174, 57988); taking the titles' prefix
  is right on 368 of 380 coded units, but it is a second rule: not done.
- The camera does not show uncoded roads even once a gate is open (no LGED ID to show or to attach a
  report to). Showing them needs a way to name a road without a code.
- The new method uses licence `lged-renum` (site only), like renumbered codes.
- Merge with PR #31 (R2): it edits other hunks of `36_locate.sql`. If it merges second, its step
  table needs these lines (from the review): `00_places` makes `pub_next.road_unit`; step 36 needs and
  changes `pub_next.road` and `pub_next.road_unit` and reads the gate `road_code_derived`; step 52 reads
  the gates `road_named` and `road_named_uncoded`; starts at 30, 35 and 36 keep `road` and `road_unit`
  as they are; starts at 37, 40 and 50 copy `road_unit` with `road` (as `places_copy.sql` does). New
  bld tables: `road_unit_cite`, `road_derived_cand`, `road_derived` (36), `wr_link`, `wr_uncoded` (52;
  `wr_uncoded` is kept after the step). PR #32 merged first; its `loc_gate_eval.sh` is now this
  branch's, byte for byte.
- **Rollback past RD1 onto a pub built with RD1** (a release from before this PR serving a pub that has
  the uncoded roads): the old `roadTile` (`src/lib/data/capture.ts`) has no nine-digit filter, so the
  camera would show the uncoded roads by name, under their `lged2014:` keys; an open report on one
  would fail the old `app.contribution.road_code` check (`^[A-Za-z0-9_-]{1,40}$`, no `:`) and be
  refused rather than stored. Nothing else old reads them (old step 52 and step 36 are not run against
  a new pub). Rolling back the code means rebuilding the pub with it too, or living with the camera
  showing those roads until the next build.
- **Follow-up for the existing `road_named` method (not fixed here)**: about 11 works are drawn today on
  the wrong part of a road the 2014 file splits by upazila (the reviewer's replay): Sreemangal-part
  works on the Sadar part, "Kalma GC-Boloi" on "(Tongibari Portion)", "Fulbari-Gagla GC-Gongerhat …
  Dighirpar" on "Gagla bazar-Dighirpar via Chilakhana". The reviewer's better rule: when two parts
  tie, take the road whose upazila is the work's upazila. It changes lines drawn today, so it needs its
  own measurement.
- **Follow-up for `road_code_renumbered` (not changed here)**: the place-tag rule of item 5
  (`etl.road_name_beyond_tag`) applies to derived codes only; renumbered codes keep the check their
  gate measured. Worth measuring there too.
- **The 7,428 records the warehouse lacks** (sources session, being appended today as warehouse ids
  383,281-390,708 with `road_code` null): whole upazilas whose Upazila field was blank (Bhaluka,
  Fulbaria, Teknaf, Bahubal, Baniachong, Atrai, Azmirganj) and four groups named from the outline
  (Nabiganj, Nasirnagar, Ramu, Ramgarh). They are **not in this dry run or the samples**. What the
  unit rule does with them: each (district, upazila) as stored is a unit like any other and is judged
  by the same bar (share inside the majority upazila, prefix in the file or shared, the titles' prefix);
  a unit whose upazila name came from an outline gets no easier ride, the name is only its label (the
  place is found again from the segments' geometry). Letter case and spelling (checked 25 Dec on
  `src.lged_road_segments`): the unit key is `md5(district|upazila)` of the strings as stored, and
  nothing matches a unit to a place by name, so case cannot misplace a unit; today no (district,
  upazila) pair differs from another only in letter case (0 of 468), none of the 11 upazilas is in
  the table yet, and the districts the append uses are spelled exactly as the table has them
  (`Mymenshing`, `Cox's Bazar`, `Habiganj`, `Naogaon`, `Brahmanbaria`, `khagrachhri`). So the lower-case
  `bhaluka` is a new unit, not a split one, and the keys of rows already in the file do not move. If an
  append ever wrote an existing unit in another case, the two would be two units with the same census
  prefix, and both would be refused (`prefix_shared`): fail-closed, no code change made.

## 5. Reconcile checks to add (not edited here)

- every `road` row: `code_basis = 'file'` exactly when `road_code` is nine digits; `code_derived` only
  for `derived`, nine digits, unique, never equal to a file `road_code`;
- every `road_unit` with `status = 'derived'` passes `etl.road_unit_status` again; `derived_prefix`
  is no file prefix;
- no `work_place` / `record_place` row with method `road_code_derived` while its gate is off; each such
  row P2, licence `lged-renum`, `road_code` a `lged2014:` key whose `code_basis = 'derived'`, and its
  name agreeing firmly with the record's citing item (as the renumbered check does);
- no `work_road` link to a non-file road while `road_named_uncoded` is off, and no `road_named` line
  on one; with it on, none for a work that also has a link to a file road or a drawn line, and none
  for a title `etl.road_title_lists_roads` or `etl.road_title_rhd` refuses;
- a `road_code_derived` row's road name passes `etl.road_name_beyond_tag` on the citing item, and the
  row's record is placed (P3/P4) in the unit's upazila;
- `how.code` of a `road_code_derived` row is a code the record's title cites.

## 6. Not run

No build, refresh, places run, swap, try or check run; no migration on `deshmap` (311 is on
`deshmap_test`, applied by the integration tests' own migrator during the first round's `roadTile`
run; the fix round set its two rows' threshold to the file's `wilson_lo`, both closed); no gate opened; the samples not
read; of `pnpm test:int` only the `roadTile` tests of `capture.int.test.ts` (3 pass, live pub); e2e not run (no screen changed
apart from the camera tile's filter, which keeps today's roads).

## 7. Fix round (review of PR #36: verdict FIX)

Dry run again from nothing (25 Dec 2026, pub of that day, read-only; `rd1_out` tables, functions
loaded into the private schema `rd1_fx`, both dropped after). Units and roads came out exactly as in
§3 (78 derived, 7 split, 2 titles cite another prefix, 1 prefix in the file; 14,918 derived roads,
1,578 key only); `etl/places/check.sql` passes on them as the places step leaves them and as a built
pub has them (both inside rolled-back transactions), and on today's pub, which has no RD1 columns.

- **M1, gate bar key.** Migration 311 now writes `"wilson_lo":0.92`, the key `agent_site`,
  `gazetteer_b` and `lgcrrp_scheme` use; `etl/build/loc_gate_eval.sh` is PR #32's file byte for byte
  (#32 has since merged). Proof, on `deshmap_test` inside one rolled-back transaction (311 loaded, then
  the script's own SQL): 190 of 200 (Wilson 0.910) and 191 of 200 (0.917) fail and leave each gate
  closed; 192 of 200 (0.923) passes and opens it. Same for both gates.
- **M2, opening `road_named_uncoded` never takes a line away.** An uncoded road's link counts only
  for a work with no link to a road of the file and no drawn line (`bld.wr_link.n_file = 0`); such a
  work's `work_road` rows and `n_roads` are exactly as before RD1. Replay of step 52 with the gate
  closed and open: of the 3,707 works drawn on file roads, **0 lose their line**, 3,707 drawn both
  ways; the `work_road` rows of every work with a file link are identical (0 rows differ either way);
  the open run only adds links, for 4,711 works that had none. 74 works whose title also names an
  uncoded road stay on their file roads only (38 of them drawn, as today). The gate would now **add
  4,273 works** (first round: 5,152).
- **3, several roads in one title.** `etl.road_title_lists_roads` (two road codes or more, by
  `etl.road_ids` or as bare nine-digit numbers starting 1-6, or two item marks or more): status
  `uncoded_title_lists_roads`, **864 works** (543 by item marks only, 75 by codes only, 246 both).
- **4, RHD roads.** `etl.road_title_rhd` (an RHD road number, `etl.rhd_road_nos`, or a road
  division): status `uncoded_title_rhd_road`, **31 works** (23 name a road division, 19 an RHD
  number).
- **5, an end found only in the place tag.** `etl.road_name_beyond_tag` (derived codes only): a first
  or last end found only inside "[Jhenaidah-S]", "under … Upazila", "District: …" does not count unless
  two of the name's ends are found without the tags. Status `derived_end_only_in_tag`: **220
  citations** (220 records) of the first round's would-draw ones. Follow-up for renumbered codes in §4.
- **6, upazila only.** The district and office alternatives are gone: a citation is checked only
  against the upazilas its record is placed in. No would-draw citation was lost by it (all had been
  `named_upazila`); `derived_other_upazila` 2 → 11 (9 that were refused anyway, as `derived_none` or
  `derived_item_unclear`).
- **7, check.sql by hand.** "nothing derived" is checked only on the `__build` tables (the places
  step); on a built pub a derived code must be nine digits on a road of basis `derived`. A pub from
  before RD1 (no `code_basis`, no `road_unit`) skips the RD1 checks instead of failing: run on today's
  pub, it passes.
- **8, chainage beyond the line**: no new status, as asked; the samples carry the facts.

New would-draw numbers (dry run of this round):

| | Method 1 derived (`road_code_derived`) | Method 9 uncoded (`road_named_uncoded`) | Both |
|---|---|---|---|
| would draw | 10,775 citations, 10,565 records, **5,686 works** | **4,273 works** (3,811 on derived roads, 462 key-only) | **7,476 works** |
| of them undrawn today | 5,680 | 4,273 | 7,470 |
| lines lost when the gate opens | 0 | **0** | 0 |

Method 1 statuses: `road_code_derived` 10,775, `derived_none` 23,782, `derived_item_unclear` 4,302,
`derived_several` 2,425, `derived_name_weak` 1,998, `derived_end_only_in_tag` 220, `road_network` 93,
`derived_not_a_road_class` 23, `derived_other_upazila` 11. k: 0 1,913; 1-5 2,978; 6-20 3,190; 21-60
2,694. Method 9 (one-road links): would draw 4,273, `uncoded_title_lists_roads` 864, `road_network`
44, `uncoded_title_rhd_road` 31, `has_pin_or_line` 24, `road_far_from_union` 2. Where both methods
reach a work (2,483), the same road for 2,434 (98.0%). By stage (both, pub's current stages):
completion unpublished 3,328, completed 2,795, planned 940, under way 322, tender closed 45, overdue
26, cancelled 15, tender open 5. Gate closed = today, again: over the 233 upazilas, the 17,799
`work_road` rows of today's pub exactly and the same 3,707 drawn works.

**Samples** (rebuilt after the fixes, same seed `rd1-read-20261225` and order; not read by me): 200
rows each in `rd1_out.sample_cited` and `rd1_out.sample_named`; against the first samples, **3 of 200
cited and 31 of 200 named rows are new** (compared by record and road only). Added for both: named
places near each end of the line and near its middle (up to four within 1.5 km each: name, kind,
metres; every row has some at an end), the unions and pourashavas the line crosses in order along its
longest piece, the line's length and number of pieces, the title's (cited: the item's) stated length
and chainage text, the Bangla title, and how many road codes and item marks the title has; for
`sample_cited` also the cited item's own text, k, and the two runner-up roads of the 0-60 range with
their `{ends found, ends, termini}`; for `sample_named` the name match ("n of m rare ends") and the
runner-up road of the same upazila with its count. No coordinates (none in either table). The
samples are for this round's review: the gate reads are to be drawn from the set built after the
next full refresh, which brings the 7,428 appended rows.

**The appended rows** (sources session's note of 25 Dec; not in `src` yet, so not in this dry run):
- they are keyed as here, by (district, upazila) unit + `lgedcode`, never by `lgedcode` alone;
- their geometry is the file's own vertices, not simplified like rows 1-383,280: nothing in
  `build_road.sql` assumes simplified input (it keeps a segment with two points or more, valid, of
  length > 0; the scattered test compares lengths), so only the cost grows with the vertices;
- `lged_road_fit` has no fit for them, as for every uncoded unit: their lines are the displaced 2014
  ones (§4);
- 174 of the 2,599 rows of the four outline-named units lie in another outline (104 with nothing
  inside their own). The unit's share bar counts segments, so it refuses a unit, not a road; the
  **per-road rule** below (orchestrator's decision) refuses the road.

**Per-road rule** (built last in this round). `pub.road.unit_share` = the length of an uncoded road's
line inside its unit's upazila outline (`road_unit.place_id`) over the line's whole length, both in
degrees as `build_road.sql` measures them (0 when it does not touch it). Under 0.5, step 36 gives the
road no derived code: `code_basis` stays `none` with `code_refused = 'line_outside_unit_upazila'`
(`etl.road_code_refused`, 8 rule cases). Every `none` road now says why in `code_refused`: the
unit's status (`unit_split` 1,252, `titles_cite_another_prefix` 191, `prefix_in_file` 135) or
`line_outside_unit_upazila` (**378 roads**, 191 named; 161 of them do not touch the upazila at all;
the earlier count of 369 was "longest share in another upazila"). Method 9 needs no change: it links
a road only from the titles of the upazilas its own line crosses, so the 161 are never linked from
their unit's titles (measured: 0 links), and the rest keep that behaviour.

Numbers after the per-road rule (the pub had moved on by one hourly update, so today's baseline is
17,818 `work_road` rows and 3,717 drawn works in the 233 upazilas; step 52 with the gate closed
gives both exactly, 0 differences either way; with it open, 0 of the 3,717 lines lost):

| | Method 1 derived | Method 9 uncoded | Both |
|---|---|---|---|
| would draw | 10,700 citations (was 10,775), 10,493 records, **5,647 works** (5,641 undrawn) | **4,273 works** (3,768 derived roads, 505 key-only; 43 on roads refused a code for their line) | **7,448 works** (7,442 undrawn) |

Method 1 lost 75 would-draw citations to the rule; statuses: `derived_none` 23,962, `derived_item_unclear`
4,302, `derived_several` 2,377, `derived_name_weak` 1,954, `derived_end_only_in_tag` 209, `road_network`
91. Both methods on one work: 2,472, the same road for 2,427 (98.2%). Samples rebuilt once more with
the same seed: **2 of 200 cited rows and 0 of 200 named rows** changed against the samples of this
round's first rebuild.
