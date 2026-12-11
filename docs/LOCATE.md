# DeshMap — the location engine

How DeshMap finds a work's exact site, or a stretch of its road, when the record itself does not give
one, without ever inventing a coordinate. This is the team's reference for round 2: the gazetteer
(schema `gz`), the methods 0-8, their tiers and gates, the agent-session path (with the instruction
sheet sessions follow), citizen confirmation, licences, evidence codes and files. Read it with
`docs/DATA.md` §5 and "Location (`work_place`)" (the precision scale and the pin checks it builds on),
`docs/AI.md` (the session path it copies) and `docs/ARCHITECTURE.md` (migration ranges, ports).

The design it follows was written on 10 Dec 2026 from read-only measurements of DeshMap and the
warehouse (the round-2 records: `locate-design.md`, `location-evidence.md`, `external-geodata.md`).
Numbers quoted here are from those measurements unless a line says it was measured again.

**Status words**, kept current by the session that changes a method: **planned** (designed, no
code) · **built** (code and tests merged, produces nothing while its gate is off) · **gate off** /
**gate on** (the row in `app.loc_gate`; on only on a passing measurement). Stage 0 (10 Dec 2026)
built the fixtures, migration 300 and this document. L1 (10 Dec 2026) built methods 0-2: 0 and 2
passed their measurements (**built · gate on**); 1 failed its hand reading (**built · gate off**,
see its section). `etl/build/loc_gate_eval.sh` records a measurement and opens or closes a gate.

## Rules the engine keeps

1. **The P1-P6 scale and how each level is drawn do not change** (`docs/DATA.md` §5). A new row says
   how DeshMap knows (`method`, `feature_id`, `licence`, `how`); the map adds a `basis` to its pins.
2. **Only finer, only inside.** A new row makes a work's place finer than it was and lies inside what
   the record already says (as sharpening does now). It never moves a work to another place.
3. **Never a centroid.** A feature that marks the middle of a settlement or an admin area (village,
   settlement, mouza, a place's centre) is never a pin; it can only narrow a search (`site_ok = false`).
4. **Chainage gives a stretch, never a point.** A point at a chainage is a window until exactly one
   mapped bridge lies in it.
5. **Every method stays off until it passes its test** (§ "Gates"), and a method that is off produces
   no rows: the build reads `app.loc_gate` and the database refuses to switch one on without a passing
   measurement.
6. **A visitor's position stays on the phone.** Citizen confirmation sends only an answer; a position
   is sent only when the person chooses "pin it here".
7. **Purchases have no site.** About 44% of current works buy goods or services; they get no pin.

## The methods

| No. | Method | Gate key(s) | Result | Evidence code | Session | Status |
|---|---|---|---|---|---|---|
| 0 | Coordinates typed in titles the warehouse missed | `typed_coords` | P1 | `gps_text` | L1 | built · gate on |
| 1 | LGED road IDs cited in titles | `road_cited` | P2 whole road; P4 from the ID's prefix | `road_cited`, `road_id_upazila` | L1 | built · gate off (failed) |
| 2 | Purchases: no site; the buying office's place | `purchase` | `site_kind = 'purchase'`, office place; no geometry | `office_address_text` | L1 | built · gate on |
| 3 | Named institution → gazetteer point (tiers A, B) | `gazetteer_a`, `gazetteer_b` | P1 | `site_gazetteer` | L2 | planned · gate off |
| 4 | LGED chainage → stretch of a road line | `chainage_stretch`, `chainage_direction` | P2 stretch | `road_stretch` | L3 | planned · gate off |
| 5 | Bridge or culvert at a chainage | `bridge_on_map` | P2 window; P1 when one mapped bridge is in it | `road_point_window`, `bridge_on_map` | L3 | planned · gate off |
| 6 | RHD N/R/Z roads from OpenStreetMap `ref` + km chainage | `rhd_stretch` | P2 stretch | `road_stretch_rhd` | L3 | planned · gate off |
| 7 | Agent sessions decide the unclear cases (two readers, audit) | `agent_site`, `agent_direction` | P1 / a road's direction | `site_agent` | L4 | built · gate off |
| 8 | Citizen confirmation ("Is this the site?") | `citizen_confirm` | confidence up, or the pin hidden | `site_confirmed`, `site_disputed` | X4 | planned · gate off |

Numbering: the design's §6 table counts these 1-9 and its §2 calls typed coordinates "Method 0"; the
round-2 plan folds 4 and 5 together. This table is the one the code, the gates and the fixtures use.

**Expected yield for current works** (the design's estimates, to be measured before use; the base is
35,255 current site works without a pin; today 954 current works are P1 and 3,477 P2):

| No. | Pool | Expected |
|---|---|---|
| 0 | ~170 current (~7.5k all works) | ~150 P1 (~6.5k all) after the pin checks |
| 1 | 1,865 works citing an ID that is in the segments but not in `pub.road` | ~1,300-1,500 whole roads (P2); the prefix gives P4 to others |
| 2 | ~30k current works | truthful "a purchase, bought by …" text; no geometry |
| 3 | 5,878 works naming one institution | ~2,000-2,600 P1 (high schools ~1,200-1,400, colleges ~450-550, health ~170-210, markets ~120-170, madrasas ~130, religious ~60-120, ghats ~30-40, primary ~50, councils ~10-20) |
| 4 | ~2,900 P2 now + ~1,000 from method 1 | ~1,300-1,700 stretches (direction found for ~40-55%) |
| 5 | 842 | ~200 windows, ~60 P1 where OpenStreetMap maps the bridge |
| 6 | 1,786 (~1,050 with chainage) | ~500-700 stretches |
| 7 | ~2-3k items | ~600-900 P1 and ~300 directions |
| 8 | — | confidence up or down over time |

In all about 4,500-6,500 new pins or stretches and ~1,400 whole roads: roughly 15-20% of current site
works. The other ~80% stay as areas; only people on the ground can place them (method 8, "Find it").

## The gazetteer: schema `gz`

`gz` sits between `src` and `pub`: candidate sites with names and positions from open datasets. It is
loaded by its own runner (monthly or by hand), not by the nightly copy; the nightly build only reads
it. **Where the files come from:** the warehouse collects them (round-2 track W1: Geofabrik
Bangladesh `.osm.pbf` filtered with osmium, HDX LGED layers, later Overture) and DeshMap copies them
read-only, as it copies everything else. Downloads land in `$DESHMAP_EXPORT_DIR/gz/<source>/<date>/`
with a sha256, never in the repository.

**Runner `etl/gz/`** (the `etl/places/run.sh` pattern: load into `__load`, build into `__build`,
check, swap in one transaction, holding the refresh lock):
`run.sh [--skip-fetch]` · `fetch.sh` (file list; checksum and date into `gz.source`) ·
`osm_extract.sh` (osmium `tags-filter` + `export` to GeoJSONSeq in a throwaway, digest-pinned
container; keeps `name`, `name:bn`, `name:en`, `amenity`, `building`, `religion`, `shop`, `bridge`,
`waterway`, `highway`, `ref`, `oneway`, `source`; osmium is the one tool that keeps `name:bn` — the
Geofabrik shapefiles have only `name`) · `shp.py` (stdlib shapefile and DBF reader, like
`etl/places/shapes.py`) · `bijoy.py` + `bijoy_test.py` (SutonnyMJ/Bijoy to Unicode: a character table
and the reordering of ি ে ৈ and reph; sets `legacy_converted`; a name whose conversion leaves invalid
clusters keeps only its Latin form) · `load.sql`, `build_feature.sql`, `build_roads.sql`,
`check.sql`, `swap.sql`. BANBEIS and DGHS lists come through the existing export/load pattern
(`etl/export/banbeis_institution.sql`, `etl/load/…`).

**Tables** (outline; the gz session writes them exactly and updates this section):

```sql
gz.source (source_id text pk,          -- osm, lged_edu, lged_settlement, lged_river, overture, banbeis, dghs, council_scheme, deshmap_pin
           title, url, licence, licence_url, attribution, snapshot_date date, sha256, n_rows,
           geometry_publishable bool)  -- false for ODbL-derived until the owner decides ("Licences")

gz.feature (feature_id text pk,        -- '<source>:<source id>', stable across reloads (osm:n123, lged_edu:<hash>)
            source_id, kind text,      -- school_primary, school_secondary, school_college, college, madrasa, mosque,
                                       -- eidgah, temple, church, pagoda, market, growth_centre, ghat, uhc, hospital,
                                       -- community_clinic, fwc, up_office, upazila_complex, govt_office, bridge,
                                       -- waterway, village, settlement
            kind_group text,           -- education | religious | market | health | council | crossing | water | settlement
            site_ok bool,              -- false for village / settlement / waterway: never a pin
            name_en, name_bn, names text[],
            core_norm, core_skel, core_bn_skel text,   -- dm_norm / dm_skel / dm_bn_skel of the core (see method 3)
            geom geometry(Geometry,4326) null,          -- null = a name authority only (banbeis, dghs, council_scheme)
            pt geometry(Point,4326) null,               -- ST_PointOnSurface of a compound; null if a polygon > 5 ha
            village, ward text, ext_ids jsonb,          -- eiin, DGHS code, OSM source=*
            claimed_admin jsonb,                        -- the source's own upazila code / thana text
            district_id, upazila_id, union_id,          -- point-in-outline on the current pub.place
            admin_conflict bool,                        -- the claimed upazila is not the one the point lies in
            source_date date, flags text[],             -- on_place_centre (< 30 m), duplicate_point, outside_bd,
                                                        -- generic_name, legacy_converted
            cluster_id bigint)                          -- one institution across sources: same kind_group, equal core
                                                        -- (norm or skel), within 150 m; OSM features whose source=* says
                                                        -- LGED are NOT independent of lged_edu
gz.road_line (road_code pk, line geometry(LineString) null,  -- merged LGED segments; null when branched or broken
              length_m, start_end smallint,      -- +1 line start = chainage 0, -1 reversed, 0 unknown
              direction_evidence text, ends jsonb)  -- per end: class of the road it joins, gazetteer features ≤ 500 m, union
gz.road_ref (ref text pk, line geometry(LineString) null, length_m, start_place_id,
             order_check jsonb, osm_ids bigint[], gaps_m numeric)   -- 'N1', 'R140', 'Z1001'
```

The gates are **not** in `gz` (the design had `gz.method_gate`): `gz` is swapped whole at every
reload, and a gate decision with its history must survive that. They are `app.loc_gate` and
`app.loc_gate_eval` (migration 300, § "Gates").

**Sources:**
- **OpenStreetMap** (W1): schools, places of worship, markets, health, townhalls, ferry terminals as
  points or compounds; bridges as ways; canals and rivers as `waterway`; roads with `ref`. Taginfo on
  9 Dec 2026: place_of_worship 14,457, school 8,855, marketplace 3,834, hospital 2,209, college 1,379,
  clinic 933, townhall 116, bridge=yes 27,081; only 4.8% of the education features have a Bangla name.
- **HDX "Education facilities by LGED"**: 78,129 points from a 2005 survey (SCH_NAME, SCH_TYPE,
  VILL_NAME → `village`, UPZ_CODE → `claimed_admin` only, since upazilas have split since 2005). Some
  Bangla is Bijoy-encoded. No EIIN.
- **HDX LGED settlements and rivers**: `site_ok = false`; they narrow by village or canal name.
- **`deshmap_pin`**: DeshMap's own P1 pins (typed GPS that passed every pin check, not
  `gps_only`+low), with the institution core read from each title, built after a build: a mosque
  improved in 2024 with GPS finds its 2026 boundary-wall work. In the back-test, pins of the same work
  and of identical titles are left out.
