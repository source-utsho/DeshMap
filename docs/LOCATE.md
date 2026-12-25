# DeshMap — the location engine

How DeshMap finds a work's exact site, or a stretch of its road, when the record itself does not give
one, without ever inventing a coordinate. This is the team's reference for round 2: the gazetteer
(schema `gz`), the methods 0-9, their tiers and gates, the agent-session path (with the instruction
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
back-test (**built**; `gazetteer_a` opens on the recorded 100-pin hand read of two-list pins, owner ruling 24 Dec 2026, migration 306; `gazetteer_b` off; see "Method 3 as built"). `etl/build/loc_gate_eval.sh` records a measurement and opens or closes a gate.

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
| 1 | LGED road IDs cited in titles (renumbered codes: `road_code_renumbered`; uncoded upazilas' derived codes: `road_code_derived`, card RD1) | `road_cited`, `road_code_renumbered`, `road_code_derived` | P2 whole road; P4 from the ID's prefix | `road_cited`, `road_id_upazila`, `road_code_renumbered`, `road_code_derived` | L1, B5b, RD1 | built · `road_cited` off (failed), `road_code_renumbered` on, `road_code_derived` off |
| 2 | Purchases: no site; the buying office's place | `purchase` | `site_kind = 'purchase'`, office place; no geometry | `office_address_text` | L1 | built · gate on |
| 3 | Named institution → gazetteer point (tiers A, B) | `gazetteer_a`, `gazetteer_b`, `gazetteer_lged_coords` | P1 | `site_gazetteer` | L2 | built · `gazetteer_a` on from 24 Dec 2026 (two-list pins, hand read; migration 306) · `gazetteer_b` off |
| 4 | LGED chainage → stretch of a road line | `chainage_stretch`, `chainage_direction` | P2 stretch | `road_stretch` | L3 | planned · gate off |
| 5 | Bridge or culvert at a chainage | `bridge_on_map` | P2 window; P1 when one mapped bridge is in it | `road_point_window`, `bridge_on_map` | L3 | planned · gate off |
| 6 | RHD works on RHD's own map: the package's drawing (6a), or the km of an N/R/Z road (6b) | `rhd_package`, `rhd_stretch` | P2 line | `rhd_package`, `road_stretch_rhd` | K7 | built · gates off |
| 7 | Agent sessions decide the unclear cases (two readers, audit) | `agent_site`, `agent_direction` | P1 / a road's direction | `site_agent` | L4 | built · gate off |
| 8 | Citizen confirmation ("Is this the site?") | `citizen_confirm` | confidence up, or the pin hidden | `how.confirm`, `site_disputed` | X4 | built · gate off |
| 9 | Road named in the title by its ends, in the upazila's LGED roads | `road_named`; `road_named_uncoded` for the uncoded upazilas' roads (card RD1) | a link in `pub.work_road`; P2 line (the road inside the upazila) when the link is the work's only road | `work_road.basis`, `road_named` | 1a, K1, RD1 | built · `road_named` on (drawn since K1), `road_named_uncoded` off |
| 10 | Government compound the title names (DC office, jail, health complex, Secretariat …) → its one mapped feature | `compound` | P1 | `site_compound` | K4 | built · gate on |
| 11 | LGED urban programme (LGCRRP): each scheme the town's engineer drew for the record's own package, passing a three-part check | `lgcrrp_scheme` | P2 line (P1 for a lone marker) | `lgcrrp_scheme` | LG1 | built · gate off |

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
| 9 | in-scope road, bridge and repair works with an upazila | measured 20 Dec 2026: 30,866 named links, 26,540 works (22,616 with one road), 25,575 of them with no pin or line |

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
- **HDX "Education facilities by LGED"**: 78,129 points from a survey known as LGED's 2005 survey
  (the dates in its rows: 2001-2007, 16,450 of the 26,827 named rows 2006, 9,144 undated; SCH_NAME, SCH_TYPE,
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
gz.source  (source_id pk,            -- osm | lged_edu | banbeis | dghs | deshmap_pin | nsdi | dghs_loc
            title, url, licence, licence_url, attribution, snapshot_date, sha256, n_rows,
            geometry_publishable bool, -- false: osm (ODbL), lged_edu (unclear), nsdi (no licence stated), dghs_loc (site only)
            coords_gate text,          -- lged_edu: 'gazetteer_lged_coords' (a pin from it waits for that gate)
            independent_of text[], note)
gz.feature (feature_id pk,           -- 'osm:n123' / 'osm:w…' / 'osm:r…', 'lged_edu:<row_no>', 'banbeis:<eiin>',
                                     -- 'dghs:<facility_id>', 'deshmap_pin:<anchor record>-<seq>',
                                     -- 'nsdi:<layer>:<objectid>', 'dghs_loc:<facility_id>'
            source_id, kind, kind_group, site_ok,
            name_en, name_bn, names text[], core_norm, core_skel, core_bn_skel,
            geom, pt,                  -- pt: a point; a compound's point on its surface when <= 5 ha; a line's middle
            village, ward, ext_ids jsonb, claimed_admin jsonb,
            district_id, upazila_id, union_id,   -- point-in-outline on the current pub.place
            admin_conflict bool,       -- the survey's upazila (2005), or a DGHS point's registry upazila,
                                       -- is not the one the point lies in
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

**`nsdi`** (card K2, 23 Dec 2026): the Survey of Bangladesh's NSDI geoportal named points (warehouse
`nsdi_point`, W7; 177,367 rows with a position), copied by `export.sh` without `remarks` and without
any row whose type or name is election-related (54; `gz_next.nsdi_election`, the same pattern in
`export.sh`: election, electoral, নির্বাচন, ইলেকশন, voter, polling centre, ভোটকেন্দ্র). `kind_rules.sql` (installed in `gz_next`
right after `load.sql`, so it moves to `gz` with the swap and never touches `etl`'s fingerprint, which
holds the hourly update; cases in `test_kind_rules.sql`, run by `run.sh`) gives the kind from the
layer's `f_type`, refined by the name: Primary School → `school_primary`; High School →
`school_secondary` (`school_college`, `madrasa` by name); Madrasha / Madrasah / Madrasaha → `madrasa`;
College/Institute → `college`, `school_college`, `medical_college` by name (polytechnics and
training institutes: none); Community Clinic; Government Hospital → `fwc`, `uhc` or `hospital` by
name; Market (`growth_centre` by name); Union Parishad → `up_office`; Upazila Office →
`upazila_complex` or `govt_office`; Post Office; Police Station; Fire Service; Cyclone Shelter /
Cyclone Center (and the layer's typos "Cyclon Shelter", "Cyclone Shellter"; card K2b, owner 24 Dec
2026) by name, `gz_next.shelter_kind`: a shelter named after the school it stands in ("… Govt.
Primary School Cyclone Centre", "… GPS cum Cyclone Shelter", "… H/S (Cyclone Shelter)") is the
**school**, of the school's kind and group, so it is never counted twice; a housing or passenger
shelter name (Ashrayan / Abasan prokolpo, আশ্রয়ণ প্রকল্প, bus, passenger, stand, waiting, jatri chauni,
যাত্রী ছাউনি) is none, even at a school; a name with a disaster word (cyclone and its spellings, flood,
disaster, multipurpose, ghurni, Asrayan Kendro, ঘূর্ণিঝড়, বহুমুখী, আশ্রয়কেন্দ্র, সাইক্লোন) is
`cyclone_shelter` (group `other`), and on these typed rows a plain "shelter", "kendro" or "আশ্রয়" is
enough too; a bare "center" is not ("Mahmudabad Community Center", the one typed row this drops);
any other name ("Watch Tower", "Mujib Killa", a clinic's or temple's name) is not loaded. A bare "Cyclone Shelter" has no core: never a match. A shelter row on the very spot of
another NSDI row (the school that is the shelter, often spelt otherwise: "Antahori Cyclone Shelter"
on "Anteheree Govt. Primary School") is no second name for it and does not mark it
`duplicate_point`; the shelter row itself is marked, and two shelter rows still mark each other.
Every other type ("Government Office":
too vague a name, owner 24 Dec 2026; banks, towers, NGO schools …) is not loaded: no works title
names it as a site, or it says too little. OpenStreetMap's `amenity=shelter` is read by
`shelter_kind(name)` too, but untyped: it is anything from a bus stop to a camp's "Core shelter" (the
export carries no `shelter_type`), so only a disaster word makes it `cyclone_shelter`, and a plain
"Shelter", "Park Shelter", "Scout Shelter center", "Abasan Kendra" or "Health … Center" is `other`.
Of the 291 (24 Dec 2026): 30 `cyclone_shelter`, 76 the school / madrasa / college they name, 185
`other` (all 6 bus / passenger names among them). The core is `etl.inst_core(name, true)`, as for OSM.
Loaded into the scratch build of 23 Dec 2026 (export of 16:27): **136,899 features** (education
97,933 · market 15,179 · health 12,437 · council 10,257 · other 1,093); `generic_name` 9,603 (no
core: "Govt. Primary School"; never a match), `duplicate_point` 465, `outside_bd` 283,
`on_place_centre` 30. NSDI is a **list** for the two-list rule (method 3 below); its positions are
licensed `nsdi-none` (site only, "Licences").
**Clusters after NSDI:** 235,360, of them **4,105 with two or more sources** (176 before): NSDI + OSM
3,189, LGED + NSDI 703, DeshMap pin + OSM 132, LGED + NSDI + OSM 35, DeshMap pin + NSDI 28,
LGED + OSM 14, all three of pin, NSDI, OSM 4. (`duplicate_point` and the pairs step now run with the
point index and nested loops only: with NSDI's points the planner otherwise hashed on the source and
compared every pair.)

**`dghs_loc`** (card K2d, owner 24 Dec 2026: "DGHS coordinates: yes, give read access"): the
positions DGHS's Facility Registry profiles give for its facilities (warehouse
`dghs_facility_location`, W4), a third list for health. `export.sh` copies only rows whose profile
gives a point (`coord_status` 'given') inside a box around Bangladesh, and only `facility_id`, `code`,
`coord_status`, `lat`, `lon`, the coordinate as typed (`coord_text`, for its decimals),
`shared_point`, `point_facilities`, `in_own_district`, `in_own_upazila`, the profile's update date and
the fetch date (docs/DATA.md lists what is left out). `build_feature.sql` joins them to the registry
export (`dghs`, which has no private facilities) on `facility_id`: a point of a private facility
has no row to join and stays out. Kind and names are the registry's (`gz_next.dghs_kind`, from its
`facility_type`: community clinic → `community_clinic`; upazila health complex → `uhc`; union health
/ family welfare centre → `fwc`; any hospital, a medical college hospital too → `hospital`; medical
college → `medical_college`; anything else (offices, training schools) → `health_other`, not a
site). `gz_next.dghs_point_flag` (cases in `test_kind_rules.sql`): a point typed with fewer than three
decimals is no site (`coarse_point`; none on 24 Dec 2026, 454 have three); a point another DGHS
facility of another name shares (within 1 m) is `duplicate_point` (an office's default; 789 public
points); a point within 30 m of the centroid of the union, upazila or district outline it lies in is
`on_place_centre` (5 union, 0 upazila centroids within 30 m). A point in another upazila than the
registry row names is `admin_conflict` (2,028 of the 13,708 public points; it blocks tier A). DGHS's points never count in
uniqueness (the name list `dghs` already counts each facility once), and a pin falls on
OpenStreetMap's point first, then NSDI's, then DGHS's. Between clusters that tie on every score, a
cluster of DGHS's point alone comes last, so an OpenStreetMap + NSDI pair is never lost to a lone DGHS
point of the same facility elsewhere (card K2d's first dry run: 25 works). Licence `dghs-site`: site only, never in the
CC BY file or the API ("Licences").

**`check.sql`** fails the swap when: a source has no licence; a site feature lies outside Bangladesh;
a settlement or waterway, or a name-list row, is `site_ok` or has a geometry; `lged_edu` has no
coordinate gate; `osm`, `nsdi` or `dghs_loc` is marked publishable, `nsdi` lacks its licence code
`nsdi-none` or `dghs_loc` its code `dghs-site`; a `dghs_loc` point has no registry row or no point;
an NSDI name is election-related; the Bangla decoding falls under 84% (above); a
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
rows. Renumbered codes (below) have their own gate `road_code_renumbered`, also off.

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


### Renumbered codes (`road_code_renumbered`, card B5b)

Status: **built · gate off** (`road_code_renumbered`, migration 307; its own gate, apart from
`road_cited`).

- **Why.** LGED's road map in `pub.road` is the 2014 file: it numbers each upazila's roads as LGED did
  then. Titles cite today's codes, and the roads added since moved the serials, so a road cited as
  serial N is often the map's N+k (card B5a, LGED-ROAD-ID: of a seeded 800 refused citations, 29.6%
  found their titled road that way, k from 1 to about 60). LGED's own road list (W5) shows the same:
  the name is the key, the code only says where to look.
- **The rule** (`36_locate.sql`, `bld.road_renum_cand`, `bld.road_renum`). A citation the name check
  or the map refused (`road_name_differs`, `road_name_unchecked`, `not_in_map`, class digit 1-5) is
  looked for again among the map's roads with the same first six digits (upazila prefix and class)
  whose serial is 1 to 60 higher, never a code the record itself cites. It is drawn (P2, medium
  confidence, licence `lged-renum` (site only, "Licences"), `how` = `{method, code, map_code, k, road_name, road_type, length_m,
  checked_by, prefix}`, "LGED's 2014 map numbers this road X+k") only when
  - the title's item that cites the code is clear (`etl.road_item_clear`): the items were cut, or the
    text is one item citing one code. Not when the text lists items and the whole text came back (no
    first item, the citing item names no road, "same road"), and not when the whole text cites two
    codes or more (marks no rule reads, "A.i … ID No. 475074090 … E.i … ID No. 475075322", or glued
    items, "…ID 110204065bMaintenance of …"): on the whole text another item's road agrees;
  - exactly one candidate's name agrees with that item (`etl.road_name_agrees`), and firmly
    (`etl.road_name_agrees_firmly`, `etl.road_name_ends_found`): two of the name's ends are in the
    item, at most one is missing, and never the road's first or last end (the ends before any " via "
    and outside brackets; only a via or a bracket may be missing). A one-end name is too weak when the
    code is not the title's own ("Kutakhali East Para Road", "B.D.R road (East … road)" were other
    roads); so are many-end names agreeing on two ("Zila Parishad(Baikhar)-Champata road" with "… via
    Champatala bazar Road … Sadar Upazila"; "zila", "para", "office", "vill." are not ends), and a
    missing terminus ("Tapamodupur GC-Annadanagar UP Office via Jamtalihat" against "Tapamodhupur GC
    - Brammoni Kunda bazar via Jamtali hat");
  - the line passes every check a cited line passes (not a network, a scattered code only by its
    pieces in the checked upazila, within about 2 km of that upazila and of the union the record
    names).

  Zero or several firm candidates: nothing is added and the citation keeps what it had (P4 at its
  upazila with `road_name_differs` / `road_name_unchecked`). The statuses: `renum_not_a_road_class`,
  `renum_item_unclear`, `renum_none`, `renum_several`, `renum_name_weak`, then the line checks, then
  `road_code_renumbered`. The P4 `road_id_upazila` row is never added beside a renumbered line.
- **The item cut** (`etl.road_item_text`, also used by `bld.wl_road_name`; method 9's
  `etl.road_ends_one_item` keeps the old marks, its numbers are measured with them): besides "(a)", "a)", "(iii)", "1.", it now cuts bare marks before a work word
  (construction, improvement, rehabilitation, repair, maintenance, periodic, routine, emergency,
  development, upgrading, widening, renovation, carpeting): "1 Improvement … 2 Improvement …", "a
  Improvement … b …", "A. … B. …", "A)Periodic", "a. 287825162 - Improvement", "1.Construction",
  "Part-1: … Part-2:", "Part- . A"; not after "&", not inside a word (B5a miss C-691469). Cases in
  `test_rules.sql`.
- **Measured** (dry run 24 Dec 2026 in private schemas `b5b_*` over copies of the live `pub`, main
  559ad54): of 199,882 refused citations, 44,859 (43,519 records) would draw: 44,820 P2 rows, 22,181
  works, 9,934 roads in 259 upazila prefixes; 10,209 of those works have no P1/P2 today (5,512 not
  finished: 4,470 under way, 929 planned, 113 at tender). The rest: `renum_none` 116,639,
  `renum_item_unclear` 20,914, `renum_name_weak` 8,670, `renum_several` 8,304, line checks 367,
  `renum_not_a_road_class` 129. Drawn by cited status: `road_name_differs` 24,179, `not_in_map`
  20,266, `road_name_unchecked` 414. k: 1 5,241; 2 2,954; 3 2,492; 4 1,985; 5 1,649; 6-10 6,944;
  11-20 9,359; 21-40 10,398; 41-60 3,837.
- **Hand read** (gate bar: 100 or more seeded would-draw rows, the line is the road the title names,
  at least 95%, unclear counted as no): 100 rows of the full run, rank
  `md5('b5b-gate-20261224:' || record_id || road_code)`, leaving out the rows read while tuning:
  **98 right, 2 no**. P-1086386 "Improvement of Road from Shinga Muchipara-Jointa Rd. up to Baniargati
  Ramzan Mollahs house road", drawn on "Shinga Muchipara-Jointa Rd." (a branch from it: wrong);
  P-161779 "Improvement of Binerpota Bridge - Rajnagar Madrasa via Khejurdanga Binerpota R&H Rajnagar
  Bazar road", drawn on "Binerpotha R&H to Rajnagar Bazar" (unclear). The tuning reads (three of 100
  on a seeded 3,000-record run, 95 rows shared) ended at 99 right.
