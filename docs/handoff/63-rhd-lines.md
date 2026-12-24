# 63 — Card K7: RHD works on RHD's own map (`rhd_package`, `rhd_stretch`)

Branch `worktree-agent-ae8aa684541e0672c`, on `main` 95f8450. Nothing applied to the live database:
no migration, no build, no gate change, the live `etl` rules untouched (the new functions were tried
in `pg_temp`). The dry run used private schemas `k7_src`, `k7_pub`, `k7_bld` (dropped afterwards):
the two RHD tables exported read-only from the warehouse, and the RHD records' slice of `pub`
(`record`, `record_place`, `place`) copied in one short step while `bld` was being rebuilt.

## What was built

- **Copy** (`etl/lib/objects.tsv`, `etl/export/rhd_*.sql`, `etl/load/rhd_*.sql`): `rhd_work_package`
  (PMP_All, rows with a package key) and `rhd_road_line` (the 2025 field layer, rows with a road
  number: one bypass drawn by name only is left out); GeoJSON text in the export, geometry after the copy. `contractor` and the raw attributes are
  left out. docs/SOURCE.md, docs/DATA.md "Other sources".
- **Rules** (`00_rules.sql`, cases in `test_rules.sql`): `etl.rhd_package_key`, `etl.rhd_road_nos`,
  `etl.rhd_chainage_m`, `etl.rhd_km_ranges` (plus, ch with units, km to km, unit-less metre ranges,
  km ordinals; backwards or partial reads are `unclear`; a figure past 1,000,000 km is no chainage,
  never an integer overflow), `etl.rhd_band_m` (max 300 m, 1.5%), `etl.rhd_near` (within m metres:
  degree bounds first, the sphere only in between; whole-outline geography distances ran the step
  out of time, and `st_intersects` throws on a collection of overlapping outlines).
- **Step** `etl/build/37_rhd.sql`: 6a package lines and 6b km stretches judged into
  `bld.rhd_pkg_judged` / `bld.rhd_km_judged` with a status each (a package must name the title's
  roads and lie within its km: `rhd_package_road_differs`, `rhd_package_km_differs`), the landmark calibration in
  `bld.rhd_landmark`; P2 rows to `bld.record_place` only while each gate is open. Orientation from
  chainage: a segment's start is the end nearer the previous segment. docs/LOCATE.md method 6.
- **work_place** (`40_work_place.sql`): an RHD line is its own `same_key` row (package or km range).
- **Gate** `rhd_package` (`db/migrations/308_rhd_package_gate.sql`, not applied): closed; bar a hand
  read of every would-draw row (or a seeded 100) at 97%. `rhd_stretch` (migration 300) keeps its
  test, landmark median < 1 km and an audit of 200 at 95%; only its note changes.
- **Licence** `rhd-gis` in `UNPUBLISHABLE_LICENCES` (`src/lib/loc/licence.ts`, test): site only,
  never in the CC BY bulk / OCDS file or the API.
- **Work page**: `how.method` `rhd_package` / `rhd_stretch` read in bn and en (`src/lib/loc/how.ts`,
  test; `loc.how.rhd.*`), basis `typed`; `src/lib/ocds/rules.ts` names "RHD road N3".
- **Checks** (`etl/check/reconcile.ts`): copy counts of both tables; every RHD line a P2 `rhd-gis`
  row of an RHD record that is no award, order or project; a package line on the record's own
  package; a km stretch on the one road number of its title, at most 20 km.

## Measured

Dry run on the k7 copies (warehouse export of 24 Dec; `pub` of 24 Dec 14:50), both gates closed so
`rows_added` 0. Would draw if open:

| method | records | works | largest refusals (records) |
|---|---|---|---|
| 6a `rhd_package` | 157 | 68 | outside_division 66, km_differs 21, road_differs 20, not_drawn 15, outside_place 13, partly_drawn 2 |
| 6b `rhd_stretch` | 18,348 | 9,218 | segment_unclear 15,380, no_road_no 7,200, km_gap 2,382, km_too_long 2,378, outside_place 2,346, several_roads 2,236, outside_division 1,743, road_not_in_layer 1,674, chainage_beyond_line 927, km_unclear 831 |

Together **9,257 works** would gain a P2 line; every one is new (a work already drawn is refused as
`record_has_pin_or_line`). Landmark calibration (`bld.rhd_landmark`): 159 landmarks, median 427 m,
63.5% within the band. The step ran in the statement timeout once `rhd_near` replaced whole-outline
geography distances.

## Hand read

Criterion: the line is the road work the title names (right road, right km, all of it); unclear
counts as a miss.

- **Round 1 (tuning, 100 seeded per method):** packages 91/100, km 93/100. Misses fixed in this
  branch: packages drawn on whole roads for a few km of work (`rhd_package_km_differs`), on extra or
  missing roads (`rhd_package_road_differs`), or whose title km cannot be read; km titles in the forms
  "Ch: a km to Ch: b km", "LRP 014a Ch. 14+000 to …" read as points. Two source typos stay misses.
  These 200 rows are tuning rows and are left out of the read below.
- **Fresh read (new seeds, no tuning rows):** packages **75/75** (every non-tuning would-draw row,
  47 packages). Km stretches **96/100**: three draw only part of the work (a second range after
  "&" not read: "… & 39.900 to 43.000 km", "… 7th(p) to 12th(p)" without "km", "Ch: 13+500 to Ch /
  15+000" read as two points) and one draws a 9 km work as 1.3 km because RHD's segment for km 0–9 is
  drawn 1.3 km long. Every one of the 100 lies on the named road inside the named km.

Neither gate is opened by this card: `rhd_package` needs its hand read entered after merge (75/75
plus round 1 is the evidence), `rhd_stretch` needs its 200 audit.

## Open

- To open a gate after merge: apply migration 308, then
  `etl/build/loc_gate_eval.sh rhd_package hand_read <n> <hits> "<note>"` (or `rhd_stretch
  landmark_calibration …`). The first nightly with the copy fills `src.rhd_*`.
- Roads named only by name ("Dhaka-Mawa highway"), titles with several road numbers and works whose
  title gives no km get no line (left for a later card).
- 8 km stretches take a whole RHD segment whose drawn length is under half its stated chainage
  (62 of 3,507 segments are like that); refuse them (`segment_unclear`) before the 200 audit.
- Second ranges after "&" in ch-decimal titles and "Ch:-" titles (read as points; such titles name
  several roads today, so nothing draws wrongly) want a reader fix before the audit.
- `rhd_package_outside_division` (66) and `rhd_outside_place` (13) may refuse good packages: recall,
  not precision.
- RHD states no reuse licence for its GIS: the lines stay site only (`rhd-gis`) until the owner rules.