- **BANBEIS** (34,008 schools) and **DGHS** (39,425 facilities): names and admin, no coordinates;
  used only for uniqueness ("is there a second Rampur High School in this upazila?").
- **Council scheme tables** (W2): village → ward → union names; narrow unions, support P3; never pins.
- **Later (phase 8):** Overture places (GeoParquet, needs duckdb), Google Open Buildings (only to flag
  2005 school points with no building within 50 m).

**`check.sql` fails the swap when** a row lies outside Bangladesh; a site kind flagged
`on_place_centre` still has `site_ok`; a source has no licence; a kind's count moves more than ±30%
from the last load; a `feature_id` that a stored agent answer or a confirmation uses has disappeared
(reported; those answers become stale).

## Method 0 — typed coordinates the warehouse missed (`30_place.sql`)

Status: **built · gate on** (`typed_coords`, opened 10 Dec 2026 on 119 of 119 fixture pairs read
exactly; after the broken-decimal fix 121 of 121 on the 113-row fixture, none invented, every
broken title refused). Fixture: `etl/build/fixtures/typed_gps_labels.tsv`.

- `etl.typed_coords(t) returns table (seq, lat, lon, form, in_bd)` (`00_rules.sql`) reads "Latitude:",
  "Latitude :" (a space), misspelt labels ("Lattitude", "Latiude", "Logitude", "Latitute",
  "Longtitude", "Lantitude", "Late"), "Lat"/"Long"/"Lon"/"Log"/"Lng", no separator or `;` `=` `-`,
  labels run together with the number or the word before ("SunapurLatitude 23.0116"), a space after
  the decimal point ("90. 988044"), a degree sign (°, º), degrees-minutes-seconds, "N"/"E" before or
  after, one label for both ("Lat/Long: x, y"), bare pairs "(22.30688,89.98986)" and "GPS x, y",
  Bangla digits and অক্ষাংশ / দ্রাঘিমাংশ, and several pairs in one title (each once). `form` is
  `label` | `hemisphere` | `dms` | `bare_pair` | `swapped`; `in_bd` is the box test (lat 20.5-26.7,
  lon 88.0-92.7). DMS with minutes or seconds of 60 or more is refused; a lone latitude is nothing.
  **A number broken inside its decimals is refused, not cut short** (independent check of L1, 10 Dec
  2026): a space and two or more digits ("23.8 9656", "89.1 76697", "24.83 4111") or a second point
  and digits ("24.14.08", "89.89.912556", "22.03.082442") after the decimals. The first version
  stopped the number there and drew the cut value as an exact pin up to 11 km from the place the
  record means (34 live P1 rows on 34 works: C-298132 at 23.8, 90.98469 was 10.7 km off). Which
  digits belong where is a guess, so the pair is not read at all; the digits are never joined.
  Still read: a trailing ".00" after four or more decimals ("24.292993.00"), a next coordinate
  ("22.9721 23.0285"), a length ("90.1234 50 m"). Over every record's title and description this
  refuses 311 of 139,748 pair readings (a scratch comparison of the two parsers; 70 read by eye,
  each a broken number) and adds none. With it the pin checks' `coarse_point` now takes a pin with
  **either** coordinate typed to 2 decimals (both before; C-227204 "22.39", C-944701 "22.03" were
  exact pins; a coordinate typed "23.6100" cannot be told from "23.61" and goes the same way).
  Build of 10 Dec 2026 (swapped 22:07 Dhaka): works with a pin DeshMap read 2,460 → 2,403 (current
  84 → 83); works with any pin 31,575 → 31,281 (current 831 → 828); `coarse_point` 869 pin rows
  (377 with both coordinates at 2 decimals, 492 with one). The warehouse's own pins keep the
  warehouse's reading: 6 records' texts carry a broken number beside a warehouse pin (C-721742
  "90.786.9965", C-375055 "90.864 19"); they are its question, not DeshMap's parser's.
  Cases in `test_rules.sql` (Bangla digits, N/E, invalid DMS, swapped, out of box, chainage, "land
  23.50 decimal", broken decimals, a trailing ".00", a length after the pair);
  `etl/build/test_locate_fixtures.sh` scores the fixture at every build and stops it under 99% pair
  precision or with any box test wrong. The fixture has 113 rows since the independent check: rows
  101-111 are titles broken inside their decimals (none was in the first draw, so the 99% bar could
  not catch the cut), labelled "no pair"; rows 112-113 read through a trailing ".00".
- `bld.title_gps` keeps every pair read from a record's title and description (a pair in both is
  one) with its status: `new`, `warehouse_read` (a warehouse point of the record within about 20 m),
  `outside_bd`, `swapped` (**not used until the owner decides**, open decision 3), `outside_outline`
  (in the box but in no upazila outline: the sea, across the border) and `far_from_named_place`.
- **One test more than the design** (measured, not designed): a typed pair DeshMap reads must agree
  with the place the record's text names: within about 2 km (0.02°) of an upazila named by the
  warehouse's reading or DeshMap's (`bld.pin_read`); when no upazila is named, in a named district;
  when neither, in the office's district. On the first build 7,407 of 13,459 new pairs failed it:
  "Under Taltali Upazila, Dist: Barguna" typed with a point in Sherpur (313 km), "Upazila: Patiya"
  with one in Monpura (88 km). Read by hand, the dropped ones were nearly all wrong coordinates; a few
  were right where the warehouse's upazila is stale (Omarpur union filed under Balaganj, now
  Osmaninagar): those stay areas, the safe side.
