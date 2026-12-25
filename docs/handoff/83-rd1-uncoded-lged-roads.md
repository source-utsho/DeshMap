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
- `db/migrations/311_uncoded_road_gates.sql`; `etl/build/loc_gate_eval.sh` judges `wilson_lo_min`
  when a threshold names it (no existing gate does).
- `src/lib/data/capture.ts` (`roadTile`), `src/lib/data/open-reports.ts` (`checkOpenWhere`): nine-digit
  keys only (by shape, so a pub from before RD1 reads the same); int test asserts it.
- `src/lib/loc/how.ts` (+ test), i18n `loc.how.road.derived` bn/en; basis `named`.
- Docs: LOCATE (method table, new section, method 9 roads, gates), DATA (`road`, `road_unit`, the
  `road_code_derived` row), ARCHITECTURE (migration 311).

## 3. Dry run (25 Dec 2026, read-only on pub/src/gz; pub of that night, 7f8311d)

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
- Merge with PR #31 (R2): it edits other hunks of `36_locate.sql`; its `steps.ts` may need to know
  the new bld tables (`road_unit_cite`, `road_derived_cand`, `road_derived`, `wr_uncoded`) and that
  step 36 now writes `pub_next.road` / `pub_next.road_unit`. PR #32 (310) edits the same line of the
  ARCHITECTURE migration table.

## 5. Reconcile checks to add (not edited here)

- every `road` row: `code_basis = 'file'` exactly when `road_code` is nine digits; `code_derived` only
  for `derived`, nine digits, unique, never equal to a file `road_code`;
- every `road_unit` with `status = 'derived'` passes `etl.road_unit_status` again; `derived_prefix`
  is no file prefix;
- no `work_place` / `record_place` row with method `road_code_derived` while its gate is off; each such
  row P2, licence `lged-renum`, `road_code` a `lged2014:` key whose `code_basis = 'derived'`, and its
  name agreeing firmly with the record's citing item (as the renumbered check does);
- no `work_road` link to a non-file road while `road_named_uncoded` is off, and no `road_named` line
  on one;
- `how.code` of a `road_code_derived` row is a code the record's title cites.

## 6. Not run

No build, refresh, places run, swap, try or check run; no migration on `deshmap` (311 was applied
inside a rolled-back transaction on `deshmap_test` to see it load); no gate opened; the samples not
read; of `pnpm test:int` only the `roadTile` tests of `capture.int.test.ts` (3 pass, live pub); e2e not run (no screen changed
apart from the camera tile's filter, which keeps today's roads).
