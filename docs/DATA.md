# DeshMap data

## 1. Source

A Postgres warehouse of Bangladesh public-procurement data on the same server. DeshMap **copies** from
it on a schedule; the running app never queries it.

Read-only command (the only way the warehouse is touched; no password needed, local socket):

```
docker exec -e PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=30min" \
  deshloop-collections-pg16 psql -X -q -v ON_ERROR_STOP=1 -U planning_reader -d deshloop_source \
  -c "COPY (select …named columns…) TO STDOUT WITH (FORMAT csv, HEADER)" | gzip -4 > $DESHMAP_EXPORT_DIR/next/<name>.csv.gz
```

Rules: one export at a time; plain `COPY` of named columns with at most a cheap filter — **no joins on
the warehouse** (it is live and some joins there are unindexed); all joining happens in DeshMap's
database. Table and column descriptions: `COMMENT`s in the warehouse (`\d+`, `obj_description`) and
`~/work/warehouse-rebuild/deshloop-data-engine/engine/warehouse/WAREHOUSE-MAP.md`.

### Source tables

| Warehouse object | Rows (9 Dec 2026) | Used for |
|---|---|---|
| `egp_tender_detail_dated` (view over `egp_tender_detail`) | 205,953 | tenders, one per `tender_id`; parsed `published_at_local`, `closes_at_local` |
| `egp_tender_export` (view) | same | tender status `observed_live` / `cancelled` / `unobserved`, canonical district |
| `egp_tender_lot` | 237,042 | lot description, lot location text, security, tentative start/completion |
| `egp_tender_notice_extra` | ~206k | budget type, document fee, key dates, office designation and address, official contact |
| `egp_contracts` | 907,694 | contracts, one per `pkg_lot_id`; `value_taka`, contractor, procuring entity, signing date |
| `egp_award_detail` | 907,291 | exact `contract_value_taka`, supplier, bid counts, NOA / signing dates |
| `egp_award_page_extra` | 894,531 | `planned_start`, `planned_completion`, **`work_location` text**, contract description, development partner |
| `egp_cms_contract` | 188,294 | contract start/end, status `Completed` / `Ongoing` |
| `egp_app_package` (prefer view `egp_app_plan_line`) | 1,136,567 | planned packages: `est_cost_taka`, planned dates, fiscal year, office |
| `egp_app_package_lot` | 1,136,067 | package lot description, quantity, unit |
| `egp_debarments` | small | debarred firms |
| `work_location` | 2,349,808 | place of work per record: `kind` (`contract`/`tender`/`plan_package`), `record_id`, `precision`, `evidence`, `confidence`, `district_area_id`, `upazila_area_id`, `union_area_id`, `road_code`, `road_in_map`, `lat`, `lon`, `differs_from_office` |
| `lged_road_segments` | 383,280 | road line geometry by `road_code` |
| `portal_local_work` + `national_portal_office` | 38,581 / 5,170 | union and upazila council works (mostly Bangla); join `host = subdomain` |
| `gov_projects` | 1,607 | ADP projects — open columns only (see §3) |
| `legacy_deshloop.area` | 5,554 | **the place spine**: `area_id` (`U-166` …), tier, parent, `name_bn`, `name_en`, `pcode` |
| `legacy_deshloop.area_alias` | 13,137 | spelling variants of place names |
| `hdx_admin_unit` | 6,357 | P-codes and centre points (`edition = 'cod_ab_v03'`, `record->>'center_lat'`) |
| `hdx_admin_population` | 617 | 2022 population by P-code |
| `hdx_boundary_shape` | 5,776 | geoBoundaries outlines as GeoJSON (no P-code; joins by name) |

Joins (done in DeshMap's database): tender ↔ lot / notice extra on `tender_id`; contract ↔ award detail /
award page / eCMS on `tender_id` (+ lot where present); tender ↔ plan package on `app_id` and
`tender.package LIKE package_no || ' %'`; `work_location.record_id` (text) = `egp_contracts.id` /
`egp_tender_detail.tender_id` / `egp_app_package.id` by `kind`; upazila centre point: `hdx_admin_unit.pcode
= left(area.pcode,6) || '00' || right(area.pcode,2)`.

Shape files on disk (read, never modify):
- `~/code/deshbid-engine/engine/build/work_location_shapes.json` — 506 upazila / city-corporation outlines keyed by `area_id` (COD-AB v03, CC BY-IGO).
- `~/data/raw/geospatial-land/hdx/boundaries/legacy-vault/cod_ab__bgd_admin_boundaries.geojson.zip` — divisions, districts, upazilas with P-codes.
- `…/geoboundaries__geoBoundaries-BGD-ADM4_simplified.geojson` — 5,160 union outlines (name only; match within the parent upazila by containment + name).
- `…/cod_ps__bgd_admpop_adm{1,2,3}_2022.csv` — population.

Known facts to design around:
- The district printed on an e-GP record is the **buying office's** district, not where the work is. Only `work_location` (and DeshMap's own sharpening, §5) says where the work is.
- Tenders carry no estimated value; use the linked plan package's `est_cost_taka` (links for ~93% of open tenders).
- `egp_contracts.value_taka` is rounded to Tk 10,000; prefer `egp_award_detail.contract_value_taka`.
- eCMS status is only Completed / Ongoing. There is no progress percentage and no payment data.
- Tender text is English. Bangla exists for place names and for `portal_local_work`.
- New tenders arrive hourly; `work_location` is rebuilt nightly, so a new tender may have no row there yet.

## 2. What may be shown (owner's ruling, 9 Dec 2026)

Shown as published: everything on the tender, award, contract and plan pages, **including officials'
names, designations and office contact details**, and the winning firm's name and address.

Never exported: `bo_owner*`, `egp_award_bo`, `egp_award_detail.bo_company_name`, anything from the
Election Commission collection, `union_reps`, `mps`, `local_officials`, `responsible_officials`,
`rti_authorities`, `nbr_*`, `sc_*`, `bppa_award_notice.text`, `gov_projects.responsible_official`,
`gov_projects.mp_name` and its citizen-report / RTI / ACC columns, `legacy_deshloop.record`,
`acc_enforcement`, `ra_agency`. Exports name their columns one by one — never `select *`.

## 3. DeshMap's tables (`pub` schema — rebuilt, never hand-edited)

`pub` is built in a staging schema and swapped in one transaction, so the site never sees a half-built
copy. Raw copies of source tables live in `src` (schema) and are not read by the app.

**`pub.place`** — `place_id text pk` (= warehouse `area_id`), `tier` (`division`/`district`/`upazila`/
`city_corporation`/`pourashava`/`union`), `parent_id`, `district_id`, `division_id`, `name_bn`, `name_en`,
`slug` (unique, lowercase ASCII), `pcode`, `geom geometry(MultiPolygon,4326)` (null when no outline),
`geom_z6` / `geom_z9` (pre-simplified for low zooms), `centre geometry(Point,4326)`, `bbox box2d`,
`population int`, `area_sqkm`, `has_outline bool`.

**`pub.place_alias`** — `alias_norm text`, `place_id`, `alias text`, `lang`; normalised with the same
function the search uses.

