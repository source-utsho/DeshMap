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
`src` or `pub`; a random sample of 200 records compared field by field with the warehouse.

## Places as built

Built by `etl/places/run.sh [schema]` (default `pub`; about 100 s; safe to run again). It exports the
place sources, loads them into `src`, builds `place`, `place_alias` and `road` as `*__build` tables,
runs `etl/places/check.sql` on them and only then swaps them in (one transaction). A failed check
leaves the previous tables untouched. `PLACES_SKIP_EXPORT=1` reuses the last export.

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