- **Effect on the lines drawn today.** The new item cut changes the warehouse line name check
  (`bld.wl_road_name`): of 19,086 agreeing rows, 97 (97 records) no longer agree, because their own
  item names another road; 15 of them read (rank `md5('b5b-wl:' || record_id)`): 12 another road in
  the citing item ("Part-1: Improvement of Dhamura-kangshi Road … [ID:506944039]", LGED "Senerhat to
  kazira road"), 2 unclear (one end shared), 1 a culvert item read as naming a road ("… Upazila Tanore
  Road ID. 181944008": the safe side); re-measured on the 24 Dec `pub`: 97 of 19,092. `road_cited`
  itself does not move (276 citations in both; its gate is off), and nothing drawn today is removed
  by the new rule.
- **Licence `lged-renum`**, not `lged`: the line is LGED's, but the match is DeshMap's reading of a
  code the map gives another number, so (as the card asks) it would stay out of any open file
  until the owner rules (there is none since card ND1); the owner may move these rows to `lged`. `road_named` and
  `road_cited` lines stay `lged`.
- **Not done here.** A rule against branch roads ("Road from <cited road> up to …", both hand-read
  misses) waits for a measurement on a full run. The RSDMS cross-check of the renumbering (LGED's road list against the 2014
  map) is a later card. The gate opens, after migration 307 is
  applied, only through `etl/build/loc_gate_eval.sh road_code_renumbered hand_read_100 <n> <hits>
  "<note>"`.

### Roads of the uncoded upazilas (`road_code_derived`, `road_named_uncoded`, card RD1)

Status: **built · both gates off** (migration 311, not yet applied).

- **Why.** 72,477 of the 2014 file's 383,280 segments have no `road_code`: 88 (district, upazila) units,
  whole upazilas (all of Mymensingh, Kishoreganj, Lakshmipur, Jhenaidah, Panchagarh, Narsingdi, Barguna,
  Pirojpur, Gopalganj, Khagrachhari; Bakerganj, Raiganj, Chauddagram, …). Every such segment has its
  district, upazila and four-digit `lgedcode` (class + serial). Until RD1 `build_road.sql` kept only
  nine-digit codes, so those upazilas had no LGED line at all, and road-titled works there were drawn
  3.5% against 20.9% elsewhere.
- **The roads** (`etl/places/build_road.sql`). One line per (unit, `lgedcode`): 16,496 roads, 9,898
  named, under the key `lged2014:<8 hex of md5(district|upazila)>:<lgedcode>` (never nine digits, so
  never taken for an LGED ID), `code_basis = 'none'`, `unit_district` / `unit_upazila` as the file
  spells them. With `code_basis = 'file'` the 70,377 roads of the file's own codes come out identical
  (every field and line, checked against `pub.road` on 25 Dec 2026).
- **The unit's prefix** (`pub.road_unit`, built with the roads; verdict in step 36). The 2014 code is
  LGED's division digit + district + upazila + `lgedcode`. For each unit: the upazila holding most of
  its segments (a point on each segment inside an upazila outline; segments in a city corporation's
  area, outside every upazila outline, are not counted), its share, and the census prefix: the
  P-code's district and upazila digits, after the LGED division digit the coded units of that census
  division use (one each: Barishal 5, Chattogram 4, Dhaka and Mymensingh 3, Khulna 2, Rajshahi and
  Rangpur 1, Sylhet 6). `etl.road_unit_status` then gives `derived` only when the share is 0.8 or
  more, no road of the file carries the prefix and no other uncoded unit derives it, and the titles of
  works placed in that upazila (P3/P4 rows, not the P4 a code's own prefix gives) cite it most, 20
  times or more and in half their citations or more. `etl.road_code_derived` = prefix + `lgedcode`;
  a derived code the file gives another road is refused, never merged. Road by road as well
  (`etl.road_code_refused`, the reason kept in `pub.road.code_refused`): a road whose line lies mostly
  outside the unit's upazila gets no derived code (`line_outside_unit_upazila`): `unit_share`, the
  length of its line inside that upazila's outline over its whole length, under 0.5. The unit bar
  counts segments, so a unit can pass it while some of its roads lie in the next upazila (the rows the
  warehouse appended on 25 Dec 2026 for four outline-named units have 174 of 2,599 in another
  outline). Such a road still serves method 9 from the upazilas its own line crosses, never from its
  unit's (method 9 never reads the unit).
- **The control** (25 Dec 2026, on pub of that night). The census prefix equals the file's own on 349
  of the 380 coded units. The 31 others: 19 whose number, in the file and in today's titles alike, is
  LGED's own and not the census one (mostly newer upazilas: Ashuganj 41298, census 41233; Sonaimuri,
  Kabirhat, Meghna, Dhanbari …), 11 whose lines lie in an upazila whose titles cite the
  census prefix, not the file's (the file's "Ishwardi" lines lie in Pabna Sadar and its "Faridpur" ones
  in Ishwardi; Matlab Dakkhin, Srinagar, Mahadebpur, Kamarkhanda, Lohagara, Cumilla Sadar,
  Belaichhari, Naniarchar, Balaganj), and Dakshin Surma (three citations). The whole rule run on the
  coded units as if they had none gives 345 a prefix, 336 of them the file's (97.4%); the 9 others are
  of the second kind, where the derived prefix is the one today's titles cite for roads lying there.
  All 19 LGED-numbered units are refused: 18 because the titles cite LGED's number, Matlab Uttar
  because its titles are too few (4 citations).