**`pub.record`** — one row per source record. `record_id text pk`: `T-<tender_id>`, `C-<contract id>`,
`P-<plan package id>`, `L-<local work id>`, `G-<gov project id>`. Columns: `kind`
(`tender`/`contract`/`plan`/`local_work`/`project`), `work_id`, `source_url`, `title_en`, `title_bn`
(only where the source is Bangla), `description`, `ministry`, `organization`, `office_id`,
`procurement_nature` (`works`/`goods`/`services`), `procurement_method`, `funding_source`,
`development_partner`, `project_code`, `project_name`, `value_taka numeric`, `value_kind`
(`estimate`/`contract`/`allocation`), `fiscal_year` (`2026-27`), `published_at`, `closes_at`,
`opens_at`, `signed_at`, `planned_start`, `planned_completion`, `actual_end`, `status`, `firm_id`,
`n_bids int`, `official_name`, `official_designation`, `official_phone`, `official_email`,
`office_address`, `detail jsonb` (every other published field, keys in English snake_case),
`synced_at timestamptz` (when the warehouse last read the source page).

**`pub.work`** — what a citizen sees: one piece of work, i.e. a plan package, the tender for it, and
the contract(s) signed, linked together. `work_id bigint pk`, `anchor_record_id` (the most advanced
record; the public URL is `/w/<anchor_record_id>` and every member record id resolves to the same
work), `title_en`, `headline_bn`, `headline_en` (rule-built plain headline: work type + place),
`work_type` (§4), `nature`, `stage` (`planned`/`tender_open`/`tender_closed`/`under_way`/`completed`/
`cancelled`), `stage_at date`, `overdue bool`, `value_taka`, `value_kind`, `estimate_taka`,
`contract_taka`, `office_id`, `firm_id`, `ministry`, `fiscal_year`, `published_at`, `closes_at`,
`signed_at`, `planned_completion`, `n_records`, `best_precision smallint` (1–6), `district_id`,
`upazila_id`, `union_id` (the most precise place, null when not placed), `office_district_id`,
`search tsvector`, `updated_at`.

**`pub.work_place`** — `work_id`, `seq`, `precision smallint` (§5), `place_id`, `district_id`,
`upazila_id`, `union_id`, `geom geometry(Geometry,4326)` (Point for P1, LineString/MultiLineString for
P2, else null), `evidence text`, `confidence` (`high`/`medium`/`low`), `source`
(`warehouse`/`award_text`/`lot_text`/`portal`/`citizen`), `differs_from_office bool`.

**`pub.firm`** — `firm_id bigint pk` (stable across rebuilds: derived from the warehouse firm identity
where one exists, else a hash of the normalised name), `name`, `name_norm`, `address`, `n_contracts`,
`total_taka`, `first_signed`, `last_signed`, `n_completed`, `n_ongoing`, `n_overdue`, `debarred bool`,
`debarment jsonb`, `search tsvector`.

**`pub.office`** — `office_id bigint pk` (stable hash of ministry + organisation + office name),
`name`, `ministry`, `organization`, `district_id`, `address`, `n_works`, `total_taka`, `search tsvector`.

**`pub.place_stat`** — `place_id`, `fiscal_year`, `stage`, `work_type`, `n`, `taka` — rolled up to every
ancestor place. **`pub.place_summary`** — one row per place: totals, per-person taka for the current
and previous fiscal year, rank among siblings, national and parent medians.

**`pub.indicator`** — `work_id`, `code` (`single_bidder`/`overdue`/`far_from_estimate`/
`dominant_firm`), `detail jsonb` (the numbers behind it).

**`pub.load_log`** — one row per source per run: rows read, rows loaded, started, finished, source
high-water mark.

`app` schema tables are defined with the features that own them (see SPEC).

## 4. Work type

Rule-based classifier over title + description (English and Bangla keywords), with a Bangla and an
English label and an icon each: `road`, `bridge_culvert`, `building_education`, `building_health`,
`building_other`, `water_sanitation`, `irrigation_embankment`, `electricity`, `market_ghat`,
`religious_community`, `vehicles_equipment`, `medical_supplies`, `it_office_supplies`, `food_relief`,
`repair_maintenance`, `consultancy_services`, `other`. Unit-tested on a labelled sample of at least 300
real titles; report precision per type.

## 5. Location precision

| P | Meaning | Drawn as | Badge (bn / en) |
|---|---|---|---|
| 1 | exact point (typed GPS, or citizen pin approved by a moderator) | pin | সঠিক স্থান / Exact place |
| 2 | named road found in the road map | line | এই রাস্তায় / On this road |
| 3 | union or ward | shaded place | এই ইউনিয়নের কোথাও / Somewhere in this union |
| 4 | upazila, city corporation or pourashava | shaded place | এই উপজেলার কোথাও / Somewhere in this upazila |
| 5 | district | shaded place | এই জেলার কোথাও / Somewhere in this district |
| 6 | not placed — only the buying office's district is known | listed under the office | স্থান জানা নেই / Place not stated |