- **Fixed after the second independent check of L1 (10 Dec 2026): the pin checks now cross a
  district line.** The 2 km test above accepts a pair near *any* upazila named by the warehouse's
  reading or DeshMap's, misreadings included ("jhenaidah" read as Jhenaidah Sadar), and
  `point_far_from_named_place` compared a pin only with a union of the pin's own district. 49 typed
  pins (26 current works) were drawn as exact sites 2-19 km from the one union their text names,
  most across a district line: "Pakutia Union … Nagarpur, Tangail" in Khas Pukuria, Sirajganj (18
  km); "Digpait, Jamalpur Sadar" in Sherpur; "Urkirchar, Raozan" in Kawkhali, Rangamati. Now
  (`30_place.sql`, `bld.wl_point_flag`):
  - `point_far_from_named_place` takes the one union the text names in the pin's district **or the
    office's**, for every pin (DeshMap's and the warehouse's): the named union stands (P3). New rows
    against the build before: 85 typed pairs and 151 warehouse pins. 30 of the warehouse's read by
    hand: the text names the union clearly, the pin lies 5-100 km off ("Union: Narayanpur … Belabo"
    pinned 28 km away; "Union Chumurdi … Bhanga" 100 km away; mostly a wrong longitude).
  - `point_far_from_named_upazila` (new, typed pairs only): the text names no union but one upazila
    by name ("X Upazila", `bld.pin_read.upazilas_named`) and the pair lies more than 2 km outside it,
    and not within 2 km of another upazila the text names as a bare word: the named upazila stands
    (P4). 4 rows: C-645593 / P-160051 ("… Harinakundu Upazila jhenaidah", pinned 12 km away in
    Kaliganj) and C-583713 / P-153324 ("Union Ashuganj Sadar … Ashuganj", 9 km away). The bare-word
    exception keeps C-708896, whose award page says "Chilmari Upazila" and whose title says
    "Bhitorband Union … Nageswari": its pin is 95 m from Bhitarband, Nageswari.
  - Not done (measured): keeping the warehouse's own refusal (`conflict = gps_outside_named_place`)
    for every pair DeshMap reads again. Of 1,656 drawn typed pins on records the warehouse refused,
    232 have no union or upazila DeshMap reads; 25 of them read by hand lie 30 m-2 km from the
    upazila the warehouse names (outline noise: the warehouse's own test is stricter than 2 km), so
    the refusal would drop good pins. The ones the second check found are caught by the two rules
    above.
  - The work page says why ("they lie more than 2 km outside the union / upazila the record
    names"). Checks in `etl/check/reconcile.ts`: "pins more than 2 km outside the union their text
    names" now reads the office's district too; new "typed-coordinate pins more than 2 km outside
    the upazila their text names".
  - Build of 10-11 Dec 2026: typed P1 rows 5,465 → 5,378 (5,094 records); `point_far_from_named_place`
    2,420 → 2,656 pin rows, `point_far_from_named_upazila` 4, `coarse_point` 869 → 847 (22 of them
    are now far from their named union, which is checked first). By work: works with a
    pin DeshMap read 2,403 → 2,358; works with any pin 31,281 → 31,168 (113 lost their pin, none
    gained). Of the 45 works that lost a typed pin, 24 are under way (1 of them before its planned
    completion, so "current" by the stricter count: 83 → 82), 18 finished, 3 planned. Records with a
    drawn typed pin that the warehouse refused (`gps_outside_named_place`): 1,656 → 1,575.
  - `coarse_point` compares values, so "90.5300" counts as two decimals: kept (the safe side), but
    the page no longer says the record "writes two decimal places only"; it says "at least one of
    them stops at the second decimal place (as 90.53 or 90.5300 do), which is good only to about 1
    km" (C-685812).
- `new` pairs enter the pins as rows of their own in the view `bld.wl` (the warehouse's
  `work_location` plus these, `place_seq` 100+, evidence `gps_text`, `origin` / `source = 'title_gps'`,
  confidence high when the pin's upazila is one the warehouse read, medium in a named or the office's
  district, else low), only while the gate is on. Every existing pin check then applies unchanged
  (`shared_point`, `point_on_place_centre`, `point_far_from_named_place`, `coarse_point`, pin union
  from text). Rows carry `method = 'typed_coords'`, `licence = 'public_record'`, `role = 'site'`,
  `how = {method, form, field, pair, pairs, not_drawn}`.
- **Measured** (build of 10 Dec 2026, all works): pairs read 71,528 - 56,219 already the
  warehouse's, 6,052 new and kept, 7,407 far from the named place, 1,381 outside every outline, 335
  outside Bangladesh, 134 swapped. In `record_place`: 5,571 P1 rows on 5,285 records (4,861
  `gps_text`, 710 `pin_union_from_text`) and 481 rows the pin checks turned into areas (353
  `point_far_from_named_place`, 70 `shared_point`, 53 `coarse_point`, 5 on a place centre). By work
  (a plan and its contract often carry the same title): **2,460 works have a pin DeshMap read (80
  current)**; 2,396 works got their first pin (53 current: tender open or closed, or under way, not
  overdue, before its planned completion); works with a pin went from 29,184 to 31,575. Four
  warehouse pins became areas because a new pair showed their coordinate is shared by works naming
  other unions (`shared_point`). The design expected ~150 current and ~6,500 all works: the pairs
  are there (6,052 kept), but they sit on fewer works than records, and most current works with
  coordinates already had the warehouse's pin.

## Method 1 — LGED road IDs cited in titles (`36_locate.sql`)

Status: **built · gate off** (`road_cited`): the hand reading failed (below), so it produces no
rows.

- `etl/places/build_road.sql` builds a line for **every** 9-digit code in `src.lged_road_segments`
  (70,377 roads, 69 s), not only the 25,627 codes the warehouse matched; `etl/places/check.sql`
  checks the count against the segments and that every matched code is built.
- `etl.road_ids(t) returns table (seq, road_code)` reads "Road ID", "Road Id No", "ID No", "ID",
  "IDs", "Road Code", "Rode Code", "Rod ID", "রোড আইডি" (with ":", "-", "#", ".", "=", a bracket or
  nothing between), lists after the label ("Road IDs: a, b & c"), Bangla digits, and a lone 9-digit
  number starting 1-6 in a road title that states a chainage (not a school code, EIIN, memo or phone).
  On `pub` it reads 284,621 citations in 255,031 records' titles.
- The prefix: `bld.road_prefix` gives each 5-digit prefix the upazilas its roads lie in (by the road
  map itself; a prefix's upazila holds 90% or more of its roads, else it spans several). A code is
  checked against the record's upazilas (P3/P4 rows), else its districts, else the office's
  district; it fails as `road_id_other_upazila`. Lines follow the rules lines already follow
  (`road_network`, scattered pieces only in the checked upazila, 2 km from the upazila and from a
  named union). `bld.road_cite_judged` keeps every citation and its status; rows go to
  `record_place` only while the gate is on (P2 `road_cited`, `licence = 'lged'`; P4
  `road_id_upazila` for a record no finer than its district whose code cannot be drawn).
- **Measured** (build of 10 Dec 2026): of 284,761 citations, 127,378 on records that already have a
  pin or line, 88,161 codes not in the map, 60,913 with a prefix the map does not know, 2,243
  `road_id_other_upazila`, 937 networks, 891 far, 34 far from the named union, 10 scattered, and
  **4,194 that would be drawn** (3,880 records, 1,161 roads). A prefix agrees with the upazila the
  record names on 93,793 of 96,013 citations (97.7%; the warehouse may have read some of those
  upazilas from the code itself). P4 from the prefix would place 204 records.
- **The gate failed.** Hand reading of the first 50 drawable citations (rank
  `md5('dm-r2-20261210:road_cited:' || record_id || road_code)`): only 16 roads have a name in the
  LGED map; 4 of them are the road the title names, 10 another road of the same upazila ("Sonarampur-
  Talshahar Bazar Road … Road ID 412982003" against the map's "Ashugonj R&H-Khariala Road"), 2
  unclear (`app.loc_gate_eval`, `hand_read_50_named`, 4/14). The code-to-line link of the warehouse's
  segment table is not reliable. **The same holds for the lines drawn today**: of 20 random warehouse
  P2 rows whose road has a name, only about 5 name the road the title names. That is a question for
  the warehouse programme and the owner (LGED's road inventory may have renumbered roads), not
  something DeshMap can fix by rules; until it is answered, method 1 stays off and methods 4-5
  (chainage on LGED lines) should be measured against it.
- **The lines drawn today now pass a name check** (independent check of L1, 10 Dec 2026; reproduced
  there: about three quarters of a random sample were another road of the same upazila, P-277703
  cites 359744048 and was drawn as 359745038). `etl.road_name_agrees(road_name, text)`
  (`00_rules.sql`, cases in `test_rules.sql`): LGED's name is split at its ends ("-", " to ",
  " via ", brackets), each end keeps its own words (road, GC, UP office, bazar, hat, R&H, khal,
  school … dropped), an end is in the record's text (title, Bangla title, description) when its words
  run together are in the text run together ("Ranir hat" = "Ranirhat") or each is a word of the
  text, one letter off from five letters; it agrees when two ends are found (the one end of a
  one-end name); null when the map's road has no name. `30_place.sql` (`bld.wl_road_name`) draws a
  warehouse line (P2 `road_code_mapped`) only when it agrees; otherwise the record stays at its
  upazila (P4, `road_code` kept): evidence **`road_name_differs`** or **`road_name_unchecked`**,
  and the work page says so ("The source links this work to LGED road X, but LGED's road map gives
  that number to a road with another name, so no line is drawn"; "source", not "record": about 0.4%
  of the warehouse's codes are not written in the record). **Measured**: on the `pub` before the fix,
  of 60,212 drawn road rows 9,373 agree (8,851 works), 31,112 name another road (29,332 works) and
  19,727 have no name in the map (18,318 works). Build of 10 Dec 2026 (all records' road rows in
  `work_location`): 19,117 agree, 62,507 differ, 39,475 unchecked; **works drawn as a line 55,562 →
  8,860 (current 2,975 → 476)**. Hand reading: the first 40 of the check's
  sample (rank `md5('fix-l1-road:' || record_id || road_code)`): 10 agree, all the road the title
  names (2 only from a later part of a multi-road title), and none of the 30 refused is the titled
  road; 40 agreeing rows (rank `md5('dm-r2-20261210:road-name-ok:' || record_id || road_code)`):
  39 the titled road, 1 not ("Baishari-Naikhongchari" against "Baishari Bazar GC - Eidgor GC Road
  (Naikongchari)": an end that is the upazila the title names counts; a known limit, kept as a
  case in `test_rules.sql`). Unnamed lines are not drawn because nothing shows their link is better
  than the named ones'. **This is reversible and an owner / warehouse question**: if the warehouse
  programme shows the code-to-line link is right for a class of roads, those lines can be drawn
  again; method 1 (`road_cited`), if its gate is ever opened, must pass the same name check.
- **Method 1 now passes that name check** (second independent check of L1, 10 Dec 2026: the doc
  said so, `36_locate.sql` did not). A citation whose line LGED's map names as another road is
  `road_name_differs`, one whose map road has no name `road_name_unchecked`; neither adds a row (not
  even the P4 from the prefix: the code itself may be the mistyped part). The same check counts
  `road_cited` lines in "road lines whose LGED name is not the road the record names". **The yield
  above (4,194) is stale**: the warehouse's lines are now mostly not drawn, so about 95,000 more
  records' citations became candidates, and of those only the ones LGED names alike remain. Build
  of 10-11 Dec 2026: 100,810 citations reached the name check; **290 citations on 285 records (77
  roads) would be drawn**, 60,107 name another road, 41,011 an unnamed one. 15 of the 290 read (rank
  `md5('dm-r2-chk2:' || record_id || road_code)`): 13 the titled road, 2 not ("Saltha GC to Bhawal
  UPHQ" against the map's "Bhawal Bazar (Kamdia)-Ballovdi UPHQ"). The gate stays closed.
- **The prefix test also reads the title** (second check: P-2875 says "Matlab Uttar Upazila", its
  prefix is Matlab Uttar, yet it was refused because the warehouse placed the record in Matlab
  Dakkhin): a prefix upazila the title names itself (an alias of 4+ letters as words, not a
  district's name, not a compass word), in a district the record is in, passes as `named_upazila`.
  `road_id_other_upazila` 2,574 → 1,212 citations; 25 of the recovered read: 22 titles visibly name the
  prefix's upazila ("[Matlab Uttar]", "Matlab North", "Dakshin Surma"), 3 are two-road titles whose
  second item was cut off in the listing (the match is there by construction). The first
  version also took "District: Pabna" as Pabna Sadar (Ishwardi roads): district names are excluded.

## Method 2 — purchases (`50_work.sql`, `60_firm_office.sql`)

Status: **built · gate on** (`purchase`, opened 10 Dec 2026 on 194 of 200 works read by hand before
any tuning on them; re-measured after the independent check on the 198 current e-GP works the final
rule was never tuned on: 193 right, 97.5%). Fixture: `etl/build/fixtures/purchase_labels.tsv` (470
rows: 400 current e-GP works and 70 local council and development-project works, seeded, labelled by
hand).

- `etl.is_purchase(nature, work_type, title)` (`00_rules.sql`): types vehicles_equipment,
  medical_supplies, it_office_supplies, food_relief, consultancy_services; goods or services typed
  other or electricity; services that are staff, guards, cleaning, hire, rental, insurance, audit or
  training whatever they are for; consumable goods (cleaners, tissue, soap); the repair of vehicles,
  vessels and machines (not of a building). Not a purchase: anything fitted into a named building
  (`etl.installed_at_site`: an install/fit verb, a fixture - lift, solar, CCTV, AC, pump, street
  lights … - and a building word), materials for named roads, works of every site type.
  `pub.work.site_kind` = `'purchase'` | `'site'` (null while the gate is off; the hourly update
  `tenders.sql` sets it for the works it adds, by the same rule, since the independent check).
- **Fixed after the independent check of L1 (10 Dec 2026).** The first rule trusted `work_type` and
  read only English words, so a misclassified type turned construction into "a purchase; it has no
  building site": a development project building a 48,000-tonne rice silo (G-db306671, typed
  food_relief), food-for-work schemes (কাবিখা), a road repair paid in rice, a boat pass over a khal
  ("boat" made it vehicles_equipment), an RCC box drain, a bus depot, a mosque's improvement typed
  as office supplies (P-595630, which also kept its pin), the repair of a multilevel car park
  ("car"). Now:
  - `etl.site_work_words(nature, title)`: a title that builds, repairs or wires a place is never a
    purchase. Bangla, any nature (matched anywhere): নির্মাণ/নির্মান, সংস্কার, মেরামত, কাবিখা,
    কাবিটা, কাজের বিনিময়, রাস্তা, সড়ক, ভরাট, পাকাকরণ, মেঝে, টাইলস, রং করা, স্থাপন, খনন, ড্রেন,
    কালভার্ট, ব্রিজ, সেতু, বাঁধ, প্যালাসাইটিং. English, any nature: "construction of / works",
    "constructing", "reconstruction". English, nature works only, unless the title is about
    vehicles, vessels, furniture, computers, staff or hire: construct-, improvement, renovation,
    rehabilitation, excavation (not excavator), earth work, landscape, parking, shade/shed,
    boundary, wall, drain, culvert, bridge, boat pass/landing, pillar, street light, wiring, road,
    embankment, canal, khal, pond, toilet, latrine, floor, roof, tube-well, water supply, pump house.
    The name of an institution alone is not one ("Supply of educational materials … to … School" is
    bought). Read without the project a title is bought under or for ("Purchase of Furniture Lot-1
    under Renovation … & Construction of Office Buildings … Project") and without office names
    ("Road Division", "Ferry Construction Division").
  - **No nature (development projects, G-):** a purchase only when the title says it buys (procure,
    supply, purchase, hire, spare parts, software; ক্রয়, সরবরাহ, সংগ্রহ). A programme is otherwise not
    said to have no site.
  - The repair rule no longer counts a car park as a vehicle (`parking`, `car park` excluded).
  - A work drawn as a pin or a line is a site whatever its type says (`50_work.sql`): its record gives
    the coordinates or names the road. Check `purchases drawn as a pin or line` = 0 (it replaced
    "office places drawn", which could never fail: no row has `role = 'office'`).
- Rule accuracy after the fix (`test_locate_fixtures.sh`, by group): rows 1-200 (tuned on) 199/199;
  rows 201-300 98/100 and rows 301-400 95/98 (current e-GP works never tuned on; 301-400 drawn after
  the check, md5('dm-r2-20261210:purchase-fix:' || id), labelled before the rule was run on them);
  local council works (L-, rows 401-440) 32/34; development projects (G-, rows 441-470) 18/18 (12
  unsure). The old rule scored the same 95/98 on rows 301-400 (the check's errors are rare among
  current e-GP works) and 31/34 on L-. Wrong now: trees felled in a named garden, a pump at a quarter,
  a queue system in a named building (called purchases); sanitation goods for the police, a ferry's
  engine overhauled "at … Ferry ghat", benches given to a madrasa, relief rice (called sites).
  **Measured** (build of 10 Dec 2026, swapped 22:07 Dhaka): purchases 310,542 → 300,407 works
  (current 25,977 → 25,651); local council works 1,119 → 907 (current 34 → 28); development projects
  55 → 2 (current 34 → 1); no work moved from site to purchase; no purchase is drawn. 50 of
  the moved e-GP and L- works read by hand (rank md5('fix-l1-pur4:' || id)): 2 were purchases
  (furniture bought under a construction project: fixed by reading the title without the project
  context, P-117618, C-308717), 3-4 debatable (surveys of a named embankment, a celebration's
  enclosures, irrigation equipment rehabilitated at an upazila), the rest sites. 40 L-/G- works the
  new rule still calls purchases (rank md5('dm-r2-20261210:purchase-fix-lp:' || id)): 37 purchases
  (furniture, computers, phones, training, relief rice), "কাজের বিনিময় খাদ্য" written without its case
  ending (fixed), 1 not a title.
- **Second independent check of L1 (10 Dec 2026)**: 100 random current works (seed
  `md5('chk2-pur:' || anchor_record_id)`): no false purchase; one clear false site, a ferry's hull
  repaired "at Dowarabazar Ferry ghat" (C-2710813; the same error as fixture row 346): "ghat" vetoed
  the vessel-repair rule. Fixed: a jetty or ghat no longer vetoes it when the title numbers the
  vessel ("ferry no UT-…", "vessel no", "launch no" …: the ghat is where it lies). A pontoon at a
  ghat stays a site: it is the ghat's landing stage (231 "pontoon no … at … ghat" works). Cases in
  `test_rules.sql`. 947 works move from site to purchase (RHD ferry divisions' engine, deck and hull
  repairs; 20 of 20 read were a ferry's). Fixture: 443/449 (row 346 now right; it was the only
  change). Gate re-measured without row 346, which the change was made on: rows 201-400, 193 of 197
  (98.0%; `app.loc_gate_eval` eval 6). Not changed: goods-only road materials sent to a road division's stack yard ("Supplying
  … Stone Chips … at Pabna RHD Stack Yard", T-1366283, T-1373613), typed `road` and so never a
  purchase; debatable (they are for named roads' maintenance), left for the owner.
- First rule's accuracy (10 Dec 2026, before the check): rows 101-200 read before they were tuned on,
  96/100 with the rule of that moment; rows 201-300 read after the last change, 98/100; the final rule
  on all 299 labelled, 297. The gate's 194/200 mixed those two rule versions.
- The office's place: `etl.read_place()` is the sharpening matcher moved out of `35_sharpen.sql`
  (rules 1-7 of its header) as a set function over a table of texts (`bld.rp_in` → `bld.rp_out`;
  **deviation**: not `read_place(text, district_id)` per text, because sharpening reads about a
  million texts). 35 uses it unchanged (checked: the same picks for every record still read);
  `60_firm_office.sql` reads each office's address, else its name, as an address (not skipped for
  naming an office, a street is not a road's name, the office's own name not taken out) inside the
  office's district and the districts named, and keeps the finest place or the upazila holding them
  all. `pub.office.place_id`, `place_precision`, `place_evidence` (`office_address_text`,
  `office_name_text`, else `office_district`, the printed district). Built 10 Dec 2026 over 15,403 offices: from the address 125 union / 2,765
  upazila or pourashava / 3,646 district, from the name 2,475 / 1,567 / 1,567, the printed district
  3,028, none 230. 40 read by hand (rank `md5('dm-r2-20261210:office:' || office_id)`): 40 right,
  several only to the district.
- Purchases keep their text places (feeds and statistics unchanged) and get no geometry; the work
  page says "This is a purchase; it has no building site. Bought by X, whose office is in Y."
  (`src/lib/loc/how.ts` `purchaseLines`, `src/components/work/HowWeKnow.tsx`). Whether office-only
  purchases are listed apart in place feeds is an **owner decision**.
- Goods for a named institution may later resolve with `role = 'delivery'` ("delivered to"), never
  drawn as a site on the big map (phase 8).

## Method 3 — named institution → gazetteer point (`36_locate.sql`)

Status: **planned · gate off** (`gazetteer_a`, `gazetteer_b`). Fixtures:
`site_phrase_labels.tsv` (tune on) and `site_phrase_holdout.tsv` (never tune on).

**a. Which works.** `work_type` in building_education, building_health, religious_community,
market_ghat, building_other, or a council or office building; not a purchase (method 2). Never a road,
bridge or drain whose title only names an institution: a name inside a road's name ("Karimpur School
road", "X Bazar to Y Mosque road") is a **road landmark** — used for road direction (method 4), never
as the site (the head-noun rule of `etl.work_type_en1`, `etl.strip_road_names`). Numbered lists are
split as `etl.work_type_en` does; a work is placed only if **every** institution it names resolves.

**b. Reading the phrase.** `etl.site_phrase(t) returns setof (inst_name, inst_type, core_norm,
village, union_name, ward)`: the type keyword (high school, govt primary school/GPS, dakhil/alim/fazil/
kamil madrasa, college, jame masjid/mosque, eidgah, mandir, bazar/hat, ghat, UHC, community clinic,
FWC, union parishad complex; বিদ্যালয়, মাদ্রাসা, মসজিদ, মন্দির, বাজার, হাট, ঘাট, কমিউনিটি ক্লিনিক with
`etl.bn_either`), 1-6 name words before it (stopping at a verb or a preposition: of, at, in, under,
construction, improvement …); the **core** is the name minus the type and generic words (govt, model,
pilot, girls/boys/balika/mohila, jame, high, adarsha, central/madda, paura, secondary, degree …).
Union, ward and village come from the `30_place.sql` reader (`bld.pin_hit` logic, moved into a
function). An empty core ("Bazar Jame Mosque", "Adarsha High School") means no match.

**c. Search area.** The record's finest place after step 35: a union outline + 2 km (the outline
noise band already used), else an upazila or pourashava + 1 km. A record placed only at district
level (P5) is never accepted automatically; it goes to the agent queue only if the text names a
village or union.

**d. Candidates.** `gz.feature` with `site_ok`, a kind compatible with `inst_type`, `pt` inside the
area, and a close name: trigram on `core_norm` ≥ 0.4 (GIN), or `core_skel` equal, or `core_bn_skel`
equal to `dm_skel` of a Latin core.

**e. Scores** (stored apart; acceptance is by tier rules, not one blended number):
- name `s_name`: 1.0 core tokens equal after `dm_norm`; 0.9 equal by `dm_skel`; 0.85 Bangla against
  Latin by skeleton; 0.8 one core contains the other and the extra tokens are the feature's village or
  a place name; else trigram similarity;
- type `t`: 1 exact; 0.8 compatible (school ↔ school_college); **0, rejected**: a high school against a
  primary school, a mosque against an eidgah, a UHC against a community clinic;
- admin `a`: 1 inside the named union; 0.9 within 2 km of it; 0.7 in the upazila when no union is
  named; rejected when the text names a union and the feature is over 2 km outside it (unless it lies
  in a namesake union, the round-4 rule);
- uniqueness `u`: candidate clusters in the **upazila** with compatible type and `s_name ≥ 0.6`, plus
  BANBEIS/DGHS rows there with `s_name ≥ 0.6` and no matching cluster;
- corroboration: a second independent source in the cluster, or the feature's village as a word in
  the text; `rank = s_name × t × a` only orders candidates for the agent.

## Tiers

Starting values; the back-test re-sets them and this table is updated with the measured figures.

| Tier | Rule | Result |
|---|---|---|
| A | `s_name ≥ 0.9`, type exact, inside the named union (or the upazila when that is the record's place), `u = 1`, no flags | P1, `site_gazetteer`, confidence high |
| B | `s_name ≥ 0.75`, type compatible, `u = 1`, and inside the named union **or** corroborated | P1, `site_gazetteer`, confidence medium |
| C | best `rank ≥ 0.5` but not unique, up to 2 km outside the named union, district-only, or type only compatible | `pub_next.loc_candidate` for the agent (current works only) |
| — | anything else | nothing; the record keeps what it has |

**After matching:** a typed P1 within 150 m wins and records `corroborated_by = feature_id`; more than
500 m apart, the typed row stays, the match is dropped and logged in `bld.loc_conflict`. A feature
matched by records whose cores differ or whose texts name different unions is dropped for all of them
(`shared_point` for features). A feature matched by more than 5 works of different years is listed
for a person to read.

## Method 4 — LGED chainage → a stretch of the road

Status: **planned · gate off** (`chainage_stretch`, `chainage_direction`). Fixture:
`chainage_labels.tsv`.

1. `etl.chainage_ranges(t) returns setof (from_m, to_m)` generalises `etl.stated_length_m`: several
   ranges, "Ch. 00-1000m", "6+320km-13+300km", "Km 5.100 to Km 5.400", "271th Km", Bangla চেইনেজ with
   Bangla digits. Railway "KM 170/8" notation gives nothing.
2. The line (`gz.road_line.line`) must be one LineString after merging; branched or broken lines are
   skipped and the whole road stays P2.
3. If `to_m > length × 1.15 + 100` the record and the map disagree: no cut (`chainage_beyond_line`).
4. A stretch covering ≥ 80% of the line keeps the whole line (direction does not matter).
5. **Direction** (`build_roads.sql`, first rule that applies): (a) **junction** — the name's first end
   is a road ("RHD", "R&H", "Pacca road", "Highway", "UZR", "… Rd") and exactly one end of the line
   touches (≤ 20 m) a higher-class road: that end is 0; (b) **named ends** — the road name split at
   `-` / `to` / `via` (`etl.road_end_names`); end A matches a gazetteer feature or union name within
   500 m (or 10% of the length) of one end and B does not match that end ("GC" = growth centre or
   market, "UP Office" = `up_office`, "UZ HQ" = `upazila_complex`); (c) otherwise `start_end = 0`: a
   current work goes to the agent's stretch task (method 7), else the whole road stays.
6. **Cut** with `ST_LineSubstring`, widened by `max(50 m, 5% of to_m)` at both ends (map lengths differ
   from measured chainage; the band is set by the test and stated in `how`): P2, `road_stretch`,
   `stretch_m` set. In `40_work_place.sql` the row key becomes `stretch:<code>:<from>-<to>` and the
   whole-road row of the same code is dropped beside a stretch.
7. Segment order and digitising direction cannot set chainage 0: of 974 neighbouring segment pairs,
   416 run forward, 323 backward, 46 are flipped.

## Method 5 — a bridge or culvert at a chainage

Status: **planned · gate off** (`bridge_on_map`). Never a point from chainage alone: a P2 window
`chainage ± band` (`road_point_window`). It becomes P1 only when exactly one OpenStreetMap bridge on
that road (or a road crossing the waterway the title names) lies in the window, the crossing is
`site_ok`, and the title says bridge or culvert (`bridge_on_map`, confidence medium). A computed
crossing with no mapped bridge stays a ±100 m window ("near where the road crosses X khal").

## Method 6 — RHD roads (N/R/Z) from OpenStreetMap `ref`

Status: **planned · gate off** (`rhd_stretch`). There is no RHD road geometry in the warehouse; the
LGED table has 8,769 National, 4,947 Regional and 18,979 Zila Highway segments without numbers.

1. `gz.road_ref`: OSM ways with `highway` trunk/primary/secondary/tertiary and a normalised `ref`
   (`N1`, `R140`, `Z1001`; `N1;N2` split). Oriented by the first place in the road's printed name
   (the round-8 road-ends parser, `project_title_road_ends`), which must lie at one end. Dual
   carriageways: two-way ways plus one-way ways running start to end, merged; gaps over 1 km and an
   order check that fails (later named places not passed in order) make the ref unusable.
2. Km chainage gives a sub-line with a band of `max(300 m, 1.5% of km)` (`road_stretch_rhd`); not drawn
   when the band makes it longer than 20 km.
3. The stretch must touch the district of the buying RHD road division or lie within 5 km of it, else
   dropped (`rhd_stretch_outside_division`).
4. Calibration: titles pairing a km with a landmark ("290th Km (Keranihat)") give the distance from the
   computed point to the matched landmark; that distribution sets the band. RHD works without chainage
   get no line.

## Method 7 — agent sessions for unclear cases

Status: **built · gate off** (`agent_site`, `agent_direction`; L4, 11 Dec 2026). Tooling, decision rule,
build step and tests are in place and were dry-run on 40 real items from `pub` with synthetic answers
(below). No real reader session has run: the candidates come from L2/L3, which are not merged yet, and
the gates stay closed until real readers are measured. Same shape as `docs/AI.md`. Fix round after the
independent check (11 Dec 2026, sheet `dm-loc-3`): an `unsure` audit verdict counts as not right, the
gate needs a back-test against typed pins, step 37 keeps to the record's own place and runs the
shared-point check, file names never collide, a reader's own import is quiet, and the validators,
the coordinate filter and the hash were tightened (details below and in `docs/handoff/40-locate-l4.md`).

```
36_locate.sql (L2, L3) ──► pub_next.loc_candidate (record_id, work_id, task, part, n_parts, priority, payload)
                         │  tier C sites, roads with start_end = 0; current works only (open tenders, then under way by value)
loc_agent_rules.sql ─────► etl.loc_hash_candidates(): input_hash on every row (run by 36 and again by 37)
pnpm loc:export ──► $DESHMAP_EXPORT_DIR/loc/queue/loc-queue-<site|multi|stretch>-YYYYMMDD-HHMM-NNN-a.jsonl and …-b.jsonl
                         │  every item twice; ids, candidate order and the order of a road's ends drawn per file
two sessions (A, B) ──► loc/answers/<same name>.jsonl
pnpm loc:import ──► validate ──► app.loc_answer ──► decide (two labels agree) ──► step 37 (sites), step 36 (directions)
                         └─► (whole-folder import) 5% (≥ 10) of accepted ──► loc/audit/loc-audit-<task>-….jsonl ──► third session ──► app.loc_audit
back-test table (works with a typed pin, asked as if unplaced; `truth` beside the payload) ──► the same export / readers / import
pnpm loc:gate --task site|stretch --backtest <table> [--record] ──► app.loc_gate_eval, gate opened or closed on it
```

- **Queue kinds.** `site`: a work naming one institution (task `site`, `part` 0). `multi`: a work naming
  several institutions, one item per institution (task `site`, `part` 1..`n_parts`; the sheet tells the
  reader to answer for that one institution, and `multi_site` is refused on a part); the work is placed
  only when every part is accepted, each on its own feature (`decideParts`, `etl.loc_site_placements`).
  `stretch`: which end of an LGED line is chainage 0 (task `stretch`).
- **`pub.loc_candidate`** (shape fixed in `37_loc_agent.sql`, created empty when step 36 did not make it,
  so `pub` always has it): `record_id`, `work_id` (the work's anchor record), `task`, `part`, `n_parts`,
  `priority` (lower first), `payload` jsonb = `src/lib/loc/item.ts` `PayloadSchema` (site: the work's
  texts, the phrase, `part`, the record's known places with their ancestors, the candidates with
  names, kind, source and year, village, ward, union, upazila, metres outside the named union, metres to
  each other candidate, other sources of the same place, flags, features of that kind in the union, and
  the hidden scores the checks use: `s_name`, `type_match`, `site_ok`, `inside_area`; stretch: texts,
  road code, name and length, the chainage as written, each end's road class met and whether it is
  higher, features within 500 m, union, and `first_end`, the names of the road name's first end),
  `input_hash`.
- **`input_hash`** = md5 of a text of strings only: the sheet's version, task, record, part,
  `gz_snapshot`, the work's texts (title, Bangla title, description, location words), the phrase and
  its kind, the record's places (sorted `place_id`s), and the candidates sorted by `feature_id` with
  their kind, village, ward, union, upazila and names (site) or road code, name, chainage and both
  ends' road class, union and features (stretch): every shown fact an answer could rest on. Distances,
  flags and the hidden scores are left out on purpose: an outline redrawn by a few metres is not a new
  question (step 37 re-checks flags and `site_ok` at every build); a new candidate, or a candidate
  whose kind, union or village changed, is. **`gz_snapshot` is the version of the candidate rules**
  (L2/L3's phrase reader, scores and filter, e.g. `gz-rules-1`), bumped by hand when they change;
  never a load date, so a gazetteer reload re-asks only the items whose shown facts changed (and
  `feature_id`s must stay stable across reloads for that). Written twice, as `hashBasis` (`item.ts`)
  and `etl.loc_hash_basis` (`etl/build/loc_agent_rules.sql`); the integration test and the pilot (40
  real items and 150 back-test items, all equal) keep them the same. `toRow` refuses a row whose
  stored hash differs from the TypeScript one.
- **What a reader sees** (`renderItem`): names, kinds, sources, distances in words ("about 350 m",
  "about 1.4 km outside", rounded), never a coordinate, a `feature_id` or a score; typed coordinates in
  the texts are masked ("[coordinate removed]", Bangla and full-width digits too) and a line that would
  still show one is not written. A coordinate is a number of 20-26 or 88-92 with four or more decimals,
  a latitude and a longitude with two or more decimals each within 30 characters of each other, or
  degrees with minutes; a lone number with two or three decimals ("Bridge 24.38 m", "Tk 25.50 lakh",
  "Ch. 22.500-24.000 km") is a fact the reader needs and stays (before the fix round these were masked
  and items holding them left out; a shared global regular expression also skipped masks after a
  match, so items were dropped at random). Candidate ids are `c` + the shortest unique prefix (3+ hex) of
  md5(file name, `feature_id`), so the -a and -b files have different ids and orders; the importer
  maps them back with the file's name. **Stored picks**: a candidate pick is stored as the file's id
  with its `feature_id` (decisions compare `feature_id`); a stretch pick is stored canonically, `end1`
  = the start of the line (`gz.road_line.line`), whatever that reader's file called it.
- **Session label** = the answer file's name (`loc-queue-site-20261211-1405-001-a`): the -a and -b halves
  are the two readers. The audit file's name is the auditor's label, and a verdict is refused unless its
  item was drawn into the audit file of that name. That the auditor is a third, fresh session is the
  orchestrator's to keep (the code cannot tell sessions apart beyond their files). File numbers are
  claimed exclusively (`claimFiles`): a second export or import in the same minute takes the next
  number and never overwrites a file.
- `pnpm loc:export --task site|multi|stretch --limit 200 --per-file 20` (`--limit` counts works; the
  parts of a work stay in one file pair; items with two labels on their current hash, and items
  waiting in a queue file younger than 7 days, are left out). `pnpm loc:import [--file …]` (answer and
  audit files; rejected lines with their reasons to `answers/<name>.rejected.jsonl`; exit 2 when any
  line is rejected). Only a whole-folder import (the orchestrator's) draws the audit and prints
  decision counts; `--file` (a reader's own import) prints only its own lines' loaded / rejected, so a
  reader never learns whether the other agreed (`--draw-audit` forces a draw; `--audit-at-least N`
  raises the floor of the draw, to reach the gate's 30-46 audits sooner). `pnpm loc:disagreements
  [--task] [--json]` (each reader's pick as names, reason and note, and the agreement per task). `pnpm
  loc:gate --task site|stretch --backtest <schema.table> [--record]`. Every one takes `--test-db
  --candidates <schema.table> --dir loc-<name>` for dry runs on `deshmap_test` (writes nothing to
  `deshmap`; the folder keeps dry-run files apart).
- **Decision rule** (`src/lib/loc/decide.ts` + test; the same rule in SQL, `etl.loc_decisions`, run on
  the same answers by `loc.int.test.ts`): on the current hash, two or more different session labels
  all giving the same feature or end → **accepted**; all the same word (`none`, `ambiguous`,
  `multi_site`, the same `coarser` place, `unknown`) → **agreed_no_site**, nothing placed; any
  difference → **disagree**, nothing placed, listed by `pnpm loc:disagreements`; one label → waiting.
  Result: P1 `site_agent`, confidence medium, method `agent_site`, `source = 'agent_session'`, the
  feature's licence, `how = {method: 'agent_site', task, part, parts, readers, prompt_version, feature:
  {id, name_en, name_bn, kind, source, source_title}}` (`37_loc_agent.sql`, only while `agent_site` is
  on, only for records with no pin or line, only for a feature still `site_ok` with a point and no
  flag lying inside the record's best place: for a union (P3) in it or within 2 km of its outline, for
  an upazila (P4) in it; never a feature agreed for records whose best places differ (the shared-point
  pin check, run here since step 36 never sees these rows); a multi-site work whole or not at all;
  tested on mock tables in a rolled-back transaction by `loc.int.test.ts`, which also showed the
  earlier guard placing a feature 5 km outside the named union); a direction is `etl.loc_agent_directions()`
  (`start_end` +1 / -1), which L3's stretch cut in step 36 reads while `agent_direction` is on.
- **Validators** (`src/lib/loc/validate.ts` + test): the hash is in the current candidates (else
  **stale**, nothing else checked; drop the line); the pick is one of *this file's* candidate ids or a
  word; the picked candidate's type is not ruled out, it is `site_ok`, inside the search area,
  unflagged, and has the institution's name (`s_name ≥ 0.5`, `PICK_NAME_FLOOR`) whatever reason is
  given (before the fix round `two_sources_agree` carried a candidate of another name); a refusal
  names the rule broken but not a hidden score; `coarser_place_id` is one of the record's places or their ancestors and only with
  `coarser`; the reason goes with the pick (sheet rule 6) and holds on the facts:
  `only_candidate_in_union` exactly one candidate inside the named union and it is the pick;
  `village_matches` the pick's village as whole words in the work's texts; `two_sources_agree` another
  source shows the pick; `name_and_type_match` `s_name ≥ 0.6` and kind exact; `type_mismatch` some
  candidate's kind is not exact; `road_landmark_not_site` the text names a road; `names_differ` no
  candidate of the exact kind with `s_name ≥ 0.95` inside the named place; `several_alike` two or more
  candidates of a possible kind; `several_sites` the work names two or more institutions;
  `meets_higher_class_road` that end, and only that end, meets a higher class; `end_name_matches` the
  road's first-end name is at that end and not at the other (a feature whose name holds the whole
  first-end name, never a bare "Bazar"; or the end's union whose name is a word of it); `ends_unclear`
  only with `unknown`. The note (readers' and auditors' alike): at most 200 characters, no position of
  any kind (coordinates, degrees-minutes-seconds without symbols, full-width digits, plus codes), no
  link (a scheme, `www.`, a host with a path, a host on a common top-level domain). The model id:
  letters, digits and `. _ : @ -` only, at most 80. A line without a model (or `--model`) is refused;
  a `synthetic…` model is refused outside `--test-db`. One answer per
  (record, hash, task, label): the table's unique key; a repeat is "already there".
- **Tables** (migration 300, applied 10 Dec 2026): `app.loc_answer` and `app.loc_audit` as there.
  **Migration 349** (L4, the top of 300-349; not yet applied to `deshmap`) adds the reason
  `several_sites` to `loc_answer_reason_check`.
- **Audit:** a whole-folder import tops the audit up to `max(10, 5%)` of *all* accepted decisions on
  current hashes (all when fewer; less those audited or waiting in an audit file, so a decision
  accepted during a reader's own import is still counted), ranked by md5('dm-loc-audit:' || item): `loc/audit/loc-audit-<task>-….jsonl`, each line the item as a reader sees it
  (with that file's ids) plus `decision: {pick}`. The third session writes `answers/<same name>.jsonl`
  with `verdict` right | wrong | unsure (sheet below); `pnpm loc:import --file loc-audit-….jsonl`
  stores it in `app.loc_audit` (method `agent_site` or `agent_direction`) only while the decision is
  still accepted on that hash.
- **Gates** (`pnpm loc:gate`, `judgeAgentGate` + test): agreement = items whose readers agree (accepted
  or agreed_no_site) / items with two readers, bar `reader_disagreement_max` 0.15 (agreement ≥ 85%);
  audit precision = right / (right + wrong + **unsure**), bar 0.95, and for sites a Wilson lower bound
  ≥ 0.92: an `unsure` verdict is not a right one (before the fix round it was left out, so 30 right
  and 500 unsure passed and every unconfirmed decision would have been drawn). **Back-test**
  (`--backtest <table>`; the round-2 plan's "agent picks: at least 95%"): a back-test table has the
  candidates table's shape plus `truth` jsonb, `{m: {feature_id: metres from the typed pin}}` for a
  site (distances computed in the database; no coordinate leaves it) or `{zero_end: end1|end2}` for a
  stretch; its items are works whose answer is known, asked through the same export, readers and
  import as any other (nothing in a queue line says it is a test, beyond masked coordinates in the
  text); the gate scores accepted decisions on them (`scoreBacktest`: a site within `backtest_m` 150 m
  of the typed pin; the known end) against `backtest_precision` (default: the audit's bar) and
  `backtest_wilson_lo` (default: the audit's), at least `n_min_backtest` 50 accepted. Without a
  back-test the gate fails, unless the owner rules `"backtest": false` into the threshold. Floors not
  in migration 300's thresholds (code defaults, a threshold key overrides them): at least **50
  items** with two readers (`n_min_items`) and **30 audited** decisions (`n_min_audit`); 30 of 30
  right has a lower bound of 88.6%, so a site gate needs about 46 audits without a miss. `--record`
  writes `app.loc_gate_eval` (test set `agent_audit_agreement_backtest`, the audit in `n_eval` /
  `n_hit` / `precision` / `wilson_lo`, `disagreement`, the counts and the back-test in `detail`) and
  sets the gate to the result. The back-test set for real use is L2's (gazetteer candidates for typed
  P1 works, the plan's back-test material) and L3's (roads whose zero end a typed pin and a chainage
  show); `pnpm loc:pilot --backtest N` builds a stand-in from `deshmap_pin` candidates in
  `deshmap_test` (`loc_pilot.loc_backtest`; the union counts as named only when its name is a word of
  the title, so "inside" never comes from the pin itself).
- **Measured (dry run, 11 Dec 2026, `deshmap_test`).** `pnpm loc:pilot` built 40 real unclear items from
  the live `pub` (read-only connection) into `loc_pilot.loc_candidate`: 21 single-institution sites
  (works placed at a union whose title names one institution; candidates are other works' typed pins,
  the design's `deshmap_pin` source, with a crude phrase reader; works whose own typed pin was refused
  as outside the named union first), 9 parts of 4 multi-site works, 10 stretches of current works on
  one-piece LGED lines with a stated chainage range. The SQL and TypeScript hashes agreed on all 40.
  Export → synthetic answers (`pnpm loc:synthetic`, rule-made, model `synthetic-dry-run`, 12% of the b
  half altered) → import 80 lines, 0 rejected → decisions (TypeScript and SQL the same: sites 10
  accepted, 19 agreed no site, 1 disagree; stretches 5 / 3 / 2) → 9 placements (one accepted part of a
  multi-site work waits for its other part) → audit drawn (10 site, 5 stretch) and imported → gate
  measured and recorded as failing (too few items and audits). Step 37 on mock `pub_next`/`bld`/`gz`
  tables in `deshmap_test`: no row with the gate closed, 9 P1 `site_agent` rows with it open. A bad
  answer file was refused line by line (stale hash, an id from another file, a coordinate in the note,
  `several_sites` on a one-institution work, no model, not JSON). These numbers test the plumbing,
  not readers: synthetic answers measure nothing about agents.
  **Fix round (11 Dec 2026, `dm-loc-3`, `deshmap_test`):** the pilot rebuilt (40 items; hashes equal in
  SQL and TypeScript) plus `--backtest 150`: 150 works with a typed pin, 26 of which have a candidate
  within 150 m of their own pin. Synthetic rule answers (which pick the one candidate of close name and
  exact kind) were accepted on 78 back-test items, of which **16 were within 150 m (20.5%)**; 23 were
  more than 5 km away (namesake mosques elsewhere in the upazila), while the synthetic audit of the
  same kind of decisions said 8 of 8 right. That is the rule, not a reader, but it shows what the
  audit alone cannot: same name, same kind, same upazila is not the same place, and the back-test is
  what catches it. Two exports in one minute wrote -001, -002, -003 and left -001 unchanged (md5
  checked); a reader's `--file` import printed no decision count and drew no audit; a whole-folder
  import topped the site audit up from 5 to 10 of 11 accepted; an audit line naming an item of
  another audit file and one with "23.81, 90.41" in its note were refused.

### Files of the session path

`$DESHMAP_EXPORT_DIR/loc/queue/loc-queue-<task>-YYYYMMDD-HHMM-NNN-{a,b}.jsonl` (written by
`pnpm loc:export`), `loc/answers/<same name>.jsonl` (written by the session),
`loc/answers/<name>.rejected.jsonl` (written by `pnpm loc:import`), `loc/audit/…` (the audit files).
They stay outside the repository.

### Instruction sheet for an agent session (prompt version `dm-loc-3`)

This section is the sheet a session follows. `src/lib/loc/prompt.ts` (`LOC_PROMPT`) holds the same text between the markers, kept identical by `src/lib/loc/prompt.test.ts`, as
`docs/AI.md` is with `src/lib/ai/prompt.ts`. Change both together and bump the version.

<!-- LOC PROMPT START -->
You decide where one government work is, from the facts in front of you only. You are one of two
readers; another session answers the same item without seeing your answer. A wrong site is worse than
no site: it would put a pin where the work is not, on a public map.

You get one queue line per item. A `site` item has the work's text (title in English and Bangla, the
description, the award page's and the lot's location words, the phrase the rules read, the buying
office and its address), the places DeshMap already knows for it with their precision, and a list of
candidate sites. Each candidate has a short id, a kind, all its names, the source it comes from and
that source's year, its village and ward when the source gives them, the union and upazila it lies in,
how far it is from the outline of the union the text names ("inside" when it is in it), its distance
to the other candidates, the other sources that show the same place, its flags, how many features of
that kind are in the union, and the look-alike names in the BANBEIS or DGHS lists that have no
position. When a work names several institutions, each one is an item of its own with a `part` ("2 of
3") and the phrase for that institution: answer for that one institution only; the work gets sites
only when every part is decided. A `stretch` item has a road's name and code, its length, the stated
chainage, and for each end: the class of road it joins, the features within 500 m (name, kind,
distance) and the union it lies in. Ids and the order of candidates and ends differ between the two
readers' files; copy them from your own file.

You never see coordinates, a map or the internet, and you must not look anything up. Judge only from
what the line shows.

Answer a `site` item with exactly one of:
- a candidate id, when that candidate is the institution the work is done at: same name (allowing
  spelling and Bangla/English differences), same kind, in the place the text names;
- `none`, when no candidate is that institution;
- `ambiguous`, when two or more candidates could be it and the facts do not tell them apart;
- `multi_site`, when the work is at several institutions (never on an item with a `part`);
- `coarser`, with `coarser_place_id`, when the facts show only a larger place (one of the places
  listed for the record or their parents) and no candidate.

Answer a `stretch` item with `end1` or `end2` (the end where chainage 0 is) or `unknown`.

Rules:
1. Prefer `ambiguous` or `none` to a guess. Two schools of one name in an upazila are ambiguous unless
   the village, the union or the kind tells them apart.
2. The kind must match. A high school is not a primary school, a mosque is not an eidgah, an upazila
   health complex is not a community clinic, a college is not a school (a "school and college" may be
   either).
3. A name inside a road's name is a landmark, never the site: "Karimpur School road" is a road, and the
   school is not where the work is.
4. The union the text names matters. A candidate more than 2 km outside it is not the site unless a
   namesake union explains it.
5. A village or settlement is never a site.
6. Give one reason from this list. For a candidate: `name_and_type_match`, `only_candidate_in_union`,
   `village_matches`, `two_sources_agree`. For `none` or `coarser`: `type_mismatch`,
   `road_landmark_not_site`, `names_differ`. For `ambiguous`: `several_alike`. For `multi_site`:
   `several_sites`. For `end1` or `end2`: `meets_higher_class_road`, `end_name_matches`. For
   `unknown`: `ends_unclear`. The reason is checked against the facts: claim only what the line shows.
   Whatever the reason, a candidate you pick must have the institution's name. `end_name_matches`
   holds only when the name of the road's first end is at that end and not at the other.
7. A note is optional, at most 200 characters, in English, with no numbers that look like coordinates,
   no position of any kind and no links. "model" is your model id only.

Write one JSON object per line, in the order of the queue file:
{"record_id":"<copied>","input_hash":"<copied>","task":"site","pick":"c3f","reason":"name_and_type_match","note":"","model":"<your model id>"}
A `coarser` answer adds "coarser_place_id":"<a place_id from the line>" after "pick".
<!-- LOC PROMPT END -->

How to work a queue file (outside the sheet): `set -a; . ~/services/deshmap/deshmap.env; set +a`;
take a `-a` or a `-b` file that has no answer file (never both halves of one name in one session, and
never open the other half's queue or answer file); write `loc/answers/<same name>.jsonl`; run
`pnpm loc:import --file <name>.jsonl`; fix rejected lines (a **stale** line cannot be fixed: drop it);
report counts and the reasons of rejects you could not fix. The queue and answer files are deleted by
the orchestrator once both halves and the audit are loaded.

### Audit sheet (the third session)

`LOC_AUDIT_PROMPT` in `src/lib/loc/prompt.ts`, kept identical by `prompt.test.ts`.

<!-- LOC AUDIT START -->
You check one decision about where a government work is, from the facts in front of you only. Two
other sessions chose the same answer for this item, each without seeing the other's; you took no part
in it. A wrong site is worse than no site: it would put a pin where the work is not, on a public map.

Each line is an item in the form a reader sees (a `site` item with its candidates, or a `stretch` item
with its two ends; the reader's sheet, prompt version dm-loc-3, says what every field means), plus
`decision`: the candidate id or the end the two readers chose, in this file's ids. You never see
coordinates, a map or the internet, and you must not look anything up.

Give each line one verdict:
- `right`, when the facts show the decision is right: the candidate is the institution the work is done
  at (same name, allowing spelling and Bangla/English differences; same kind; in the place the text
  names), or chainage 0 is at that end;
- `wrong`, when the facts show it is not: another name or kind, a place more than 2 km outside the union
  the text names, a road landmark taken for the site, one of several alike that the facts do not tell
  apart, the other end;
- `unsure`, when the facts do not settle it.
Judge the decision, not whether you would have answered the same way. A note is optional, at most 200
characters, in English, with no numbers that look like coordinates and no links.

Write one JSON object per line, in the order of the file:
{"record_id":"<copied>","input_hash":"<copied>","task":"site","verdict":"right","note":"","model":"<your model id>"}
<!-- LOC AUDIT END -->

### Running real reader sessions (the orchestrator)

Readers must be separate: a fresh session per file, the -a and -b halves of one export always in two
different sessions, no session sees the other half's files or any answer in `app.loc_answer`, and the
auditor is a third fresh session. Two sessions of one model are separate readings, not independent
judges (they share blind spots); the audit and the agreement measure exactly that, and a second model
for the -b half (`--model` is recorded per line) is a cheap way to make the readings more independent.
Batch, from the main checkout with the settings loaded:

```
BT=pub.loc_backtest                 # L2's back-test table: its name is set at the integration
for k in site multi stretch; do pnpm loc:export --task "$k" --limit 200 --per-file 20; done
pnpm loc:export --task site --per-file 20 --candidates "$BT" --dir loc-bt   # the back-test items, read like any other
for f in "$DESHMAP_EXPORT_DIR"/{loc,loc-bt}/queue/loc-queue-*-[ab].jsonl; do   # never a dry-run folder
  echo "start a new session with the reader prompt below, FILE=$(basename "$f")"   # never both halves in one session
done
pnpm loc:import && pnpm loc:import --candidates "$BT" --dir loc-bt --no-audit   # whole folders; tops up loc/audit/
# one new session per audit file (loc/audit/loc-audit-*.jsonl), audit prompt below; then:
for f in "$DESHMAP_EXPORT_DIR"/loc/answers/loc-audit-*.jsonl; do pnpm loc:import --file "$(basename "$f")"; done
pnpm loc:disagreements              # read by a person; a pattern means the candidates need tightening
pnpm loc:gate --task site --backtest "$BT"   # add --record once ≥ 50 items, ≥ 30 audits, ≥ 50 accepted back-test items
```

Reader session prompt (FILE filled in):

```
You are one reader for DeshMap's location engine. Work in /home/deshloop/work/deshmap.
Load the settings: set -a; . ~/services/deshmap/deshmap.env; set +a (never print them).
Read the instruction sheet in docs/LOCATE.md between "<!-- LOC PROMPT START -->" and
"<!-- LOC PROMPT END -->" and follow it exactly. Then read $DESHMAP_EXPORT_DIR/loc/queue/FILE and
write $DESHMAP_EXPORT_DIR/loc/answers/FILE: one JSON line per queue line, in order, "model" set to
your model id. Judge only from each line. Do not open any other queue, answer or audit file, the
database, the code, or the internet. Run: pnpm loc:import --file FILE (it reports only your own lines). If lines are rejected, read
answers/FILE with .rejected.jsonl instead of .jsonl, fix those lines in your answer file (drop a
stale line; change a pick or reason only when the rejection shows your answer broke a rule, never to
make a line pass), and import again. Report: lines written, loaded, rejected and why.
```

Audit session prompt (FILE filled in): the same, with the audit sheet ("<!-- LOC AUDIT START -->" …
"<!-- LOC AUDIT END -->") and the reader's sheet for the meaning of the fields, reading
`loc/audit/FILE` and writing `loc/answers/FILE` with one verdict per line.

## Method 8 — citizen confirmation

Status: **planned · gate off** (`citizen_confirm`). Built by the capture session (X4).

- New contribution kind `confirm` (`db/migrations/142_site_confirm.sql`, contributions range):
  `record_id`, `place_key` (`feature_id`, or `stretch:<code>:<from>-<to>`, or `typed:<record_id>:<seq>`
  for a typed pin), the build's `input_hash`, and `answer` (`yes` | `no` | `not_sure`).
- Asked as "Is this the site?" in `ContributeForms`, the photo flow (`PhotoPicker`) and the camera
  view's shutter. **The position stays on the phone:** the phone may compute its distance to the pin to
  decide whether to *offer* the question; only the answer is sent. "Pin it here" (attaching the
  position deliberately) is a normal pin contribution.
- Moderated like all user content (a one-tap queue in `/admin`).
- **Outcome:** two approved `yes` from different accounts and no approved `no` → `site_confirmed`,
  confidence high; one approved `no` → the row goes to review; two approved `no` → the pin is hidden
  (`site_disputed`) and the work falls back to its area. An approved photo whose EXIF position lies
  within 300 m of a matched pin counts as one `yes` (the server already reads the EXIF position of a
  photo the person chose to send into `app.media`, shown to moderators only; docs/ARCHITECTURE.md
  "Contributions").
- Read in `getWork` (as citizen pins are) and by step 36 (read-only) to raise or lower confidence.

## Gates

`app.loc_gate` (one row per gate key above, seeded **closed** by migration 300) and
`app.loc_gate_eval` (every measurement: test set, `n_eval`, `n_hit`, precision, Wilson lower bound,
median error, disagreement share, `passed`, the build measured). A gate row can be `enabled` only
when its `last_eval_id` is a **passing measurement of that same method** — a trigger
(`app.loc_gate_guard`) refuses anything else. Step 36 produces rows for a method only while its gate
is on. Why in `app`: see the gazetteer section; `pub` and `gz` are rebuilt and swapped.

**Measurement** (`LOC_EVAL=1 etl/build/build.sh --only 36`, `scripts/loc-eval.ts`):
- **Back-test on typed pins**: typed P1 works that pass every pin check and parse to an institution
  phrase (about 26k religious, ~600 education, markets), with the coordinates removed from the text
  first and `deshmap_pin` features of the same work and of identical titles left out. Output
  `bld.loc_eval`, per method × tier × kind × source: share resolved, precision within 150 m (main) and
  500 m, median error, Wilson 95% lower bound. 50 misses over 1 km are read by hand ("resolver wrong"
  or "typed GPS wrong": 5.6% of typed pins are already refused).
- **Schools** (the back-test is mostly mosques): LGED-2005 against independent OSM points of the same
  cluster; 200 random accepted school and college matches audited by an independent session; citizen
  confirmations over time.

| Gate | Bar (starting values, in `app.loc_gate.threshold`) |
|---|---|
| `typed_coords` | parser precision ≥ 99% on `typed_gps_labels.tsv`; then the existing pin checks |
| `road_cited` | 100 read by hand ≥ 97%; prefix is the named upazila (failed 10 Dec 2026: 4 of 14) |
| `purchase` | 200 read by hand ≥ 97% |
| `gazetteer_a` | within 150 m ≥ 97%, Wilson lower bound ≥ 95%, ≥ 300 test matches (the bar sharpening met, 97.0%) |
| `gazetteer_b` | ≥ 95%, lower bound ≥ 92%; audit of 200 ≥ 95% |
| `chainage_stretch` | on stretch works that also have a typed pin, the pin within the stretch + 100 m in ≥ 95% |
| `chainage_direction` | on roads whose direction a typed pin + chainage shows, ≥ 95% right |
| `bridge_on_map` | audit of 200 ≥ 95% |
| `rhd_stretch` | landmark calibration median < 1 km; audit of 200 ≥ 95% |
| `agent_site`, `agent_direction` | back-test on works whose answer is known (typed pin within 150 m; known zero end) ≥ 95%, lower bound ≥ 92%, ≥ 50 accepted; audit ≥ 95% with `unsure` counted as not right (lower bound ≥ 92% for sites), ≥ 30 audited; the two readers disagree on ≤ 15% of ≥ 50 items |
| `citizen_confirm` | moderated; two approved yes, no approved no |

**Disagreement checks** (a gate fails above 5%): typed pin and gazetteer match of one work more than
500 m apart (`bld.loc_conflict`); one institution core in two works resolving to different features;
the two agent readers apart on more than 15% of items (the queue is too hard: tighten candidates).

**Build checks** (`etl/check/reconcile.ts`, each regular expression with `String.raw` and a self-test):
every `site_*` / `road_*` / `gps_text` row has `method`, `licence`, `how`, and a `feature_id` where
relevant; its gate is on; no P1 from a feature with `site_ok = false`; the existing pin checks hold for
new pins; no feature shared by works with different cores or named unions; every stretch lies on its
road line (1 m), is no longer than the stated length × 1.2 + two bands, has a direction, and is not on
a `road_network` or `scattered` road; every agent row has two agreeing answers on the current hash; no
purchase is drawn as P1/P2 from its office; no ODbL geometry in the OCDS bulk file while
`geometry_publishable = false`; placement against the warehouse only becomes finer.

## What is stored and shown

**`pub`:** `work_place` and `record_place` gain `method`, `feature_id`, `licence`, `role` (`site` |
`delivery` | `office`), `stretch_m int4range`, `how jsonb`, `corroborated_by`; `office` gains
`place_id`, `place_precision`, `place_evidence`; `work` gains `site_kind` (`site` | `purchase`);
`pub.loc_candidate` is new. **`how`** holds names, kinds, source titles, years and distances — never
coordinates beyond the row's own geometry — so the page needs no join to `gz`:

```json
{"method":"gazetteer","tier":"A","phrase":"Kharkhari High School",
 "feature":{"id":"lged_edu:9f…","name_en":"Kharkhari High School","name_bn":"খড়খড়ী উচ্চ বিদ্যালয়","kind":"school_secondary",
            "source":"lged_edu","source_title":"LGED education facilities","survey_year":2005},
 "area":{"place_id":"…","tier":"union"},"n_alike_in_upazila":1,"second_source":{"id":"osm:w…","distance_m":40},"s_name":1.0}
```

**Evidence codes** (`work_place.evidence`; kept rows):

| Code | Method | P | Meaning |
|---|---|---|---|
| `gps_text` | 0 | 1 | coordinates typed in the record's text, read by DeshMap |
| `road_cited` | 1 | 2 | the LGED road whose ID the title cites |
| `road_id_upazila` | 1 | 4 | the upazila the cited ID's first five digits name (road not in the map) |
| `office_address_text` | 2 | — | a purchase's office place, read from its address (on `pub.office`) |
| `site_gazetteer` | 3 | 1 | the named institution, matched in an open dataset (tier A high, B medium) |
| `road_stretch` | 4 | 2 | the stated chainage of an LGED road line |
| `road_point_window` | 5 | 2 | a window of road around one stated chainage |
| `bridge_on_map` | 5 | 1 | the one mapped bridge in that window |
| `road_stretch_rhd` | 6 | 2 | the stated km chainage of an RHD road from OpenStreetMap |
| `site_agent` | 7 | 1 | a candidate two separate machine readings chose |
| `site_confirmed` | 8 | 1 | a site two visitors confirmed (moderated) |
| `site_disputed` | 8 | — | a pin two visitors said is wrong: hidden, the work falls back to its area |

**Reasons a row is dropped** (recorded in the build, not drawn): `road_id_other_upazila`,
`chainage_beyond_line`, `rhd_stretch_outside_division`, the gazetteer conflict (`bld.loc_conflict`),
and the existing pin checks (`shared_point`, `point_on_place_centre`, `point_far_from_named_place`,
`coarse_point`).

**Badges and words** (P-levels and how they are drawn unchanged; a second line says how DeshMap
knows). In `src/lib/i18n/messages/{bn,en}/work.ts` and the glossary; `src/lib/loc/how.ts` renders
`how` in both languages (with tests) for `src/components/work/HowWeKnow.tsx` under the mini-map:

| Basis | Bangla | English |
|---|---|---|
| typed | সঠিক স্থান — রেকর্ডে দেওয়া স্থানাঙ্ক | Exact place — coordinates in the record |
| matched | প্রতিষ্ঠানের জায়গা — খোলা মানচিত্রে মেলানো | At the named institution — matched on an open map |
| agent | … — যন্ত্রে দুবার পড়ে বাছাই করা | … — chosen by two separate machine readings |
| confirmed | … · ২ জন নিশ্চিত করেছেন | … · confirmed by 2 visitors |
| stretch | এই রাস্তার এই অংশে | On this stretch of road |

Examples of "how we know": "শিরোনামে খড়খড়ী হাই স্কুলের নাম আছে; এলজিইডির ২০০৫ সালের স্কুল জরিপে পবা
উপজেলায় এই নামে একটিই স্কুল আছে। পিন সেখানে।" · "The title says chainage 1,100–2,100 m of road
152334057. The road starts where it meets the highway. Map distances can differ from measured
chainage, so the stretch is widened by 55 m each way." · "This is a purchase; it has no building site."

**Built by L1 (10 Dec 2026):** the columns above on `work_place` / `record_place` (steps 30, 36, 40,
50), `work.site_kind` (50), the office's place (60); `licence` codes so far `public_record`
(coordinates typed in the record) and `lged` (an LGED road line). `src/lib/loc/how.ts` (with
`how.test.ts`): `parseHow`, `parseStretch`, `basisOf`, `BASIS_SQL`, `howLine` / `howLines` (typed
pins - DeshMap's and the warehouse's -, a pin check that kept typed coordinates off the map, a cited
road and its prefix, a cited road shown by its upazila, a road the record names, a citizen's pin) and
`purchaseLines`; words in the `loc` namespace (`basis.*`, `how.*`, `purchase.*`). `getWork` reads the
new columns through `to_jsonb`, so a `pub` built before them still reads (`WorkPlace.method`,
`featureId`, `licence`, `role`, `stretch`, `how`, `corroboratedBy`, `basis`; `WorkFull.siteKind`;
`office.place`, `office.placeEvidence`). `HowWeKnow.tsx` sits under the mini-map on `/w/…`. The tiles'
works layers carry **`bs`** (`WORK_PROPS.basis`). A purchase's mini-map (prop `purchase`, second
check of L1) says "No building site / A purchase is not drawn on the map" when it has no area, and
"This purchase is listed under X" over an area, never "Place not known" or "the exact site is not
published" above the purchase sentence. Not built yet: the dotted ring (`style.ts`), captions by
method, `facts.ts`, `release.ts`.

**Map:** `src/lib/map/server/tiles.ts` adds `basis` (typed | matched | agent | citizen | confirmed) to
P1 and P2 features; `src/lib/map/style.ts` gives a matched pin a dotted ring (docs/DESIGN.md "Live
map"); stretches use the P2 dashed line. `WorkPlace` (`src/lib/data/works.ts`) gains `method`, `how`,
`role`, `stretch`, `featureName`; `MiniMap.tsx` captions branch on `method`; `src/lib/ai/facts.ts`
passes the matched institution's name into "where" (bump `FACT_SHEET_VERSION` on purpose);
`src/lib/ocds/release.ts` adds `deliveryLocation.description` with the method and leaves out
non-publishable geometry.

## Licences

- **OpenStreetMap** data is ODbL. Coordinates taken from an OSM match make a derived database. Default
  (**owner may change**): shown on the site with attribution, left out of the CC BY bulk/OCDS file and
  the API (`gz.source.geometry_publishable = false`). Options: (a) that default; (b) publish those rows
  as a separate ODbL layer; (c) relicense.
- **HDX layers** (LGED education, settlements, rivers) are listed as "Other" (legacy HR.info terms);
  each layer's licence is read and recorded in `gz.source` **before** loading. Redistribution rights
  are to be confirmed with LGED (the owner's permission letters).
- **Overture places**: CDLA-Permissive-2.0 (other Overture themes are ODbL). **Google Open Buildings**:
  CC BY 4.0. **Microsoft building footprints**: ODbL.
- **ADB contract data** is non-commercial by ADB's terms and stays out until the owner rules.
- Attribution for OSM, LGED/HDX and Overture goes into `MapAttribution.tsx` and the data/about page.
- A source without a recorded licence fails `gz` `check.sql`.

## Fixtures (`etl/build/fixtures/`, built 10 Dec 2026)

Ground truth for the parsers, drawn by seeded random sampling from `pub.work` and labelled by hand.
Each file's header says how it was drawn (seed `dm-r2-20261210`: rank = md5 of
`'dm-r2-20261210:<set>:' || anchor_record_id` inside a stratum) and what every column means. They hold
only public titles. `etl/build/fixtures/location-fixtures.test.ts` checks their shape (counts,
columns, vocabularies, the hold-out disjoint from the labels).

| File | Rows | Drawn from | Labels |
|---|---|---|---|
| `site_phrase_labels.tsv` | 300 | current works whose title has an institution word; strata work type × source, square-root allocation | `site` 186 · `road_landmark` 63 · `list` 26 · `none` 25; `inst_name`, `inst_type`, `core`, village/union/ward |
| `site_phrase_holdout.tsv` | 100 | the next ranks of the same strata | `site` 60 · `road_landmark` 21 · `none` 10 · `list` 9. **Never tune on it.** |
| `chainage_labels.tsv` | 150 | current works stating chainage with a range; strata work type × source | every stated chainage in metres, in order ("from-to" or a point), the form |
| `typed_gps_labels.tsv` | 100 | all works with coordinate-like text; fixed quotas per written form | pairs (lat/lon as typed, DMS converted), `in_bd`, the form |

Labelling notes: a purchase delivered to a named institution is labelled `site` (the method decides
whether to use it; method 2 keeps purchases off the map); "Upazila Health Complex, Dhunat" has the
core "Dhunat"; a name made only of generic words ("Adarsha High School") has an empty core. No title in
`pub` writes coordinates in Bangla digits or as "N 24.6 E 91.5", and only two of the sample are true
DMS: `etl/build/test_rules.sql` cases cover those forms. Two typed pairs lie outside Bangladesh as typed
(`in_bd = no`) and must not become pins.

## Files

**Add:** `etl/gz/` (`run.sh`, `fetch.sh`, `osm_extract.sh`, `shp.py`, `bijoy.py`, `bijoy_test.py`,
`load.sql`, `build_feature.sql`, `build_roads.sql`, `check.sql`, `swap.sql`) · `etl/build/36_locate.sql`
· `etl/export/` and `etl/load/` for `banbeis_institution` and the DGHS lists · `src/lib/loc/` (`files.ts`,
`prompt.ts`, `validate.ts`, `decide.ts`, `how.ts`, `store.ts`, each with a test) · `scripts/loc-export.ts`,
`loc-import.ts`, `loc-eval.ts`, `loc-disagreements.ts` · `src/components/work/HowWeKnow.tsx`,
`src/components/contrib/SiteConfirm.tsx` · `db/migrations/142_site_confirm.sql`.
**Built in stage 0:** this file · `db/migrations/300_location_gates.sql` · the four fixtures and their
test. **Built by L1:** `etl/build/36_locate.sql` (method 1) · `etl/build/test_locate_fixtures.sh` (run
by `build.sh`) · `etl/build/loc_gate_eval.sh` · `etl/build/fixtures/purchase_labels.tsv` ·
`src/lib/loc/how.ts` + test · `src/components/work/HowWeKnow.tsx`; changed `00_rules.sql`
(`typed_coords`, `road_ids`, `installed_at_site`, `is_purchase`), `test_rules.sql`, `30_place.sql`,
`35_sharpen.sql` (`etl.read_place` defined there), `40`, `50`, `60`, `etl/places/build_road.sql`,
`check.sql`, `swap.sql`, `etl/check/reconcile.ts`, `src/lib/data/works.ts`, `tiles.ts`,
`tile-schema.ts`, the work page, i18n `loc`. **Built by L4:** `src/lib/loc/` `prompt.ts` (reader and
audit sheets), `item.ts` (payload, queue line, hash, distances in words, coordinate masking),
`validate.ts`, `decide.ts` (decision, parts, gate judge), `files.ts`, `store.ts`, `test-fixtures.ts`,
each with a test, and `loc.int.test.ts` · `etl/build/loc_agent_rules.sql` (run by `build.sh` after
`00_rules.sql`) and `etl/build/37_loc_agent.sql` · `scripts/loc-export.ts`, `loc-import.ts`,
`loc-disagreements.ts`, `loc-gate.ts`, `loc-common.ts`, and for dry runs `loc-pilot.ts` and
`loc-synthetic-answers.ts` (`pnpm loc:export|import|disagreements|gate|pilot|synthetic`) ·
`db/migrations/349_loc_answer_several_sites.sql` · the `agent_site` line in `how.ts` and i18n `loc`
(`how.agent.*`). `loc:eval` (scripts/loc-eval.ts, the back-test) belongs to L2/L3.

**Change:** `etl/build/00_rules.sql` (`typed_coords`, `chainage_ranges`, `site_phrase`, `inst_core`,
`road_ids`, `road_end_names`, `rhd_ref`, `is_purchase`, `read_place`) · `etl/build/test_rules.sql` ·
`30_place.sql` (`title_gps` into `wl_point`; new `record_place` columns) · `35_sharpen.sql`
(`etl.read_place`) · `40_work_place.sql` (stretch keys, whole road dropped beside a stretch, typed vs
matched) · `50_work.sql` (`site_kind`) · `60_firm_office.sql` (office place) ·
`etl/places/build_road.sql` (every road code) · `etl/check/reconcile.ts` · `src/lib/data/works.ts`,
`src/components/work/MiniMap.tsx`, `src/lib/map/server/tiles.ts`, `src/lib/map/style.ts`,
`src/lib/ocds/release.ts`, `src/lib/ai/facts.ts`, `src/lib/contrib/store.ts` · i18n `work` and `loc` ·
`docs/DATA.md` §5 and "as built" · `package.json` scripts (`loc:export`, `loc:import`, `loc:eval`,
`loc:disagreements`).

**Migrations:** 300-349 location answers and gates (300 applied 10 Dec 2026 on `deshmap` and
`deshmap_test`; 349, the reason `several_sites`, L4, on `deshmap_test` only until the integration); 142-149 contributions additions (142 `confirm`). See `docs/ARCHITECTURE.md`.

## Rollout

Phase 0 (stage 0): fixtures, migration 300, this file. Phase 1: methods 0 and 1 (rules only, the
existing checks). Phase 2: method 2 (purchases; text only). Phase 3: `gz` load (LGED education, OSM,
BANBEIS, DGHS, DeshMap pins) and method 3, education and health first, then markets, ghats, religious.
Phase 4: methods 4 and 5. Phase 5: method 6. Phase 6: method 7. Phase 7: method 8. Phase 8: Overture,
Open Buildings flags, village lists from council tables for P3, the delivery role. New tenders from the
hourly update are resolved at the next nightly build.

## Open owner decisions

1. ODbL: keep OSM-derived coordinates out of the open bulk file (default), publish a separate ODbL
   layer, or relicense.
2. A matched institution is P1 with its basis shown (as designed), or a level of its own.
3. Accept swapped latitude/longitude with confidence medium?
4. Purchases in place feeds: keep their text places (as designed) or list office-only ones apart.
5. osmium in a pinned throwaway container (needed for `name:bn`).
6. ADB data in or out.