- **Uncoded units** (same night): 78 `derived` (14,918 roads, 8,633 named), 7 `unit_split` (Amtali
  0.61, Taltali 0.60, Phulpur 0.53, Cumilla Sadar Dakkhin 0.54, Nazirpur 0.75, Mahalchhari 0.74,
  Charbhadrasan 0.77), 2 `titles_cite_another_prefix` (Kamalnagar: titles cite 45174, census 45133;
  Zianagar / Indurkani: 57988 against 57990), 1 `prefix_in_file` (Lohajang: 35944 is the file's
  Srinagar, 100 of its 135 roads would take a file road's number). 1,578 roads stay `none`. The
  hand-over of 25 Dec 2026 (another session, LGED's current road list) gives the same majority upazila
  for all 88 units, shares within 0.01, and the same prefix wherever both give one; it also gave the 5
  split units and Lohajang a prefix, which this bar refuses.
- **Method 1 on derived codes** (`36_locate.sql`, `bld.road_derived_cand`, `bld.road_derived`). A
  citation of a derived prefix (status `prefix_unknown`: the file's roads do not know it) is looked for
  among the unit's roads whose derived code is 0 to 60 serials higher, exactly as renumbered codes
  are (the number only says where to look): the citing item clear, exactly one road whose name agrees
  firmly, the line checks, and the unit's upazila one the record names (P3/P4; a record placed no finer
  than a district is not drawn this way: every would-draw citation of the dry run was in a named
  upazila). On top of the firm check, `etl.road_name_beyond_tag`: a first or last end found only in the
  title's place tags (`etl.title_without_place_tag`: "[Jhenaidah-S]", "under Jhenaidah Sadar Upazila",
  "District: Cumilla", which hold the upazila's or district's own name, the end of many roads) does not
  count, unless two of the name's ends are found without the tags (P-1931249, "Narikelbaria
  GC-Hatgopalpur GC [JHENAIDAH-S]", had agreed with "Jhenidah (Hamdah) to Narikelbaria Gc"). Only here:
  renumbered codes keep the check they were measured with. P2 row: evidence and method `road_code_derived`, licence `lged-renum`, confidence
  medium, `road_code` = the map's `lged2014:` key, `how` = `{method, code, map_code, k, road_name,
  road_type, length_m, checked_by, prefix}`; the page says "LGED's road map … gives the roads of this
  upazila no numbers, so DeshMap looked for the ID among the upazila's roads in the order of the map"
  and never shows the derived number. Statuses: `derived_not_a_road_class`, `derived_other_upazila`,
  `derived_item_unclear`, `derived_none`, `derived_several`, `derived_name_weak`,
  `derived_end_only_in_tag`, the line checks, `road_code_derived`. Rows only while `road_code_derived` is on.
- **Method 9 on these roads** (`52_work_road.sql`). The roads are read with all the others (an end's
  rarity counts titles, not roads, so the file roads' links do not change), but their links enter
  `work_road`, count in `n_roads` and are drawn only while `road_named_uncoded` is on too, and only for
  a work with no link to a road of the file and no drawn line (`bld.wr_link.n_file = 0`): a work the
  file's roads link keeps exactly what it had, so opening the gate takes no line away (the first dry
  run counted 38 works that would have lost theirs to a second link, most of them rightly drawn). Not
  for a title that lists several roads (`etl.road_title_lists_roads`: two road codes or more, or two
  item marks or more; C-186464 lists 10 roads in 6 upazilas) or cites an RHD road or a road division
  (`etl.road_title_rhd`: 16 Galachipa works on "… Road (Z-8804)" were linked to an LGED road):
  statuses `uncoded_title_lists_roads`, `uncoded_title_rhd_road`. While the gate is off,
  `bld.wr_uncoded` keeps the one-road links and what would become of them. The name method
  needs no number, so the roads of refused units serve it as well: it reads where a line lies (its own
  `upazila_ids`), never the unit's label, which is the weak part of a split unit.
- **Two gates, not one**: method 1 here rests on the derived prefix; method 9 on nothing but names, yet
  these roads were never in what `road_named` measured. A wrong prefix must not hold back the name
  links, and the name links' read says nothing about the prefixes. Bar for each: a hand read of 200
  seeded would-draw rows at 95% or more (unclear counted as no) and a Wilson lower bound of 0.92 or more
  (192 of 200; `wilson_lo`, judged by `loc_gate_eval.sh`).
- **While both are closed** nothing public changes: the roads are in `pub.road` but `bld.road_prefix`,
  renumbered codes and `work_road` keep to `file` rows, and the camera tile (`/api/roads`) and open
  reports keep to nine-digit keys (by the key's shape, so a pub from before RD1 reads the same).
  Measured: with the gate closed step 52 gives the 17,818 `work_road` rows and 3,717 drawn works of
  the day's pub in the 233 upazilas these roads touch, row for row.
- **Measured** (dry run of the review's fix round with the per-road rule, 25 Dec 2026, private schema
  over that day's pub; record places from pub, so "has a pin or line" is the final one): 14,540 roads
  derived, 378 refused `line_outside_unit_upazila`. Method 1 on derived codes 10,700 citations (10,493
  records) would draw: **5,647 works**, 5,641 with no pin or line today; k 0: 1,910, 1-5: 2,973,
  6-20: 3,158, 21-60: 2,659. The rest: `derived_none` 23,962, `derived_item_unclear` 4,302,
  `derived_several` 2,377, `derived_name_weak` 1,954, `derived_end_only_in_tag` 209, `road_network`
  91. Method 9: **4,273 works** (all undrawn today; 3,768 on derived roads, 505 on `none` ones);
  refused 864 `uncoded_title_lists_roads`, 31 `uncoded_title_rhd_road`; no line drawn today is lost
  (step 52 replayed with the gate closed and open: the 3,717 drawn works and every `work_road` row of
  a work with a file link are the same). Both: **7,448 works** (7,442 undrawn today). Where both
  reach a work (2,472), they pick the same road for 2,427 (98.2%).
- **The derivation's cheap test**: the name check passes (one road of k 0-60 agrees firmly) for 28.2%
  of the derived-code citations (11,088 of 39,301) against 26.1% when the same rule runs on the file's
  own roads (4,438 of 16,976, a seeded tenth of the coded upazilas' citations, records placed in the
  prefix's upazila). 18 derived units have no named road at all (nothing to check, 0%); over the 60
  with names the rate is 38.0% (per unit p10 25%, median 40%, p90 58%). Low with names: Nikli 13%,
  Lakshmipur Sadar 18.5%.
- **Cost**: the candidate search reads about 536,000 (citation, road) pairs with `road_name_agrees`,
  about 5 minutes on one core; method 9 about 30 s more.
- The gates open, after migration 311 is applied, only through `etl/build/loc_gate_eval.sh
  road_code_derived hand_read_200 <n> <hits> "<note>"` (and `road_named_uncoded`); the reads are drawn
  from `bld.road_derived` (status `road_code_derived`) and `bld.wr_uncoded` (status
  `uncoded_gate_off`), seed `rd1-read-<date>`.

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

Status: **built** (see "Method 3 as built": `gazetteer_a` on from the recorded hand read, `gazetteer_b` off). Fixtures:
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
| B | `s_name ≥ 0.75`, type compatible, `u = 1`, in one of the record's upazilas (added after the independent check), and inside the named union **or** corroborated | P1, `site_gazetteer`, confidence medium |
| C | best `rank ≥ 0.5` but not unique, up to 2 km outside the named union, district-only, or type only compatible | `pub_next.loc_candidate` for the agent (current works only); **shown as a hint, not placed** (`pub.place_hint`, below) |
| — | anything else | nothing; the record keeps what it has |

**Since card K2 (23 Dec 2026)** tiers A and B place a pin only under the two-list rule ("The two-list
rule", after "Method 3 as built"); a tier A or B match from one list alone is treated like tier C:
a hint, not placed.

**After matching:** a typed P1 within 150 m wins and records `corroborated_by = feature_id`; more than
500 m apart, the typed row stays, the match is dropped and logged in `bld.loc_conflict`. A match
outside the union its own text names ("… Clinic at Narottampur Union", the point 13.6 km out) is
dropped and logged (`refused_outside_union_text_names`), read as the check "pins more than 2 km from
every union their text names" reads it; it is not moved under the named union as a warehouse pin
within 2 km is (refresh of 25 Dec 2026: 3 of 222 matched points whose text names a union). A feature
matched by records whose cores differ or whose texts name different unions is dropped for all of them
(`shared_point` for features). A feature matched by more than 5 works of different years is listed
for a person to read.

### Method 3 as built (L2, 12 Dec 2026)

Status: **built** · gates `gazetteer_a` **on** from 24 Dec 2026 (two-list pins only; see "The two-list rule"), `gazetteer_b` **off**, `gazetteer_lged_coords`
**off** (owner decision 7). Code: `etl.site_phrase`, `etl.site_kind_re` / `etl.site_kind_at` /
`etl.site_kind_of`, `etl.site_generic_words`, `etl.site_weak_words`, `etl.inst_core`, `etl.inst_marks`,
`etl.site_type_match`, and step 36's decisions `etl.m3_name_cap`, `etl.m3_village_corroborates`,
`etl.m3_tier`, `etl.m3_refused_xy_drops` (00_rules.sql,
cases in test_rules.sql); the matcher in `36_locate.sql` after method 1; the back-test
`LOC_EVAL=1 etl/build/build.sh --only 36` + `pnpm loc:eval [--record]` (`scripts/loc-eval.ts`,
`src/lib/loc/eval.ts`); the page's words `src/lib/loc/how.ts` (`gazetteerLine`); the dotted ring
`src/lib/map/images.ts`.

**Records.** Never an R1 kind (an award, order or project of the sources that give no site), as for
method 10: `bld.m3_rec` leaves them out, so they are neither pinned nor sent to the readers (24 Dec
2026: the first nightly with `gazetteer_a` on pinned six World Bank contracts and failed its R1 check).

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
- **Added in the fix round (L2-fix, 16 Dec 2026; each a case in `test_rules.sql`)** after the
  independent check, the school audit and the hold-out: more landmarks - a kind followed by lane /
  goli / pond / more (crossing) / via (a pond right after the kind word is the institution's own -
  "Rampur Jame Mosque Pond", "… Kali Mondir Pond", "… মসজিদ পুকুর" - and is read as the site: review
  of L2-fix), a Bangla road title (থেকে, হতে, পর্যন্ত, রাস্তা, সংলগ্ন, পাশে …),
  a name after "near" / "beside" / "in front of" / "behind" / "opposite" (also "Near At"), a clause
  whose text back to the last item mark says "from … to" (a drain's end); a name made **only of
  common words** (`etl.site_weak_words`: Bari, Para, Pablic, Durga, Kali, Baitul, Noor, Uttar,
  Dakshin, Moddho, Bazar, Gram …) is read as **weak** (new column `weak`; compared by consonant
  skeleton too, so "Bitul" and "Baitul", "Nur" and "Noor" are one word - review of L2-fix) and placed
  only when no other feature of the record's upazilas, of any kind, shares its core or skeleton
  (`bld.m3_weak`; before the review it was not read at all); "High", "Secondary" or "Junior" in a school's name
  sets the level (and "Primary"); an upper-case name before "&" and a kind glued to a word
  ("northRngps &") make a list; an office or other building of no kind read here as a second site
  ("… Hospital and District Seed Certification Agency office"); list marks without brackets ("a … .b
  …"), with one bracket ("i) … ii) …") and numbers glued to words ("House2 Water …", when two or more);
  an item of a list must name a kind, not only a name. A record is whole (`all_items`) only when no
  landmark, weak name beside a strong one, or second site sits beside the institutions read.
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
  hospital, up_office, upazila_complex, cyclone_shelter; Bangla kinds (বিদ্যালয়, মাদ্রাসা, মসজিদ, মন্দির,
  বাজার, হাট, ঘাট, কমিউনিটি ক্লিনিক, আশ্রয়কেন্দ্র …) with Bangla generic and stop words.
- **Cyclone shelters** (card K2b, `etl.site_shelter_re`): cyclone shelter / centre and the spellings
  titles use ("Cyclon", "Chayclon", "Selter", "Shalter"), a flood, disaster or multipurpose shelter,
  "Ashroy Kendro", ঘূর্ণিঝড় / বন্যা / দুর্যোগ / বহুমুখী আশ্রয়কেন্দ্র, সাইক্লোন শেল্টার. Never a bare
  "shelter" (passenger shelters, shelter homes, the Mujib Borsho shelter housing project) and never
  আশ্রয়ণ. **A shelter in a school is the school**: "Rampur High School (Multipurpose Cyclone / Flood)
  Shelter", "Rampur GPS cum Cyclone Shelter" and "Rampur High School Category C-4 Cyclone Shelter"
  (a shelter after any school of its clause) give the school's row only; "Monkhali Cyclone Shelter cum Primary
  School" gives one row, the school's kind with the shelter's name. So a school-cum-shelter is
  matched as a school (education group), against school points and school-named shelter points
  alike, and a work is never counted twice. "Rampur Cyclone Shelter" alone is `cyclone_shelter`
  (core "rampur"); "Cyclone Shelter at Kutubdia" has no name and gives nothing; "Nabipur Cyclone
  Shelter Road" is a road landmark. `cyclone_shelter` matches only `cyclone_shelter` features.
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
first four consonants of the union's names. Added in the fix round: names whose **distinguishing
words** differ (`etl.inst_marks`: girls / boys, technical, model, pilot, zilla, academy, ideal,
middle (moddho), central, old, new, cadet, cantonment, laboratory, residential, railway, police)
score 0.7 at most - a look-alike for uniqueness, never a match ("Rangpur Zilla School" is not
"Rangpur Academy", "Dokkhin Moddho Char Nowabad" not "Dokkhin Char Noabad"); the feature's village
corroborates only when it is not the institution's own name (the LGED survey gives most schools their
own name as village).

**e. Tiers as designed** (A: `s_name` ≥ 0.9, same kind, inside the named union or, for an
upazila-placed record, the upazila, `u` = 1, no flag and no `admin_conflict`; B: `s_name` ≥ 0.75, a
fitting kind, `u` = 1, no flag, in one of the record's upazilas (added in the fix round:
corroboration never takes a match outside the place the record has), inside or corroborated; C: rank
≥ 0.5; else none). Not unique is its own
decision (`not_unique`). **The point** of an accepted cluster: its OpenStreetMap point, else a
DeshMap pin, else the LGED survey's - and a record whose point would come from the survey gets no
row while `gazetteer_lged_coords` is off.

**f. After matching** (production): a feature matched by records naming different cores or different
places is dropped for all; a typed pin of the same work within 150 m keeps its row and gets
`corroborated_by` (only while the tier's gate is on), any other pin or line of the work wins and the
match is dropped, over 500 m logged in `bld.loc_conflict`; coordinates typed in the work's records
that a pin check refused count the same way, never corroborating (fix round: "… Jame Mosque
[Latitude …]" would have been pinned 1.7 km from its own typed point) - but only when the refused pair
lies outside the record's upazilas; inside them it is logged, not acted on (review of L2-fix: about 43
strong matches, in the named union with a name score ≥ 0.97, were dropped otherwise); a multi-site record that lost a part is
dropped whole; features matched by more than five works of different years are listed in
`bld.m3_busy`. Rows: P1, evidence `site_gazetteer`, method `gazetteer_a` / `gazetteer_b`, source
`gazetteer`, confidence high / medium, `feature_id`, licence of the point's source (`ODbL-1.0`,
`public_record`, `hdx-other`), role `site`, place = the feature's union (else upazila), `how` =
`{method: gazetteer, tier, phrase, part, parts, feature: {id, name_en, name_bn, kind, source,
source_title, year}, area: {place_id, tier}, alike_place: {name_en, name_bn}, n_alike_in_upazila,
sources, corroborated, village_in_title, s_name}`.

**Agent items (L4-c, handoff 44).** Tier C goes to method 7 as `task 'site'` items in
`pub_next.loc_candidate` (payload `PayloadSchema`, `gz_snapshot` = `etl.m3_item_version()`, a rules
version): one record per work with no P1/P2 row, every part at tier A, B or C and at least one at C;
places are the parsed unions (P3) and upazilas (P4) with their ancestors; per part up to 8 candidates
(one per cluster, best name first, the tier's best cluster always in). Step 50 keeps current works'
items and orders them by `etl.loc_priority`. With `LOC_EVAL=1` the back-test queries (one part only)
go to `pub_next.loc_backtest` with `truth.m` (metres from the typed point to each candidate); the
work's own pins and same-title pins are left out of candidates, names and `same_place`.
**Not built:** not-unique queries as agent items; "a feature matched by more than five works" is only
listed, not read.

**Shown as a hint, not placed (card PH, 17 Dec 2026, handoff 45).** No reader session has run (no
yes on its cost), and no back-test can certify tier C (typed pins of one institution agree within
150 m only 63-81% of the time). So the work page shows the possibility instead: step 51
(`etl/build/51_place_hint.sql`) writes `pub_next.place_hint` from the kept items, best three
places per institution by name (`n_places` says how many share the name), with only the words the
page shows; a point only for a source without a coordinate gate (OpenStreetMap) or with its gate on
(`gazetteer_lged_coords` for the LGED survey: named, never drawn, while it is off); another work's
typed pin (`deshmap_pin`) is a link to that work (`other_work`), never a point. DGHS's facility
coordinates (`dghs_loc`) give no hint at all (`etl.hint_source_ok`, card K2d, coordinator ruling 24 Dec
2026): 9% lie more than 5 km from a same-name OpenStreetMap / NSDI point, so they count only as half of
a two-list pair; the DGHS registry's name (`dghs`) still names the facility. The page says the
place is not checked and the work is not placed there; the work keeps its shading, badge and
geometry (`src/lib/loc/hint.ts`, `src/components/work/PlaceHint.tsx`). Nothing of it was ever in the OCDS file or the API (both gone since card ND1). Build of 17 Dec (pub_next): 2,746 works with a hint; OpenStreetMap 1,901 works (2,458
places, all with a point), LGED survey 695 works (1,103 places, no point), DeshMap pins 250 works
(307 places, all linked to a work).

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
common name ("Baitul Noor", "Howlader Bari", "Sakrail Central") in a place the text reads too wide.
Some reader faults the first runs showed were fixed before this measurement (a union read from the
institution's own name, "School" as a whole core, consonant skeletons that collide, "Brahman Bazar
Union" read as a market); **others were not, and this paragraph first said the failure was "not a bug
to fix by tuning" - the independent check showed that was too strong (see j)**: names of common words
only ("Bari", "Pablic", "Durga") matched at tier A, and distinguishing words ("Moddho", "Technical",
"Girls") were dropped. The last row of the table is the ceiling: two typed pins of
one named institution agree within 150 m only 63-81% of the time (72.0% of 225 pairs when the full
names are identical, not only the cores), so no rule can be certified at 97%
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
"moddho" as a name word, "secondary" in the name setting the level); they were made in the fix
round (j), and the audit was not re-run: a new one is needed before either gate could open.

**j. The fix round (L2-fix, 16-17 Dec 2026)** made the fixes listed in a, d, e and f (each a case in
`test_rules.sql`: 575 pass) and changed the page's words: they no longer say "the only {kind} of
that name", but "the open datasets DeshMap uses have no other {kind} of that name in {place}" ("দেশম্যাপ
যে খোলা তথ্য ব্যবহার করে, তাতে … এই নামে আর কোনো … নেই"), since uniqueness is measured only there
(the gazetteer maps a small share of mosques and temples). Measured once after the fixes
(`LOC_EVAL=1 etl/build/build.sh --only 36`, `pnpm loc:eval`, not recorded: the numbers do not pass).
The base moved: the 12 Dec run read the build of that day, this one the live build of 16 Dec (step 36
ran on views of `pub`, since the nightly had swapped `pub_next` in), so the test set is 20,634 works,
not 20,965.

| | before (12 Dec) | after (17 Dec) |
|---|---|---|
| tier A, shown points: cases, within 150 m, Wilson low | 755, 64.9%, 61.4% | 670, **68.1%**, 64.4% |
| tier A, within 500 m, median error | 74.7%, 34 m | 77.6%, 28 m |
| tier B, shown points: cases, within 150 m, Wilson low | 102, 52.9%, 43.3% | 84, 53.6%, 43.0% |
| tiers A and B: misses over 1 km | 155 | 120 |
| disagreement (typed pin and match > 500 m apart) | 25.3% | 22.4% |
| same core word for word, 3+ words, in the named union | 60, 91.7% | 57, 91.2% |
| the truth against itself (core of 1 / 2 / 3+ words), within 150 m | 63% / 67% / 81% | 67% / 66% / 80% (120 / 94 / 73 pairs) |
| fixture: one institution read, right (bar 0.85) | 150, 0.947 | 149, 0.953 (recall 0.780 both) |
| hold-out (scored again; the round fixed two of its faults, so no longer blind) | 50, 0.840 | 47, **0.872** (recall 0.724 → 0.707; road landmarks read as a site 2 → 0) |
| production: records / works at tier A or B | 21,577 / 11,607 | 20,108 / 10,788 |

**What limits it, measured:** tier A does not clear 97% (Wilson low 64.4% against 95%), and gazetteer_a
stays off. The faults the independent check found were real and fixing them moved tier A by 3 points
and cut the far misses by a fifth; it cannot move it much further, because the truth it is measured
against is itself no better: two typed pins of different works that name the same institution in
the same union agree within 150 m in 66-80% of 287 pairs. Tier A (68.1%) now sits at that ceiling.
The 120 misses over 1 km were not read by hand this round; their names show the two shapes g found:
one mosque's two typed pins kilometres apart ("Duosuo Dakkhin Para Jame Mosque", C-130500 and
C-2689320, each the other's truth, 1,830 m apart), and common names a wide place can hold twice
("… Durga Mondir", "Gaousul Azam Jame Mosque", "Baitul Moriom Jame Mosque"). A back-test on typed pins therefore cannot certify method 3 at 97%, whatever the
reader does; what could is an independent truth for schools (EIIN with coordinates) or the hand
audit of 200 school matches (90.5% before this round, not re-run), with the bars and the LGED
licence (open decision 7) for the owner to rule on.

**The review's round (17 Dec 2026)**, after the numbers above and not measured (step 36 was not run
again; the first full build after the merge measures it): a mosque's or temple's own pond is read
(a few more sites, within about 100 m of their pond); a refused typed pair inside the record's
upazilas no longer drops a match (about 43 more at tier A or B); weak names compared by skeleton and
placed when unique in their upazila (up to about 173 more unique sites, some now `not_unique` that a
spelling let through); step 36's four decisions became functions with cases in `test_rules.sql`
(585 pass); recomputed on the 17 Dec tables in a rolled-back transaction, they give the same count
in every tier.

### The two-list rule (card K2, 23 Dec 2026)

**Owner, 23 Dec 2026:** a P1 pin from method 3 only when **two independent lists** put a fitting
institution within 150 m of each other; a match from one list alone is an "about here", never a
pin. LGED's school layer is a name aid only (its points never place anything; `gazetteer_lged_coords`
stays off). Generic names never count. The rule covers every method-3 match, including
OpenStreetMap-only matches (none was live: both gates are off, so no live pin turned into a ring).

**The lists** (`etl.m3_point_list(source_id, ext_ids)`, cases in `test_rules.sql`): `osm`; `nsdi`
(the Survey of Bangladesh's points, gazetteer "nsdi" above), and an OpenStreetMap point whose source
tag says it was copied from the Survey of Bangladesh counts as NSDI, not as a second list;
`dghs_loc`, DGHS's facility coordinates (W4, card K2d, "dghs_loc" above). No list: LGED's survey and OpenStreetMap points copied from it, DeshMap's own typed
pins (`deshmap_pin`: this database's own placements), and the name-only BANBEIS / DGHS registries.

**How step 36 applies it.** After the tier is decided as before, a lateral join (`x`) looks in the
best cluster's candidates for a point on a list that has, among all the query's candidates, a
**witness** on another list within 150 m; both must fit the title's kind (they are candidates),
score `s_name ≥ 0.75`, sit in the search area, and carry none of the flags `on_place_centre`,
`duplicate_point`, `outside_bd`, `large_area`, `generic_name`. The pin is then the witness pair's own
point (OpenStreetMap first), never a mean of the two. `bld.m3_judged` gains `two_list`, `lists`,
`witness_id`, `witness_source`, `witness_m`; `bld.m3_accept` takes tier A or B **and** `two_list`;
`how` gains `lists` (the two lists) and `second` (`{source, m}`: the witness's list and its distance).
A part at tier A or B from one list alone becomes a reader item like tier C, and so the work page's
"the title names this place" hint (step 51).

**"About here" in precision terms.** No new precision grade exists, and none is added: the smallest
honest form is the existing **place hint** (`pub.place_hint`, card PH). The work keeps its own
P3/P4 place, shading and precision badge; the page names the institution, says it is not checked,
and may draw its point as a hint, never as the work's place. CLAUDE.md's location-honesty rules
stand unchanged: only P1/P2 is a pin or line.

**Checks.** `etl/check/reconcile.ts`: "matched pins without two lists within 150 m" (every
`site_gazetteer` row must have two different lists in `how.lists` and `how.second.m ≤ 150`) and
"matched pins with an LGED-survey point (a name aid only)", both must be 0.

**Measured (dry run, 24 Dec 2026 00:30, private schemas over the live pub and a scratch gazetteer
with NSDI; gates forced on in the copy only).** Production parts (works):

| tier | two lists | one list only |
|---|---|---|
| A | 5,380 (2,952) | 51,296 (27,074) |
| B | 145 (79) | 6,119 (3,444) |
| C | 113 (63) | 21,342 (11,948) |
| not unique | 4,093 (2,462) | 33,300 (18,027) |

- Every two-list A/B pair is OpenStreetMap + NSDI: 5,525 parts, mean 41 m apart, median 38 m.
- One list only, A/B (hints, no pin): NSDI 42,516 parts (22,681 works), OSM 8,109 (4,445), LGED
  survey 6,039 (2,986), DeshMap pins 751 (459).
- Accepted (every part of the work, each its own feature): **3,812 parts, 3,810 records, 2,083
  works** (tier A 2,039, B 44); **1,396** of them have no pin or line today. By kind: repair and
  maintenance 1,087 works (602 new), school and college buildings 640 (640), health buildings 76
  (7), water and sanitation 80 (50), electricity 76 (18), vehicles and equipment 59 (32), markets
  23 (23), religious 19 (18), other buildings 11 (2), consultancy 7 (0), other 5 (4). By stage: under
  way 1,521, planned 398, completed 131, tender closed 23, cancelled 8, open 2. By the institution
  the title names: secondary schools 573, UHCs 528, colleges 429, hospitals 273, primary schools 125,
  school-and-college 56, markets 44, madrasas 25.
- **Hand read of 100 accepted pins** (seeded sample; about 80 institutions): 99 right, 1 wrong: a
  numbered list with no space after its numbers ("1Ren.of … 2Ren. of …") read as one market; it is
  the only title of that shape among the accepted. 99/100 is a Wilson lower bound of 94.5%: the
  card's 95% for one list is not the bar here, and no gate opens on a hand read.
- The back-test on typed pins can no longer measure method 3: of 20,983 back-test works only 1
  reaches a two-list point (typed pins are almost all mosques; NSDI has no mosques).
- Gold holdout (after the K2 re-base, aggregates only): `gazetteer_a` 15 placed, 15 right, Wilson
  79.6%, recall 5.7%; `gazetteer_b` 0 placed. Neither meets the back-test bar of migration 300 (n < 300).
- **Owner ruling, 24 Dec 2026:** `gazetteer_a` opens on the hand read instead (migration 306: a hand
  read of 100 or more accepted two-list pins, at least 97% right). Recorded: 100 read, 99 right (tier A
  97 of 98, tier B 2 of 2; the miss: a numbered list of markets written without spaces, read as one
  market). `gazetteer_b` keeps its bar and stays off: 2 read pins prove nothing.
- Live compound pins (method 10) with an NSDI point of the same kind group within 150 m: 10,555 of
  33,596 works (any kind: 16,589). The two-list rule is not applied to compounds; see handoff 60.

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

## Method 6 — RHD roads on RHD's own map (card K7)

Status: **built · gates off** (`rhd_package`, migration 308; `rhd_stretch`, migration 300). Since W8 the
warehouse copies RHD's own GIS, so the OpenStreetMap `ref` plan is dropped. Two copied tables
(`src.rhd_work_package`, layer PMP_All, with a package number; `src.rhd_road_line`, the 2025 field road
layer, N/R/Z road number with start and end km chainage). Step `etl/build/37_rhd.sql` judges RHD
records (organisation "Roads & Highways", no award or order family, no project kind) into
`bld.rhd_pkg_judged` and `bld.rhd_km_judged`; a row reaches `bld.record_place` only through an open
gate. Both are P2 lines, confidence medium, source `rhd_gis`, licence `rhd-gis` ("Licences").

**6a, package stretches** (`rhd_package`, evidence `rhd_package`). The record's package number,
normalised by `etl.rhd_package_key` (lower case, spaces dropped), equals a
`package_key` RHD draws. The line is the union of that package's drawn parts; `feature_id` is
`rhd_pkg:<key>`. Refused: a purchase, a record of a work already drawn (`record_has_pin_or_line`), a
package with no drawn part or only some parts drawn (`rhd_package_not_drawn`,
`rhd_package_partly_drawn`), one spanning several RHD divisions, one whose roads are not the road
numbers the title gives (`rhd_package_road_differs`), one whose chainage runs more than 1 km outside
the km the title gives, or whose title has km figures that cannot be read (`rhd_package_km_differs`:
RHD's map of works has whole roads drawn for a work on a few km of them; since K7b also km in the title
over 1.5 × the package's chainage + 2 km, so a garbled "km 0-999" cannot loosen the match), one drawn
under half or over twice (+1 km) its own chainage length (`rhd_package_length_differs`, K7b), one more than 5 km from the buying office's
district (`rhd_package_outside_division`), and one more than 2 km from the record's own union or
upazila or 5 km from its district (`rhd_outside_place`). Gate: a hand read of every would-draw row
(or a seeded 100), "the line is the road work the title names", ≥ 97%, unclear counted as no.

**6b, km stretches** (`rhd_stretch`, evidence `road_stretch_rhd`).

1. The title names exactly one RHD road number (`etl.rhd_road_nos`: N, R or Z and digits, "N-3",
   "R 211", "Z1047"; not "Tower-2"). Several numbers: `rhd_several_roads`. A road by name only gets
   nothing (left open).
2. The title gives km (`etl.rhd_km_ranges`): "Km 12+500 to 14+000", "Ch 1200 m - 2400 m", "12th km",
   "12th & 13th km", "from 4.5 km to 6 km". An ordinal km N is the stretch (N−1 … N km). A reading that
   runs backwards or cannot be closed is `unclear` and refuses the record (`rhd_km_unclear`); a bare
   length ("3.00 km portion"), a year or a brick size is no km. Since K7b **every range of a list is
   read**: the ranges after a "ch" or "km" range, joined by "&", "and", a comma or a space, take its unit
   ("Ch: 15.300 to 23.000 & 39.900 to 43.000 km", "km 12-15 and 22-25"); four unitless digits are metres
   ("Ch. 0000 to 0500"). A list read only in part is `unclear`, never drawn as if it were the whole
   work: a figure whose unit cannot be told ("Ch 41 900m"), a range left unread right after one read
   ("… & 7+00 to 8+00"), two ends with a landmark between ("Ch.0000 Kajla to Ch. 7600"), ordinals
   joined by "to" outside a km group. Road numbers: N1 is never N10; a lower-case letter takes a dash
   or no gap ("z-1034", "n8"), never a space alone ("yea r 2025").
3. The road's field segments, in chainage order, give the line. A segment wholly inside the stretch is
   taken whole; a cut uses `ST_LineSubstring` on the segment, **oriented from chainage**: the
   segment's end nearer the previous segment (or farther from the next) is its start km. No neighbour,
   ends that do not decide (less than 50 m apart in the two readings, or farther than 500 m from any
   neighbour): the cut is not made (`rhd_segment_unclear`). A segment whose drawn length differs from
   its chainage length by more than 15% is not cut either. A segment drawn under half its chainage
   length is a sketch, not the road (62 of 3,507): a work on it is refused, whole or cut
   (`rhd_segment_short`, K7b). Every range of a list must give a piece of line (else `rhd_segment_unclear`).
4. A band of `etl.rhd_band_m` = `max(300 m, 1.5% of the km)` each side, clamped to the road's ends.
   Refused: the km beyond the line (`chainage_beyond_line`, 50 m slack), a stretch over a gap in the
   segments (`rhd_km_gap`), longer than 20 km with the band, summed over the ranges (`rhd_km_too_long`;
   the nightly check sums the stated ranges the same way, with 100 m a range for the clamp), more than 5 km from the
   buying office's district (`rhd_stretch_outside_division`), outside the record's own place
   (`rhd_outside_place`, as 6a). **One work, one RHD line** (K7b): a work whose would-draw records of a
   method give different lines (another package, another road or km list) is refused
   (`rhd_records_differ`), and a work 6a draws is not drawn again by 6b, whichever record.
5. Calibration, the gate's test (`bld.rhd_landmark`): accepted one-range stretches of at most 1 km
   whose title puts a place in brackets right after the km ("290th Km (Keranihat)") are matched to the
   one gazetteer market, bus station, ghat, settlement or village of that name nearby; the distance from
   the stretch (without the band) to it gives the median and the share within the band. Gate:
   landmark median < 1 km and a hand read of 200 (or of all, if fewer) ≥ 95%.

`place_id` of both is the upazila, city corporation or district under the middle of the longest piece
(none: `rhd_outside_bangladesh`). In `work_place` an RHD line is its own `same_key` row (the package
or the km range), so two stretches of one road in one upazila stay two lines. `how` = `{method,
package_no, roads, n_parts, division}` (6a) or `{method, road_no, road_name, ranges, band_m}` (6b),
shown by `src/lib/loc/how.ts` (`loc.how.rhd.*`).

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
  flag, never from LGED's school survey (`lged_edu`, nor an OpenStreetMap point whose `source` or
  `source_name` tag says LGED; owner 23 Dec: a name aid only, card K11c), never a feature the title
  names only as a landmark of a line or area work (`etl.loc_landmark_only(kind, title)`,
  `loc_agent_rules.sql`, card K11e: a river-bank protection (left, right or both banks), an
  embankment or polder work with a chainage (places are named after polders and embankments), or any
  work whose title has "road", an RHD road number and a chainage passes the market, school or mosque
  it names, whatever its kind; a power line, feeder or transformer job, or a khal dredged, only when
  the feature is a market (`market` or `growth_centre`), since such a job
  at a health complex is at it; a drain, shed or toilet "at X Bazar" is at the market and keeps its
  pin; 8 of the 10 wrong audits of the full reading, 25 Dec 2026, were this; validate.ts still
  accepts the pick, so the sheet and every answer's hash stay as they were), lying inside the record's
  best place: for a union (P3) in it or within 2 km of its outline, for
  an upazila (P4) in it; never a feature agreed for records whose best places differ (the shared-point
  pin check, run here since step 36 never sees these rows); a multi-site work whole or not at all;
  tested on mock tables in a rolled-back transaction by `loc.int.test.ts`, which also showed the
  earlier guard placing a feature 5 km outside the named union); a direction is `etl.loc_agent_directions()`
  (`start_end` +1 / -1), which L3's stretch cut in step 36 reads while `agent_direction` is on.
- **Validators** (`src/lib/loc/validate.ts` + test): the hash is in the current candidates (else
  **stale**, nothing else checked; drop the line); the pick is one of *this file's* candidate ids or a
  word; the picked candidate's type is not ruled out, it is `site_ok`, inside the search area,
  unflagged, not from LGED's school survey (`lged_edu`, flagged or not: a name aid only), not named
  as another kind (below), and has the institution's name (`s_name ≥ 0.5`, `PICK_NAME_FLOOR`) whatever reason is
  given (before the fix round `two_sources_agree` carried a candidate of another name); a refusal
  names the rule broken but not a hidden score; `coarser_place_id` is one of the record's places or their ancestors and only with
  `coarser`; the reason goes with the pick (sheet rule 6) and holds on the facts:
  `only_candidate_in_union` exactly one candidate inside the named union and it is the pick;
  `village_matches` the pick's village as whole words in the work's texts; `two_sources_agree` another
  source shows the pick; `name_and_type_match` kind exact and either `s_name ≥ 0.6` or one of the
  pick's names is the phrase's whole name respelt (`sameNameRespelt`: equal Latin consonant
  skeletons of the whole names, the rules of `public.dm_skel`; equal numbers, read as numbers; equal
  words of three letters or fewer, unfolded, so "(Ka)" is not "(Kha)"; a phrase core of three
  consonants or more, as method 3 asks of the core skeleton; and no other candidate of the exact kind
  with `s_name ≥ 0.9`. Method 3 scores an equal core skeleton 0.9, but a generic word spelt two ways,
  "Dakhil" / "Dhakhil", keeps the cores apart; the whole-name test is not stricter than the core test
  by itself, hence the four extra conditions, found in review: "Aralia" / "Aral", "Kodalpur-2" /
  "-5", "(Ka)" / "(Kha)", a second point beside a perfect match);
  `type_mismatch` some candidate's kind is not exact, or some candidate's own names say another kind
  (`namedAsOtherKind`: a school, college or madrasa word, in English or Bangla, also glued to the
  word before, "Degreecollege", "উচ্চবিদ্যালয়", and none of the phrase's: "… Girls High School"
  listed as a college, for a women's college; such a candidate is never picked, whatever the reason);
  `road_landmark_not_site` the text names a road;
  `names_differ` no candidate a reader could pick (`pickable()`: all the pick checks above but the
  name) of the exact kind with `s_name ≥ 0.95` inside the named place, so an item whose only
  same-name candidate is an LGED survey point can be answered (K11b); `several_alike` two or more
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
The items exist since L4-c (handoff 44): step 36 writes the tier C site items, step 50 keeps those
of current works with their priority, and a `LOC_EVAL=1` build writes the back-test items to
`pub.loc_backtest` (later builds carry them over). `multi` is the site items of works naming several
institutions; no step writes `stretch` items yet (L3).
Batch, from the main checkout with the settings loaded:

```
BT=pub.loc_backtest                 # the back-test items (step 36, LOC_EVAL=1 builds)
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