**Sharpening (rules only, in DeshMap's database).** The warehouse builder does not read
`egp_award_page_extra.work_location` (filled on 99.8% of award pages) and under-uses lot location text.
DeshMap matches those texts against `pub.place_alias`, searching first inside the office's district and
the places `work_location` already found, and accepts a match only when it is unambiguous there. A
sharpened row never lowers precision already established, records `source = 'award_text'` or
`'lot_text'`, and `confidence`. Report the before/after placement table.

## 6. Refresh

- `etl/refresh.sh full` — nightly 07:10 Asia/Dhaka: export → load `src` → build staging → checks → swap.
- `etl/refresh.sh tenders` — hourly: tenders published or changed since the last high-water mark, their
  lots, notice extras and plan links; upserted into `pub` in place.
- A refresh that fails any check in §7 leaves the previous `pub` in place and exits non-zero.

## 7. Checks (`pnpm test:data`)

Against read-only warehouse counts taken in the same run: number of tenders, contracts, plan packages;
sum of contract value; number of open tenders; per-kind share placed at district / upazila / union /
road / point (DeshMap must be ≥ the warehouse at every level); every `work_place.place_id` exists in
`pub.place`; every record belongs to exactly one work; no excluded column name appears anywhere in
`src` or `pub`; a random sample of 200 records compared field by field with the warehouse. The
checks as built go further; they are listed in "Build as built", *Checks*.

## Places as built

Built by `etl/places/run.sh [schema]` (default `pub`; about 100 s; safe to run again). It exports the
place sources, loads them into `src` (as `src.<name>__load`, put in place of the live `src` tables
in one transaction only when all have loaded, without `CASCADE`: a failure part-way leaves the
previous `src` tables whole, and a view on one of them stops the swap instead of being dropped),
builds `place`, `place_alias` and `road` as `*__build` tables, runs `etl/places/check.sql` on them
and only then swaps them in (one transaction). A failed check leaves the previous tables
untouched. `PLACES_SKIP_EXPORT=1` reuses the last export. Run by hand it takes the refresh lock
(waits for a nightly or hourly run), like `build.sh`; inside `build.sh` the lock is already held.

```
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/places/run.sh            # export -> src -> build -> check -> swap into pub
```

The swap uses `DROP TABLE … CASCADE` on the old `place`, `place_alias`, `road`: a view or foreign
key another table holds on them is dropped with them and must be re-created by its owner.

### Where this differs from §3

- **`place` has 5,554 rows, one per warehouse area, including one `tier = 'national'` row** (`BD`).
- **Extra columns:** `pcode_v03` (COD-AB v03 code of the outline; `pcode` stays in the warehouse's
  2020 scheme so it still joins population and `area.pcode`), `outline_source` (`cod_ab_v03` /
  `geoboundaries_adm4`), `status` and `successor_id` (from the warehouse: 29 rows are not
  `current` — dissolved pourashavas, Dhaka thanas reclassified into the city corporations, stale
  duplicates; filter on `status = 'current'` for anything shown as a live unit).
- **`geom_z9`** is the outline simplified to about 55 m, **`geom_z6`** to about 440 m. Shared borders
  are simplified once, so neighbours still meet exactly and upazila ⊂ district ⊂ division holds at
  all three resolutions (checked).
- **`name_en`** is the COD-AB v03 name wherever the outline came from COD-AB (current official
  spellings: Chattogram, Barishal, Bogura, Jashore, Shantiganj …); the warehouse spelling is kept as
  an alias. 50 pourashava rows the warehouse calls "Paurashava Paurashava" are named after their
  upazila, and pourashavas whose Bangla name was Latin text take the upazila's Bangla name when the
  two share a name. Still Latin in `name_bn`: 37 pourashavas, 67 unions, 2 upazilas (no Bangla source).
- **`place_alias`** has two extra columns, `source` and `tier` (see the header of
  `etl/places/build_alias.sql`). `alias_norm` is not unique: one spelling can name a district, its
  sadar upazila and its pourashava, so a lookup must choose by tier and context. Skip
  `source = 'acronym'` (DNCC, DSCC) when reading free text.
- **`road`** (new): `road_code` pk, `name`, `road_type`, `geom MultiLineString`, `length_m`,
  `upazila_id`, `district_id` (the upazila holding most of the line), `upazila_ids[]`, `n_segments`,
  `n_parts`, `n_names`, `scattered`. Only the 25,622 road codes with `road_in_map` in
  `work_location`; all 383,280 segments stay in `src.lged_road_segments`. `scattered = true`
  (1,780 roads) means the pieces under one code lie much further apart than the road is long —
  the code was reused in the source; do not draw those as one line without looking.

### Outlines

| Tier | Source | Rows | With outline |
|---|---|---|---|
| national, division, district | COD-AB v03 ADM0–2 by P-code | 1 / 8 / 64 | all |
| upazila | COD-AB v03 ADM3, full resolution | 515 (503 current) | 495 |
| city corporation | COD-AB v03 ADM3 | 13 | 12 (not Bogura, declared 2026) |
| pourashava | geoBoundaries ADM4 | 342 (330 current) | 297 (294 current) |
| union | geoBoundaries ADM4 | 4,611 (4,606 current) | 4,378 (4,373 current, 94.9%) |

Upazila and city-corporation outlines are the unsimplified COD-AB ADM3 polygons; the engine's
`work_location_shapes.json` is used only as the key saying which polygon is which `area_id` (each of
its 506 shapes sits on exactly one ADM3 polygon). The one polygon it leaves unkeyed (Naldanga, Natore)
is taken by name within its district (`U-494`). The 8 current upazilas without outline were created
after the outlines were drawn.

Union and pourashava outlines: a geoBoundaries shape may go only to a union of the upazila whose
outline contains the shape's interior point, and only when the names agree; a pair is accepted only
when it is the single candidate on both sides. 4,675 of 5,160 shapes matched — 4,525 by exact
normalised name, 150 by the looser rules listed in `src.places_union_match` (`method`,
`confidence`; 49 are `medium`). Not matched and left without outline: 285 city wards and 39 old
unions inside city corporations (not in the place list), 87 shapes whose union the warehouse files
under a *different* upazila than the one the shape lies in (Osmaninagar's unions are still under
Balaganj, Purbadhala's under Netrokona Sadar, those of Lalmai, Eidgaon, Karnaphuli, Dasar … under
the upazila they were split from; giving them the outline would put a child outside its parent —
`src.places_shape_unmatched` lists them), 72 with no union of that name, 2 outside every outline. Per division (current unions with outline): Barishal 95.2%, Chattogram 92.7%, Dhaka 94.5%,
Khulna 98.3%, Mymensingh 95.7%, Rajshahi 96.1%, Rangpur 95.4%, Sylhet 92.9%.

Union outlines come from a different, older survey than the upazila outlines, so at high zoom a
union can spill a little over its upazila's line. They never overlap each other.

`centre` is a point inside the outline; for an upazila without outline it is the COD-AB centre where
the P-code joins (2 rows), otherwise null. It is for moving the map and for labels, never a pin.

`population` (2022 census, HDX) is filled for national, the 8 divisions, 64 districts and 484
upazilas. City corporations, pourashavas and unions have none. For an upazila split since 2020 the
figure is for the old, larger extent.

### `public.dm_norm(text)`

The one normaliser for place names and for text matched against them (`etl/places/dm_norm.sql`,
tests in `dm_norm_test.sql`, run on every build). Immutable; about 4 µs per short name. Lower case;
Latin accents, zero-width joiners and punctuation removed; Bangla kept in Bangla with nukta forms,
ya-phala, ঙ্/ং, ী/ি, ূ/ু, ণ/ন and chandrabindu unified and Bangla digits made ASCII; Latin folds
z→j, q→k, v→b, y→i, ph→f, chh→ch, sh→s, ee→i, oo→u, doubled letters, word-final gonj/gunj→ganj.
It does not fold a/o/u, does not drop words such as Sadar, and does not join words — renamings
(Chittagong/Chattogram, Comilla/Cumilla, Jessore/Jashore, Bogra/Bogura), short forms and joined
forms (Coxsbazar) are rows in `place_alias`. Always call it on both sides:
`where alias_norm = dm_norm($1)`; prefix search uses the `text_pattern_ops` index, fuzzy search the
trigram index. `dm_skel` / `dm_bn_skel` are loose consonant skeletons for comparing a romanisation
with another or with the Bangla spelling inside one small candidate set — not for search.

### Other things kept in `src`

`src.area`, `src.area_alias` (its `source = 'hostname'` rows map council website names to areas —
the join key for `portal_local_work`), `src.hdx_admin_unit`, `src.hdx_admin_population`,
`src.hdx_boundary_shape` (ADM4 only), `src.cod_ab_shape`, `src.engine_shape`,
`src.lged_road_segments`, `src.work_location_road`, `src.places_union_match`,
`src.places_shape_unmatched`.

## Source copy as built

`etl/refresh.sh` copies 21 objects into `src`; every table, column, join rate and trap is in
`docs/SOURCE.md`. Where it differs from §1–§2 above:

- **Tenders come from the base table `egp_tender_detail`**, not `egp_tender_detail_dated`; the three
  dates are parsed again in DeshMap (`published_at_local`, `closes_at_local`, `opens_at_local`,
  identical to the view on every row). Status and canonical district come from `egp_tender_export`
  as `src.egp_tender_status`. `observed_live` means "seen open at least once", not "open now".
- **Plans come from the view `egp_app_plan_line`**; the two officials it leaves out are copied from
  `egp_app_package` into `src.egp_app_package_official` (allowed by §2).
- **Firm identity** comes from `firm_contract` (`tenderer_id`, `contractor_key`) and `core.firm` /
  `core.firm_name` (display name and spellings); debarments from `egp_debarments` and the cleaned
  `firm_debarment`. `egp_experience` is copied for certificate issue dates.
- **`gov_projects`**: besides the §2 exclusions, `latitude` / `longitude` (district and upazila
  centres) and the 40 seed rows without `data_source` are not copied: 1,567 rows.
- Corrections to §1: `egp_contracts` holds exactly one row per `tender_id`, so contract ↔ award
  detail / award page / eCMS join on `tender_id` alone. `egp_contracts.value_taka` is not only
  rounded to Tk 10,000 but one taka low on 5.8% of rows. Plan-to-tender links reach 92.7% of the
  tenders open now. Lots exist only for `lot_index = 1`. `egp_app_package_lot` had 1,136,488 rows
  and `work_location` 2,349,409 on 9 Dec 2026.

## Build as built (`pub`)

`etl/build/build.sh` builds every `pub` table in the staging schema `pub_next`; `etl/check/run.sh`
(= `pnpm test:data -- --schema pub_next`) checks it against the warehouse; `etl/build/swap.sh`
renames `pub` → `pub_old`, `pub_next` → `pub` in one transaction and then drops `pub_old`. A
failed step or check stops `etl/refresh.sh full` with `pub` untouched. The swap refuses to run when
an object outside `pub` (a view, a foreign key) depends on a `pub` table, because the rename would
carry it away: `app` tables refer to records by `record_id` only.

```
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/refresh.sh full                    # copy -> build (incl. places) -> checks -> swap (19 min on 9 Dec)
etl/build/build.sh                     # build pub_next only (about 16 min)
etl/build/build.sh --from 40           # re-run steps 40.. on an existing pub_next (development)
BUILD_PLACES=copy etl/build/build.sh   # take place/place_alias/road from pub instead of rebuilding
etl/check/run.sh [schema]              # checks of §7 (default pub_next); pnpm test:data checks pub
etl/build/swap.sh                      # pub_next -> pub
etl/build/test_work_type.sh [fixture]  # classifier precision on the labelled titles
```

Measured on 9 Dec 2026 (`etl/refresh.sh full`, 06:13-06:32 Dhaka): copy 71 s, build 979 s,
checks 76 s, swap under 1 s; 1,127 s in all. After the fixes of the independent check (07:12-07:47
Dhaka) the build steps add up to about 1,070 s and the checks take 110-235 s (more of them, see
*Checks*). After the second check's fixes (08:34-08:58 Dhaka, under load from other sessions) the
build took 1,419 s (step 30 288 s, since made about 90 s faster) and the checks 160 s. The hourly
`etl/refresh.sh tenders` takes about 16-25 s.

Steps (`etl/build/`, each prints its row counts; build.sh prints seconds):

| file | builds | s |
|---|---|---|
| `00_rules.sql` + `test_rules.sql` | schema `etl`: stage, overdue, feed stage, fiscal year, stable ids, title cleaning, NID and address masking, thresholds, work-type classifier, headline; 100 test cases | 1 |
| `test_work_type.sh` | classifier on `fixtures/work_type_labels.tsv`; fails under 85% | 1 |
| `views.sql` | `etl.v_tender_plan`, `etl.v_tender_record` (shared with the hourly run; dropped after the build so they never block the copy into `src`) | 0 |
| `etl/places/run.sh pub_next` | `place`, `place_alias`, `road` (exports the place sources itself) | 99 |
| `10_links.sql` | `bld.member`: which records form one work (incl. re-tendered packages); which portal lines are works | 79 |
| `20_record.sql` | `record` (with NID and address masking and the tender office lookup) | 255 |
| `30_place.sql` | `bld.record_place` from `work_location`, portal hosts, project districts; successors of places that are not current; far road lines, default and coarse pins not drawn; text readings whose place is not named dropped | 200-290 |
| `35_sharpen.sql` | sharpened rows from award-page and lot location text | 97-190 |
| `40_work_place.sql` | the places of each work; `record_place` | 18 |
| `50_work.sql` | `work`, then `work_place` with the feed columns (the classifier is most of it) | 325 |
| `60_firm_office.sql` | `firm`, `office` | 14 |
| `70_stats.sql` | `place_stat`, `place_summary` | 18 |
| `80_indicator.sql` | `indicator` | 8 |
| `90_search_index.sql` | search columns, indexes, `load_log`, `build_info`, statistics | 100 |

The build runs with `enable_parallel_hash = off`: parallel hash joins on the big joins outgrew the
container's 1 GB `/dev/shm` ("could not resize shared memory segment"). Working tables live in schema `bld` (rebuilt each night, never read by the app). Rules live in
schema `etl` (functions only; not swapped).

### Ids

- `record_id`: `T-<tender_id>`, `C-<egp_contracts.id>`, `P-<egp_app_plan_line.id>`,
  `G-<gov_projects.id>`, `L-<first 12 hex of md5(host|source_path|row_no)>` (portal lines have no
  source id).
- `work_id` = `etl.stable_id(root record id)`: the root is the plan package when the work has one,
  else the tender, else the contract (else the portal line / project). Stable across rebuilds as
  long as the links do not change. Below 2^52, so safe as a JavaScript number.
- `firm_id` = the e-GP `tenderer_id` where the warehouse linked one (not 0), else
  `etl.stable_id('firm:' || contractor_key)`. Accounts are never merged by name.
- `office_id` = `etl.office_id(organisation, office name)`. **Deviation from §3:** the ministry is
  not in the key, because the e-GP lists name ministries differently ("Local Government Division"
  vs "Ministry of Local Government, Rural Development and Co-operatives"); with it, 80% of contract
  offices would not meet their plan offices.

### Linking (one plan package = one work)

- tender → plan: same `app_id`, and the tender's `package` starts with `package_no || ' '` (exact
  prefix; the `LIKE` form of §1 treats `_` in package numbers as a wildcard). Several candidates
  (1,661 tenders): the package whose description equals the rest of the text, then the most similar
  description, the longest package number, `RevisePackage` over `Package`, the newest id.
