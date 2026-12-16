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
see its section). L2 (12 Dec 2026) built the gazetteer `gz` and method 3: both tiers failed the
back-test (**built · gates off**, see "Method 3 as built"). `etl/build/loc_gate_eval.sh` records a measurement and opens or closes a gate.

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
| 3 | Named institution → gazetteer point (tiers A, B) | `gazetteer_a`, `gazetteer_b`, `gazetteer_lged_coords` | P1 | `site_gazetteer` | L2 | built · gates off (failed the back-test) |
| 4 | LGED chainage → stretch of a road line | `chainage_stretch`, `chainage_direction` | P2 stretch | `road_stretch` | L3 | planned · gate off |
| 5 | Bridge or culvert at a chainage | `bridge_on_map` | P2 window; P1 when one mapped bridge is in it | `road_point_window`, `bridge_on_map` | L3 | planned · gate off |
| 6 | RHD N/R/Z roads from OpenStreetMap `ref` + km chainage | `rhd_stretch` | P2 stretch | `road_stretch_rhd` | L3 | planned · gate off |
| 7 | Agent sessions decide the unclear cases (two readers, audit) | `agent_site`, `agent_direction` | P1 / a road's direction | `site_agent` | L4 | planned · gate off |
| 8 | Citizen confirmation ("Is this the site?") | `citizen_confirm` | confidence up, or the pin hidden | `how.confirm`, `site_disputed` | X4 | built · gate off |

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

### As built (L2, 12 Dec 2026)

Status: **built, loaded** (`gz` swapped 12 Dec 2026). The outline above was the design; this is what
exists, and it wins where the two differ.