## Method 9 — road named in the title (`52_work_road.sql`, card 1a)

Titles name the road far more often than they cite its code ("Improvement of Dharla bridge-Awliarhat
G.C. Road"). Method 9 links such a work to the LGED roads of its upazila whose name the title writes.
The link is listed (the camera, card 1b: "works whose title names this road") and, since card K1,
**drawn** when it is the work's one road and nothing finer places the work (below). It is kept
in `pub.work_road` beside the works already drawn on a road line (basis `mapped`), so the reader needs
one table.

- **Ends** (`etl.road_ends`): the road's name split where `road_name_agrees` splits it (`to`, `via`,
  `-`, brackets, `/`, `,`), each part `dm_norm`'d, generic words (the shared list, plus the
  `dm_norm` spellings that list misses: `schul`, `ofice`, `moskue`, `primari`, `gobt`, `ujr`,
  `upajila`, `riber`, `utar`, `culbert`, `highwai`, `para`, `zila`, GC/GCC/RCC), bare numbers and
  one-letter initials removed, the rest run together; kept when 5 letters or more. "Dharla
  bridge-Awliarhat G.C. Rd." → `dharla`, `awliarhat`. Roads with fewer than two ends are left out.
  A part naming a union, a ward or a pourashava ("Salmara U.P", "Kurigram Pourashava", ইউপি, ওয়ার্ড,
  পৌরসভা; whole words only, so "Edwardpur" keeps its end) is no end at all (card K1 review, 23 Dec
  2026: a union's name is rare enough among the upazila's titles to count, so a title naming the
  work's union and a village linked the road between them), **unless it names the office building**
  (card K1b): "Noapara UP office", "Kalikapur Union Parishad", "… UP Complex", "… U.P. Bhaban",
  অফিস, পরিষদ, ভবন. That is a point on the road, which LGED names roads by; the part keeps its end
  with the admin and building words taken out ("noapara").
- **Rare** (`etl.road_end_rare`): an end counts only when it is in at most 3% of all the upazila's
  work titles (every work, not only those in scope; at least 1, so in a tiny upazila an end must be in
  one title only). The upazila's, a union's or a big bazar's name is in many titles and never counts.
- **Link**: two different rare ends of the road found in the title run together
  (`etl.road_title_key`; an end inside another found end counts once, `etl.road_ends_in`), and, when
  the title lists several items, both in one item or both in the heading before the first item
  (`etl.road_ends_one_item`, with the item split of `road_item_text`). The heading is never read with
  an item: it is mostly the union or the scheme ("Daulatpur Union : (1) … (3) … Doshpaika …"), and
  read with each item it added 12 links, all wrong. No spelling tolerance.
- **Scope**: `nature = 'works'`, not cancelled, not a purchase, `work_type` road, bridge_culvert or
  repair_maintenance, with an upazila.
- **Roads**: the file's own (`code_basis = 'file'`); the uncoded upazilas' roads only while
  `road_named_uncoded` is on as well (method 1 "Roads of the uncoded upazilas").
- **Table** `pub.work_road` (record_id = the work's anchor record at build time, work_id, road_code,
  ends, n_roads, basis `named` | `mapped`; PK record_id + road_code). `ends` is counted the same way
  on every row, a `mapped` link the rule does not find included (any work type; 0 when its title
  holds none of the road's rare ends). Rebuilt each night only: works
  the hourly update adds wait for the next build.

Measured on a copy of pub (20 Dec 2026): 36,746 candidate pairs; 36,256 after counting an end inside
another once; 35,126 after the one-item test. 40,225 links: 30,866 `named` (26,540 works, 11,674
roads) and 9,359 `mapped` (4,260 of them the rule finds too). The step takes about 2 minutes
(`dm_norm` over 700k titles is most of it). **Hand read** of 50 named links with `n_roads = 1` (seed
`dm-c1a-road-named:`): 47 right, 1 wrong (a clinic title naming the union and a hat that are also a
road's ends), 2 unclear (a road with the same two ends by another way) = 94%. Of 10 works with
`n_roads > 1`, 3 name two roads rightly; most others are one right road plus sibling roads that share
two of its ends, so a reader should prefer `n_roads = 1` or the link with the most ends.

**Drawing (card K1, 23 Dec 2026).** While the `road_named` gate is on, step 52 turns a `named` link
with `n_roads = 1` into one `work_place` row: P2, evidence and method `road_named`, licence `lged`,
confidence `medium`, source `title_text`, role `site`, listed under the upazila. The line is the
road's pieces that touch the work's upazila (the scattered rule of method 1). No row when:

- the work already has a P1/P2 row (`has_pin_or_line`: the step only makes a work finer);
- the only record is an R1 one;
- the road is a network (10 pieces or more, or longer than the title's stated length allows:
  `road_network`);
- no piece is inside the upazila;
- the work has union rows and none is within about 2 km of the line (`road_far_from_union`);
- or the gate is off.

The row replaces the work's P4/P5 rows of that upazila and district and keeps its union (P3) rows;
`work.best_precision` becomes 2. `how` holds `road_name`, `road_type`, `length_m` (rounded),
`n_ends` and `ends`: the parts of the road's name the title writes, in the name's spelling
(`etl.road_end_names`). The page shows them as "The title names A and B; LGED's road between them is
… The line is that road inside … upazila." Tiles give the line basis `named` (`bs`). It is drawn
thinner than a road the record gives, in the same colour and dashes (docs/DESIGN.md "Road lines").
It is not written to `record_place`: the record's place is what it states, and the road is DeshMap's
reading of its title.

Measured on a copy (`pub_k1`, 23 Dec 2026, the pub of that night, the same copy run with the rules
before and after the review fix). Before the fix: 30,863 `named` links (26,542 works), 22,375 drawn.
The first hand read (20 rows, seed 0.23): 13 right, 4 right for one item of a title that lists several
(one under "A. i" item marks, which the item split does not read), 2 doubtful, 1 wrong ("Salmara
UP"). **After the fix: 27,203 `named` links (23,780 works); of the one-road links 20,328 drawn**,
210 `road_network`, 32 `road_far_from_union`. 2,504 of the earlier drawn works drop, and 457 are new
(their other road links went with the admin ends, leaving one road); none moved to another road.

| Stage | Works |
|---|---|
| under way | 9,719 |
| completed | 8,640 |
| planned | 1,750 |
| tender closed | 160 |
| tender open | 59 |

By work type: road 18,672, bridge_culvert 1,582, repair_maintenance 74. Every drawn work has
`best_precision` 2 and no other P1/P2 method.

**Hand read after the fix** (20 fresh rows, seed 0.77): 16 right, 3 right for one item of a
multi-item title, 1 doubtful (Islampur–Paina Bazar–Mollarhat on the road Hasnabad–Mollarhat via
Paina Bazar), 0 wrong. **The fix's cost:** of 8 dropped works read, 7 were right ("Noapara UP office
to Bhimpur GC road" is LGED's own road the title names) and 1 doubtful; 1,036 of the 2,504 have a
"UP office / Parishad" part. Not done: dropping ends equal to a union's name of the upazila (1,400
drawn works have one; of 8 read, 6 right, 2 wrong where the title names "… Union" as the work's
place), so it is not safe as a rule.

**Union offices back (card K1b, 23 Dec 2026).** An admin part that names the office building keeps
its end (above). Measured on one copy with the three rule sets in private schemas: strict (K1
review) 27,203 `named` links and 20,328 drawn; **K1b 28,776 links (24,923 works) and 21,143 drawn**
(210 `road_network`, 37 `road_far_from_union`). Of the 2,504 works the strict rule dropped, 1,018 are
drawn again; 19 more are new, and 222 drawn under the strict rule are no longer drawn (a regained
office end gave them a second road, so `n_roads > 1`); none moved to another road. By stage: under
way 10,097, completed 8,966, planned 1,851, tender closed 164, tender open 65; by work type: road
19,412, bridge_culvert 1,646, repair_maintenance 85. **Hand read** (seed 0.31), 20 of the returned
rows: 17 right, 2 partly (one item of several; a road named by its UP offices where the title names
the RHD and GC ends of the same stretch), 1 wrong (a school's road "under Shabajpur UP" on the road
"Dhobra hat–Shahabajpur UP Office"): 18 of 20 with partly as half, over the bar of 17. 10 drawn
overall: 9 right, 1 wrong (an RHD road, Z-7054, on an LGED road whose two ends are one place written
twice, "Patgati (Tungipara)").

## Method 10 — compounds (`etl/gz/build_compound.sql`, `37_compound.sql`, card K4)

Most of PWD's ~164k works are inside a government compound the title names: "Renovation of the
District Jail", "Repair of Circuit House", "Boundary wall of Sonagazi Upazila Health Complex",
"… at Bangladesh Secretariat". The compound is located once and every work naming it gets a P1 pin
there (evidence `site_compound`, basis `compound`, badge "এই চত্বরের ভেতরে" / "Inside this compound";
the pin has the dotted ring of a matched pin). The pin marks the compound, not a building in it, and
the "how we know" line says so.

**The compounds** (`gz.compound`, kind group `compound`; built by the gz runner after the features,
checked by `check.sql`):
- **Kinds.** Per district: `dc_office` (deputy commissioner's office, collectorate), `judge_court`,
  `jail`, `circuit_house`, `police_lines`, `district_hospital` (district, sadar or general hospital).
  Per upazila: `uhc` (health complex), `upazila_parishad` (the parishad complex). Per name:
  `medical_college` (its own name is the words before "medical college"). `named`: the hand-kept
  Dhaka compounds of `etl/gz/compound_named.tsv` (names and patterns only, no coordinates: the
  Secretariat, the Parliament, the Supreme Court, DMCH, the national institutes of health, Rajarbagh Police Lines, Palashi Colony, …).
- **Fits** (`etl.compound_feature_kind`, `etl.compound_rest`): an OpenStreetMap site whose name makes
  it the kind, and whose name holds nothing but generic words and the names of the places it lies in
  (a district compound: the district's, its sadar upazila's or city corporation's names, so
  "Kaliakair General Hospital" is not Gazipur's district hospital). Never "proposed" or "old".
- **Exactly one.** The fitting features of a kind in its district (upazila; for a medical college,
  district and name) must form one cluster (members within ~300 m: an outline and its point). Two
  clusters: `rejected`, "ambiguous", and nothing is placed there.
- **Geometry**: the cluster's largest outline, else its point; the pin is the feature's own point, or a
  point on the surface of an outline over gz's 5 ha site limit (up to 1 km²). Never an admin area.
- **Reader.** `etl/gz/compound_review.tsv` (compound, feature, accepted | rejected, reason) holds the
  reader's decisions; a reviewed compound has `checked_by = 'reader'`, the rest `rule`. An accept
  holds only while the reviewed feature is the one the rule chooses.
- **Licence**: `source_id = 'osm'`, `licence = 'ODbL-1.0'` on every row; shown on the site, left out
  of open files by the licence rule (`src/lib/loc/licence.ts`).

**The matcher** (step 37, before the agent step; `etl.compound_hits`, `compound_refusal`,
`compound_multi_site`, `compound_lead_ok` in `00_rules.sql`, cases in `test_rules.sql`):
- **Records**: not an R1 kind (an award, order or project of the sources that give no site: the
  first build with compounds pinned 62 World Bank, AIIB and BPPA awards); no pin or line yet, on
  the record **or any record of its work** (`m10_work_drawn`:
  `40_work_place.sql` keeps every record's rows, so a compound pin would sit beside the work's typed
  pin or road line); a site work type (not road, bridge, embankment); not a purchase.
  Read: the title and the three location texts (work location, the lot's location, the location as
  printed).
- **Phrase**: a kind's phrase, or a named compound's pattern (a kind phrase inside a named one's is
  the named one's). Refused: next to it ("near", "opposite", "from … to"), named after it ("Jail
  Road", "Circuit House Mosque", "Jail Khana Jame Mosque": a place of worship a few words after the
  phrase; a school or college up to two words after it, "Collectorate Public School"), being built
  ("construction of new circuit house", "the proposed construction of the … Medical College
  Hospital": it may stand elsewhere), a residence ("DC's bungalow"; a house or hostel *at or in
  another place* "of" or "under" the compound, "hostel in Bakshi Bazar under Dhaka Medical College";
  the MP hostel), another officer's office ("Deputy Commissioner of Taxes"). A residence refusal
  holds for the record even when another phrase (the location text repeating the owner) is live.
  The compound's own hostels, messes, rest, pump and guard houses are inside it and stay.
- **District**: the record's P3-P5 places (its text or lot), else its buying office's district; two
  districts: nothing. In Dhaka (D-18) the area is the city (both corporations) unless the record
  names an upazila — PWD's Dhaka divisions work in the city.
- **Candidate**: an accepted compound of the phrase's kind in that district whose point lies in the
  record's area (its upazilas plus ~500 m, else the city or the district). The word before the phrase
  is a name of the compound's place or a plain word ("repair of"). An upazila's compound: the word
  before is that upazila's name, or the record names exactly that upazila. A medical college: the
  words before the phrase end with its name.
- **Refused whole**: a title of several sites ("different offices", "and other locations", or a
  numbered or lettered list "(1) … (2) …", "A. … B. …",
  whose items are often at different places); a text naming another district,
  or (for an upazila's compound) another upazila of the district; a text (title, description, the
  location texts) naming a union none of whose namesakes lies within ~2 km of the compound
  (`other_union`: "… at Zinari Union Health & Family Welfare Center … in Hossainpur Upazila Health
  Complex" is the union's centre, not the complex). The name is matched as the L1 check of a pin
  far from its named union matches it. Added 23 Dec 2026 (K4d) after the first build with
  compounds failed that check: 15 pins, 24 records of 56,956 refused.
- **One compound only**: every live phrase has a candidate and all candidates are one place (within
  ~300 m). Two places, or a phrase with no candidate, or a work whose records give two places:
  nothing.
- **Row**: P1 at the compound's point, its place the current union or pourashava (else upazila or
  city, else district) under it — never a dissolved pourashava or a converted union, `method = 'compound'`, `feature_id`, `licence`, `how`:
  `{"method":"compound","phrase":"District Jail","compound":{"id":"cmp:jail:D-…","kind":"jail",
  "name_en":…,"name_bn":…,"feature_id":"osm:w…","source":"osm","outline":true},
  "area":{"place_id":…,"tier":"district","district_id":…}}`. Only while the gate `compound` is on.
- **Back-test**: the same reading of records that have a typed pin, the pin left out; a compound more
  than 500 m from the pin is a conflict (`bld.m10_conflict`). The tables `bld.m10_*` keep every
  phrase, candidate and decision.

- **Speed**: each record's area is a key (its upazilas, the city, or its district) and each distinct
  area's geometry is built once (`bld.m10_areas`); the word lists are split once (`m10_ws`, `m10_tw`).
  The step takes about 5 minutes on the full build. It does nothing (and says so) until `gz.compound`
  exists, i.e. until `etl/gz/run.sh` has built it.

**Measured** (23 Dec 2026, private build `k4` from the 23 Dec nightly, rules as in the branch after
the fix round):
- Compounds accepted: 571 (dc_office 34, judge_court 21, jail 33, circuit_house 12, police_lines 19,
  district_hospital 47, uhc 244, upazila_parishad 57, medical_college 83, named 21); 18 rejected.
  The 300 serving most works were read by hand before acceptance: 308 reader decisions in all,
  299 accepted and 9 rejected (among them Bhumi Bhaban: two buildings go by the name).
- Records accepted: 56,956 of 116k read, for **33,673 works** (Housing and Public Works 29,566,
  Health 3,198, others 909; under way 23,938, planned 6,664, completed 2,659, other 412).
- First round (seed 0.423): 57,410 records, 33,970 works, 96/100. The fix round took away
  (records/works): the residence rule 334/259, the school rule 60/31, several sites 65/48,
  being built 1/1; the work-level "already drawn" guard 0 in this build (kept: it holds the
  rule). The reviewer's wider residence pattern (any house, hostel or mess "of/under" the
  compound) refused 1,029 accepted records, mostly hostels and messes on the compound's own
  campus, and was narrowed to the form above.
- Hand reads of 100 random accepted records, each with a fresh seed: seed 0.871 on the rules
  before the last refusals, **92 right** (misses: lists of several sites, houses away from the
  compound, a proposed new hospital, a temporary campus); the refusals above were added for those
  misses, then seed 0.517 on the final rules, **98 right** (Wilson lower bound 93.0%; both misses
  doubtful: a temporary campus, a barrack "in front of" a college; doctors' quarters of a hospital
  counted right).
- Typed back-test (work level: records whose work has a typed pin, against the nearest of them):
  4 records matched, 0 conflicts. Four is too few to measure a 5% conflict share well.
- Gold set: dev 6 placed, 6 right (of 265; recall 2.3%); holdout, run once in the first round:
  7 placed, 7 right (of 273), recorded as eval `gold:holdout`. Too few to judge the gate.
- Gate `compound`: opened on 96/100, closed on 92/100, open on the 98/100 read of the final rules.

## Method 11 — LGED urban schemes (`37_lgcrrp.sql`, card LG1)

Status: **built · gate off** (`lgcrrp_scheme`, migration 310). LGED's urban programme (LGCRRP, 339
pourashavas and city corporations) shows, for every scheme of every package, the line or marker the
town's engineer drew. The site closes on 31 Dec 2026; the warehouse copied it once, on 25
Dec 2026, into `public.lgcrrp_scheme`, and DeshMap copies that frozen table to `src.lgcrrp_scheme`
(docs/SOURCE.md). Owner's ruling (decision 12, 25 Dec 2026): match by package number, draw a scheme
only when it passes the three-part check. Licence `lgcrrp-mis` ("Licences"); source `lgcrrp_mis`;
confidence medium; basis `typed` (the source's own drawing of the record's own package, as RHD's).

1. **Records.** e-GP records (not an R1 kind) whose package number `etl.lgcrrp_key` reads (prefix,
   town, year, kind, number, suffix: "LGCRRP/ Testpur Pourashava/2022-2023/W-05" is
   LGCRRP|TESTPUR|2022-23|W|5) with a prefix two letters or fewer from LGCRRP (`etl.lgcrrp_prefix_ok`).
2. **The match** (`bld.lgcrrp_key_match`): the record's key equals a copied package's (`exact`); or
   e-GP wrote no kind and the copy has one package of that town, year and number (`kind_missing`);
   or the town is spelt one or two letters apart (5 letters or more), the one such e-GP key, and the
   copied schemes' contracted amounts add up to an e-GP contract value of the key within 1%
   (`town_spelling`; without that amount check it is not used). A work's records that match two
   copied packages refuse the work (`lgcrrp_records_differ`).
3. **The check**, per scheme drawing (`etl.lgcrrp_verdict`, in order): the engineer ticked it correct
   (`lgcrrp_not_marked_correct`) and every point is in Bangladesh's box (`lgcrrp_outside_bangladesh`);
   the whole drawing, every line (`st_covers`, not a few vertices: since the review of LG1) and
   every marker, lies inside one upazila or city corporation of the work's P3/P4 rows (not the
   office's territory; the upazila may be the buying office's own, evidence `office_upazila`, for
   114 of the works it would draw; none: `lgcrrp_no_upazila`, none holding it all:
   `lgcrrp_outside_upazila`); where a length is stated and a line drawn, the drawn length is 0.8 to
   1.25 of it (`etl.lgcrrp_length_ok`; `lgcrrp_length_differs`). Then the site's district for the
   scheme agrees with that upazila's district (`etl.lgcrrp_district_agrees`, BBS spellings;
   `lgcrrp_district_differs`): six town names stand in two districts and the key has none.
4. **Then the rules every drawn place keeps**: a work already drawn by any of its records (a P1/P2
   row from steps 30-37 before this one) is left as it is (`record_has_pin_or_line`); a purchase is
   not drawn (`purchase`: 20 works, mostly street-light extensions, whose type says goods); a marker
   is a pin only alone (`lgcrrp_several_markers`), never for an item that is not a site
   (`lgcrrp_marker_not_site`, `etl.lgcrrp_marker_not_site`: E&S safeguard items, a subproject's
   mechanical or electrical works, site facilities and signboards) and never within 30 m of a
   place's centre (`point_on_place_centre`, rule 3); a line of repeated points with no length is no line
   (`lgcrrp_line_empty`). Method 9 (step 52) does not draw over these rows: it draws only
   works with no P1/P2.
5. **Rows.** Each passing scheme is its own row under the work, never one merged shape: a line is P2
   (`st_multi` of the engineer's lines, `place_id` the upazila that held it), a lone marker P1
   (`place_id` its union or pourashava in that upazila, else the upazila); `feature_id`
   `lgcrrp:<scheme_id>`, so step 40 keeps one row per work and scheme whichever record gave it.
6. **Photo tier** (`etl.lgcrrp_photo_tier`, a second, independent signal): the distance from the
   drawing to the engineer's nearest photo position: A within 100 m, B no photo position, C 100 to
   500 m, D farther. The gate's `threshold.tiers` names the tiers drawn: `["A"]` (migration 310);
   B, C and D are measured in `bld.lgcrrp_judged` and need a read of their own before a migration
   names them.
7. **What the scheme's own name says** (rules a to e since the first read failed, g and h since
   the second, j to m since the third, when a line is drawn only on positive agreement; each fails
   closed and has its own status, after `point_on_place_centre`, in the order j, a, d, g, k, h, l,
   m, e):
   a. *Length in the name* (`etl.lgcrrp_name_m`, `etl.lgcrrp_read_m`, `etl.lgcrrp_name_length_ok`;
      `lgcrrp_name_length_differs`): the length the name states, read from its chainages from zero
      (the copy has lost every dash and plus: "Ch. 0.00300.00m" is 0+000 to 0+300), its totals
      ("Total Length 147.00m", "L 25.00 m"), its links and branches ("Link 90m", "Branch 0.0060.0,
      0.0030.00"), several parts summed; since the second read (a2) also sections not from zero,
      end − start, where the dash-less run splits one way only (`etl.lgcrrp_read_section`: "Ch.
      250420m" is 250–420, 170 m; "Ch 10.00 to 50.00", "Ch550Ch700"), and a lone "Ch 300m" (three
      digits at most, the name's only chainage, no "at", "from", "upto", "starting" around it);
      since the third, a bracket after the word ("Ch. (0.00621.00 m)", "ch(00170m)"), a plain
      "Length 372.00 m" (twice or more only for a name of as many pieces), and "(Road Safety Work)"
      names no road beside a drain. A line is refused when its drawn length disagrees
      (`etl.lgcrrp_length_agrees`, since the third read: outside 0.85 to 1.15 of it, the readers'
      15%, or for a length under 40 m more than 5 m and more than half of it off; it was 0.8 to
      1.25 or 10 m), and when its chainages and its total differ and neither agrees with the drawing
      (`etl.lgcrrp_name_lengths`, `etl.lgcrrp_name_split_ok`). A name whose length cannot be read
      reliably refuses nothing here (but see rule l): a position ("at Ch 140.00m"),
      a run that splits more ways than one or is itself one number ("Ch 1250.00", "Ch.2090"), a
      total that does not restate its chainages, a road and a drain each with a length (they run
      side by side and the drawing may follow either), any number not read.
   b. *Unit* (`etl.lgcrrp_unit_is_length`; `lgcrrp_marker_count_unit`): a stated length whose unit
      is not metres or kilometres is no length (`stated_m` empty), and a lone marker whose unit is
      a count is not one site. Part 3 still compares the figure as stated, whatever its unit, so a
      count unit never turns a length that differs into "not stated". Today's units: Meter, Kilometer or none, so it refuses nothing yet.
      (Rule f, a marker outside its town's polygon, was measured and not built: no clean cut.)
   c. *A marker with no single place* (`etl.lgcrrp_marker_not_site`, extended;
      `lgcrrp_marker_not_site`): "different / various / several / multiple places, locations,
      areas, spots, points, sites, wards, roads, mohallas", "as per (the) (site) list", two or more
      wards (`etl.lgcrrp_name_wards`), "all wards", "N nos ward", "ward a to b", and a plural item
      (markets, drains, roads, lights, meters, tube wells, toilets, culverts, dustbins, poles,
      lamps) with no site word (at, near, beside, in front, opposite, adjacent, behind, inside);
      since the second read, any name of two pieces or more (rule g); since the third, a count of
      two items or more at two chainages or more ("Box culvert work 02nos … at ch.460.0m
      ch,1790.0m"). Since the third, `etl.lgcrrp_name_wards` reads a ward pair that lost its dash
      ("Ward No 0103") as two wards.
   d. *Scattered parts* (`lgcrrp_scattered_parts`): a line whose pieces fall in clusters more than
      300 m apart, or whose name lists two or more wards, is drawn only when an engineer's photo
      lies within 100 m of each cluster (of each piece, for the ward trigger; since the third read,
      for the ward trigger each separate part also needs a photo of its own, as in rule g).
   g. *Several pieces, not enough lines* (`etl.lgcrrp_name_pieces`, `etl.lgcrrp_pieces_ok`;
      `lgcrrp_pieces_not_drawn`): the pieces the name lists, counted conservatively (when in doubt,
      several): lettered or numbered sub-items ("(a)", "A)", "A. … B.", "(i)", "(1)"; one alone is
      the scheme's own number), stretches "… to …" (not a number to a number, not "up to", "next
      to" and the like), chainages from zero (each separate piece has its own zero; a section not
      from zero goes on along the same road), lengths "L 25 m", two places "in front of" or
      "opposite", or one such (or "near", "at") naming "X and Y". A link, branch or connecting road
      joins the road it serves and adds no separate piece; a road and its drain with one length
      each run side by side: one piece. A line of p ≥ 2 pieces is drawn only when the drawing has
      at least p separate parts (pieces that touch, within 2 m, are one part) and an engineer's
      photo within 100 m of each part (the name's length is rule a); a lone marker of p ≥ 2 is
      refused by rule c. Since the third read each part needs a photo of its own: every photo
      position counts for the one part it lies nearest, so one photo at the joint of two roads
      places one of them (two roads in wards 2 and 6, one photo).
   h. *The title's own length* (`etl.lgcrrp_title_items`, `etl.lgcrrp_text_m`,
      `etl.lgcrrp_title_item_m`, `etl.lgcrrp_title_length_ok`; `lgcrrp_title_length_differs`): the
      work's complete texts are cut into items at their own marks; the item holding most of the
      scheme's distinctive words (two at least, half of them, and two more than any other item;
      items tied for most must state the same length; from texts of two items or more, or any
      text when the package has one scheme) gives the length it states, read with its dashes
      ("Ch 0+00-1+550 m" is 1,550 m; ranges, links, "Length = 785m", "(93m)"; not read when a
      figure or chainage is left over, a range goes on with "+", or a link has no length of its
      own); since the third read only items of the scheme's own work (`etl.lgcrrp_work_word`: a
      drain's items, not the road's along the same lane) or of none are weighed, and "(Ward 6)" broken across a line is
      no item mark. A line of one piece is refused when its drawn length disagrees
      (`etl.lgcrrp_length_agrees`).
   (Rule i, a sibling check on the names near the drawing, was measured and not built: 3 of 20
   seeded flags looked like real confusion; docs/handoff/81.)
   j. *An item that is no site* (`etl.lgcrrp_line_not_site`; `lgcrrp_line_not_site`), for lines as
      rule c's first part is for markers: the "E&S Safeguard" sector or sub-sector, environmental
      or social management works, general site facilities, signboards, safeguards, mechanical and
      electrical works. Also when the name ties the item to one road ("… road (Ch 0.00500)
      (Environmental Management Work)"): the road's own item draws the road.
   k. *Separate pieces* (`etl.lgcrrp_separate_ok`; `lgcrrp_separate_pieces`): a line drawn in more
      separate parts than its name lists pieces (one named road in six separate bits) is refused.
   l. *No length witness* (`etl.lgcrrp_witness`; `lgcrrp_no_length_witness`): a line is drawn only
      when a length independent of the drawing is read, the name's (rule a) or, for a scheme of one
      piece, its title item's (rule h), and every one read agrees (rules a and h). The stated
      length is no witness: the site fills it from the drawing.
   m. *A sibling's length* (`etl.lgcrrp_witness_m`, `etl.lgcrrp_sibling_length_ok`;
      `lgcrrp_sibling_length`): when another scheme of the package (its name's or stated length)
      or another item of the work's complete texts gives a length nearer the drawn one than the
      scheme's own nearest witness, and that witness is more than 5% off, the drawing may be the
      sibling's: refused. (Siblings of the same length, a road and its drain or two lanes of one
      locality, cannot be told apart by length: measured, not built; docs/handoff/81.)
   e. *Not in the work's text* (`etl.lgcrrp_name_words`, `etl.lgcrrp_words_found`,
      `etl.lgcrrp_text_lists_items`, `etl.lgcrrp_not_in_title`; `lgcrrp_not_in_title`): the name's
      distinctive words (four letters or more, not generic work, place or unit words, not the
      town's) are looked for in all the work's titles and descriptions (the same word, one letter
      apart, or inside the text with spaces and marks taken out). A name with three or more such
      words and none found is refused when the work has a complete text that names its items: a
      title under e-GP's 500 letters or a description under its 2,000, with three distinctive words
      of its own and no count of unnamed items ("14 Nos RCC road").

`how` = `{method, scheme_id, scheme_name, town, package_no, sector, drawing (line | marker),
stated_m, drawn_m, length (agrees | not_stated), photo_tier, photo_m, parts, parts_drawn, copied}`,
shown by `src/lib/loc/how.ts` (`loc.how.lgcrrp.*`): who drew it, where, the day DeshMap copied it
(the site is gone, so no link), the three checks ("it lies inside {place}": the place the row is
listed under, which holds the whole drawing), the nearest photo ("on it" under 10 m), and, when the
package lists schemes not drawn for this work, how many (`parts` the package's schemes,
`parts_drawn` this work's drawn ones). `scheme_name` is left out (`etl.lgcrrp_name_shown`) when it
holds a number shaped like a coordinate (two digits, a point, four or more: the site's chainages
lose their dash, "Ch 00.0019.50m"; the nightly check refuses any such `how`) or a cut-out phone
number ("[removed]"); the line then names the package only. Tables: `bld.lgcrrp_sch` (schemes with key
and photo distances), `bld.lgcrrp_pkg`, `bld.lgcrrp_rec`, `bld.lgcrrp_key_match`, `bld.lgcrrp_pair`,
`bld.lgcrrp_work`, `bld.lgcrrp_judged` (every (work, scheme) pair with a drawing: `verdict`, the
three-part result, and `status`, what became of it).

**Gate** `lgcrrp_scheme`: a fresh read of 200 would-draw (work, scheme) pairs, seeded
(`etl/build/lgcrrp_sample.sql`: seed string in the file, order `md5(seed:anchor_record_id:scheme_id)`,
kept as `bld.lgcrrp_sample`), "the drawing is this work's site", unclear counted as no: precision
≥ 95% and Wilson lower bound ≥ 92% (192 or more of 200), recorded with
`etl/build/loc_gate_eval.sh lgcrrp_scheme hand_read_200 200 <hits> "…"`, which judges `wilson_lo`
since card LG1. The sample shows the reader the work's title, office and value, the scheme's name,
town, sector, stated and drawn length, the checks, the photo distances, the package's scheme count
and how many are drawn, the nearest LGED road (500 m), gazetteer place (1 km) and village (3 km)
by name and metres, and the union or pourashava holding it; never a coordinate. (DeshMap holds no
OpenStreetMap road lines.)

**First read: 188 of 200, failed** (25 Dec 2026, seed `lg1-lgcrrp-read-20261225`, two blind agent
readers, a pair right only when both say so; the bar is 192). Not recorded; the gate stays closed.
The twelve not-right pairs: a stated length the name contradicts (4), a lone marker for work with no
single place (2), one scheme bundling scattered lanes (3), a scheme not in the work's complete
title (1), and two singletons. Rules a to e (part 7) came from it; they refuse 8 of the 12 and 5 of
the 188 right pairs (docs/handoff/81). The second read is a fresh sample out of the first:
`-v seed=lg1-lgcrrp-read2-20261225 -v tbl=lgcrrp_sample2 -v exclude=bld.lgcrrp_sample`, with the
name's length, the line's parts and widest gap, the photo-per-part result, the title agreement and
completeness, and the metres outside the town's pourashava or city polygon.

**Second read: 190 of 200, failed** (25 Dec 2026, seed `lg1-lgcrrp-read2-20261225`, two new blind
agent readers, a fresh sample out of the first; no pair called wrong, 10 unclear). Not recorded.
Its causes: one drawing for a name of several pieces (5), lengths that disagree inside the record
(2: a section not from zero, the title's own chainage), sibling confusion (3). Rules a2, g and h
came from it; they and a to e refuse 7 of the 10 and 8 of the 190 right pairs, and 9 of read 1's
12 and 14 of its 188 right (docs/handoff/81). The third read is a fresh sample out of both:
`-v seed=lg1-lgcrrp-read3-20261225 -v tbl=lgcrrp_sample3 -v exclude='(select anchor_record_id,
scheme_id from bld.lgcrrp_sample union all select anchor_record_id, scheme_id from
bld.lgcrrp_sample2)'`, with the name's piece count, the separate parts and the title item's length.

**Third read: 184 of 200, failed** (25 Dec 2026, seed `lg1-lgcrrp-read3-20261225`, two new blind
agent readers, out of samples 1 and 2; 2 called wrong by both, 14 unclear). Not recorded. Refusing
on a contradiction the parser happens to read was not enough: each fresh sample found lengths it
did not read, and the readers' 15% was tighter than the 0.8–1.25 band. Rules j to m and the
changes to a, d, g and h came from it: a line is drawn only on positive agreement. With a second
review's fixes, and together with the earlier rules, they refuse 13 of read 3's 16, 11 of read 1's
12 and 8 of read 2's 10, and 29, 60 and 49 of the right pairs (184, 188, 190); kept: read 1 128
right and 1 not, read 2 141 and 2, read 3 155 and 3 (docs/handoff/81). Left: a name that mixes two title items, and nearby names of a
sibling's locality (no rule).

**Fourth read, the last (pre-registered before the read, 25 Dec 2026).** Three reads failed: 188,
190 and 184 of 200. The fourth is the last: **400** pairs, seed `lg1-lgcrrp-read4-20261225`, out of
the would-draw set after rules j to m, excluding every pair of samples 1 to 3 (`-v n=400 -v
seed=lg1-lgcrrp-read4-20261225 -v tbl=lgcrrp_sample4 -v exclude='(… bld.lgcrrp_sample union all …
bld.lgcrrp_sample2 union all … bld.lgcrrp_sample3)'`, kept as `bld.lgcrrp_sample4`, with the length
witness, its length and the nearest sibling length). Two blind readers; a pair is right only when
both say right. The bar is the same rule, precision ≥ 0.95 and Wilson lower bound ≥ 0.92: **380 of
400**, recorded as `etl/build/loc_gate_eval.sh lgcrrp_scheme hand_read_400 400 <hits> "…"`. The
reading standard: *a line is right when the scheme is an item of this work, nothing contradicts its
position, and every length the title or the name gives for it is within 15% of the drawing*. If
read 4 fails, method 11 ships with its gate closed, and the gate stays closed.

**Read 4 failed (25 Dec 2026): 376 of 400** right by both readers (0.940, Wilson lower bound 0.912;
the two readers alone 385 and 378). No pair was called wrong and no length contradiction was found;
the 24 not-right pairs are doubts: every nearby name belongs to a sibling item of the same package
and nothing of the scheme's own is near (12), a link road in the scheme's name is not drawn (3), a
marker whose item is not in the title, differs in kind or covers two places (3), a road-safety
section row of an item (2), the ward differs between the scheme and the title (2), a chainage
position drawn as a length (1), a main road and its links under one chainage (1). Nothing was
recorded. **Method 11 is parked: the gate `lgcrrp_scheme` is closed and stays closed; there is no
fifth read on this evidence.** Half of the doubts are about which of two neighbouring items a
drawing belongs to, which text rules cannot settle; opening the method again needs another kind of
proof (for example a second source for the item's position) and the owner's word.

**Dry run** (25 Dec 2026, private schemas against the pub of 25 Dec, gate closed; card LG1's
handoff, docs/handoff/81): 2,637 of 2,880 copied packages match a record (2,620 strongly); 2,770
works; 7,244 drawings; 6,305 pass the three parts in 2,435 works (2,434 not drawn today); photo tier
A 4,802 drawings in 2,028 works; with the gate open (tier A, after rule 4) it would draw 4,714
(4,473 lines, 241 lone markers) in 1,997 works; after rules a to e, 4,323 (4,102 lines, 221
markers) in 1,889 works; after a2, g and h, 3,983 (3,767 lines, 216 markers) in 1,790 works;
after j to m (positive agreement), 3,041 (2,826 lines, 215 markers) in 1,549 works, 2,611 of them
outside samples 1 to 3. 137 drawings of 46 works
fail part 2 only because step 40 moves those works out of a Sadar upazila after this step runs
(their records name the Sadar; the pourashava lies in another upazila): open.

## Gates

`app.loc_gate` (one row per gate key above, seeded **closed** by migration 300; `method_no` is the
method's number here, 0 to 11: migrations 302, 304 and 310 widened the check for methods 9 `road_named`, 10 `compound` and 11 `lgcrrp_scheme`, and the
column comment in migration 300, "0 … 8", predates it) and `app.loc_gate_eval` (every measurement: test set, `n_eval`, `n_hit`, precision, Wilson lower bound,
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
| `road_code_renumbered` | 100 or more seeded would-draw rows read by hand, the line is the road the title names, ≥ 95% (unclear counted as no; migration 307, card B5b) |
| `purchase` | 200 read by hand ≥ 97% |
| `gazetteer_a` | since 24 Dec 2026 (owner ruling, migration 306): a hand read of ≥ 100 accepted two-list pins, ≥ 97% at the institution the title names. Before: within 150 m ≥ 97%, Wilson lower bound ≥ 95%, ≥ 300 test matches, disagreement ≤ 5%, and the hand audit of 200 school matches ≥ 95%; the typed-pin back-test cannot measure two-list pins (typed pins are nearly all mosques) |
| `gazetteer_b` | ≥ 95%, lower bound ≥ 92%; audit of 200 ≥ 95% |
| `gazetteer_lged_coords` | the owner's ruling on the HDX LGED layer's licence, recorded as an `owner_decision` eval (migration 301); no measurement opens it |
| `chainage_stretch` | on stretch works that also have a typed pin, the pin within the stretch + 100 m in ≥ 95% |
| `chainage_direction` | on roads whose direction a typed pin + chainage shows, ≥ 95% right |
| `bridge_on_map` | audit of 200 ≥ 95% |
| `rhd_package` | a hand read of every would-draw row, or a seeded 100, ≥ 97% "the line is the road work the title names", unclear counted as no (migration 308) |
| `rhd_stretch` | landmark calibration median < 1 km (`bld.rhd_landmark`); audit of 200 (or all, if fewer) ≥ 95% |
| `lgcrrp_scheme` | a fresh seeded read of 200 would-draw (work, scheme) pairs (`etl/build/lgcrrp_sample.sql`), the drawing is the work's site, ≥ 95% and Wilson lower bound ≥ 92%, unclear counted as no; draws photo tiers `["A"]` (migration 310) |
| `agent_site`, `agent_direction` | back-test on works whose answer is known (typed pin within 150 m; known zero end) ≥ 95%, lower bound ≥ 92%, ≥ 50 accepted; audit ≥ 95% with `unsure` counted as not right (lower bound ≥ 92% for sites), ≥ 30 audited; the two readers disagree on ≤ 15% of ≥ 50 items |
| `citizen_confirm` | moderated; two approved yes, no approved no |
| `road_named` | 50 named links with `n_roads = 1`, read by hand, ≥ 90% (unclear counted as no), ≥ 50 read (migration 302) |
| `road_code_derived`, `road_named_uncoded` | each: 200 or more seeded would-draw rows read by hand, the line is the road the title names, ≥ 95% (unclear counted as no) and Wilson lower bound ≥ 0.92 (`wilson_lo`, judged by `loc_gate_eval.sh`; migration 311, card RD1) |
| `compound` | 100 random matches read by hand ≥ 95% (unclear counted as no), ≥ 100 read; and the back-test's conflicts with typed pins ≤ 5% (`detail.typed_conflict`, judged by `loc_gate_eval.sh`; migration 304) |
| `agent_site_about` | "about here" markers, never pins (docs/specs/about-here/SPEC.md section 9, pre-registered): 200 or more seeded would-draw markers, each read by two fresh readers, right only when both say yes to "this institution" and no to "the texts put the work elsewhere"; ≥ 95% and Wilson lower bound ≥ 0.92 (192 of 200; in practice 194 of 200 while three lists draw, since each may have at most 2 wrong); per list (`detail.strata`, exactly the threshold's `lists`, adding up to the totals) ≥ 30 read (`stratum_n_min`) and ≤ 2 wrong (`stratum_wrong_max`), judged by `loc_gate_eval.sh`; `lists` `["nsdi","osm","dghs_loc"]` is also which lists may carry a marker (`etl.about_list_ok`); migration 312, card AH1, closed |

**Disagreement checks** (a gate fails above 5%): typed pin and gazetteer match of one work more than
500 m apart (`bld.loc_conflict`); one institution core in two works resolving to different features;
the two agent readers apart on more than 15% of items (the queue is too hard: tighten candidates).

### The gold set

Typed GPS pins agree with each other only 63–81% of the time, so a gate measured on typed pins alone
cannot show 95%. `app.loc_gold` (migration 303, card K5; `scripts/loc-gold.ts`, rules in
`src/lib/loc/gold.ts`) holds site works whose true place is known from more than one method, each
with its own tolerance, drawn by seeded sampling (seed `dm-k5-20261223`, rank = md5 of
`<seed>:<class>:<record_id>`) per asset class: road, bridge, education, health, government,
embankment, water, market, religious, other. The bases, strongest first:
- `typed_and_feature`: a typed pin that passes every pin check, inside the union the title names, within
  150 m of an independently mapped feature (OSM, NSDI since card K2; never a `deshmap_pin`, and never
  LGED's school layer since the owner's ruling of 23 Dec 2026) whose name the title writes; the
  geometry is the feature's point, tolerance 150 m;
- `road_id_and_name`: the LGED road ID the title cites is the work's only road, the road is not
  scattered, and two rare ends of its name are in the title; the geometry is the road line, tolerance
  100 m (Hausdorff for a line placement);
- `reader`: no pin; a reader read the record against the mapped features of its union (or upazila, or
  city corporation) and exactly one fits: the title names it as an institution of the class, and its
  name is neither a place's name nor shared by 15 or more features; tolerance 150 m.

**Hold-out rule.** Each row has `split` `holdout` or `dev`, assigned by md5 of `<seed>:split:<record_id>`
inside each class, half to each. **Gates are measured on the holdout half only.** Rule-tuning cards
(K2, K4, K6–K8) may look at `dev` only and never read or quote holdout rows. A measurement:
`etl/build/loc_gate_eval.sh gold <method> [holdout|dev|all]` (= `pnpm loc:eval --gold --method <m>
--split holdout --record`): placed within tolerance / placed, Wilson lower bound, recall, median
error, by class and basis, recorded in `app.loc_gate_eval` as `gold:<split>` with `passed` against
the gate's bar. It never opens or closes a gate. Only a holdout run is recorded: `--record` with
`--split dev` or `all` is refused, and the shell path prints dev and all without recording them.

**What it cannot yet measure.** `typed_coords` on `typed_and_feature` rows and `road_named` on
`road_id_and_name` rows agree by construction; `reader` rows use the same unique-feature idea as the
gazetteer, so a gazetteer score on them is an upper bound; the gazetteer is scored on unplaced works
only until a `LOC_EVAL=1` back-test build runs. Classes short of 40 (bridge, embankment, water,
government, health, other) and the circular pairs need field checks: a walk sheet (`pnpm loc:gold
sheet --home-point lat,lon --walk-km R`) lists 100 gold works and 30 tier C candidates, nearby ones on
foot, the rest by satellite, for the owner's walk area (kept outside the repo); answers become
`checked_by = 'field'` rows. Gold coordinates never leave the database (OSM points are ODbL).

**Re-based off LGED's school layer (card K2).** The owner ruled on 23 Dec 2026 that the LGED school
layer is a name aid only, so a gold row may no longer stand on one of its points (K5 had put 23 there).
`pnpm loc:gold rebase --out <dir> [--gz-schema gz] [--apply]` puts each such row through its own
basis again with OSM and NSDI features only: a `typed_and_feature` row needs the typed pin within
150 m of exactly one fitting feature the title names; a `reader` row needs exactly one fitting
feature in its union and that feature must carry the very name the reader accepted (else the reading
no longer holds). Found: the row moves to that feature's point (its cluster's OSM point first) and
keeps the old id in `sources.rebased_from`. Not found: the row is set aside in
`app.loc_gold.unusable` (migration 305) with the reason, kept for the record, and left out of every
measurement and of the walk sheet. It prints dev rows one by one and the holdout half as counts only.
Run it after the gazetteer that holds NSDI has been swapped in. Dry run of 24 Dec 2026 (a copy of
the 538 rows, the scratch gazetteer): 23 rows, 13 dev (all `reader` rows on primary schools) and 10
holdout (not read); dev 4 moved to
an NSDI point (85, 206, 363 and 1,234 m from the LGED point; each the one NSDI school of that name in
the union, no OSM school within 300 m), dev 9 and holdout 10 set aside. The gold set then has 528
usable rows (holdout 263). The moved rows rest on one list (NSDI); a method-3 pin on them is partly
measured against itself, as K5 already says of reader rows.

**Build checks** (`etl/check/reconcile.ts`, each regular expression with `String.raw` and a self-test):
every `site_*` / `road_*` / `gps_text` row has `method`, `licence`, `how`, and a `feature_id` where
relevant; its gate is on; no P1 from a feature with `site_ok = false`; the existing pin checks hold for
new pins; no feature shared by works with different cores or named unions; every stretch lies on its
road line (1 m), is no longer than the stated length × 1.2 + two bands, has a direction, and is not on
a `road_network` or `scattered` road; every agent row has two agreeing answers on the current hash; no
purchase is drawn as P1/P2 from its office; no ODbL geometry in the OCDS bulk file while
`geometry_publishable = false` (a check from before card ND1 removed the file); placement against the warehouse only becomes finer; every
`road_named` row (method 9) has its method, licence, `how` (road and ends), a line and a road of this
build, and it is never on a work that another method placed at P1/P2.

## What is stored and shown

**`pub`:** `work_place` and `record_place` gain `method`, `feature_id`, `licence`, `role` (`site` |
`delivery` | `office`), `stretch_m int4range`, `how jsonb`, `corroborated_by`; `office` gains
`place_id`, `place_precision`, `place_evidence`; `work` gains `site_kind` (`site` | `purchase`);
`pub.loc_candidate` is new. **`how`** holds names, kinds, source titles, years and distances — never
coordinates beyond the row's own geometry — so the page needs no join to `gz`:

```json
{"method":"gazetteer","tier":"A","phrase":"Kharkhari High School",
 "feature":{"id":"lged_edu:9f…","name_en":"Kharkhari High School","name_bn":"খড়খড়ী উচ্চ বিদ্যালয়","kind":"school_secondary",
            "source":"lged_edu","source_title":"LGED education facilities","year":2006},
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
| `rhd_package` | 6 | 2 | the drawing of the record's own package number in RHD's map of works (6a) |
| `road_stretch_rhd` | 6 | 2 | the stated km chainage of an RHD road on RHD's field road layer, plus a band (6b) |
| `site_agent` | 7 | 1 | a candidate two separate machine readings chose |
| `site_compound` | 10 | 1 | the government compound the title names, at its one mapped feature (`gz.compound`) |
| `lgcrrp_scheme` | 11 | 2 / 1 | a scheme line (or lone marker) the town's engineer drew in LGED's urban programme for the record's own package, passing the three-part check |
| (`how.confirm`) | 8 | 1/2 | a site two visitors confirmed (moderated): its own evidence stays, `how.confirm.state = confirmed` |
| `site_disputed` | 8 | 6 | a pin or line two visitors said is wrong: hidden, the work falls back to its other places |
| `road_named` | 9 | 2 | the one LGED road whose two ends the title names, inside the work's upazila (card K1) |

**Reasons a row is dropped** (recorded in the build, not drawn): `road_id_other_upazila`,
`chainage_beyond_line`, `rhd_stretch_outside_division` and the other method-6 refusals (`bld.rhd_pkg_judged`, `bld.rhd_km_judged`), the gazetteer conflict (`bld.loc_conflict`),
and the existing pin checks (`shared_point`, `point_on_place_centre`, `point_far_from_named_place`,
`coarse_point`).

**Badges and words** (P-levels and how they are drawn unchanged; a second line says how DeshMap
knows). In `src/lib/i18n/messages/{bn,en}/work.ts` and the glossary; `src/lib/loc/how.ts` renders
`how` in both languages (with tests) for `src/components/work/HowWeKnow.tsx` under the mini-map:

| Basis | Bangla | English |
|---|---|---|
| typed | সঠিক স্থান — রেকর্ডে দেওয়া স্থানাঙ্ক | Exact place — coordinates in the record |
| matched | প্রতিষ্ঠানের জায়গা — খোলা মানচিত্রে মেলানো | At the named institution — matched on an open map |
| compound | এই চত্বরের ভেতরে — খোলা মানচিত্রে মেলানো | Inside this compound — matched on an open map |
| agent | … — যন্ত্রে দুবার পড়ে বাছাই করা | … — chosen by two separate machine readings |
| confirmed | … · ২ জন নিশ্চিত করেছেন | … · confirmed by 2 visitors |
| stretch | এই রাস্তার এই অংশে | On this stretch of road |
| named | এই রাস্তায় — শিরোনামে রাস্তার নাম মিলিয়ে | On this road — matched by the road's name in the title |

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

**Map:** `src/lib/map/server/tiles.ts` adds `basis` (typed | matched | compound | agent | citizen | confirmed) to
P1 and P2 features; `src/lib/map/style.ts` gives a matched pin a dotted ring (docs/DESIGN.md "Live
map"); stretches use the P2 dashed line. `WorkPlace` (`src/lib/data/works.ts`) gains `method`, `how`,
`role`, `stretch`, `featureName`; `MiniMap.tsx` captions branch on `method`; `src/lib/ai/facts.ts`
passes the matched institution's name into "where" (bump `FACT_SHEET_VERSION` on purpose);
`src/lib/ocds/release.ts` adds `deliveryLocation.description` with the method and leaves out
non-publishable geometry.

## Licences

- **OpenStreetMap** data is ODbL. Coordinates taken from an OSM match make a derived database. Default
  (**owner may change**): shown on the site with attribution, never in a file or an API
  (`gz.source.geometry_publishable = false`; since card ND1 there is none at all). Options: (a) that default; (b) publish those rows
  as a separate ODbL layer; (c) relicense.
- **HDX layers** (LGED education, settlements, rivers) are listed as "Other" (legacy HR.info terms);
  each layer's licence is read and recorded in `gz.source` **before** loading. Redistribution rights
  are to be confirmed with LGED (the owner's permission letters). **As found (W1, 10 Dec 2026):** the
  legacy HR.info terms page could not be read and LGED states no licence, so the licence is
  **unclear**. DeshMap loads, matches and measures the education layer, and lets it corroborate
  another source, but a pin whose point comes from it is not shown while the gate
  `gazetteer_lged_coords` is off (open decision 7), and its coordinates never go into the open files
  (`gz.source.geometry_publishable = false`, licence code `hdx-other`). **Owner, 23 Dec 2026:** the
  school layer is a **name aid only**; its points never place anything (not a pin, not a second list,
  not a gold point) and the gate stays off.
- **Survey of Bangladesh NSDI points** (card K2): the geoportal states no reuse licence. Licence code
  `nsdi-none` (in `UNPUBLISHABLE_LICENCES`, test in `licence.test.ts`): shown on the site only, with
  the credit "Survey of Bangladesh (NSDI)" (`loc.hint.nsdi`, `loc.how.matched.nsdi`), never in a file or
  an API (since card ND1 there is none); `gz.source.geometry_publishable = false`, which `check.sql`
  enforces. Nothing is traced from Google, Bing or Esri imagery.
- **DGHS facility coordinates** (card K2d): the Facility Registry's profiles state no reuse terms
  for the positions, and the owner gave them for the site (24 Dec 2026). Licence code `dghs-site`
  (in `UNPUBLISHABLE_LICENCES`, test in `licence.test.ts`): shown on the site only, with the credit
  "DGHS" (`loc.hint.dghs_loc`, `loc.how.matched.dghs_loc`); `gz.source.geometry_publishable = false`,
  which `check.sql` enforces.
- **What would stay out of any open file** (`src/lib/loc/licence.ts`, `UNPUBLISHABLE_LICENCES`): the
  geometry of a `work_place` row whose licence is `ODbL-1.0`, `hdx-other`, `nsdi-none`, `dghs-site`, `lged-renum` (a road line found through a
  renumbered LGED code, method 1 "Renumbered codes", until the owner rules), `rhd-gis` (RHD's own
  GIS lines, method 6: RHD states no reuse licence; site only, credited to RHD) or `lgcrrp-mis`
  (LGED's urban programme drawings, method 11: a private matching aid). Until card ND1 (24 Dec
  2026) this kept them out of the OCDS releases, the bulk file and the public API; those are gone
  (owner: no open data, docs/SPEC.md §12), so the list gates nothing today. It is kept, with its
  test, for any file the owner may allow later.
- **LGED's urban programme drawings** (card LG1): the programme's site states no licence. Owner's
  rule (25 Dec 2026): a private matching aid, the rows never leave DeshMap, the lines may be drawn.
  Licence code `lgcrrp-mis` (in `UNPUBLISHABLE_LICENCES`, test in `licence.test.ts`): shown on the
  site only, the "how we know" line naming LGED's programme and the day of the copy (the site is gone).
- **Overture places**: CDLA-Permissive-2.0 (other Overture themes are ODbL). **Google Open Buildings**:
  CC BY 4.0. **Microsoft building footprints**: ODbL.
- **ADB contract data** is non-commercial by ADB's terms and stays out until the owner rules.
- Attribution: every map that draws the basemap (the home map and the pin picker) carries
  `src/components/map/MapAttribution.tsx` (© OpenStreetMap, Protomaps, and "other sources" →
  `/data#sources`, whose title names the boundary sources and LGED's road lines). A work page's place
  hint from OSM carries its own credit (`loc.hint.osm`), one from NSDI the Survey's (`loc.hint.nsdi`), one from DGHS's points DGHS's (`loc.hint.dghs_loc`). `/data#sources` lists every source with its
  terms, including the gazetteer's (OSM, BANBEIS, DGHS, the LGED school survey) and the ODbL notice;
  `/about` has a short credits part; `/terms` says the ODbL applies to OSM-derived data. Overture is
  not loaded, so it is not credited.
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
`tile-schema.ts`, the work page, i18n `loc`. **Built by L4:** `src/lib/loc/` `prompt.ts` (reader and
audit sheets), `item.ts` (payload, queue line, hash, distances in words, coordinate masking),
`validate.ts`, `decide.ts` (decision, parts, gate judge), `files.ts`, `store.ts`, `test-fixtures.ts`,
each with a test, and `loc.int.test.ts` · `etl/build/loc_agent_rules.sql` (run by `build.sh` after
`00_rules.sql`) and `etl/build/37_loc_agent.sql` · `scripts/loc-export.ts`, `loc-import.ts`,
`loc-disagreements.ts`, `loc-gate.ts`, `loc-common.ts`, and for dry runs `loc-pilot.ts` and
`loc-synthetic-answers.ts` (`pnpm loc:export|import|disagreements|gate|pilot|synthetic`) ·
`db/migrations/349_loc_answer_several_sites.sql` · the `agent_site` line in `how.ts` and i18n `loc`
(`how.agent.*`). `loc:eval` (scripts/loc-eval.ts, the back-test) belongs to L2/L3.

**Built by K4:** `etl/gz/build_compound.sql`, `compound_named.tsv`, `compound_review.tsv` (loaded and
built by `run.sh`, checked by `check.sql`) · `etl/build/37_compound.sql` · in `00_rules.sql` the
`compound_*` rules (cases in `test_rules.sql`) · `db/migrations/304_compound_gate.sql` · `how.ts`
`compound` line, i18n `loc` (`basis.compound`, `how.compound.*`, `compoundKind.*`) · the dotted ring
for `compound` (`data-layers.ts`) · `typed_conflict_max` in `loc_gate_eval.sh` · `--method compound`
in `loc-eval.ts --gold` · checks in `etl/check/reconcile.ts`.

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
   layer, or relicense. (Moot since card ND1, 24 Dec 2026: there is no open file.)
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