- contract → tender: `tender_id` (one contract per tender).
- contract → plan for a contract whose tender has no plan link: same package number (spaces
  ignored) and same office name (letters and digits only), plan year from three years before the
  signing year up to it, the latest such year, one package only. Where the tender route also
  exists the two agree on 99.97% (158,527 of 158,577). It links 540,900 contracts.
- contract → plan, second rule, for the contracts neither rule reaches. e-GP spells one office
  differently from list to list (Comilla / Cumilla, Chittagong / Chattogram, Jessore / Jashore,
  "Noakhali O&M Division" / "Noakhali WD Division, BWDB", "Tangail Pourashava" / "Office Of The
  Tangail Pourashava, Tangail"), and the exact office rule missed about 86,000 of them; each became
  a contract-only work beside a plan-only work that stayed `planned` for ever (counted twice in
  the statistics, no estimate to compare). The rule: same organisation (`etl.name_key`) instead of
  office, same package number, the same year window, exactly one package in the latest fitting
  year, and titles that agree (trigram similarity of the first 80 characters of the cleaned
  titles ≥ 0.5). Validated by applying it to contracts the other routes link: 156,181 of 156,236
  agree with the tender route (99.965%; the rest are one package planned twice), 509,357 of
  509,363 with the office rule. It links 86,395 contracts (`bld.contract_plan.rule =
  'organisation_title'`). A tie-break among several packages by best title was 98.4% right on the
  tender route and is not used.
- contract → cancelled tender, third rule (a re-tendered package): the package's tender was
  cancelled and the contract was later signed under a new tender whose notice was never captured;
  the package is often planned twice (two APP revisions), so neither plan rule gives one plan, and
  the plan / tender work stayed `cancelled` beside a contract-only work (C-780688 / T-153824). For
  a contract with no tender notice and no plan link: same organisation, same package number
  (spaces ignored; the plan's when the tender has one, else the first word of the tender's package
  text), signed after the cancelled tender closed and at most 400 days later, titles alike
  (trigram similarity of the first 80 characters ≥ 0.5), the tender has no contract of its own,
  exactly one such tender. The contract joins that tender's work (`bld.member.link =
  'contract_retender'`; 247 contracts on 9 Dec 2026).
- Many-to-one: all tenders of a plan package (re-tenders after a cancellation, 1,586 packages) and
  all their contracts (194 packages have 2-22 contracts) are one work. `contract_taka` is the sum
  of the contracts, `firm_id` the firm of the largest; the stage is `completed` only when every
  contract is.
- Anchor (`/w/<anchor_record_id>`): the latest contract, else the latest tender, else the plan.

| members (9 Dec 2026, after the third rule) | works |
|---|---|
| plan + contract (no tender notice) | 627,571 |
| plan only | 315,999 |
| contract only | 101,386 |
| plan + tender + contract | 169,333 |
| plan + tender | 23,664 |
| tender + contract | 9,167 |
| tender only | 2,139 |
| portal work / ADP project | 36,189 / 1,567 |

**Portal lines that are not works** are left out in step 10 (they are in `src`, not in `pub`): a
title that is only a number or an amount (492 lines: a misread column or a budget line, "৮",
"১৬,৬৪,৪৮৯/৭৬"), a title in the legacy SutonnyMJ font encoding (80: Latin letters standing for
Bangla ones; budget heads, fees, table headers that cannot be shown as typed), a title that is only
a place name (99), and an English title that names no object (122: "LGSP-2", "T R", "fdd", "Test
project"). 36,189 of 37,015 portal lines remain. Titles that contain the collector's redaction mark
inside the text are kept: they are real works.

### Stage and overdue (`etl.work_stage`, `etl.work_overdue`; tests in `test_rules.sql`)

- `completed`: every contract has a published completion (eCMS `Completed` or an experience
  certificate), or the portal marks the line `বাস্তবায়িত` / 100%.
- `under_way`: a contract is signed and not all are completed; a portal line marked
  `বাস্তবায়নাধীন`; an ADP project.
- `cancelled`: no contract and the latest tender notice is cancelled.
- `tender_open` / `tender_closed`: no contract, the latest tender closes after / before now (Dhaka).
- `planned`: everything else (plan packages without tender or contract, portal lines with no
  status, `প্রস্তাবিত`).
- `cancelled` also: a signed contract whose latest tender notice says "Contract Terminated" and
  that is not completed (231 works on 9 Dec 2026; `stage_at` NULL, the date is not published).
- **A status goes stale.** eCMS keeps a line's status as of its first harvest and never updates it;
  the experience certificate copies it (SOURCE.md, "eCMS status is stale"; no harvest date per line
  survives). So an `Ongoing` counts as a published status only while the end the eCMS line itself
  prints is less than a year old (`etl.status_unfinished_current`, threshold `status_stale_days`
  = 365); the same clock applies to the portal's `বাস্তবায়নাধীন` and its end date. An older
  `Ongoing` says nothing about today.
- `status_published` (extra column): a contract has `Completed`, or an `Ongoing` that is not
  stale, or the portal line is `বাস্তবায়নাধীন` with a recent end.
- `overdue`: `under_way`; a status source that is **not stale** shows a contract (or the portal
  line) unfinished; and the due date has passed: the later of the planned completion (award page,
  else tender lot, else plan) and the end that status source prints (a later eCMS end is an
  extension). 5,604 works on 9 Dec 2026 (21,703 before the stale rule; 15,451 of those rested on
  an `Ongoing` whose own end was more than a year old). The indicator's `detail` gives
  `planned_completion`, `status_end`, `due`, `days_past`, `status_source`.
  **Deviation:** about 75% of contracts have no status source at all (eCMS covers 19%); they stay
  `under_way` with `status_published = false` and are never called overdue, because nothing
  published says they are unfinished. The app should say "completion not published" for
  `under_way` works with `status_published = false` and a planned completion in the past (707,423
  works on 9 Dec 2026, most signed before 2024; it includes the works whose `Ongoing` went stale).
- **`completion_unpublished`** (a feed stage, `etl.feed_stage`): a work `under_way` whose planned
  completion has passed while no status source says anything current about it
  (`status_published = false`). `work.stage` stays `under_way` (a contract was signed), but
  `work_place.stage` says `completion_unpublished` (as it says `overdue` for overdue works), so a
  place feed or count can leave them out with one index scan. `place_stat.n_completion_unpublished`
  counts them; `place_summary.n_under_way` **leaves them out** and `place_summary.n_completion_unpublished`
  holds them (BD: 707,422 completion not published, 48,036 under way on 9 Dec 2026). The app
  should say "completion not published" for them. The hourly run uses the same function.
- `stage_at`: planned advertisement (planned), publication (open), closing (closed), signing
  (under way), eCMS end / certificate / portal end (completed), cancellation (cancelled) — **only
  when the cancellation date is known** (`etl.cancelled_on`): `egp_tender_status.cancelled_at` is
  when the warehouse first *saw* the cancellation, and its first run back-filled 6,338 tenders
  with 2026-08-12. The date is used only when it is not that first day and not more than 30 days
  (`cancel_seen_late_days`) after the closing; otherwise `stage_at` is NULL (5,266 of 5,524
  cancelled works, the 231 terminated contracts among them) and the feed sorts by the closing day (`work_place.sort_date`).

### Location (`work_place`)

| `work_location.precision` / `evidence` | P |
|---|---|
| `point` (`gps_confirmed`, `gps_only`; `gps_only`+`low` = outside the office district, kept with confidence low) | 1 |
| `road` with `road_in_map` | 2 (line = `pub.road.geom`; for a `scattered` road only the pieces touching the named upazila; none → P4, evidence `road_code_scattered_outside_upazila`, 78 rows) |
| `union` | 3 |
| `upazila`, `city_corporation` (all evidences incl. `office_upazila`, `office_territory`) | 4 |
| `district` (all evidences incl. `office_district_in_text`, `office_territory_district`) | 5 |
| `national`, `not_stated`, no row yet | 6 |

- A pin's union / upazila is recomputed by point-in-outline on DeshMap's own outlines, so a pin
  always lies in the place it is listed under.
- **Pins that are not a site are not drawn** (independent check, 9 Dec 2026): a coordinate (to 5
  decimals) given to records of two or more works that the warehouse's text reading puts in two or
  more different unions is an office default (25.09468, 88.59655 carried 16 works naming Patari,
  Aihai, Shironti and Sapahar unions): each record keeps the union its text names (P3), else its
  upazila (P4), evidence `shared_point`. A pin typed with at most 2 decimals (about 1 km) becomes
  the union or pourashava it falls in (P3 / P4), else its upazila, evidence `coarse_point`.
  On 9 Dec 2026: 358 coarse and 118 shared pin rows (of 56,258), none drawn.
- **A place read from the text must be named in the text.** The warehouse read "Mirpur" (Dhaka,
  Kushtia) as Meherpur district (11,886 `district_in_text` rows, 95.8% of that district's) and
  "Mirpur Thana, Dhaka" as Meherpur Sadar upazila; more than half of Meherpur's page was Dhaka
  work. For a row with evidence `district_in_text`, `named_district`, `lot_district`,
  `named_upazila`, `upazila_in_text` or `lot_location` outside the office's district, the place
  must be named in the record's text (title, description, package text, lot location and
  identification, award-page location): one of its aliases as words, or a close spelling - inside
  a joined word ("meherpurpabna"), one letter off, the same consonant skeleton (`dm_skel`:
  "borkol" = Barkal), or two letters off (three for names of 9+ letters) - but a word that is
  itself the exact name of a place outside that district is that place, not a misspelling
  ("mirpur" is not "meherpur"). A row that fails is not used: P6, evidence
  `place_name_not_in_text`. On 9 Dec 2026: 13,316 rows dropped, 13,031 of them Meherpur (11,886 `district_in_text`, 879
  `lot_district`, 264 `named_upazila`, 2 `named_district`); most of the rest are the reverse
  misreading ("Kushtia–Meherpur road" read as Mirpur upazila). Meherpur's page went from 13,160
  works and Tk 213 bn to 5,590 works and Tk 31 bn; 265 rows from offices elsewhere remain, each
  naming Meherpur.
- **Only current places.** A place that is not current stands for its `successor_id`
  (`bld.place_cur`): the Dhaka thanas reclassified into the city corporations (9,577 works were on
  Banani, Demra … on 9 Dec 2026; now Dhaka North 8,949 / South 5,797 `work_place` rows), unions
  converted to pourashavas (38 record rows; P4, evidence `union_converted_to_pourashava`). A
  current union whose upazila was reclassified lies in the city corporation (`upazila_id`, the
  statistics' ancestors, `place_summary.rank_in_parent`). `pub.place` itself is unchanged.
- **Road lines far from the named upazila are not drawn.** A P2 line more than about 2 km
  (0.02°) from the outline of the upazila the record names (1,681 record rows; up to 35 km: "Road
  ID 333325073 … Upazila Kaliakoir" drawn in Kaliganj) stays at that upazila, P4, evidence
  `road_far_from_named_upazila`, `road_code` kept. Closer lines are border noise between the road
  map and the outlines.
- Portal works: the portal's union (warehouse hostname alias, else BBS code, else the union name in
  the host inside the portal's upazila) = P3, else the portal's upazila = P4; where the portal
  list's codes meet no place, the host still names the district ("panchgaonup.moulvibazar.gov.bd"):
  the council's name from the first label inside that district (P3 union / P4 upazila, evidence
  `portal_host_name_in_district`), else the district (P5, `portal_host_district`). Unplaced portal works: 2,374 → 46 (1,124 now P3/P4 by name, 1,204 P5).
- ADP projects: their district field = P5; "National" = P6.
- Per work: same place from several records = one row (best confidence); a coarser row that only
  repeats a finer row's ancestor is dropped; P6 only when nothing else.
- **Extra columns:** `road_code`, `office_district_id`, `record_id` (the record that gave the
  place), `stage` (the work's stage, `overdue` instead when overdue, `completion_unpublished`
  instead for a work under way past its planned completion with no current status) and `sort_date` (closing day for
  open tenders, else `stage_at`) — copies of the work's values so a place feed is one index scan.
  `union_id` holds the union **or the pourashava** (the tier below the upazila).

**Sharpening** (`35_sharpen.sql`, rules in its header): award-page `work_location` text → contracts,
lot `location` text → tenders; runs of 1-3 words normalised with `dm_norm` and looked up in
`place_alias` (no acronyms, no alias under 4 letters, a stop list of generic words); a district name
is only a district; other places count only inside the office's district, the warehouse's districts
for the record, or a district the text names, and only when the run names one place there (or one
place and places inside it: the larger is taken); texts that read as an office address or "anywhere"
are skipped; a run that is part of the office's own name is dropped; a road named after its ends,
a river, the "East" part of a split place, a pourashava without the word pourashava, a city
neighbourhood that shares a rural union's name are not used; at most three places; the result must
be finer than and inside what the record already had; a text that names two or more districts (a
corridor or a list) gives districts only; "Sundarban" is the forest, not the union; a single-digit
national highway ("N 6") marks a road text. 77,623 records sharpened (68,366 contracts,
9,257 tenders). **Measured:** 300 random sharpened rows read by hand, 291 judged right (97.0%); the
9 wrong ones (railway-area names in Chattogram city, a road named after its ends, a transmission
line route) were then excluded by the last three rules (re-checked: all 9 no longer sharpen wrongly).
The independent check read 36 more (32 right, 2 wrong: an N6 corridor pinned to Kansat union,
"Sundarban" taken as the union; 2 partial: a text naming two places gave one); the two wrong kinds
are now excluded (both examples re-checked). After that a further 40 random sharpened rows read
by hand: 39 right, 1 partial ("Basail Sakhipur upazila" gave Sakhipur only), none wrong. Partial
results (one of two named places) remain.

### Work type and headline

`etl.work_type(title, nature)`; English titles are read as noun phrases (the object of the first
"construction of / supply of / repair of …", whose last keyword is the head noun; a generic building
takes its type from the institution it is at; a road id or chainage means road; a voltage means
electricity; repair of buildings, vehicles and equipment is `repair_maintenance`, repair of roads,
bridges, embankments, water and power lines stays with the object). Bangla titles: the last keyword
before the verb. Labels and headline phrases: `etl.work_type_phrase` (same words as
`src/lib/i18n/glossary.ts`). Headline = type + most precise place ("কাপাসিয়া উপজেলায় সড়কের কাজ" /
"Road work in Kapasia upazila"; "… ও আরও ২টি উপজেলায় …" when the work has other places at that
precision; type alone when unplaced; "সরকারি কেনাকাটা" / "Government purchase" for unclassified goods).
Rules added after the second independent check (each a case in `test_rules.sql`): office
equipment, a printer cart, calendars, envelopes and note books are office supplies; a floor, a
door or a window is a building ("2nd and 3rd floor of Sadar Police Fari in/c Civil Sanitary and
Electrical Works" is a building, not electricity); repair of a building's doors at a sub-station
is building repair; an institution named in a road's name ("Karimpur School raod Existing
Culvert") is not the object. Test sets: `fixtures/work_type_labels.tsv` (300 titles, rules tuned on it: 91.7% right) and
`fixtures/work_type_holdout.tsv` (100 titles labelled after tuning, never tuned on: 83% right,
86.5% when the answer is not `other`; the figures were 90.3% / 81% before the fixes below, which
came from a check of 60 other works, so the held-out set is still untouched by tuning). Rules
added on 9 Dec 2026 (each a case in `test_rules.sql`): goods bought for a hospital or school are not
a building ("Procurement of Linen … at Upazila Health Complex" → `other`, "Government purchase");
"laning" is road work; buried pipes, LLP and cusec schemes are irrigation; repair of the sanitary or
electrical works of a building is building repair; in a numbered list only the first item's place
counts; the head itself can name the institution ("academic building"); Bangla "সিসি ঢালাই" /
carpeting with no other object is a road. **Bangla headlines never show a Latin name:** where
`place.name_bn` is Latin (67 unions and some pourashavas have no Bangla name in any source) the
Bangla headline names the nearest larger place with a Bangla name; Char Fasson upazila (1,444
works) has its Bangla name চরফ্যাশন set in `etl/places/build_place.sql`; a Sadar upazila whose
Bangla name lacks সদর (Narsingdi Sadar "নরসিংদী", Noakhali Sadar "নোয়াখালী") gets it there too, so the
Bangla headline names the upazila, not the town.

### Tables (rows on 9 Dec 2026, after the nightly run and two hourly runs)

| table | rows | notes |
|---|---|---|
| `record` | 2,288,017 | extra columns: `source_key` (numeric source id), `tender_id`, `office_name`, `package_no`; `published_at`/`closes_at`/`opens_at` are `timestamptz` (Dhaka wall clock converted), `signed_at`, `planned_*`, `actual_end` are dates; `detail.value_source` = `award_page` / `contract_list`; `detail.office_name_from` (see below) |
| `record_place` (new) | 2,467,669 | each record's own places before records are merged into works: `record_id`, `precision`, `place_id`, `source`, `evidence` |
| `work` | 1,287,015 | extra: `title_bn`, `status_published`, `n_plans`, `n_tenders`, `n_contracts` |
| `work_place` | 1,337,203 | see above |
| `firm` | 80,880 | extra: `tenderer_id`, `n_on_time` / `n_late` (eCMS end vs planned completion, where both exist), `n_offices` |
| `office` | 15,994 | extra: `contract_taka`, `n_contracts` |
| `place_stat` | 247,215 | extra: `n_overdue`, `n_completion_unpublished`; `fiscal_year = 'unknown'` when none |
| `place_summary` | 5,525 | current places only |
| `indicator` | 231,314 | extra: `record_id` (the record the numbers come from) |
| `load_log` | per run | from `src.load_log` (`source`, `rows_read`, `rows_loaded`, `started_at`, `finished_at`, `high_water`) |
| `build_info` (new) | 1 | `built_at`, `rules_md5` (`etl.rules_md5()`: the rules this pub was built with), `src_loaded_at` |

Rows on 9 Dec 2026 after the rebuild for the second independent check's findings (swapped 09:04
Dhaka) and one hourly run.

**National ID numbers** (CLAUDE.md) are masked in every published text: a 10-17-digit number after
an NID / national ID / smart card / voter ID label, English or Bangla, becomes `[number removed]`
(`etl.mask_nid`, `etl.mask_nid_jsonb` for every string in `detail`; 10 contract records and 2 firm
addresses on 9 Dec 2026). In **addresses** (firm address, `detail.contractor_address`,
`office_address`, office address) a bare 13- or 17-digit number (the older NID shapes) is masked
too unless it starts with the 880 country code of a phone number (`etl.mask_address`; one firm,
"…Kotwali, Chittagong.1514718642782", 15 = the Chattogram district code). Elsewhere bare long
numbers are not touched: every bare 13- or 17-digit number in other text was a budget code,
contract number or chainage. `src` keeps the text as copied (it is never shown).

**Titles.** A contract's title is the award page's package name (the title as typed, with its
package number cut off when it starts with it: `etl.strip_package`), else the contract list's
title: that one is the reference with the package number cut off by the source, often badly
("House/EM Electrical renovation …", "No:35.01.0000… Procurement …"; 51,422 titles on 9 Dec
2026). `etl.clean_title` also drops a leading package-number token (two or more `/` and a digit,
"Oil/4thQ/ 2025-2026"), "No:<number>" and "& Package No. <number>"; repairs mojibake (UTF-8 read
as Windows-1252 with the lost bytes turned into `?`: "Lama â?? Suwalac" → "Lama - Suwalac",
"noâ??s" → "no's"; the original character cannot be known, so a dash between words, an
apostrophe before an "s", nothing for a quote); a Bangla title garbled the same way ("Ã Â¦Â¦…")
cannot be read and is dropped, as is a title with no letter ("77777777777777777"); a work then
takes another member's title, and 146 works have no title at all (the headline stands in).
Descriptions and `detail` keep the text as published, mojibake included. A contract with
no nature on the tender, plan or eCMS line takes it from the award page's "award for" (87,533
contracts had none and their goods were headlined "Government work").

**Tender office.** A tender takes its office name from its plan package or its award. One with
neither takes it from other tenders of the same organisation printed with the same official
address (or the same procuring-entity code) when those name exactly one office;
`detail.office_name_from` = `same_official_address` / `same_procuring_entity_code` (1,347
tenders). 903 tender works still have no office (no plan, no award, no such neighbour); they are
listed under the office district only.

`source_url`: tenders `https://www.eprocure.gov.bd/resources/common/ViewTender.jsp?id=<id>`,
contracts the stored award-page path on that host, plans
`…/ViewPackageDetail.jsp?appId=&pkgId=&pkgType=&from=home`, portal works the page they were read
from; ADP projects have none.

**firm**: name = `core_firm.name` for an account, else the most frequent listed spelling.
Debarment: e-GP register rows whose normalised name equals the firm's name key; `match` =
`name_and_district` (the two addresses name the same district) or `name_only`; `debarred = true`
only for a debarment in force today that matched by name and district, or by a name no other firm
carries. Everything matched is listed in `debarment` (with `in_force`, `match`,
`firms_with_this_name`), so the app can say "a firm of this name is on the debarment list".

**place_stat / place_summary**: a work counts once in every place it has a row for and in every
ancestor; its whole value counts in each (values are not split, so siblings do not add up to their
parent). Unplaced works count only nationally and, in `place_summary.n_unplaced_office`, under the
office's district. `place_summary`: `n_works`, `taka` (all time), `*_fy` (current fiscal year),
`*_prev_fy`, `taka_per_person_fy` / `_prev_fy` (2022 population; national, divisions, districts,
upazilas only), `rank_in_parent` (by taka per person in the previous fiscal year, else by taka),
`n_siblings`, `parent_median_per_person_prev_fy`, `national_median_per_person_prev_fy` (median over
places of the same tier), `n_tender_open`, `n_under_way` (without the works whose completion is
not published), `n_completion_unpublished`, `n_overdue`, `n_completed`,
`n_placed_here_only` (works placed at this level, "somewhere in this …").

**indicator** (thresholds only in `etl.threshold`): `single_bidder` (award page says 1 bid; NULL is
not 1), `overdue` (= `work.overdue`), `far_from_estimate` (|contract − estimate| > 20% of the
estimate), `dominant_firm` (> 50% of an office's contract value in a fiscal year, ≥ 5 contracts; on
that firm's works for that office and year).

### Search and indexes

`work.search`, `firm.search`, `office.search`: `tsvector` (`simple` configuration: no stemming,
English and Bangla mixed) over titles / headlines / package numbers and tender ids / names. Trigram
GIN on `lower(work.title_en)`, `work.title_bn`, `firm.name_norm`, `lower(office.name)`,
`place_alias.alias_norm`; prefix btree (`text_pattern_ops`) on `firm.name_norm` and
`place_alias.alias_norm`. Typing a tender id: `record (tender_id)`.

Feed: `work_place (district_id | upazila_id | union_id, stage, sort_date desc, work_id)`; firm:
`work (firm_id, signed_at desc)`; office: `work (office_id, stage_at desc)`; unplaced works of a
district: `work (office_district_id, stage_at desc nulls last) where best_precision = 6` — the
query must say `order by stage_at desc nulls last` (without it Postgres sorts NULLs first, cannot
use the index and takes 0.6 s for Dhaka instead of 0.2 ms; the same holds for the office index);
record → work:
`record (work_id)`, `work (anchor_record_id)` unique; map: GiST `work_place (geom) where geom is not
null`. `etl/check/queries.sql` runs the representative queries with `EXPLAIN ANALYZE`. Pins and
lines straight from `work_place` suit z10 and closer (z12 tile 1 ms, z10 36 ms); a z8-size box
holds 24,000 rows (117 ms), so low zooms need counts per place (`place_summary`) or pre-built
tiles — not built here.

### Hourly (`etl/refresh.sh tenders` → `etl/build/tenders.sh`)

In place on `pub`, one transaction: changed and newly cancelled tenders get their `record` row
rebuilt by `etl.v_tender_record`; a new tender joins its plan package's work (same rule) or its
contract's, else starts a new unplaced work (P6, under the office district); the tender fields and
stage of touched works are recomputed with `etl.work_stage`; works whose tender closed since move to
`tender_closed`; the same NID masking, tender office lookup and cancellation date rule as at
night. Places, statistics, indicators, firms, offices wait for the nightly build.

The hourly update does **not** reload the rules: it runs only while `etl.rules_md5()` equals
`pub.build_info.rules_md5`, i.e. the rules in schema `etl` are the ones the live `pub` was built
with. A nightly build installs new rules before it builds; if it then fails, the hourly update
exits 1 (no mixing of two rule sets in one table) until a nightly run succeeds. `build.sh`,
`swap.sh` and `tenders.sh` take the refresh lock when run by hand (`DESHMAP_LOCK_HELD` is set
when `etl/refresh.sh` already holds it). `swap.sh` reports a failure to drop `pub_old` after the
commit as what it is (the swap happened; the next swap drops `pub_old`).

### Checks (`etl/check/reconcile.ts`, `pnpm test:data`)

49 checks, about 160 s; any failure stops the nightly refresh before the swap. Besides §7:
- **counts and the award-value sum are exact up to what the warehouse collected after the copy**:
  the copy's high-water mark per source (`src.load_log`, in the source column's own clock) says
  which warehouse rows are newer (`captured_at` / `scraped_at` / `loaded_at` later than it); those,
  plus 0.01% (at least 10 rows) for rows deleted since, are the only allowed difference. For the
  award sum: the awards read after the copy plus Tk 1 crore. (Until 9 Dec 2026 a two-sided 0.2%
  was allowed: about 2,270 plans, 1,800 contracts or Tk 15 bn could have gone missing silently.)
- placement against the warehouse allows each documented demotion only at the levels it can
  lower (a dropped text reading at upazila / district, a demoted pin at point and road …);
- place honesty, independent of the warehouse: every pin inside the place it is listed under;
  every `work_place` district / upazila / union id a place; no pin typed to 2 decimals; no pin
  coordinate shared by works the warehouse's text reading puts in different unions; for every
  district with 50+ `district_in_text` rows, at least 75% of them name the district exactly in
  the text (88-100% elsewhere; Meherpur was 4%); no portal work unplaced whose host names a district;
- no work past its planned completion without a current status shown as `under_way` in a feed;
  BD's `n_under_way + n_completion_unpublished` = the works under way;
- re-tendered packages: contract-only works with exactly one cancelled plan / tender twin (same
  organisation and package number, signed within 400 days after the tender closed, titles alike)
  at most 0.5% of the cancelled works;
- no bare 13- or 17-digit number (not an 880 phone number) in a published address; excluded
  **table** names (not only column names) in `src`, `src_incr`, `bld` and the checked schema;
- the field-by-field sample also compares the tender closing time, the contract status against
  the eCMS lines, and each sampled e-GP record's warehouse places with the warehouse's
  `work_location` rows (successors and the documented demotions allowed).
- placement per kind on each record's **own** places (`record_place`), not its work's (a plan
  record must not borrow its contract's place); allowed below the warehouse only by the documented
  demotions (`road_code_scattered_outside_upazila`, `road_far_from_named_upazila`,
  `union_converted_to_pourashava`);
- the sum of all contract values against the contract list's own total (0.5%, the list is
  rounded); no contract value without a stated source; 30 contract-list values field by field;
- works at `tender_open` equal the works whose latest tender is open and not cancelled (between
  build time and now);
- orphans: `work`/`record` → `firm`, `office`; `indicator`, `record_place` → their parents;
- no `work_place` row on a place that is not current; no road line drawn more than ~2 km from
  its named place;
- no overdue work resting on a stale or missing status; every overdue work under way, with a
  published status and a due date passed; no cancelled work dated on the back-fill day; no work
  under way whose contract was terminated;
- linking: contract-only works with exactly one obvious plan-only twin (same organisation and
  package number, plan year in the window, titles alike ≥ 0.6, values within 0.5-2x) at most 1%
  of contract-only works (84,571 on the old build; 0 now); no work with two plan packages; tender
  works without an office at most 1,000;
- no national ID number in any published text (`record`, `firm`, `office`, `work`), written
  independently of `etl.mask_nid`; no Latin letters in a Bangla headline; no portal line whose
  title is a number or SutonnyMJ text;
- the field-by-field sample also covers portal works (same portal, title and allocation) and ADP
  projects (title, allocation, ministry); an empty plan title passes only when the plan's
  description has no words.

## Citizen places as built (`app.citizen_place`)

§5's P1 includes a "citizen pin approved by a moderator". Such pins are not in `pub` (which is
rebuilt every night) but in `app.citizen_place` (db/migrations/110_contributions.sql): the record id
the pin was sent for, lng/lat (6 decimals), `precision = 1`, `source = 'citizen'`, and the union /
upazila / district the point falls in on `pub.place` outlines at approval time. A row exists only
while its pin is approved; taking the pin down deletes it. `getWork()` lists these first among the
work's places (evidence `citizen_pin`) and then reports `bestPrecision` 1. The nightly build, the
tiles and the feeds do not read them yet (see docs/ARCHITECTURE.md "Contributions, accounts and
moderation"); a pin is never placed on a centroid — it is where a person put it, zoomed to 15 or
closer.