**Runner `etl/gz/`**, holding the refresh lock: `run.sh [--skip-export]` → `export.sh` (one `COPY` per
warehouse table, read-only, named columns; files in `$DESHMAP_EXPORT_DIR/gz/<YYYYMMDD-HHMM>/` with
`manifest.tsv` of rows and sha256, `current` pointing at the last complete export) → `bijoy.py` on the
LGED survey's Bangla → `load.sql` (schema `gz_next`, raw tables) → `build_feature.sql` → `check.sql` →
`swap.sql` (`gz_next` becomes `gz` in one transaction). `GZ_FORCE=1` swaps despite a failed check
(printed). About 5 minutes. **Deviations from the outline:** no `fetch.sh`, `osm_extract.sh` or
`shp.py` (the warehouse's W1 collectors already read the Geofabrik file with osmium and the HDX
shapefiles, so DeshMap copies their tables); no `build_roads.sql` (`gz.road_line`, `gz.road_ref` are
L3's); BANBEIS and DGHS are copied by `etl/gz/export.sh`, not by `etl/export`.

**What is copied** (the warehouse has no PostGIS: geometry arrives as GeoJSON text and every spatial
step runs in DeshMap's database):
- `osm_feature` (W1; 105,831 rows): all kind groups except `structure` (chimneys, kilns, tanks),
  `road` (`highway_ref`: RHD roads, for method 6) and `water` other than named rivers, canals and
  streams; `name`, `name:bn`, `name:en`, `alt_name`, `official_name`, `old_name`, `short_name`,
  `addr:union/ward/city/district`, `source`, `source:name`, the kind tags, the geometry. 79,078 rows.
- `hdx_lged_education_facility` (78,129 points, 2005): rows with a usable name (51k have none and can
  only be counted, not matched): 26,827. **The point is the layer's shape point**, as instructed;
  measured: the survey's own `X_LOC/Y_LOC` attributes (on 29,956 rows) lie a median **330 m** from the
  shape point, and on 141 schools that OpenStreetMap maps under the same name in the same upazila
  the attribute point is a median 57 m from OpenStreetMap's, the shape point 410 m. The shape points
  look shifted; that matters only once the owner rules on the licence (the points are not shown
  before), and it is why an LGED point rarely joins an OpenStreetMap point in one cluster (150 m). A
  question for W1 and the owner, not changed here.
- `banbeis_institution` (34,008; names, thana; no position), `dghs_facility_registry` without the
  private rows (21,938 of 39,425; names en/bn, upazila, union; no position; its e-mail column is not
  copied). Not copied: `dghs_hsm_facility` (private clinics' registrations), `hdx_lged_settlement`
  and `hdx_lged_river` (no names, so they cannot narrow anything by name), `osm_civic_institutions`
  (192 rows, superseded by `osm_feature`).
- `open_geodata_snapshot`: each file's sha256, date and licence as the warehouse recorded it.

**The LGED survey's Bangla is not Bijoy.** `SCH_B_ADDR` (24,708 rows) uses another 8-bit layout
(aa-kar is the soft hyphen 0xAD, ka `L`, ra `l`, i-kar `›`, ii-kar `œ`, reph `¥`), which the
warehouse's Bijoy converter does not read. No font table of it could be found, so it is named here
only by what it is: an unidentified legacy ASCII Bangla layout, worked out from the 13,728 rows that
carry an English name too. Some glyphs share one byte, as if a high bit had been lost on the way into
the DBF: `s` is ড় and ত্ত, `o` ল্ল and ষ, `E` / `I` / `A` are the vowels উ / ই / অ or the signs ্র / ্র /
্ন, `_` is ৈ or the half ন্; context decides where it can. `etl/gz/bijoy.py` (stdlib, with
`bijoy_test.py`, 11 tests) decodes 23,744 names that read as Bangla (`legacy_converted`); the others
keep only their Latin name. Score: the decoded consonant skeleton agrees with the English name's on
94.9% of the rows with both (skeleton similarity ≥ 0.8, direction words left out); by the strict test
`check.sql` runs (one skeleton inside the other, government primary schools) 86.2%, bar 84%.

**Tables:**

```sql
gz.source  (source_id pk,            -- osm | lged_edu | banbeis | dghs | deshmap_pin
            title, url, licence, licence_url, attribution, snapshot_date, sha256, n_rows,
            geometry_publishable bool, -- false: osm (ODbL), lged_edu (unclear)
            coords_gate text,          -- lged_edu: 'gazetteer_lged_coords' (a pin from it waits for that gate)
            independent_of text[], note)
gz.feature (feature_id pk,           -- 'osm:n123' / 'osm:w…' / 'osm:r…', 'lged_edu:<row_no>', 'banbeis:<eiin>',
                                     -- 'dghs:<facility_id>', 'deshmap_pin:<anchor record>-<seq>'
            source_id, kind, kind_group, site_ok,
            name_en, name_bn, names text[], core_norm, core_skel, core_bn_skel,
            geom, pt,                  -- pt: a point; a compound's point on its surface when <= 5 ha; a line's middle
            village, ward, ext_ids jsonb, claimed_admin jsonb,
            district_id, upazila_id, union_id,   -- point-in-outline on the current pub.place
            admin_conflict bool,       -- the survey's upazila (2005) is not the one the point lies in
            source_date, flags text[], cluster_id bigint)
```

Kinds: `school_primary`, `school_secondary`, `school` (level unknown), `school_college`, `college`,
`medical_college`, `madrasa`, `university`, `kindergarten`, `library`, `mosque`, `eidgah`,
`graveyard`, `temple`, `church`, `pagoda`, `place_of_worship` (religion unknown), `market`,
`growth_centre`, `ghat`, `uhc`, `community_clinic`, `fwc`, `hospital`, `clinic`, `clinic_private`,
`health_other`, `up_office`, `upazila_complex`, `townhall`, `govt_office`, `post_office`,
`community_centre`, `courthouse`, `prison`, `police_station`, `fire_station`, `cyclone_shelter`,
`bus_station`, `train_station`, `bridge`, `waterway`, `village`, `settlement`, `other`. OpenStreetMap's
tags give the kind, refined by the name (an `amenity=school` called "… High School" is
`school_secondary`; `isced:level` when tagged). The survey's `SCH_TYPE`, read from the names it carries:
A government primary, B registered non-government primary, C junior high, D other primary, F
community primary, G ebtedayee madrasa, H dakhil/alim madrasa, I kindergarten, J satellite primary.
`site_ok` is false for villages, settlements, waterways, the name lists and anything outside
Bangladesh. Flags: `outside_bd`, `large_area` (a compound over 5 ha: no point), `on_place_centre`
(within 30 m of an admin centre), `duplicate_point` (the survey's copies), `generic_name` (empty
core), `legacy_converted`. The core is `etl.inst_core(name, has_kind)` (00_rules.sql): the name before
a comma, without brackets, a leading number, its kind phrase at the end (not for the survey's Latin
names, which carry none) and generic words; `core_skel` = `dm_skel`, `core_bn_skel` = `dm_bn_skel`
of the Bangla name. `cluster_id`: same kind group, equal core (norm, skeleton, or Bangla skeleton
against Latin), points within 150 m, joined transitively; OpenStreetMap features whose `source` says
LGED do not count as a second witness of the survey.

**`deshmap_pin`**: one feature per work that has exactly one P1 point from coordinates typed in a
record (`gps_confirmed`, `pin_union_from_text`, `gps_text`) and whose title names exactly one
institution (`etl.site_phrase`, whole); its kind and name are the title's. Read from the live `pub`,
so the runner runs after a build. `ext_ids` keeps the work id and an md5 of the title, which the
back-test uses to leave out a work's own pin and pins of identical titles.

**`check.sql`** fails the swap when: a source has no licence; a site feature lies outside Bangladesh;
a settlement or waterway, or a name-list row, is `site_ok` or has a geometry; `lged_edu` has no
coordinate gate; `osm` is marked publishable; the Bangla decoding falls under 84% (above); a
source × kind count moves more than 30% from the last load (at least 50 before). A feature named by a
stored agent answer that has gone is reported (those answers become stale).

**Loaded 12 Dec 2026** (export of 06:46; last `run.sh --skip-export` 11:01 Dhaka):

| source | features | with a point | named | site_ok | note |
|---|---|---|---|---|---|
| osm | 78,536 | 78,100 | 50,873 | 70,056 | council 4,055 · crossing 28,743 · education 13,257 · health 3,744 · market 3,833 · religious 15,505 · settlement 6,644 · water 1,606 · other 1,149 |
| lged_edu | 26,827 | 26,827 | 26,811 | 26,826 | 23,744 with a decoded Bangla name; 1,683 whose 2005 upazila (by consonant skeleton) is not the one the point lies in |
| banbeis | 34,008 | 0 | 33,917 | 0 | names only |
| dghs | 21,938 | 0 | 21,512 | 0 | names only |
| deshmap_pin | 22,972 | 22,972 | 22,972 | 22,972 | nearly all religious |

Clusters: 116,129, of them **176 with two or more sources**: the sources rarely show the same place
under the same name within 150 m (OpenStreetMap maps few village schools and mosques by name; the
survey's points look shifted), so "corroborated by a second source" is rare.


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
- **Fixed after the third independent check of L1 (11 Dec 2026): a union only the warehouse reads
  counts too.** `point_far_from_named_place` compared a pin only with the union DeshMap's own text
  reading finds (`bld.pin_read.unions`), so where DeshMap does not know a spelling ("Lowkati",
  "Bodorpur", "Harivasa", "Paikor", "Tankaboti", "Kashempur", "Doudpur") a typed pin 2-20 km from
  the union the text names was drawn as the exact site, although the same record held the
  warehouse's P3 `union_name` row for that union - often the warehouse refusing that very
  coordinate (`gps_outside_named_place`). Now (`30_place.sql`):
  - `bld.wl_union_named`: the one union the warehouse read from the record's text (its
    `union_name` rows, current successor; records with two such unions have none). When DeshMap
    reads no union, the pin is tested against this one (`far_union_id`), 2 km as before; the
    namesake exception compares the pin's union with the named union's own spellings. When
    DeshMap reads one union, that one is still the test (it reads the text; the warehouse's
    refusal of an *upazila* stays outline noise, as measured before).
  - `shared_point` counts the warehouse's union for a record DeshMap reads none for, so one
    coordinate typed for works naming different unions is not drawn for either.
  - Measured on the build of 11 Dec 2026 (13:28 Dhaka): typed `point_far_from_named_place` 435 →
    464 pin rows (29 new, all read by hand: the title names the union plainly, the pin lies 2.6-20
    km off; the warehouse's own pins unchanged, 2,225), typed `shared_point` 70 → 78, warehouse
    `shared_point` 715 → 717. Works with a typed pin 2,361 → 2,341 (20 lost it: 8 planned, 8 under
    way, 4 completed; none gained); works with any pin 31,217 → 31,197; typed P1 `work_place` rows
    2,508 → 2,487. The finding's examples C-2687366, C-10525, C-750284, C-757589, C-617752,
    C-171514, P-1998840, C-663726 are P3 at their named union.
  - **Still drawn** (the text's union is read by neither DeshMap nor the warehouse): C-241667
    ("Heron Union", Kotalipara; pin 10 km from Hiran, in Bakal, Agailjhara - inside 2 km of
    Kotalipara, so the upazila test passes) and C-748944 ("Union Sualock", Bandarban Sadar). They
    need the spelling in the gazetteer (L2), not another rule. *Superseded by the next item: the
    independent check of these fixes found dozens such pins, and a loose reading now catches them.*
  - Checks (`reconcile.ts`, `placeHonesty`), reading the record's own P3 rows, not DeshMap's
    spellings, so they can fail on these: "typed-coordinate pins more than 2 km from the union the
    same record's P3 rows name" and "pin coordinates shared by works whose P3 rows name different
    unions". On the pub before this fix the first found 16 works, on the rebuilt pub 0. The
    check's other rows are inside the 2 km band as the rules measure it (0.02°, about 2.2 km at
    these latitudes: P-1949828 at 2,096 m, C-743269 at 2,126 m) or a multi-site title naming two
    unions (C-170228).
- **Fixed after the independent check of the stage-1 fixes (11 Dec 2026): a union spelled in a way
  neither reading knows.** The fix above still tested a pin only against DeshMap's one union or the
  warehouse's; where the text's spelling is read by neither ("Anahola", "Masumdia", "Char Monal",
  "Chowkibari", "Fatepur", "Mohera", "Imadpur", "Dewpara" …) or by a form `pin_read` leaves alone
  ("Union: Dauki, Upazila: Alamdanga", where "Upazila" follows the name; "Union: Narail", where
  Narail is also a district), the pin was drawn as the exact site 4-18 km away, and the work page
  even said "the title names Anehola union, but the coordinate falls in Sandhanpur union". Now
  (`30_place.sql`):
  - `bld.pin_union_fuzzy`: the names beside every "union" / "UP" word of the record's text -
    before it ("X Union", "Char X Union", "X Sadar Union", "X Dakshin Union"; not "X Pourashava
    Union") and after it ("Mosque Union X", "Union: X"; not "Union X Upazila" when X is an upazila's
    name, not "Union X Pourashava") - compared with the unions of the pin's upazila, of the
    upazilas the text names, and of the upazilas the warehouse read from the text: the same name,
    one letter off, the same consonant skeleton, the same core without a direction word ("East
    Elisha" and Purba / Paschim Ilisha), or for one word of five letters or more the sibling rule
    (`etl.same_name_word`). A text none of whose names matches there is compared strictly (same
    name, one letter, skeleton) with the unions of the pin's and the office's districts ("Heron
    Union … Kotwalipara" is Hiran).
  - When neither DeshMap nor the warehouse reads a union, a pin with no matched union within about
    2 km is `point_far_from_named_place`: P3 at the one matched union, else P4 at their one
    upazila, else P5 at the pin's district. `shared_point` counts the one matched union as the
    text's union too.
  - A title with one pair and a description with another more than 2 km away: neither new pair is
    a pin (`title_gps.status = 'pairs_disagree'`: C-411621, one mosque, its description's pair
    copied from the record before it; 9 rows on 5 records).
  - The work page's "the title names X union, but the coordinate falls in Y union"
    (`work_place.named_place_id`, 50_work.sql) is said only when X lies within about 2 km of the
    pin: it is for outline mismatches; a pin farther from a sibling that is still drawn passed the
    test above ("Chatricol Union" pinned in Chaitrakul is not Chatra, 14 km away).
  - Measured (build of 11 Dec 2026, evening): see `docs/handoff/30-stage1-fixes.md`, "After the
    independent check", for the counts. All the finding's named pins (C-637401 Anehola, C-143200, C-286911, C-329343,
    C-382551, C-946022, C-327238, P-918159, C-295315, C-134022, C-295314, C-266124, P-1957543,
    C-2724979, C-663613, C-263603, C-113751; the Chowkibari, Fatepur, Mohera, Kharajan,
    Boheratoil, Sherpur, Narail, Hasaigari, Vanderbari, Dauki, Shatgombuj, Rongchati, Solua and
    Trishal works) and C-241667 / C-748944 are P3 at their union, except C-392976 ("Fotepur", two
    letters from Fatehpur) and C-173428 (a list of sites naming several unions).
  - Checks (`placeHonesty`): "pins more than 2 km from the union the work page says the record
    names" (0), and "pins more than 2 km from every union their text names, spelled within a
    letter" - its own reading: the word beside "union" against every union of the pin's and the
    office's district by one letter, skeleton or core, a text naming two places skipped; the few
    it lists are the build's loose reading finding a sibling near the pin.
- **Second independent check of the stage-1 fixes (12 Dec 2026): pourashavas, twins, glued words.**
  Three holes in the tests above: (1) no test compared a pin with the **pourashava** its text names
  - 124 pins were drawn 2-34 km from it, in another upazila or district ("… Under Shakhipur
  Pouroshava, Upazila: Sakhipur" in Kanchanpur, Basail, 16.6 km); (2) a refusal was decided per
  record, so a plan with the same title and pair as its refused contract was drawn as exact (11
  works); (3) words run together ("Jame-E-MosqueUnion Dhulashar", "UnionDhulashar") were read by
  nothing, and a few forms were misread. Now (`30_place.sql`):
  - `bld.pin_text` splits glued words before any reading ("MosqueUnion" → "Mosque Union",
    "UnionX" → "Union X", "PourashavaLatitude" → "Pourashava Latitude").
  - `bld.pin_pourashava` and `point_far_from_named_pourashava` (docs/DATA.md "Location"): a pin
    more than about 2 km from every pourashava its text names (and from every union it names) is
    not drawn: P4 at the pourashava.
  - `point_refused_in_work`: a pin within about 20 m of a pin another record of the same work had
    refused (union, pourashava or upazila test) is refused too, at the same place.
  - `bld.pin_union_fuzzy`: "Union X Upazila" is still the upazila's name X (now also spelled a
    letter off: "Paikot Union, Kahalo Upazila" is not Kahaloo union, C-2724972), but "Union: X,
    Upazila: Y" with an upazila's name Y after "Upazila" reads X as the union ("Union: Mohonpur,
    Upazila: Godagari", C-748805; "union: Gouripur, Upazila: Gouripur", C-221564); "Union:
    Pourashava" is a label, not a union (C-368921); "Paschin Char Umed Union" matches Paschim Char
    Umed by its core ("umed", C-8570); "Chardukhiya UP" matches Purba and Paschim Char Dukhia by
    the name with "char" but without the direction word (C-659453).
  - Checks (`placeHonesty`): the loose check no longer skips pins listed under no union (its
    `bool_or(… = union_id)` was NULL for 1,168 pins); new "pins more than 2 km from the pourashava
    their text names" and "works drawn more than 2 km from the place another of their records refused
    its pin for". Counts: `docs/handoff/31-stage1-fixes-2.md`.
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
- **The name check reads the item that cites the code** (third independent check of L1, 11 Dec
  2026): in a title listing several roads, a code passed on another item's road (P-2008473 cites
  127774005 for item (d), "North Sagalpatti Bridge-Rajabasor road"; LGED names 127774005 after item
  (c)'s road). `etl.road_item_text(text, code)` cuts the text at its item marks ("(a)", "a)",
  "(iii)", "1.", "01.", "(2)", "3)") and returns the heading before the first item with the items
  that cite the code; the whole text when there are fewer than two items, no first item ("(a)",
  "1", "(i)": a road's "(K)" is part of its name), no item citing the code, or a citing item that is
  "on the same road" or names no road itself ("b) Construction of 3 culverts … (Road ID …)"). Both
  `bld.wl_road_name` (the warehouse's lines, live) and method 1 use it, and so does the check on
  LGED names. Build of 11 Dec 2026: warehouse line rows agreeing 19,150 → 19,012 (138 more refused;
  works drawn as a line 8,873 → 8,832); 20 of the refused read: about 18 name another road in the
  citing item (e.g. "b) Improvement of Kalagachi Khagabari Pry. School Road … (Road ID-
  265285011)", LGED "Babra-Jusala"), 1 is the same road spelt apart beyond the one-letter rule
  ("Fultola-Komolpur" / "Fultala-Kamalpur"), 1 unclear - the safe side. Method 1's `road_cited`
  285 → 275 (gate still off).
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
(L2, 12 Dec 2026: the back-test did not reach the bars with these values or any stricter subset
with enough cases; both gates stay off. See "Method 3 as built", g.)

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

### Method 3 as built (L2, 12 Dec 2026)

Status: **built** · gates `gazetteer_a` **off**, `gazetteer_b` **off**, `gazetteer_lged_coords`
**off** (owner decision 7). Code: `etl.site_phrase`, `etl.site_kind_re` / `etl.site_kind_at` /
`etl.site_kind_of`, `etl.site_generic_words`, `etl.inst_core`, `etl.site_type_match` (00_rules.sql,
cases in test_rules.sql); the matcher in `36_locate.sql` after method 1; the back-test
`LOC_EVAL=1 etl/build/build.sh --only 36` + `pnpm loc:eval [--record]` (`scripts/loc-eval.ts`,
`src/lib/loc/eval.ts`); the page's words `src/lib/loc/how.ts` (`gazetteerLine`); the dotted ring
`src/lib/map/images.ts`.

**a. `etl.site_phrase(t)`** returns `(seq, inst_name, inst_type, core, core_norm, village,
union_name, ward, all_items)`, one row per distinct institution (kind + core). As designed, with
these decisions (measured on `site_phrase_labels.tsv`):
- The kind word is the **head noun**: a kind word followed at once by another ("Shibpur **Bazar**
  Jame Mosque") is part of the name. "Bazar", "Hat", "Ghat" inside a name stay in the core.
- The name is read backwards from the kind over at most six words, stopping at a stop word (verbs,
  prepositions, building parts, "union", "ward", "selected", "different" …), a number, a word ending
  in a dash (the other end of a route: "Neazpur UP Office- Hasanhat Bazar" is a road), and, in a
  mixed-case title, a lower-case word (except name parts written lower-case: para, pur, bari …).
- **Landmarks, no row:** names `etl.strip_road_names` cuts out (only run when a road's word is in the
  title: it is slow); a kind followed within four words by road / bridge / culvert / drain / khal /
  railway station / landfill / grid / power …; a kind whose clause before it says road / from / via /
  between / khal, unless the text after the last "at" / "of" / "in" is free of them; a name word of
  the shape "Alipur-Faridpur". "Cox's Bazar" is a district, not a market.
- After the kind, for a health or council kind with no name before it: one or two capitalised words
  ("Upazila Health Complex, Dhunat" → Dhunat; "250 bed General Hospital Feni" → Feni).
- `all_items` (new column): for a list title ("1. … 2. …", "Part-A … Part B", "(a) … (b)"), true only
  when every item names one of the institutions read; decimal numbers are taken out first ("Latitude:
  25.10388" is not item 25). Also false when names share one kind word: "Dhanshi, Rajatpur,
  Urkhulia, Fatehpur Uttar GPS", "1 Pir Pur 2 Rajar Gaon 3 Rampur 4 Tazpur Primary School", "Rampur
  and Karimpur GPS" (found in the school audit's first draw). Step 36 places a record only when it is
  true (multi-site all or nothing).
- Kinds as `etl.site_kind_of` names them: school_primary, school_secondary, school, school_college,
  college, medical_college (a "Medical College Hospital" is a hospital), madrasa, mosque, eidgah,
  graveyard, temple, church, pagoda, market, growth_centre, ghat, uhc, community_clinic, fwc,
  hospital, up_office, upazila_complex; Bangla kinds (বিদ্যালয়, মাদ্রাসা, মসজিদ, মন্দির, বাজার, হাট,
  ঘাট, কমিউনিটি ক্লিনিক …) with Bangla generic and stop words.
- **Speed:** PostgreSQL keeps 32 compiled regular expressions; the first version recompiled its one
  large kind pattern for every title (38 ms a title). The kind is now found by small patterns chosen
  by the word's first letters (`etl.site_kind_at`), `etl.site_kind_of` uses `LIKE`, and stop and
  generic words are arrays: about 5 ms a title; step 36 reads each distinct title once, in parallel.
- **Fixture** (`test_locate_fixtures.sh`, every build; bar 0.85 and no landmark read as a site):
  outside the road work types, 150 titles give exactly one institution, 142 of them right (label
  `site`, same core and kind) = **0.947**; recall 142 / 182 = 0.780; no road landmark and no "none"
  title gives one. The 8 errors: a police hospital named by its city, "LKM (Laksam)", a bank's staff
  college, "Kawran Bazar" (an area) for a TCB building, a teachers' training college read without
  "Technical", two Bangla titles, one list read as one institution. **Hold-out** (`SITE_PHRASE_SET=holdout`, scored once at
  the end, never tuned on): 50 titles give exactly one institution, 42 right = **0.840** (below the
  0.85 guard), recall 42 / 58 = 0.724; two road landmarks read as a site ("Babe Salam Mosque Lane",
  a Bangla road title), a nursing college with no name, a police-lines school, a village name
  doubled, a bank's staff college, a UHC with its district glued on.

**b. Which records** (step 36): titles passing a cheap word filter; no pin or line already;
`etl.work_type` not road / bridge_culvert / irrigation_embankment; not `etl.is_purchase`; every
institution read (`all_items`); a place at P3 (union) or P4 (upazila) in `bld.record_place`. A record
placed only in its district is not matched (and, since no agent path is built here, not queued).

**c. Search area and candidates:** the record's unions plus 2 km (0.025° to find, 2,000 m to accept),
else its upazilas plus 1 km; candidates by name first (core equal; trigram ≥ 0.4 on the GIN index;
Latin skeleton equal; Bangla skeleton against Latin, each of three consonants or more), then kind
(`etl.site_type_match` not null), then place.

**d. Scores as designed**, with `s_name` = 1.0 equal core · 0.9 equal Latin skeleton · 0.85 Bangla
against Latin skeleton · 0.8 one core inside the other **and every extra word written in the title**
· else trigram similarity. Uniqueness `u` = clusters of a fitting kind in the record's upazila with
`s_name` ≥ 0.6 (at least 1), + (name-list rows of that name − 1), + name-list look-alikes (0.6-0.9)
that no mapped cluster carries. Corroboration: two or more independent sources in the cluster, or the
feature's village written in the title. Added after reading the first back-test misses (and measured again after):
an equal Latin skeleton scores 0.9 only when the trigram similarity is ≥ 0.5 too ("Auwal Hawalader
Bari" and "Ali Hawlader Bari" share a skeleton); a trigram score alone is capped at 0.85, so it can
reach tier B, never A ("Kaliganga" is not "Kaliganga Kali"); a candidate in another union than the
one the title names ("… under Nonikhir Union", read by `etl.site_phrase`) is dropped, comparing the
first four consonants of the union's names.

**e. Tiers as designed** (A: `s_name` ≥ 0.9, same kind, inside the named union or, for an
upazila-placed record, the upazila, `u` = 1, no flag and no `admin_conflict`; B: `s_name` ≥ 0.75, a
fitting kind, `u` = 1, no flag, inside or corroborated; C: rank ≥ 0.5; else none). Not unique is its own
decision (`not_unique`). **The point** of an accepted cluster: its OpenStreetMap point, else a
DeshMap pin, else the LGED survey's - and a record whose point would come from the survey gets no
row while `gazetteer_lged_coords` is off.

**f. After matching** (production): a feature matched by records naming different cores or different
places is dropped for all; a typed pin of the same work within 150 m keeps its row and gets
`corroborated_by` (only while the tier's gate is on), any other pin or line of the work wins and the
match is dropped, over 500 m logged in `bld.loc_conflict`; a multi-site record that lost a part is
dropped whole; features matched by more than five works of different years are listed in
`bld.m3_busy`. Rows: P1, evidence `site_gazetteer`, method `gazetteer_a` / `gazetteer_b`, source
`gazetteer`, confidence high / medium, `feature_id`, licence of the point's source (`ODbL-1.0`,
`public_record`, `hdx-other`), role `site`, place = the feature's union (else upazila), `how` =
`{method: gazetteer, tier, phrase, part, parts, feature: {id, name_en, name_bn, kind, source,
source_title, year}, area: {place_id, tier}, alike_place: {name_en, name_bn}, n_alike_in_upazila,
sources, corroborated, village_in_title, s_name}`.

**Not built:** tier C into `pub_next.loc_candidate` for agent sessions (method 7's `37_loc_agent.sql`
creates the table empty when step 36 has not); "a feature matched by more than five works" is only
listed, not read.

**g. Back-test** (`LOC_EVAL=1`): one record per work with exactly one P1 point typed in a record,
whose title names exactly one institution; its place read **from the title with the coordinates
removed** (`etl.read_place`, the office's district as the search area: the pin's own union is never
used); DeshMap pins of the same work or of an identical title left out. Run on the build of 12 Dec 2026 (`LOC_EVAL=1`, recorded with
`pnpm loc:eval --record`: `app.loc_gate_eval` 8 and 9, both **not passed**):

| | cases | within 150 m | Wilson 95% low | within 500 m | median error |
|---|---|---|---|---|---|
| works in the test (one typed pin, one institution, placed by the text) | 20,965 | | | | |
| tier A, shown points (OSM 123, DeshMap pins 632) | 755 | **64.9%** | 61.4% | 74.7% | 34 m |
| tier B, shown points | 102 | 52.9% | 43.3% | 70.6% | 59 m |
| tier C (for agent sessions) | 948 | 25.5% | 22.9% | 46.1% | 591 m |
| same core word for word, 3+ words, inside the named union | 60 | 91.7% | 81.9% | 91.7% | 0 m |
| the truth against itself: typed pins of two works naming the same institution in one union (core of 1 / 2 / 3+ words) | 133 / 97 / 78 pairs | 63% / 67% / 81% | | 74% / 78% / 86% | |

Almost every case is a religious site (847 of 857 in tiers A and B; 3 schools): the typed pins are
LGED's mosque and graveyard schemes. **Why it fails, read from the misses** (24 of the 155 over 1 km
read by hand): about half are one institution whose two typed pins disagree by 1-10 km (the same
title with "Longitude 90.18742" and "90.17742"; "Naohata" and "Nowhatta Zame Mosque" of one union
9.9 km apart) - the truth is wrong, not the match; the rest are a different institution of the same
common name ("Baitul Noor", "Howlader Bari", "Sakrail Central") in a place the text reads too wide,
and reader faults the first runs showed and that were fixed before this measurement (a union read
from the institution's own name, "School" as a whole core, consonant skeletons that collide,
"Brahman Bazar Union" read as a market). The last row of the table is the ceiling: two typed pins of
one named institution agree within 150 m only 63-81% of the time, so no rule can be certified at 97%
against them; the strictest subset that comes near (91.7%) has 60 cases, not 300. Disagreement
(typed pin and match more than 500 m apart) 25.3% against a bar of 5%. The LGED survey's points: one
case (the survey and the typed pins hardly overlap: schools against mosques).

**h. Production yield** (what the tiers would place with the gates on; nothing is placed while they are
off): of 236,821 records (134,429 works) the matcher reads, **21,577 records / 11,607 works** resolve
at tier A or B: 6,526 works with a point from OpenStreetMap or a DeshMap pin, 5,084 only from the LGED
survey (held by its licence gate). By kind: primary schools 4,976 works, upazila health complexes
1,914, high schools 1,572, colleges 1,052, hospitals 611, mosques 346, madrasas 279, schools and
colleges 201, markets 181. Current works (tender open or closed, or under way, not overdue, before planned
completion: 64,030, of them 38,010 sites and 36,655 sites without a pin or line): the matcher reads
5,234 and would place **361** (342 with an OSM or DeshMap point, 300 at tier A) - far below the
design's 2,000-2,600: most current works' records carry no union and an institution name that is
not unique in its upazila or not in any open dataset. Decisions over all queries: 213,004 no
candidate, 14,295 not unique, 8,140 none, 6,557 tier C. 254 features would be matched by more than
five works of different years (`bld.m3_busy`).

**i. Schools** (the back-test has three): **hand audit of 200 school, college and madrasa matches**
(tiers A and B before the gates, seeded `md5('dm-r2-l2:audit-school:' || record_id || ':' || part)`,
read by this session, not an independent one): **181 right, 13 wrong, 6 unsure = 90.5%** (Wilson low
85.6%; `app.loc_gate_eval` 7, not passed; unsure counted as not right). Wrong: 7 titles listing
several schools that were placed at one of them ("a Shahjahan Pur b Afjalpur Primary School", "1
Ulta Chari & 2 Mais ChariH", "i) … ii) … iii) …", upper-case numbered lists, "Chanda reg and …", a
comma list with lower-case words), 2 where "Moddho" (middle), a generic word in the reader, was the
difference ("Dokkhin Moddho Char Nowabad" against "Dokkhin Char Noabad"), 2 generic-word collisions
("Rangpur Zilla School" / "Rangpur Academy"; "Ramgonj Govt. College" / "Ramgonj Model College"), 1
level ("… Secondary Girls School" against a primary school), 1 skeleton collision ("Durgapur" /
"Darga Para"). The fixes are known (list marks without brackets, `i)`, upper-case numbered names,
"moddho" as a name word, "secondary" in the name setting the level) and not made: they would need a
new audit, and the back-test decides the gates anyway.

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

Status: **planned · gate off** (`agent_site`, `agent_direction`). Same shape as `docs/AI.md`.

```
36_locate.sql ──► pub_next.loc_candidate (record_id, work_id, task, input_hash, payload)
                         │  tier C sites, roads with start_end = 0; current works only (open tenders, then under way by value)
pnpm loc:export ──► $DESHMAP_EXPORT_DIR/loc/queue/loc-queue-<task>-YYYYMMDD-HHMM-NNN-a.jsonl and …-b.jsonl
                         │  every item twice; candidate order shuffled per file; candidate ids short hashes
two sessions (A, B) ──► loc/answers/<same name>.jsonl
pnpm loc:import ──► validate ──► app.loc_answer ──► decide (two labels agree) ──► step 36 next night
                         └─► 5% (≥ 10) of accepted decisions ──► audit file ──► third session ──► app.loc_audit
```

- `input_hash` = md5 of the text fields used, the sorted candidate `feature_id`s with their names, the
  `gz` snapshot date and `LOC_PROMPT_VERSION`. A new candidate after a `gz` reload makes old answers
  stale, which is right: uniqueness changed.
- `pnpm loc:export --task site|stretch --limit 200 --per-file 20` (`scripts/loc-export.ts`);
  `pnpm loc:import --file …` (`scripts/loc-import.ts`); rejected lines go to
  `answers/<name>.rejected.jsonl`; `pnpm loc:disagreements` lists disagreements for a person.
- **Decision rule** (`src/lib/loc/decide.ts` + test, the same rule in SQL in step 36): accepted when
  two answers from **different** session labels on the current hash pick the same candidate or end and
  no answer says `none`, `ambiguous` or `multi_site`. Result: P1 `site_agent`, confidence medium, or a
  stretch with `direction_evidence = 'agent'`. Step 36 reads `app.loc_answer` read-only.
- **Validators** (`src/lib/loc/validate.ts` + test): the hash is in the current `pub.loc_candidate`
  (else **stale**, dropped); `pick` is one of the item's candidate ids or an allowed word; at import the
  picked candidate is re-checked (type compatible, inside the search area, `site_ok`, no flags);
  `coarser_place_id` is one of the record's known places or their ancestors (it cannot move a work);
  each reason is checked against the facts (`only_candidate_in_union` needs exactly one candidate in
  the union, `village_matches` the candidate's village as a word in the text, `two_sources_agree` a
  cluster of two or more independent sources, `name_and_type_match` `s_name ≥ 0.6` and type exact);
  the note is refused with a number pair that looks like coordinates, a URL, or over 200 characters;
  one answer per (record, hash, task, session label) — the table's unique key.
- **Tables** (migration 300, applied 10 Dec 2026): `app.loc_answer` (record_id, input_hash, task,
  session_label, pick, feature_id, coarser_place_id, reason, note, model, origin, prompt_version,
  created_at) and `app.loc_audit` (record_id, input_hash, task, method, auditor, verdict right | wrong |
  unsure, note, model, created_at). Candidate ids are `c` + 1-12 hex digits; a candidate pick must
  carry its `feature_id`, `coarser` its place. The design's separate `end_pick` column is `pick`
  ('end1' | 'end2' | 'unknown') on a stretch task.
- **Audit:** every import draws 5% of accepted decisions (at least 10) into a third-session file in the
  same format plus `verdict`; each method's audit precision is a row in `app.loc_gate_eval`.

### Files of the session path

`$DESHMAP_EXPORT_DIR/loc/queue/loc-queue-<task>-YYYYMMDD-HHMM-NNN-{a,b}.jsonl` (written by
`pnpm loc:export`), `loc/answers/<same name>.jsonl` (written by the session),
`loc/answers/<name>.rejected.jsonl` (written by `pnpm loc:import`), `loc/audit/…` (the audit files).
They stay outside the repository.

### Instruction sheet for an agent session (prompt version `dm-loc-1`)

This section is the sheet a session follows. `src/lib/loc/prompt.ts` (method 7, not built yet) will
hold the same text between the markers, kept identical by `src/lib/loc/prompt.test.ts`, as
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
how many metres it is from the outline of the union the text names (0 = inside), its distance to the
other candidates, the other sources that show the same place, its flags, how many features of that
kind are in the union, and the look-alike names in the BANBEIS or DGHS lists that have no position. A
`stretch` item has a road's name and code, its length, the stated chainage, and for each end: the
class of road it joins, the features within 500 m (name, kind, metres) and the union it lies in.

You never see coordinates, a map or the internet, and you must not look anything up. Judge only from
what the line shows.

Answer a `site` item with exactly one of:
- a candidate id, when that candidate is the institution the work is done at: same name (allowing
  spelling and Bangla/English differences), same kind, in the place the text names;
- `none`, when no candidate is that institution;
- `ambiguous`, when two or more candidates could be it and the facts do not tell them apart;
- `multi_site`, when the work is at several institutions;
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
6. Give one reason from this list: `name_and_type_match`, `only_candidate_in_union`, `village_matches`,
   `two_sources_agree`, `type_mismatch`, `road_landmark_not_site`, `names_differ`, `several_alike`
   (site items); `meets_higher_class_road`, `end_name_matches`, `ends_unclear` (stretch items). The
   reason is checked against the facts: claim only what the line shows.
7. A note is optional, at most 200 characters, in English, with no numbers that look like coordinates
   and no links.

Write one JSON object per line, in the order of the queue file:
{"record_id":"<copied>","input_hash":"<copied>","task":"site","pick":"c3f","reason":"name_and_type_match","note":"","model":"<your model id>"}
<!-- LOC PROMPT END -->

How to work a queue file (outside the sheet): `set -a; . ~/services/deshmap/deshmap.env; set +a`;
take a `-a` or a `-b` file that has no answer file (never both halves of one name in one session);
write `loc/answers/<same name>.jsonl`; run `pnpm loc:import --file <name>.jsonl`; fix rejected lines
(a **stale** line cannot be fixed: drop it); delete the queue and answer files when fully loaded;
report counts and the reasons of rejects you could not fix.

## Method 8 — citizen confirmation

Status: **built · gate off** (`citizen_confirm`), by the capture session (X4, 11 Dec 2026; handoff
`docs/handoff/41-x4-capture.md`). The rest of this section is as built.

- **The answer.** Contribution kind `confirm` (`db/migrations/142_site_confirm.sql`): `record_id`,
  `place_key`, `answer` (`yes` | `no` | `not_sure`) and an optional `input_hash` (for agent rows
  later). The database refuses a `confirm` row with a position. `POST /api/contrib {kind:'confirm',
  recordId, placeKey, answer}` accepts only a key the work page shows (`no_such_site`) and one waiting
  answer per person and site (`already_answered`). Moderated like everything else.
- **The site's key** (`src/lib/contrib/confirm.ts` `placeKey`, the same rule in SQL as
  `etl.site_place_key` in `etl/build/hooks/site_place_key.sql`; `confirm.int.test.ts` checks them
  equal on a sample of live `pub.work_place` rows): `citizen:<contribution id>` for an approved
  citizen pin, the gazetteer `feature_id`, `stretch:<road>:<from>-<to>` (metres, both ends included),
  `road:<road>` for a whole road line, and `typed:<lng × 10⁶>:<lat × 10⁶>` for any other pin — its
  point in micro-degrees from the 6-decimal GeoJSON the page reads. (The design said
  `typed:<record_id>:<seq>`; `seq` is not stable across builds, the point is, and a pin that moves is
  a new site whose earlier answers stop counting, as they should.) P3-P6 places and lines without a
  road code have no key.
- **Asked** in the contribute page (a fourth tab "জায়গা যাচাই" / "Site check", shown only when the
  work has a site; the work page links to it: "এটাই কি জায়গাটি? জানান"), in the capture flow
  (`src/components/capture/CaptureFlow.tsx`) and so in the camera's shutter. **The position stays on
  the phone:** the phone asks when it has no position, or when it is within 300 m of the site (plus its
  accuracy, at most 100 m; `shouldAsk`); only the answer is sent. "Pin it here" is a normal pin
  contribution with the phone's accuracy (`app.contribution.accuracy_m`), off by default.
- **Counted** (`app.site_vote`, `app.site_tally(record_ids)`, `app.site_outcome`; `tallyVotes` in
  TypeScript): approved answers about the same site of a work, each person once — **a person is a
  device identity together with every account it has signed in with**, followed both ways as far as
  the links go (`app.site_person`, from the contributions' identity + account and from
  `app.session.identity_id`), so answering once without signing in and once signed in on the same
  phone is one person (check fix, 11 Dec: it counted as two); their latest answer counts, an
  explicit answer over their own photo. **The author of an approved citizen pin does not count for
  that pin** (`citizen:<id>`): it needs two other people. `not_sure` changes nothing. **An approved photo taken within 300 m of a pin** is one `yes`
  for that pin: at approval, before the photo's GPS is forgotten (the capture flow sends a photo's
  stored place only when the person turns on "ছবিতে লেখা স্থানও পাঠান"; otherwise it is removed on the
  phone, so a photo-yes needs that choice; a camera still drawn from the stream has no place at all), the distance to each of the work's
  pins is worked out and only `app.site_photo_vote (contribution, record, place_key, distance_m)` is
  kept. Lines get no photo yes (300 m from a 5 km road says nothing about the stretch).
- **Outcome:** two or more `yes`, no `no` → **confirmed**; one `no` → **review** (the pin stays;
  moderators see it in `/admin/sites`); two or more `no` → **disputed** (the pin is hidden and the
  work falls back to its other places); otherwise open. A taken-down answer stops counting.
- **Where it shows, only while the gate is open:** `getWork` reads the tally live
  (`src/lib/contrib/sites.ts` `withSiteAnswers`): a confirmed site gets the basis `confirmed` and the
  page says "সঠিক স্থান · ২ জন নিশ্চিত করেছেন" / "Exact place · confirmed by 2 visitors" and "how we know"
  says who; a disputed one is left out of `places` (`sitesHidden`, "how we know" says so). The nightly
  build does the same to `pub` through `etl.apply_site_confirm()` (`etl/build/hooks/site_confirm.sql`,
  reading `app.loc_gate` and `app.site_vote` read-only, changing only `bld.record_place` before step
  40): a confirmed row keeps its evidence and gains `how.confirm = {state: confirmed, yes: n}` (the
  basis `confirmed` is read from it: `basisOf(…, how)`, `BASIS_SQL` for the tiles); a disputed row
  becomes P6 with evidence `site_disputed`, no geometry and no place, `how.confirm` keeping what it
  was. (The design had the evidence code `site_confirmed`; that would lose how the site was found,
  so confirmation lives in `how` instead.) **The integration wires the hook into 36_locate.sql** (its
  last lines: `\ir hooks/site_place_key.sql`, `\ir hooks/site_confirm.sql`,
  `select etl.apply_site_confirm();`); its test is `etl/build/hooks/site_confirm_test.sql`.
- **The gate** opens like the others, on a passing measurement (`etl/build/loc_gate_eval.sh
  citizen_confirm …`). What that measurement is — for example a moderator audit of the first 50
  confirmed sites — is the owner's call; until then answers are collected and shown to moderators, and
  nothing is confirmed or hidden on the site.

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
| `gazetteer_a` | within 150 m ≥ 97%, Wilson lower bound ≥ 95%, ≥ 300 test matches (the bar sharpening met, 97.0%); disagreement ≤ 5%; and (L2) the hand audit of 200 school matches ≥ 95% (the typed pins are nearly all mosques) |
| `gazetteer_b` | ≥ 95%, lower bound ≥ 92%; audit of 200 ≥ 95% |
| `gazetteer_lged_coords` | the owner's ruling on the HDX LGED layer's licence, recorded as an `owner_decision` eval (migration 301); no measurement opens it |
| `chainage_stretch` | on stretch works that also have a typed pin, the pin within the stretch + 100 m in ≥ 95% |
| `chainage_direction` | on roads whose direction a typed pin + chainage shows, ≥ 95% right |
| `bridge_on_map` | audit of 200 ≥ 95% |
| `rhd_stretch` | landmark calibration median < 1 km; audit of 200 ≥ 95% |
| `agent_site`, `agent_direction` | audit ≥ 95% (lower bound ≥ 92%); the two readers disagree on ≤ 15% |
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
| (`how.confirm`) | 8 | 1/2 | a site two visitors confirmed (moderated): its own evidence stays, `how.confirm.state = confirmed` |
| `site_disputed` | 8 | 6 | a pin or line two visitors said is wrong: hidden, the work falls back to its other places |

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
published" above the purchase sentence; since the third check its badge says "A purchase, listed
by area" / "কেনাকাটা, এলাকার তালিকায়" (`work.map.purchase.badge`), not the area's precision badge
("Somewhere in this district" hinted at a site). Not built yet: the dotted ring (`style.ts`), captions by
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
  are to be confirmed with LGED (the owner's permission letters). **As found (W1, 10 Dec 2026):** the
  legacy HR.info terms page could not be read and LGED states no licence, so the licence is
  **unclear**. DeshMap loads, matches and measures the education layer, and lets it corroborate
  another source, but a pin whose point comes from it is not shown while the gate
  `gazetteer_lged_coords` is off (open decision 7), and its coordinates never go into the open files
  (`gz.source.geometry_publishable = false`, licence code `hdx-other`).
- **What stays out of the open files** (`src/lib/loc/licence.ts`, `UNPUBLISHABLE_LICENCES`): the
  geometry of a `work_place` row whose licence is `ODbL-1.0` or `hdx-other` is left out of the OCDS
  releases and bulk file (`src/lib/ocds/source.ts`) and the public API (`/api/v1/works/…`,
  `src/app/api/v1/_lib/shapes.ts`); the row's place (union, upazila) stays.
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
`src/components/contrib/SiteConfirm.tsx` · `db/migrations/142_site_confirm.sql`. **Built by X4:**
`142_site_confirm.sql`, `src/lib/contrib/confirm.ts` (+ unit and int tests), `src/lib/contrib/sites.ts`,
`SiteConfirm.tsx`, `src/components/capture/`, `etl/build/hooks/` (not yet run by the build).
**Built by L2 (12 Dec 2026):** `etl/gz/` (`run.sh`, `export.sh`, `bijoy.py`, `bijoy_test.py`,
`load.sql`, `build_feature.sql`, `check.sql`, `swap.sql`) · method 3 in `36_locate.sql` · in
`00_rules.sql` `site_phrase`, `site_kind_re`, `site_kind_at`, `site_kind_of`, `site_generic_words`,
`inst_core`, `site_type_match` (cases in `test_rules.sql`; the fixture scored by
`test_locate_fixtures.sh`) · `db/migrations/301_gazetteer_lged_gate.sql` · `scripts/loc-eval.ts`
(`pnpm loc:eval`) · `src/lib/loc/eval.ts`, `src/lib/loc/licence.ts` (+ tests) · `how.ts`
`gazetteerLine` · the dotted ring (`src/lib/map/images.ts`, `data-layers.ts`) · checks in
`etl/check/reconcile.ts` · `build.sh` passes `LOC_EVAL`.
**Built in stage 0:** this file · `db/migrations/300_location_gates.sql` · the four fixtures and their
test. **Built by L1:** `etl/build/36_locate.sql` (method 1) · `etl/build/test_locate_fixtures.sh` (run
by `build.sh`) · `etl/build/loc_gate_eval.sh` · `etl/build/fixtures/purchase_labels.tsv` ·
`src/lib/loc/how.ts` + test · `src/components/work/HowWeKnow.tsx`; changed `00_rules.sql`
(`typed_coords`, `road_ids`, `installed_at_site`, `is_purchase`), `test_rules.sql`, `30_place.sql`,
`35_sharpen.sql` (`etl.read_place` defined there), `40`, `50`, `60`, `etl/places/build_road.sql`,
`check.sql`, `swap.sql`, `etl/check/reconcile.ts`, `src/lib/data/works.ts`, `tiles.ts`,
`tile-schema.ts`, the work page, i18n `loc`.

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
`deshmap_test`); 142-149 contributions additions (142 `confirm`). See `docs/ARCHITECTURE.md`.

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
7. **The HDX LGED education layer's licence** (L2, 12 Dec 2026): unclear (HDX "Other", legacy HR.info
   terms unread, LGED states none). Until the owner rules, a matched pin whose point would come from
   it is not shown (gate `gazetteer_lged_coords`, migration 301, off). To open it, record the ruling
   as an `app.loc_gate_eval` row of that gate with `test_set = 'owner_decision'` and `passed = true`,
   then set the gate's `last_eval_id` and `enabled`. Measured meanwhile: its shape points lie a median
   330 m from the survey's own X_LOC/Y_LOC, which agree better with OpenStreetMap (see "The
   gazetteer, as built") - which point to use is part of the same question.
