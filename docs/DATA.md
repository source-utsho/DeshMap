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
| **Round 2, R1** (section "Other sources (round 2, R1)") | | |
| `adp_project_allocation`, `adp_book_project` (project rows with a code), `project_master` | 1,163 / 14,446 / 1,443 | ADP projects by 9-digit code (`A-`): allocations FY2020-21 to 2026-27, cost, spending, approved period |
| `ecnec_project_approval`, `ecnec_approval_detail`, `ecnec_project_link` | 778 / 778 / 89 | ECNEC approvals (`E-`) |
| `wb_award_notice`, `wb_award_bidder` (awarded only), `wb_contract_award` | 5,916 / 8,494 / 10,432 | World Bank award notices (`WN-`) and contracts (`WC-`) |
| `core.tender_match` (usable only) | 2,991 | World Bank notice / BPPA report → e-GP tender |
| `bppa_contract_award`, `bppa_award_notice` (as `src.bppa_noa`) | 3,505 / 2,749 | BPPA award reports (`B-`) and award notices (`BN-`) |
| `mdb_contract`, `mdb_award_notice`, `mdb_award_link` (not ADB) | 459 / 22 / 20 | AIIB contracts (`MC-`), AIIB / IsDB award notices (`MN-`) |
| `aims_project` | 1,335 | ERD aid projects (`ER-`) with their district lists |
| `relief_orders`, `ddm_local_orders` | 1,242 / 703 | DDM relief orders (`R-`), district relief / upazila PIO notices (`DL-`) |
| `agency_project_pipeline` (projects and components) | 1,355 | agency project lists, BWDB with upazila (`AP-`) |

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

**Round 2, R1: the other sources, column by column** (each export file in `etl/export/` lists what
it leaves out and why; the source's own published fields, never a person's private details):
- `adp_project_allocation`, `adp_book_project`, `project_master`, `ecnec_*`: all published budget
  and approval figures, names of projects and agencies. `adp_book_project.project_name_raw` is
  copied only to read the approved period from it (the Bangla books' font is broken); not shown.
- `wb_award_notice`: everything **but `notice_text`** (bidders' names and addresses, people).
  `wb_award_bidder`: the **awarded** bidder's name, e-GP tenderer id and evaluated price only (no
  evaluated or rejected bidders, no addresses, no reasons). `wb_contract_award`: everything but
  `record` (it holds `teammemfullname`, a World Bank staff member).
- `bppa_contract_award`: the award report's fields **but** `officer_name`, `officer_designation`,
  `responsive_names_raw` (the other bidders), `supplier_address`, the warehouse's compliance
  readings and page copies. `bppa_award_notice`: **never `text`**, nor `officer_*`,
  `responsive_names_raw`, `consultant_address`, `report_fields`, file bookkeeping.
- `mdb_contract`, `mdb_award_notice` (not `contractor_address`, `raw`), `mdb_award_link`: AIIB and
  IsDB only. **ADB (`adb_opd_contract`) is not copied**: non-commercial terms, the owner has not ruled.
- `aims_project`: the columns and, from `record`, only `description`, `sectors`, `url`.
- `relief_orders`: **not `text_excerpt`** (it names MPs and private persons). `relief_allocation`
  is **not copied** (vision-read rows with private persons' and MPs' names). `ddm_local_orders`:
  office, title, programme, date, links.
- `agency_project_pipeline`: everything, projects and components only.
- **Suppliers and winners** (World Bank, AIIB, IsDB, BPPA) are shown only when the name reads as a
  firm (`etl.firm_name_shown`: an individual consultant is a private person; the World Bank's
  "INDIVIDUAL CONSULTANT" is not a name; since the second independent check of R1 an official's
  post with no firm word - "… ,Superintending Engineer", "Executive Engineer, RHD", which BPPA
  printed as the winner - and a firm's director by name are not either; since the check of the
  stage-1 fixes, 11 Dec 2026, a representative printed before his firm, "<Name>, Senior
  Consultant, <Firm>, Inc.", "Mr. <Name>, <FIRM>", is shown as the firm only, and not at all when no
  firm follows; a World Bank winner whose name the Bank withheld - an individual - is not shown by
  its e-GP tenderer id either, which identifies that person on e-GP). A BPPA report's
  **office** (`pe_name`) is not shown when it is a person's name (`etl.office_name_shown`: 60
  reports print the official, "Dr. …", "Md. …, Executive Engineer, …"; since the third check
  also a name with no honorific, "<Initials> <name>", `etl.person_name_shaped`: 35 more reports;
  since the check of the stage-1 fixes an official named before the post, "<Name> ID No-… Executive
  Engineer, RHD Road Division, Munshiganj", is shown as the post and office only, and a label with
  a name, "Tender/Proposal : MD. …", is no office);
  the agency stays the
  organisation, and such a record has no office (and no OCDS buyer). **Titles and descriptions** of these awards are not
  shown when they name a person (`etl.names_person`: "Mr. …", "Contract with Md. … as Program
  Specialist", an individual consultant's post with a name; since the second check also with no
  honorific: "Contract between <body> and <person>", "… CONSULTANT, RHD(MOHAMMAD …)",
  "PMU-S-304: MOHAMMAD …"; since the third check (11 Dec 2026) an individual's or single-source
  contract one of whose parts - between a code's colon, brackets, commas, dashes - reads as a
  person's name with no honorific at all, "PMU-S-286: <FULL NAME>", "S-249: AKM <name> (ML
  PROGRAMMER)", "Sr. <name>" (`etl.person_name_shaped`: two to six words, no word of a post, an
  office, a place or a thing, and a common part of a Bangladeshi name or initials before it), and
  "INT'L:<NAME>--<subject>", and for any method a post with a name in closing brackets, "S-41/2:
  RESIDENT COURT EXPERT (<NAME>)": 82 more World Bank contracts' titles; their package number, the
  Bank's contract reference, which repeats the name, is shown only as its code before the colon,
  "PMU-S-286", else not at all (84), and neither title nor reference is shown when it repeats the name
  of a supplier who is a person (`etl.repeats_name`: "S-11.2: <NAME> (PROC. CONS)" beside the
  supplier "MD. <NAME>"); titles that are placeholders, "Contract signed", "He has been
  selected as first rank", "Not Applicable", `etl.placeholder_title`, are no title either: 60;
  since the check of the stage-1 fixes also "Contract signed on <date>", "<firm> is recommended
  for contract sign", "Invitation / Notification / Letter for Contract Signing", and a BPPA
  notice's title that is only its package code takes the reference's description). Since that
  check also an individual's contract titled "<post>: <First Last>" with a name of any origin
  (`etl.western_name_shaped`: two to four capitalised words, none of a post, an office, a place or
  a thing), "<Name> is recommended by evaluation committee …", "… awarded to <Initials> <Name>
  under …", and a BPPA report's package name or description that repeats the supplier BPPA prints
  when that supplier is a person (`etl.repeats_name`: an individual consultant's report titled by
  the consultant's own name). Since the second check of the stage-1 fixes (12 Dec 2026) also "Contract
  of <Name> for a period of …", "<Name> has signed Draft Negotiated Contract …", "NAT'L:<NAME>-<subject>"
  (a single dash; the package number of four single-source contracts), a contract description naming
  the supplier's proprietor "of the one part and Md. <Name>, <village>" or opening "(<Name>) Director,
  …", and `etl.repeats_name` counts a word spelled a letter apart ("EXAMPL" for "EXAMPLE"); an
  officer by rank and name ("Brig. Gen (Rtd.) Md. …, ndc") is no office, or only the post after it.
  BPPA dates with a misread year (a two-digit year read as the year 24: "0024-03-05", ten reports)
  are unknown, not shown (`etl.plausible_date`: none before 1971). A BPPA notice that cancels an
  award ("Cancellation of Notification of Award", `etl.cancels_award`) is not a record. Nor are titles that are a letter (`etl.award_title`,
  `etl.letter_text`: BPPA notices' `reference_description` is often the whole notification letter,
  with the addressee's address and the signing official's mobile number and personal email; the
  first quoted item of such a letter is the title when it reads as one, else there is none, and
  `detail.reference_description` is kept only when it is not a letter). The record and its source
  link stay (independent check of R1, 11 Dec 2026). **Election-related items** - ERD projects
  about elections, relief orders and notices for MPs, reserved seats or constituencies
  (`etl.about_election`, wide) - are not records at all; nor (`etl.election_work`, narrow: words
  about elections, voting, voters, constituencies, Members of Parliament) ADP projects, ECNEC
  approvals, contract awards, agency-list projects and **gov_projects projects** about them - the
  Election Commission's out-of-country voting and electoral-ICT projects, "সংসদ সদস্য ভবন ও এমপি
  হোস্টেল", the voter registration system; ballots and voting machines. The Parliament
  Secretariat's own purchases (CCTV, an ECG machine) stay. **The Election Commission's own
  procurement is shown unless it is about elections, voting or voters** (its identity-card
  project IDEA, its servers, printers and networks), as e-GP's records of the Commission always
  were: the rule reads what is bought, not who buys (`etl.election_work` ignores the
  Commission's name; second independent check of R1: the rule had read the buyer's name in two
  World Bank titles and left them out while the Commission's other purchases stayed, and read
  "stakeholder constituencies" as electoral). **For the owner:** whether all of the Commission's
  procurement should be left out instead (then e-GP's 256 records of it too).
- Left out as unusable (reported, not a rule): `wb_plan_activity` (77,349 rows: only 110 carry a
  Bangladesh reference; the rest are other countries' plan lines - PK-, MG-, BF-, TR- … - filed under
  Bangladesh project ids, with run-on descriptions), `jica_bid_amount` (394 amount lines; project,
  date and firm not parsed, half in Japanese), `wb_notice` / `mdb_procurement_notice` (notices,
  with contact persons; not works), `imed_*` (report indexes), `project_snapshots` (keyed by the
  retired app's ids). Not used yet, and not a defect: `imed_project_progress` (86 rows of IMED's
  physical and financial progress of projects; the plan's "ECNEC/IMED" - a later round can add it
  to the ADP projects' status, which no R1 source gives; found by the independent check of R1).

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
`P-<plan package id>`, `L-<local work id>`, `G-<gov project id>`, and since round 2 (R1) the other
sources' prefixes in "Ids" below. Columns: `kind`
(`tender`/`contract`/`plan`/`local_work`/`project`; R1: `adp_project`, `ecnec_approval`, `wb_award`,
`wb_contract`, `bppa_award`, `bppa_noa`, `aiib_contract`, `mdb_award`, `aid_project`,
`relief_order`, `relief_local`, `agency_project`), `work_id`, `source_url`, `title_en`, `title_bn`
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
`search tsvector`, `updated_at`, `site_kind` (round 2, docs/LOCATE.md method 2: `purchase` | `site`;
null while the gate `purchase` is off; the hourly update sets it for the works it adds; a work with
a pin or a line is always `site`).

**`pub.work_place`** — `work_id`, `seq`, `precision smallint` (§5), `place_id`, `district_id`,
`upazila_id`, `union_id`, `geom geometry(Geometry,4326)` (Point for P1, LineString/MultiLineString for
P2, else null), `evidence text`, `confidence` (`high`/`medium`/`low`), `source`
(`warehouse`/`award_text`/`lot_text`/`title_text`/`title_gps`/`portal`/`citizen`), `differs_from_office bool`.
Round 2 (docs/LOCATE.md "What is stored and shown"; also on `record_place`): `method` (the location
method that gave the row: `typed_coords`, `road_cited`, …; null for the warehouse's own reading and
sharpening), `feature_id`, `licence` (`public_record`: coordinates typed in the record; `lged`: an
LGED road line), `role` (`site` | `delivery` | `office`), `stretch_m int4range`, `how jsonb` (the
facts behind "how we know where", never coordinates), `corroborated_by`.

**`pub.firm`** — `firm_id bigint pk` (stable across rebuilds: derived from the warehouse firm identity
where one exists, else a hash of the normalised name), `name`, `name_norm`, `address`, `n_contracts`,
`total_taka`, `first_signed`, `last_signed`, `n_completed`, `n_ongoing`, `n_overdue`, `debarred bool`,
`debarment jsonb`, `search tsvector`.

**`pub.office`** — `office_id bigint pk` (stable hash of ministry + organisation + office name),
`name`, `ministry`, `organization`, `district_id`, `address`, `n_works`, `total_taka`, `search tsvector`;
round 2 (docs/LOCATE.md method 2): `place_id`, `place_precision`, `place_evidence`
(`office_address_text` | `office_name_text` | `office_district`): where the office is, read from its
address (else its name) with the sharpening matcher; said on a purchase's page, never drawn.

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
| 6 | not placed — only the buying office's district is known | listed under the office | স্থান জানা নেই / Place not known |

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
  `n_parts`, `n_names`, `scattered`. Every 9-digit code in `src.lged_road_segments` (70,377 on 10 Dec
  2026; until round 2 only the 25,622 with `road_in_map` in `work_location`): a title citing a road
  the warehouse did not match can be drawn on it (docs/LOCATE.md method 1, `36_locate.sql`). The
  road map's own codes say which upazila a code's first five digits stand for (`bld.road_prefix`). `scattered = true`
  (1,780 roads of the 25,622 matched ones; 4,881 of all 70,377 since round 2) means the pieces under one code lie much further apart than the road is long —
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
build took 1,419 s (step 30 288 s, since made about 90 s faster) and the checks 160 s. After the
third check's fixes (`etl/refresh.sh full`, 13:01-13:42 Dhaka, machine load average about 48 from
other sessions): copy 241 s, build 2,037 s (places 126, step 10 460 - one statement 313 s, since
rewritten to take under a second with the same result -, 20 304, 30 275, 35 212, 50 410, 90 153),
checks 194 s, swap under 1 s. After the fourth check's fixes (`build.sh` on the same copy,
16:13-16:41 Dhaka): build 1,672 s (places 103, step 10 183, 20 264, 30 243, 35 195, 50 450, 90 158),
checks 245 s, swap under 1 s. The hourly `etl/refresh.sh tenders` takes about 16-35 s.

Steps (`etl/build/`, each prints its row counts; build.sh prints seconds):

| file | builds | s |
|---|---|---|
| `00_rules.sql` + `test_rules.sql` | schema `etl`: stage, overdue, feed stage, fiscal year, stable ids, title cleaning, NID and address masking, thresholds, work-type classifier, headline, title agreement, material grades; 142 test cases (16 stage, 126 other) | 1 |
| `test_work_type.sh` | classifier on `fixtures/work_type_labels.tsv`; fails under 85% | 1 |
| `test_locate_fixtures.sh` | location rules on their fixtures (docs/LOCATE.md): `etl.typed_coords` on `typed_gps_labels.tsv` (fails under 99% pair precision or any box test wrong), `etl.is_purchase` on `purchase_labels.tsv` (fails under 97%) | 2 |
| `views.sql` | `etl.v_tender_plan`, `etl.v_tender_record` (shared with the hourly run; dropped after the build so they never block the copy into `src`) | 0 |
| `etl/places/run.sh pub_next` | `place`, `place_alias`, `road` (exports the place sources itself) | 99 |
| `10_links.sql` | `bld.member`: which records form one work (incl. re-tendered packages and plan versions); which portal lines are works (headings, demonstration notice) | 79-425 |
| `20_record.sql` | `record` (with NID and address masking and the tender office lookup) | 255 |
| `30_place.sql` | `bld.record_place` from `work_location`, portal hosts, project districts; successors of places that are not current; far road lines and road networks, default, centre, far-from-text and coarse pins not drawn (DeshMap's own reading of the pin records' text, `bld.pin_read`); text readings whose place is not named dropped; round 2: typed coordinates DeshMap reads (method 0, `bld.title_gps`, about 90 s of it) | 200-310 (605 on 10 Dec 2026, machine load about 45) |
| `35_sharpen.sql` | sharpened rows from award-page and lot location text (the matcher is `etl.read_place()`, defined here, also used by step 60) | 97-246 |
| `36_locate.sql` | the location engine's methods after sharpening (docs/LOCATE.md): method 1, cited LGED road IDs (`bld.road_prefix`, `bld.road_cite_judged`; rows only while its gate is on - off since 10 Dec 2026) | 72 |
| `40_work_place.sql` | the places of each work; `record_place` | 18 |
| `50_work.sql` | `work` (incl. `plan_stale`, `site_kind`), then `work_place` with the feed columns (the classifier is most of it; since 10 Dec 2026 it runs once a row, not once per use: `offset 0` in the work CTE) | 325-713 |
| `60_firm_office.sql` | `firm`, `office` | 14 |
| `70_stats.sql` | `place_stat`, `place_summary` | 18 |
| `80_indicator.sql` | `indicator` | 8 |
| `90_search_index.sql` | search columns, indexes (incl. trigram GiST for nearest names, GIN for title ILIKE), `load_log`, `build_info`, statistics | 100-170 |

The build runs with `enable_parallel_hash = off`: parallel hash joins on the big joins outgrew the
container's 1 GB `/dev/shm` ("could not resize shared memory segment"). Working tables live in schema `bld` (rebuilt each night, never read by the app). Rules live in
schema `etl` (functions only; not swapped).

### Ids

- `record_id`: `T-<tender_id>`, `C-<egp_contracts.id>`, `P-<egp_app_plan_line.id>`,
  `G-<gov_projects.id>`, `L-<first 12 hex of md5(host|source_path|row_no)>` (portal lines have no
  source id). Round 2, R1 (`src/lib/ids/record.ts` reads them; each key's shape is checked there):

  | prefix | kind | key | source |
  |---|---|---|---|
  | `A-` | `adp_project` | 9-digit ADP project code | ADP / RADP books, ADP 2026-27 allocations |
  | `E-` | `ecnec_approval` | 24 hex, the warehouse's record id | ECNEC approval letters |
  | `WN-` | `wb_award` | `OP` + 8 digits, the Bank's notice id | World Bank award notices |
  | `WC-` | `wb_contract` | the Bank's contract id (digits) | World Bank contract data |
  | `B-` | `bppa_award` | BPPA record id | BPPA contract award reports |
  | `BN-` | `bppa_noa` | BPPA NOA id | BPPA award notices |
  | `MC-` | `aiib_contract` | `<24 hex>-<n>` from `aiib:<hex>:<n>` | AIIB contract list |
  | `MN-` | `mdb_award` | `aiib-<24 hex>` / `isdb-<n>` | AIIB / IsDB award notices |
  | `ER-` | `aid_project` | AIMS id | ERD Aid Information Management System |
  | `R-` | `relief_order` | warehouse id | DDM relief allocation orders |
  | `DL-` | `relief_local` | warehouse id | district relief / upazila PIO notices |
  | `AP-` | `agency_project` | first 12 hex of md5(list, name, period, location) | agency project lists |

  `D-`, `U-`, `UN-`, `CC-`, `PS-`, `DIV-` stay place ids; search finds the new ids only as
  written with the hyphen, and never `R-…` (a regional highway is named R-545).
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
- contract → plan for a contract whose tender has no plan link (rules revised after the third
  and fourth independent checks, 9 Dec 2026; `10_links.sql`): every plan line with the same package
  number (spaces ignored) planned for a **fiscal year** from three years before the fiscal year of
  the signing date up to that year is a candidate, and the **next** fiscal year's lines too for a
  contract signed in June (or in May when nothing of its own window agrees, see below),
  **first rule** of the same office name (letters and digits only), **second rule** (for the
  contracts the first does not link) of the same organisation (`etl.name_key`; e-GP spells one
  office differently from list to list: Comilla / Cumilla, "Noakhali O&M Division" / "Noakhali WD
  Division, BWDB", "Tangail Pourashava" / "Office Of The Tangail Pourashava, Tangail"). The titles
  must agree (trigram similarity of the first 80 characters of the cleaned titles ≥ 0.9, or ≥ 0.5
  when one title contains the other: `etl.title_contained`, the first 30 letters and digits of one
  occur in the other; the contract's title is the award page's package name with its own package
  number cut off, else the contract list's title; the first rule also accepts a pair where one
  side has no title). Among
  the agreeing candidates the latest plan year wins; several plan lines left in that year are
  versions of one package (an APP revision re-enters a package under a new id: same office,
  number, year and title) and the best title, then `RevisePackage` over `Package`, then the newest
  package id is taken (the tender route's own tie-break) - for the second rule only when they are
  all of one office, else the contract stays unlinked (ambiguous). `bld.contract_plan.rule` =
  `office` / `organisation_title`, `n_versions` = how many plan lines were left in that year.
  **Why:** the first rule used to link by number alone (about 270 links with unrelated titles:
  "Lube Oil, Gear Oil" joined a plan for "Spare Parts of Travelling Band Screen" whose open tender
  the contract then hid, C-945289 / T-1376447) and both rules took the latest year before looking at
  titles, so a number reused the next year won over the right, older plan, and two plan lines of
  one package left the contract unlinked; the second rule read the contract list's badly cut
  title first. The twin check (below) counted 3,798 contract-only works beside exactly one obvious
  plan-only twin and 3,895 beside two or more. **Validated** by applying both rules to the
  contracts the tender route links (the answer key): first rule 160,939 of 161,102 agree (99.90%;
  99.95% when one plan line fits; among versions 94%, the other being the same package's other
  line), second rule 5,244 of 5,247 with one plan line and 23 of 25 with versions in one office;
  versions in several offices 0 of 1 (so not linked). They link 545,708 (office) and 91,202
  (organisation) contracts (540,900 and 86,395 before); twins left: 23 contract-only works with one,
  82 with two or more (ambiguous, left unlinked). The open tender the old link hid is shown again
  (works with a live tender hidden by another package's contract: 1 → 0).
  **Fourth independent check (9 Dec 2026).** (1) The window ended at the fiscal year of the
  signing date (this text said "the signing year", which read as a calendar year would have
  included them), but packages for the coming year - outsourcing, yearly maintenance, medicine -
  are signed in May and June, before their plan year starts: on the tender route 1,061 of 168,155
  contracts (0.63%) have their plan in the next fiscal year, 1,025 signed in June, 34 in May, 2 in
  October. The twin check shared the window and so could not see the 1,169 contract-only works
  with one plan-only twin this left (1,147 of them in the next year, Tk 3.0 bn of plans shown as
  planned beside the contract): the "3,798 → 23 twins" above was an artefact of that window. A June
  contract now also sees the next year (the latest year wins, as before); a May contract only when
  no plan of its own window agrees (May treated like June took a reused number's next-year plan:
  62 more wrong links on the answer key). (2) Titles of similarity 0.5-0.9 agreed with the tender
  route only 101 times in 139: right ones are mostly the same title behind the plan's package code
  ("WR-160: Annual maintenance …"), wrong ones a different object under one number ("Supply of
  Indigenous Buffalo" / "Supply of Murrah Buffalo", furniture for two different schools); with the
  containment test 97 of the 101 right ones are kept and 25 of the 38 wrong ones dropped.
  **Validated** on the answer key: first rule 161,957 of 162,098 agree (99.91%; wrong package 58,
  was 86; the other 83 are the same package's other version), second rule 5,273 of 5,274 (wrong
  0, was 4); 1,096 links to a next-year plan, 1,052 exact. **Effect** (9 Dec 2026): 546,570 office
  and 91,447 organisation links (545,708 and 91,202 before), 1,144 of them to a next-year plan;
  of the contracts linked before, 150 now go to another plan (78 to the next year's line, 72
  away from a plan whose title only looked alike, 69 of them to an earlier plan with the same
  title) and 11 are no longer linked; 1,116 are newly linked (1,066 to a next-year plan).
- plan versions (fourth independent check, 9 Dec 2026): an APP revision re-enters a package under
  a new id and only one line gets the tender or contract, so the other stood as a plan-only work:
  the package showed twice, under way and planned (4,604 works, Tk 80.5 bn counted twice in planned
  totals, 1,428 shown as upcoming). Plan lines of the same office, package number, fiscal year and
  **identical** title (the whole cleaned description, letters and digits only, case ignored;
  `etl.title_norm`) are one package: the lines without a tender or contract join the work of the
  one that has one (`bld.member.link = 'plan_version'`); when none has, they join the
  `RevisePackage`, else the newest package id. A group in which two or more lines have their own
  tender or contract is left alone. Only identical titles, because where two lines of one office,
  number and year with titles of similarity ≥ 0.8 but not identical both had a contract, 388 of 492
  pairs went to different firms (two packages); with identical titles 11 of 159. On 9 Dec 2026:
  3,628 lines joined a work with a tender or contract, 1,135 joined another plan-only line. Such a
  work has `n_plans` > 1 (the versions); its estimate, planned dates and title come from the line it
  is rooted at (`50_work.sql`).
- contract → cancelled tender, third rule (a re-tendered package): the package's tender was
  cancelled and the contract was later signed under a new tender whose notice was never captured;
  the package is often planned twice (two APP revisions), so neither plan rule gives one plan, and
  the plan / tender work stayed `cancelled` beside a contract-only work (C-780688 / T-153824). For
  a contract with no tender notice and no plan link: same organisation, same package number
  (spaces ignored; the plan's when the tender has one, else the first word of the tender's package
  text), signed after the cancelled tender closed and at most 400 days later, titles alike
  (trigram similarity of the first 80 characters ≥ 0.5), the tender has no contract of its own,
  exactly one such tender. The contract joins that tender's work (`bld.member.link =
  'contract_retender'`; 247 contracts on 9 Dec 2026, 126 after the revised plan rules, which now
  link the others to their plan directly).
- Many-to-one: all tenders of a plan package (re-tenders after a cancellation, 1,586 packages) and
  all their contracts (194 packages have 2-22 contracts) are one work. `contract_taka` is the sum
  of the contracts, `firm_id` the firm of the largest; the stage is `completed` only when every
  contract is. **That sum is never set against the plan's estimate** when the contracts come from
  two or more tenders (review round 1, 9 Dec 2026: on 9 Dec all 176 multi-contract works were so;
  they are the same package awarded twice, a yearly repeat or another site under a reused number):
  no `far_from_estimate` (167 such indicators before; check "far_from_estimate on contracts of two
  or more tenders added up" = 0) and no "X% more than the estimate" on the page
  (`src/lib/indicators` `comparableToEstimate`, which also leaves out rate, hire and framework
  contracts and those under 2% of the estimate, as the build does).
- Anchor (`/w/<anchor_record_id>`): the latest contract, else the latest tender, else the plan.

| members (9 Dec 2026: before → after the third check's fixes → after the fourth's) | works |
|---|---|
| plan + contract (no tender notice) | 627,571 → 635,829 → 636,962 |
| plan only | 315,999 → 307,652 → 301,745 |
| contract only | 101,386 → 93,258 → 92,151 |
| plan + tender + contract | 169,333 → 169,226 → 169,226 |
| plan + tender | 23,664 → 23,860 → 23,871 |
| tender + contract | 9,167 → 9,155 → 9,157 |
| tender only | 2,139 → 2,202 → 2,218 |
| portal work / ADP project | 36,189 → 27,963 → 27,892 / 1,567 |

After the fourth check's fixes (same copy of the source; the "before" figures include the hourly
runs since 13:42): `planned` works 331,804 → 325,841 and Tk 3,947 bn → 3,865 bn (82 bn of
planned value was counted twice), `plan_stale` 177,339 → 173,212; 4,593 works hold two or more
versions of one plan package.

**Portal lines that are not works** are left out in step 10 (they are in `src`, not in `pub`): a
title that is only a number or an amount (492 lines: a misread column or a budget line, "৮",
"১৬,৬৪,৪৮৯/৭৬"), a title in the legacy SutonnyMJ font encoding (80: Latin letters standing for
Bangla ones; budget heads, fees, table headers that cannot be shown as typed), a title that is only
a place name (99), and an English title that names no object (122: "LGSP-2", "T R", "fdd", "Test
project"). Titles that contain the collector's redaction mark inside the text are kept: they are
real works; a title made only of redaction marks (a beneficiary roster, 380 lines) is not.
**Headings** (third independent check, 9 Dec 2026: about 26% of the lines): many portals put the
programme in the title column ("কাবিখা", "টিআর", "এলজিএসপি-২", "উন্নয়ন সহায়তা তহবিল", "এডিপি"), and
their tables carry header and total rows ("প্রকল্পের নাম", "মোট") and allowance heads ("বয়স্ক ভাতা").
A title that names no object (`etl.work_type` = `other`, no verb of work such as নির্মাণ / মেরামত /
সংস্কার / ভরাট) and stands, letters only, on three or more portals is a heading
(`bld.portal_heading`, 201 such titles). When the line's description names a work and is not a
pasted table ("ক্রমিক নং প্রকল্পের নাম …"), the description is the title shown (`record.title_bn`;
the heading stays in `detail.title_as_printed`; 2,690 lines); otherwise the line is not a work.
27,963 of 37,015 portal lines remain (36,189 before): 8,226 fewer.
After the fourth independent check (9 Dec 2026): a title usually printed as **one word** on three
or more portals is a heading whatever type the classifier gives it ("স্বাস্থ্য", health, on 4
portals was typed a health building; "ভিজিডি" - also "ভি জি ডি" - and "ভিজিএফ", the VGD and VGF
allowances, on 23 and 18 portals); a description of one word ("RICE") does not stand in for a
heading; a title that is a link ("CLICK AND DOWNLOAD http://…") is not a work.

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
- **`plan_stale`** (extra column, `etl.plan_stale`, third independent check): a `planned` work with
  a plan line and no tender or contract seen whose fiscal year is more than two years behind the
  current one (`plan_stale_years` = 2; in 2026-27 that is 2023-24 and older). The stage stays
  `planned`; the app should say "planned (no tender seen)" / "পরিকল্পনায় আছে (দরপত্র দেখা যায়নি)".
  The hourly run clears it when a tender joins the work. 177,339 of 331,815 planned works on 9 Dec
  2026.
- **The e-GP system's demonstration notice** ("This is an Invalid Tender. This is used to explain
  corrigendum process in egp system", T-18659, published 2016, "closing" 2028, shown as open) is
  not a procurement: `etl.is_test_notice` leaves it out of `record` and `work` (night and hourly;
  the tender count check allows it within its slack).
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
| `point` (`gps_confirmed`, `gps_only`; `gps_only`+`low` = outside the office district, kept with confidence low) | 1, unless a shared default, a place centre, far from the place its text names or with a coordinate typed to 2 decimals (below) |
| `road` with `road_in_map` | 2 **only when LGED's road map names the road the record names** (`etl.road_name_agrees`, since the independent check of L1, 10 Dec 2026: the code-to-line link is unreliable; else P4 at the upazila, evidence `road_name_differs` or, for a map road with no name, `road_name_unchecked`; docs/LOCATE.md method 1) (line = `pub.road.geom`; for a `scattered` road only the pieces touching the named upazila; none → P4, evidence `road_code_scattered_outside_upazila`, 78 rows; a road network → P4, `road_network`) |
| `union` | 3 |
| `upazila`, `city_corporation` (all evidences incl. `office_upazila`, `office_territory`) | 4 |
| `district` (all evidences incl. `office_district_in_text`, `office_territory_district`) | 5 |
| `national`, `not_stated`, no row yet | 6 |

- A pin's union / upazila is recomputed by point-in-outline on DeshMap's own outlines, so a pin
  always lies in the place it is listed under — **except** within the 2 km band of outline noise
  around the one union its own text names (review round 1, 9 Dec 2026): there the pin is listed
  under the named union (still P1, evidence `pin_union_from_text`; not when the pin lies in a
  namesake of the name, which then settles which one is meant). Before, 2,186 drawn pins were
  headlined "in Torabganj union" over a title that says "under Char Kadira Union", the pin 366 m
  outside Char Kadira (T-793614). Check: "pins within 2 km of the union their text names listed
  under another union" = 0.
- **Pins that are not a site are not drawn** (independent checks, 9 Dec 2026; rule rewritten
  after the third, `30_place.sql`). DeshMap reads the record's own text (title, description,
  award-page location, lot text): a union or upazila named explicitly ("X Union", "Union: X",
  "8 No X", "X UP", "X Upazila", "Upazila: X") in the pin's district or the office's, one place per
  name, the longest name read ("Char Bhurungamari Union" is not Bhurungamari), a district's name
  is the district, "X Pourashava" is not union X, generic words ("Sadar") are not names, and a union
  counts only inside the upazila the same text names. (The first version relied on the
  warehouse's `union_area_id`, empty on 91% of point rows: 95 office-default coordinates carrying
  238 works stayed drawn.) Not drawn, first that applies:
  - `shared_point`: one coordinate (5 decimals) given to records of two or more works whose texts
    name two or more different unions - an office default (25.09468, 88.59655 carried 16 works
    naming Patari, Aihai, Shironti and Sapahar unions). The record keeps the union its text names
    (P3), else the warehouse's text-confirmed upazila (`gps_confirmed`) or the upazila its text
    names (P4), else its district (P5).
  - `point_on_place_centre`: within 30 m (0.0003°) of the centre of a union, pourashava, upazila or
    district (outline centroid, label point or COD-AB centre): a centroid typed as a site; the
    record keeps that place.
  - `point_far_from_named_place`: the text names exactly one union, in the pin's district **or the
    office's** (the office's since the second independent check of L1, 10 Dec 2026: "Pakutia Union …
    Nagarpur, Tangail" was drawn in Khas Pukuria, Sirajganj, 18 km away, because a pin across a
    district line was never compared with the union), and the pin lies more than about 2 km (0.02°)
    outside its outline: the pin contradicts the text and the
    named union stands (P3), as the warehouse does for an upazila (`conflict =
    gps_outside_named_place`). Closer is outline noise (union outlines are an older survey). 40
    random cases read by hand: 38 right, 2 wrong ("Upazila: Sadar" read as Sadarpur), fixed by the
    generic-word rule. Not done for an upazila DeshMap reads: 25 such cases were mostly misreadings
    ("District Jashore", an office's name), and the warehouse already tests a pin against the
    upazila its own reading names. **Not when the pin lies in a namesake** (fourth independent
    check, 9 Dec 2026): a union of another upazila whose name is the one the text gives, one
    letter off or with the same consonant skeleton (`dm_skel`). The reading took the wrong one of
    two namesakes and the pin settles which: "Sonaray Union, Upazila: Sadar, Dist: Nilphamari"
    was read as Sonaray of Domar (the generic-word rule skips "Sadar"), the pin lies in Sonaroy of
    Nilphamari Sadar; "Dewpara Union … Godagari" as Dwippur of Bagmara, the pin in Deopara,
    Godagari; "R Ataikula Union Santhia" as Ataikola of Pabna Sadar; "Saitara Union …
    Chirirbandar" as Satair of Birganj. 15 records keep their pin. Two such unions of one upazila
    (Padua / Parua, both Rangunia) stay demoted: there the text's spelling is all there is.
  - `point_far_from_named_upazila` (only for a pair DeshMap read itself, method 0, docs/LOCATE.md):
    the text names no union but exactly one upazila by name ("X Upazila", "Upazila: X") and the pin
    lies more than about 2 km outside it, and not within 2 km of another upazila the text names as a
    bare word: the named upazila stands (P4). "under roughanathpur union … Harinakundu Upazila
    jhenaidah" (C-645593) was drawn 12 km away in Kaliganj, let through by the warehouse's reading of
    "jhenaidah" as Jhenaidah Sadar; the award page of C-708896 says "Chilmari Upazila", its title
    "Bhitorband Union … Nageswari", and its pin, 95 m from Bhitarband in Nageswari, stays.
  - `point_far_from_named_pourashava` (every pin; second independent check of the stage-1 fixes,
    12 Dec 2026): the text names a pourashava ("Under Shakhipur Pouroshava", "Narail Pourashava":
    the one or two words before the pourashava word, matched with the pourashavas of the pin's
    district, the office's and the upazilas the text names by the same name, one letter off or the
    consonant skeleton, `bld.pin_pourashava`), every match has an outline, and the pin lies more than
    about 2 km from all of them and from every union the text names: P4 at the one pourashava, else
    their one upazila, else P5. "… Under Shakhipur Pouroshava, Upazila: Sakhipur" had been drawn 16.6
    km away in Basail; "Chapainawabganj Pourashava" in Godagari, Rajshahi. The union's test comes
    first. 36 of 330 pourashavas have no outline; a pin whose text names one of them is not tested.
  - `point_refused_in_work`: a pin of a work within about 20 m of a pin another record of the same
    work had refused by one of the three tests above takes that refusal and its place. The warehouse
    read the union of a contract (refused, 20 km off) but not of its plan, which had the same title
    and pair and was drawn as exact: 11 works, the page saying "Exact place" and "the coordinates are
    not shown" together.
  - `coarse_point`: latitude **or** longitude typed with at most 2 decimals (about 1 km; both before
    the independent check of L1, which found "22.39, 91.81234" drawn as exact): the union or
    pourashava it falls in (P3 / P4), else its upazila. Build of 10 Dec 2026: 869 pin rows (377 both
    coordinates, 492 one). The value is compared, so "90.5300" counts as two decimals; the work page
    says "at least one of them stops at the second decimal place (as 90.53 or 90.5300 do)", not that
    the record writes two decimals (second check of L1: C-685812 types "Longitude 90.5300").
  On 9 Dec 2026 (full refresh 13:01-13:42 Dhaka): 3,144 pin rows of 56,254 not drawn - 2,099
  `point_far_from_named_place` (2,084 after the namesake rule of the fourth check), 692 `shared_point` (659 to the named union, 29 to an upazila, 4 to
  the district), 21 `point_on_place_centre`, 332 `coarse_point` (476 before: 358 coarse, 118
  shared). 30 random far cases read by hand: each union read is the one the text names ("Under
  Fulbaria Union … Upazila: Kaliakoir"), the pins 2.1-15 km outside it. Checks (independent readings): no drawn coordinate shared by works
  whose texts name different unions of the pin's district (104 coordinates before), no drawn pin
  more than 2 km outside the one union its text names (857 before), no pin within 30 m of a place
  centre (12 before).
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
  naming Meherpur. **A place name used as a material grade is not the place** (fourth independent
  check, 9 Dec 2026): "Sylhet sand" (coarse sand of a stated fineness, bought all over the
  country) put 170 works from offices in other districts into Sylhet district (275 record rows),
  145 of them headlined "… in Sylhet district". `etl.material_grade_re()` takes "Sylhet sand",
  "Sylhet coarse sand", "সিলেট বালু" … out of the text before the test, so such a row stands only
  when the text names Sylhet elsewhere.
- **A district tag is not its Sadar upazila** (review round 1, 9 Dec 2026; `40_work_place.sql`). The
  warehouse reads a trailing district tag ("[Sharankhola] [Bagerhat]", "Sarail Brahmanbaria") as the
  Sadar upazila (`named_upazila`, `upazila_in_text`, `text_upazila`, `lot_location`), so the work
  also stood "somewhere in Bagerhat Sadar" beside its real place in another upazila (Brahmanbaria
  Sadar: 296 of its 2,727 works). A Sadar upazila read from text is dropped from a work when the
  text never says Sadar and the work has a place at upazila precision or finer in another upazila
  of the same district (1,419 work rows on the pub before the fix, 56 Sadar upazilas). Check:
  "Sadar upazilas read from a district tag beside a place in another upazila" = 0.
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
- **A road code that covers a network is not drawn as "on this road"** (third independent check,
  9 Dec 2026: code 506034050, a "Village Road A" of 119 pieces and 174 km over five upazilas): a code
  of 10 or more separate pieces (`road.n_parts`), or a line longer than 20 km when the title states
  no chainage or a stretch under a tenth of it (`etl.stated_length_m`: "Ch. 00m-3113m", "ch. 11+100
  km to 28+100 km"). The record stays at its upazila (P4), evidence `road_network`, `road_code`
  kept: 1,025 record rows (525 drawn work rows before). Shorter roads stay drawn whole even when the
  work is a stretch of them: the work is on that road.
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

**Round 2, the location engine** (docs/LOCATE.md; each method adds rows only while its gate in
`app.loc_gate` is on):
- **Method 3, a named institution matched to a gazetteer point** (`36_locate.sql`, schema `gz` from
  `etl/gz/run.sh`; gates `gazetteer_a`, `gazetteer_b` **off**: both failed the back-test on 12 Dec
  2026, docs/LOCATE.md "Method 3 as built"): `etl.site_phrase` reads the institution(s) a title names;
  a record with no pin or line, of a site work type, not a purchase, placed in a union or upazila, whose
  every institution resolves at tier A or B to one gazetteer cluster would get a P1 row (evidence
  `site_gazetteer`, method `gazetteer_a` / `gazetteer_b`, source `gazetteer`, the point's licence,
  `feature_id`, `how`). Nothing is added while the gates are off; `bld.m3_query`, `bld.m3_judged`,
  `bld.m3_accept`, `bld.m3_eval` keep every decision. A point from the LGED survey also waits for the
  gate `gazetteer_lged_coords` (its licence is unclear). The geometry of rows licensed `ODbL-1.0` or
  `hdx-other` stays out of the OCDS file and the API (`src/lib/loc/licence.ts`).
- **Method 0, typed coordinates the warehouse did not read** (`30_place.sql`, gate on): pairs read
  by `etl.typed_coords` from the title and description that the warehouse has no point for, inside
  Bangladesh, in an upazila outline, not swapped, and within about 2 km of an upazila the record's
  text names (else in a named district, else the office's) become `work_location`-like rows (view
  `bld.wl`, `place_seq` 100+, evidence `gps_text`, source `title_gps`, method `typed_coords`) and go
  through every pin check above. A number broken inside its decimals ("23.8 9656", "24.14.08") is
  refused, not cut short (independent check of L1). 10 Dec 2026: 6,052 of 71,528 pairs read were new and kept (7,407
  refused for lying far from the named place: wrong coordinates), giving 5,571 P1 rows on 5,285
  records (2,460 works, 80 of them current); 481 more became areas by the pin checks. `bld.title_gps` keeps every pair and why.
  Since the second check of L1 a kept pair is also tested against the one union its text names in
  the office's district (`point_far_from_named_place`) and, when it names no union, against the one
  upazila it names (`point_far_from_named_upazila`): the 2 km test above accepts an upazila the
  warehouse misread ("jhenaidah" as Jhenaidah Sadar).
  Since the independent check of the stage-1 fixes (11 Dec 2026) every pin - the warehouse's and
  DeshMap's - whose text names a union neither reading knows ("Anahola Union" for Anehola,
  "Chowkibari" for Chaukibari, "Union: Dauki, Upazila: …") is tested against the unions a loose
  reading of that name matches (`bld.pin_union_fuzzy`: one letter, skeleton, direction-free core,
  the sibling rule, in the pin's upazila and the upazilas the text names; else strictly in the
  pin's and the office's district): none within 2 km and the pin is `point_far_from_named_place`
  (P3 at the one match, else P4 / P5); the one match also counts for `shared_point`. A title of
  one pair with a description pair more than 2 km away gives no pin (`pairs_disagree`). The work
  page's sibling sentence (`named_place_id`) is bounded to 2 km. Details: docs/LOCATE.md method 0.
- **Method 1, cited LGED road IDs** (`36_locate.sql`, gate **off**): built and measured, not used -
  the LGED segments' road codes do not reliably match the roads titles cite (docs/LOCATE.md). **The
  warehouse's own P2 lines** had the same fault (about a quarter of named lines are the titled road):
  since the independent check of L1 a line is drawn only when LGED's name for it agrees with the
  record's text (`etl.road_name_agrees`, `bld.wl_road_name`); the rest stay at their upazila (P4,
  `road_name_differs` / `road_name_unchecked`). An owner / warehouse question remains open (is the
  link right for some class of roads?). Method 1 applies the same name check to a cited code's line
  (statuses `road_name_differs` / `road_name_unchecked` in `bld.road_cite_judged`, no row added),
  and accepts a prefix upazila the title names itself ("… under Matlab Uttar Upazila" placed by the
  warehouse in Matlab Dakkhin; second check of L1).
- **Method 2, purchases** (`50_work.sql`, `60_firm_office.sql`, gate on): `work.site_kind`
  (`etl.is_purchase`; a title that builds or repairs a place, Bangla or English, is never one -
  `etl.site_work_words`; a development project only when its title says it buys; a drawn work is a
  site; a numbered ferry repaired "at X ferry ghat" is the repair of a vessel, a ghat's pontoon is
  not), `office.place_id` / `place_precision` / `place_evidence` (the office's address, else its
  name, read by `etl.read_place()`). No geometry; feeds and statistics unchanged.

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
by hand: 39 right, 1 partial ("Basail Sakhipur upazila" gave Sakhipur only), none wrong. **A text
naming two or three places is used only when all of them can be kept** (third independent check,
9 Dec 2026): "Kasba Pourashava, Kharera UP" or "Panka- Narayanpur" used to give one union, showing
a multi-site work as "somewhere in this union" (114 records); such a record now keeps what it had
(the upazila holding them).

### Work type and headline

`etl.work_type(title, nature)`; English titles are read as noun phrases (the object of the first
"construction of / supply of / repair of …", whose last keyword is the head noun; a generic building
takes its type from the institution it is at; a road id or chainage means road; a voltage means
electricity; repair of buildings, vehicles and equipment is `repair_maintenance`, repair of roads,
bridges, embankments, water and power lines stays with the object). Bangla titles: the last keyword
before the verb. Labels and headline phrases: `etl.work_type_phrase` (same words as
`src/lib/i18n/glossary.ts`). Headline = type + most precise place ("কাপাসিয়া উপজেলায় রাস্তার কাজ" /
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
**Goods are a purchase** (third independent check): a building, religious-place or market type on
goods holds only when the title starts by building something (a works package filed as goods);
otherwise the first goods keyword in the title (furniture, stationery, vehicles, medicine, food,
electrical items), else `other` ("Government purchase"); a road, bridge, embankment or water type
found outside the object holds only for construction materials bought for it ("Supply of asphalt
materials for … roads"). Goods works typed as a building or place went from 3,812 to 712, as
road, bridge, embankment or water from 12,395 to 8,893 (mostly materials bought for them). The
labelled sets are unchanged: 91.7% and 83% (each new rule is a case in `test_rules.sql`).
Rules added after the fourth independent check (9 Dec 2026; each a case in `test_rules.sql`): a
car park ("Multilevel Car Parking System"), a storage house, store house, godown, warehouse or
cold storage is a building (godowns were food relief or vehicles); a lift gate or flap gate is
irrigation (a sluice's gates were a building); a house connection is water supply; a building
type found only by the fallback scan of a **service** title is not taken ("Transportation of urea
fertilizer … to … Buffer Godown" stays a service); in a Bangla title whose last keyword is
electricity, the object of the first clause wins when it names one ("… রাস্তা মাটি দ্বারা পুনঃ নির্মান
ও … মসজিদে সোলার প্যানেল স্থাপন", a KABIKHA / TR line with a solar panel at the end, is road work, not
electricity: 78 portal works now road, 28 repair, 8 a mosque); only then, because in "X বিদ্যালয়
হতে Y পর্যন্ত মাটি ভরাট ও ইট সলিং" the first clause names only a landmark. The labelled sets are
unchanged: 91.7% and 83%. 1,990 works changed type in all (1,859 with English titles: 878 sluice-gate
works from a building, repair, vehicle or market type to irrigation, 323 godowns from food relief
to a building or its repair, 238 godowns, warehouses and storage houses from `other` to a
building, 147 car parks from vehicles to a building, 94 services from a building to services).
**"… and N other upazilas"**: N is the number of other places at the work's best precision. The
build subtracted the work's own place twice until 9 Dec 2026, so 29,218 works with two places read
"in X" only; checked now (0).


Third independent check of R1 (11 Dec 2026): a service that studies, plans, designs or staffs
something builds nothing, so a sector's word in its title names the client, not the work ("S-35:
ORG & MANAGEMENT STRUCTURE OF REB", a consultancy, was "Electricity work"): `consultancy_services`
for nature services with such words and no building, repair, supply or running word; a medical gas
pipeline, system or line at a hospital is `building_health` (was "Water and sanitation work"); a
Bangla research or feasibility title (গবেষণা, সমীক্ষা; not গবেষণাগার, a laboratory) is consultancy
(a BARD research project on the market for Cumilla khadi was "Market or ghat work"). The work-type
fixture is unchanged (275 of 300). 476 works change type on the build of 11 Dec 2026: 117 to
health building (medical gas), about 270 services to consultancy, 65 consultancy to "other" (works
whose title is now a placeholder, or whose anchor changed when R1 awards joined).
Second independent check of the stage-1 fixes (12 Dec 2026): a title that opens with the study
("Feasibility Study and Detailed Design for Construction of … Bridge", "Feasibility Study on …",
"Study on / of / for …") is `consultancy_services` whatever its nature or later words say (the
fixture still 275 of 300).

### Tables (rows on 9 Dec 2026, after the rebuild for the fourth independent check, swapped 16:45 Dhaka)

| table | rows | notes |
|---|---|---|
| `record` | 2,279,899 | extra columns: `source_key` (numeric source id), `tender_id`, `office_name`, `package_no`; `published_at`/`closes_at`/`opens_at` are `timestamptz` (Dhaka wall clock converted), `signed_at`, `planned_*`, `actual_end` are dates; `detail.value_source` = `award_page` / `contract_list`; `detail.office_name_from` (see below) |
| `record_place` (new) | 2,459,519 | each record's own places before records are merged into works: `record_id`, `precision`, `place_id`, `source`, `evidence` |
| `work` | 1,264,789 | extra: `title_bn`, `status_published`, `plan_stale`, `n_plans`, `n_tenders`, `n_contracts` |
| `work_place` | 1,314,532 | see above |
| `firm` | 80,880 | extra: `tenderer_id`, `n_on_time` / `n_late` (eCMS end vs planned completion, where both exist), `n_offices` |
| `office` | 15,602 | extra: `contract_taka`, `n_contracts` |
| `place_stat` | 244,465 | extra: `n_overdue`, `n_completion_unpublished`; `fiscal_year = 'unknown'` when none |
| `place_summary` | 5,525 | current places only |
| `indicator` | 229,907 | extra: `record_id` (the record the numbers come from) |
| `load_log` | per run | from `src.load_log` (`source`, `rows_read`, `rows_loaded`, `started_at`, `finished_at`, `high_water`) |
| `build_info` (new) | 1 | `built_at`, `rules_md5` (`etl.rules_md5()`: the rules this pub was built with), `src_loaded_at` |

Rows after the rebuild for the fourth independent check's findings (`etl/build/build.sh` on the
copy of 9 Dec 2026, checks 60 of 60, swapped 16:45 Dhaka; the first hourly run after it changed 280
tenders and added 49 works, and `pnpm test:data` passed 60 of 60 before and after it). Fewer
works than after the third check (1,270,712): plan versions joined their package's work (4,763
plan lines), contracts joined next-year plans, 71 portal lines became headings or links. After
the third check's rebuild (13:42 Dhaka) 8,226 portal headings and the e-GP demonstration notice
stopped being records.

**National ID numbers** (CLAUDE.md) are masked in every published text: a 10-17-digit number after
an NID / national ID / smart card / voter ID label, English or Bangla, becomes `[number removed]`
(`etl.mask_nid`, `etl.mask_nid_jsonb` for every string in `detail`; 10 contract records and 2 firm
addresses on 9 Dec 2026). Between the label and the number up to 25 characters that are neither
digits nor brackets, letters included ("National Identity Card No. …", "NID Number- …"; until
the third independent check only a bare "no" was allowed there, and the check that should have
caught it had lost its backslashes); a bracket ends the gap, so "nid [number removed] Mob 017…"
keeps its phone number. In **addresses** (firm address, `detail.contractor_address`,
`office_address`, office address) a bare 13- or 17-digit number (the older NID shapes) is masked
too unless it starts with the 880 country code of a phone number (`etl.mask_address`; one firm,
"…Kotwali, Chittagong." followed by 13 digits starting with 15, the Chattogram district code).
Every ID-shaped number in the repository (rules, tests, checks, docs) is made up; a real one from
the source is never copied into it (the repository is public). Elsewhere bare long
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
upazilas only), `rank_in_parent` (by taka per person in the previous fiscal year, else by taka; null when that
year's taka is 0), `n_tied_in_parent` (others ranked the same), `n_siblings`, `parent_median_per_person_prev_fy`, `national_median_per_person_prev_fy` (median over
places of the same tier), `n_tender_open`, `n_under_way` (without the works whose completion is
not published), `n_completion_unpublished`, `n_overdue`, `n_completed`,
`n_placed_here_only` (works placed at this level, "somewhere in this …").

**indicator** (thresholds only in `etl.threshold`): `single_bidder` (award page says 1 bid; NULL is
not 1), `overdue` (= `work.overdue`), `far_from_estimate` (|contract − estimate| > 20% of the
estimate; **not** on a contract priced per unit, per month or per call-off - `etl.is_rate_or_hire`:
framework agreements, rate contracts, hire, outsourced or supplied labour, MSR, diet, linen washing,
catering, cleaning and security services - nor on one below 2% of its estimate
(`unit_rate_max_share`), which is such a rate whatever its title: Tk 234 against an estimate of
Tk 16 lakh for "Supply of Linen Washing"; third independent check, 9 Dec 2026: 74,024 →
72,628 works),
`dominant_firm` (> 50% of an office's contract value in a fiscal year, ≥ 5 contracts; on that firm's
works for that office and year).

### Search and indexes

`work.search`, `firm.search`, `office.search`: `tsvector` (`simple` configuration: no stemming,
English and Bangla mixed) over titles / headlines / package numbers and tender ids / names. Trigram
GIN on `lower(work.title_en)`, `work.title_en` (for `title_en ilike '%…%'`: pg_trgm folds case
itself; without it an ILIKE read every work), `work.title_bn`, `firm.name_norm`,
`lower(office.name)`, `place_alias.alias_norm`; trigram GiST on `firm.name_norm` and
`lower(office.name)` for nearest names first; prefix btree (`text_pattern_ops`) on `firm.name_norm`
and `place_alias.alias_norm`. Typing a tender id: `record (tender_id)`.
**Query forms that use them** (third independent check: fuzzy firm search 104-188 ms, title ILIKE
208 ms): fuzzy names as `order by name_norm <-> $1 limit 10` (trigrams ignore case and
punctuation; optionally `where name_norm % $1`), which walks the GiST index and stops after ten,
not `where name_norm % $1
order by similarity(…) desc`, which scores every candidate (24,611 for "rahman enterprise");
title fragments as `title_en ilike '%' || $1 || '%'` or `lower(title_en) like …`. Whole words should
use `search @@ plainto_tsquery('simple', $1)`; a fragment that occurs in many titles combined with
an `order by` other than the index's reads every match (`lower(title_en) like '%road%'` with `order by
stage_at` takes over a second whatever the index). Measured on 9 Dec 2026 on the live `pub` under
load (machine load average about 48): nearest firm names 15-41 ms for five names against 143-210
ms for the old form on the same names; `title_en ilike '%rajarhat%'` 5 ms (a sequential read of
every work before, 114 ms); `lower(office.name) like '%lged%narsingdi%'` 2 ms.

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
contract's, else starts a new work — placed in the upazila its title names as such ("Under
Upazila: Charghat", "Zajira Upazila": `etl.upazila_phrases`, the nightly `title_upazila` reading,
P4) or else not placed (P6 `no_location_yet`, under the office district; the work page says it has
not been read yet, review round 8); the tender fields and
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

60 checks, about 220-245 s; any failure stops the nightly refresh before the swap.
`--only <step>[,<step>]` runs some of them (development). Besides §7:
- **every check whose SQL holds a regular expression is written with `String.raw`** and the three
  that once lost their backslashes in a JavaScript template string (the twin check's `'^\d{4}'`
  became `'^d{4}'` and matched nothing; the national-ID pattern lost every `\m`, `\s`, `\.`; the
  portal-number pattern lost `\s`) - so they could not fail - carry a **self-test**: the twin
  check runs on a fixture with two planted twins (one planned for the contract's fiscal year, one
  for the next) and one non-twin (must find exactly 2), the ID
  pattern on 7 realistic ID strings and 3 non-IDs (must catch all 7 and none of the 3), the portal
  pattern on 4 planted lines. A self-test that does not come out right is a failed check.
  Run correctly on the build of 9 Dec 2026 (third independent check) the twin check found 3,798
  twins (3.7%, limit 1%) and the ID pattern 2 strings;
- **counts and the award-value sum are exact up to what the warehouse collected after the copy**:
  the copy's high-water mark per source (`src.load_log`, in the source column's own clock) says
  which warehouse rows are newer (`captured_at` / `scraped_at` / `loaded_at` later than it); those,
  plus 0.01% (at least 10 rows) for rows deleted since, are the only allowed difference. For the
  award sum: the awards read after the copy plus Tk 1 crore. (Until 9 Dec 2026 a two-sided 0.2%
  was allowed: about 2,270 plans, 1,800 contracts or Tk 15 bn could have gone missing silently.)
- placement against the warehouse allows each documented demotion only at the levels it can
  lower (a dropped text reading at upazila / district, a demoted pin at point and road …);
- place honesty, independent of the warehouse: every pin inside the place it is listed under;
  every `work_place` district / upazila / union id a place; no pin with a coordinate typed to 2 decimals; no pin
  coordinate shared by works whose texts name different unions of the pin's district, no pin more
  than 2 km outside the one union its text names (unless it lies in a namesake union of another
  upazila: one letter off or the same skeleton), no pin within 30 m of a place centre (each read
  by the check itself, not by the build's reading); no road line of a road network (10+ pieces,
  or over 20 km with no chainage or a stretch under a tenth of it); for every
  district with 50+ `district_in_text` rows, at least 75% of them name the district exactly in
  the text (88-100% elsewhere; Meherpur was 4%); no record placed in Sylhet district by its text
  (from an office elsewhere) whose only "Sylhet" is "Sylhet sand" (275 rows before the fourth
  check's fix); no portal work unplaced whose host names a district;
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
  demotions (`road_code_scattered_outside_upazila`, `road_far_from_named_upazila`, `road_network`,
  `union_converted_to_pourashava`, `shared_point`, `coarse_point`, `point_on_place_centre`,
  `point_far_from_named_place`, `place_name_not_in_text`), each only at the levels it can lower;
- the sum of all contract values against the contract list's own total (0.5%, the list is
  rounded); no contract value without a stated source; 30 contract-list values field by field;
- works at `tender_open` equal the works whose latest tender is open and not cancelled (between
  build time and now), and are no more than the tenders open at build time (until 9 Dec 2026 the
  latter compared with the tenders open *now*, so a tender closing between build and check failed a
  correct build);
- orphans: `work`/`record` → `firm`, `office`; `indicator`, `record_place` → their parents;
- no `work_place` row on a place that is not current; no road line drawn more than ~2 km from
  its named place;
- no overdue work resting on a stale or missing status; every overdue work under way, with a
  published status and a due date passed; no cancelled work dated on the back-fill day; no work
  under way whose contract was terminated;
- linking: contract-only works with exactly one obvious plan-only twin (same organisation and
  package number, plan fiscal year from three before the contract's to the one after it, titles
  alike ≥ 0.6, values within 0.5-2x) at most 1% of contract-only works (84,571 on the first build;
  3,798 after the second check's fix, which the broken regex hid; 23 of 93,258 after the third, but
  the window then ended at the contract's own year, like the build's: widened, the same build has
  1,169), and how many have two or more (3,895 → 82); no work with plan lines of two packages
  (several lines only as versions of one: same office, package number, year and title); plan-only
  works that repeat a package with a tender or contract (same office, number, year, identical
  title) at most 0.05% of plan-only works (4,604 works before the fourth check's fix); tender works
  without an office at most 1,000;
- headlines: "… and N other upazilas" says the number of other places at the work's best
  precision (29,218 wrong before the third check's fix);
- `work.status_published` and `work.plan_stale` exist, and `plan_stale` is set exactly on planned
  works with a plan line more than two fiscal years old and no tender or contract;
  `far_from_estimate` never on a contract under 2% of its estimate or titled as a framework, rate,
  hire or outsourcing contract;
- no national ID number in any published text (`record`, `firm`, `office`, `work`), written
  independently of `etl.mask_nid`; no Latin letters in a Bangla headline; no portal line whose
  title is a number or SutonnyMJ text, or a programme name, table header or total from a fixed
  list (8,395 before the third check's fix; "স্বাস্থ্য", "ভিজিডি", "RICE" and link titles added after
  the fourth); no e-GP demonstration ("invalid") tender;
- the field-by-field sample also covers portal works (same portal, title and allocation) and ADP
  projects (title, allocation, ministry); an empty plan title passes only when the plan's
  description has no words.
- the location engine (round 2, step `locationEngine`): the columns exist; every row a method gave has
  `licence` and `how`; every `gps_text` / `road_cited` / `road_id_upazila` row has a method; no row of
  a method whose gate in `app.loc_gate` is closed; no `how` holding a number shaped like a coordinate
  (with a self-test of the pattern); every `gps_text` row a P1 point; a cited road's first five digits
  an upazila its roads lie in and the one it is listed under; no cited line more than 2 km from its
  upazila; no purchase drawn as a pin or line (replaced "no office place drawn", which could not
  fail); no `road_code_mapped` or `road_cited` line whose LGED name disagrees with the record
  (`etl.road_name_agrees`); no pin more than 2 km outside the one union its text names in the pin's
  or the office's district, and no typed pin (method 0) more than 2 km outside the one upazila its
  text names when it names no union;
  `work.site_kind` present, with the count per kind; method 3 (L2): every `site_gazetteer` row has its
  method, feature, licence and facts and is a point, lies within about 2 km of the place its record
  names, is not from the LGED survey while `gazetteer_lged_coords` is closed, is never one feature for
  works naming different institutions, and its feature is still a site in `gz`.

### Review round 2 (9 Dec 2026, rebuilt and swapped 21:30 Dhaka)

- **Either encoding of য় ড় ঢ়.** The build's Bangla literals are typed with the nukta (U+09AF
  U+09BC); most portal text uses U+09DF. `etl.bn_fold` (one spelling) and `etl.bn_either` (a pattern
  matching both) are in `00_rules.sql`; the council status is read by `etl.council_status` /
  `etl.council_done`. Council lines now: 12,552 `বাস্তবায়িত` (3,238 before), 2,291 `বাস্তবায়নাধীন`
  (558), 1,746 `প্রস্তাবিত`, 11,303 without a status. Also folded: the portal-heading verb list
  (`10_links.sql`), the NID label (`etl.nid_label`, latent: no Bangla-labelled NID today), the NID
  prefilter (`20_record.sql`) and the union words of the pin reader (`30_place.sql`; no effect today).
- **Stale council lines.** `work.plan_stale` is also set by `etl.council_plan_stale`: a council-only
  work still `planned` whose fiscal year is more than `plan_stale_years` behind, whose own end has
  passed, or that has no date at all. 12,976 council works (5,429 dated, 7,547 undated) beside the
  173,212 e-GP plans. The app says "পরিকল্পনায় ছিল, পরে খবর নেই / Planned, no later news" (no tender
  is expected for a council line) and its status step "not published".
- **`place_stat.n_plan_stale`**: the planned works counted in a row that are stale; the place page
  says it beside "Planned".
- **`status_published` of a work of several contracts** comes from its unfinished contracts: every
  contract `Completed`, or one with a current `Ongoing` (44 works read "ongoing" because a completed
  contract spoke for one with no status). 168 multi-contract works under way are now not published.
- **`work.status_end`** (new column): the latest end of a current `Ongoing` contract (was only in
  `bld.work_fact`). Cards, search, the API and the share card take the later of it and the planned
  completion for a work under way, as the work page does (3,230 works have a later status end).
- **Council office names** drop a trailing "Union" / "Upazila" from the portal's English title before
  " Union Parishad" / " Upazila Parishad" is added (3,184 offices were "X Union Union Parishad"; their
  `office_id`s changed; nothing in `app` refers to offices).
- **Redaction marks.** The warehouse's "[ব্যক্তিগত তথ্য অপসারিত — PDPO-2025/RTI-7]", "[redacted…]"
  and the nested roster mark are written "[…]" in every published text (`etl.unredact`), and a
  `detail` field that was nothing but marks is left out (`etl.unredact_jsonb`): 2,179 records.
- **Impossible council dates** are not read (the printed text stays in `detail`): a start more than
  two years ahead (one in 2079), or a start after the end (146 lines; both dates dropped, as either
  could be the slip).
- **Checks** (each 0 on the new `pub`; on the old one): council lines whose printed status was not
  read (11,047); council lines years old or past their end shown as live planned (23,959); works of
  several contracts whose status comes from a completed one (44); office names with "Union Union"
  (3,184); warehouse redaction marks in published text (2,179). The heading check now compares
  either encoding. `etl/check/run.sh pub_next` 68 passed; `pnpm test:data` 68 passed.
- **The OCDS bulk file** is written every night after the swap (`etl/refresh.sh`, step 4); a
  failure keeps the previous file. A stale plan's `tender.statusDetails` says no tender was seen.

### Review round 3 (9 Dec 2026, rebuilt and swapped 23:27 Dhaka)

- **No e-GP rows of `gov_projects`.** The 217 rows with `data_source = 'egp'` (no `adp_project_id`)
  are left out (`10_links.sql`): each is a copy of a contract DeshMap already has (signed that day,
  same value), with the signing date in `deadline` and the contract value in `allocated_amount`, and
  208 titles were scraped list text. Shown as development-programme projects they said a signed
  contract "was due to finish" on its signing day and counted its money twice (Tk 177.6 crore).
  1,350 ADP projects remain.
- **ADP allocations are not added to place value.** `place_stat.taka` (and with it every place
  total, the year chart, value per person and the ranks) leaves out the allocation of a `G-` work:
  the same projects' plan packages and contracts are works of their own, and ADP rows exist for FY
  2025-26 only (national FY 2025-26 was Tk 3.7 lakh crore against 1.0-1.3 in other years; now 2.0).
  The project still counts as a work and its card shows its allocation; the place page says so.
- **Council lists are not works.** A portal title naming a list (`তালিকা`) or a selection of
  beneficiaries (`উপকারভোগী … নির্বাচন|বাছাই`) is a heading (`10_links.sql`): the line's
  description is shown when it names a work, else the line is not a work. 27,430 council records
  (27,892 before).
- **Portal hosts with trailing underscores** (`chawgangaup.kishoreganj.gov.bd______`, 5 hosts) are
  read without them, so the office and place joins find them (40 works were unplaced). Record ids
  still hash the host as collected (unchanged).
- **A column of nothing but redaction marks** (`project_name`, `description`, `office_address`) is
  left out, as `detail` fields already were (306 "Project: […]", 412 "Description: […]").
- **Undated council lines "under way".** `etl.feed_stage` takes a sixth argument, `council`: a
  council's work (`L-…`) `under_way` with no planned completion and nothing current published is
  `completion_unpublished`, like a dated one past its end (1,059 works; they were live "under way"
  on chips, cards, share cards and place counts). The app's `feedStage` takes the same flag
  (`StageFacts.council`); the status step says what the council printed and that nothing dated
  followed.
- **`single_bidder.detail.bids_responsive`** is left out when e-GP printed 0 (its placeholder on LTM
  contracts of 2012-2020: 152,089 contracts); the app reads such a 0 beside a signed contract as
  unknown everywhere (`bidsResponsiveKnown`).
- **Checks** (each 0 on the new `pub`; on the old one): record columns that are only a redaction mark
  (698); council lines whose title names a list or a beneficiary selection (498 lines in `src`);
  council lines whose portal host ends in underscores (40); project records without an ADP project
  id (217); undated council lines with no current status shown as live under way (1,088); BD total
  value leaves out ADP allocations (compares `place_summary` with the works). The project count check
  compares with the warehouse's rows other than `egp`. `etl/check/run.sh pub_next` 74 passed;
  `pnpm test:data` 74 passed.

### Review round 4 (10 Dec 2026, rebuilt and swapped 02:56 Dhaka)

- **A place named only as an end of a road's name, or in a project's name, is not where the work
  is** (`etl.strip_road_names`, `00_rules.sql`; used by the name test in `30_place.sql`). Road
  divisions in Cumilla, Chattogram, Dhaka and Feni let 268 works on "Dhaka (Jatrabari)-Cumilla-
  Chattogram-Cox's Bazar-Teknaf National Highway (N-1)" (Tk 1,307 crore) that the warehouse placed
  "somewhere in Teknaf" (`upazila_in_text`); "Comilla-Lalmai-Chandpur-Lakshmipur-Begumganj Road
  (R-140)" put Chandpur's and Lakshmipur's works in Lalmai. Before a text is searched for the place
  a row outside the office's district names (the same rule as Meherpur and "Sylhet sand"), these
  are taken out: three or more hyphen-joined names ending in a road word ("road", "highway(s)",
  "zila highway", "সড়ক", "মহাসড়ক"), two such names when a road number follows ("Ramu-Naikhongchhari
  Road (Z-1001)", "HighwayN-1"), names run together before "Road" ("ComillaLalmaiChandpur… Road"), a
  quoted project name after "project" (also inside a record's JSON lot text), and the record's
  `project_name` (a project's name lists all its sites: "Establishment of Jetties … at Mirsarai &
  Sandwip …, Subrang-Jaliar Dwip at Teknaf"). A two-name road without a number ("Kushtia-Meherpur
  road") stays. Such a row is not used (P6, evidence `place_name_only_in_road_name` when the whole
  text names the place as a word, else `place_name_not_in_text`); a work left with no place stands
  in its office's district (P5, evidence `office_district_road_name`, `40_work_place.sql`): a road
  division lets work on its own stretch. 6,657 record rows dropped this way; 1,296 works now stand in their
  office's district. Teknaf's N-1 works let by offices outside Cox's Bazar: 268 (Tk 1,307 crore) →
  16 (Tk 270 crore; they name Teknaf otherwise, e.g. "Coxs Bazar - Teknaf portion"); Teknaf's
  FY 2026-27 value Tk 847 → 315 crore. C-331707 is now in Cumilla district (its own text names it),
  C-2721791 Chandpur, C-865675 Lakshmipur, T-1384920 Chattogram; T-1358881 keeps Mirsarai only.
  Left (the check allows ≤ 20, 17 now): a road number before the road word ("… (R-140) Road"),
  a two-name stretch ("Makinchari-Mohalchari Portion"), and names the build's looser reading finds
  again in a joined or misspelt word.
- **A numbered list of works is typed by its most common item** (`etl.work_type_en` now splits
  "01." "(1)" "1)" items and types each with `etl.work_type_en1`, the rule as it was; a type with two
  or more items and more than any other wins, else the first item's; items typed `other` do not
  vote). Kapasia's T-1373197 (four BFS/RCC roads, a school gate, a design fee) was "school
  building", T-1373212 (four roads, a mosque wall) "religious place". Also: a road surface named in
  an item's first words ("BFS road", "Brick Flat Soling of …", "Improvement By BFS …", "CC road",
  "HBB road", "soling") is road work whatever landmark it runs to (not "CC road side drain"); "A
  Bazar to B House Road" is a road, not a market; "Estimate for" is not the verb; a national highway
  number ("(N-1)") says road unless the head names its own object ("passenger shed", "footover
  bridge"). 17,126 works changed type; titles with numbered items and three or more " road" typed
  other than road: religious 598 → 149, school building 456 → 98, bridge 973 → 879, water 874 → 645.
  The labelled sets are unchanged: 91.7% and 83% (held-out precision when not `other` 86.5% → 87.5%).
  Each rule is a case in `test_rules.sql`.
- **Bangla road headline**: "রাস্তার কাজ" (the glossary's word; was "সড়কের কাজ" beside the chip
  "রাস্তা").
- **A pin in a town without an outline of its own** lies in a rural union's outline; when the title
  names a pourashava or municipality and not that union, the headline names the upazila
  ("বগুড়া সদর উপজেলায় …", not "in Shabgram union"; `bld.work_pin_town`, `50_work.sql`): 642 works.
  The pin and its union stay.
- **Check** (`reconcile.ts`): works placed outside their office's district only by a road or project
  name = 0 (3,859 on the old `pub`). `etl/check/run.sh pub_next` 74 passed, 1 failed: "tenders closing in the future"
  4,558 against the warehouse's 4,676 — the copy in `src` was from 9 Dec 16:49 (the same on the old
  `pub`; no refresh timer runs on this machine). After the swap `etl/refresh.sh tenders` (306 tenders
  changed, 75 new works); then; `pnpm test:data`
  75 passed. Two checks were fixed on the way: "overdue … not past due" compared with the UTC date
  (it failed between midnight and 06:00 Dhaka), and the sample comparison and the placement shares now
  allow the new evidence.
- Not done here: 30 unions whose English name ends in "Union" are left as the source has them
  (slugs and links are built from the name); the app no longer adds the tier word twice.

### Review round 5 (10 Dec 2026, rebuilt and swapped 05:38 Dhaka)

- **One package number for different objects is not one work** (`10_links.sql`,
  `bld.contract_plan_split`). Offices that number packages "WD-05/TMED/7016" year after year, or a
  programme's packages for many schools, gave contracts for different objects one number, and the
  first 80 characters of their titles were the programme's boilerplate, so both agreed with one
  plan: C-320391 (Alhaz Atik Ambia Dakhil Madrasa, Kendua) and C-346815 (Patli Mohidul Ulum Dakhil
  Madrasa, Netrokona Sadar) were one work of Tk 2.2 crore under the Kendua plan's estimate, and its
  OCDS release mixed the two. When a plan gets contracts of more than one tender, a contract
  linked by the package-number rules stays only when its whole cleaned title agrees with the plan's
  (trigram similarity ≥ 0.9) or it names the same places (the upazila, district, town and
  pourashava names among its words, `bld.title_places`, and its N-/R-/Z- road number). Otherwise
  it is a work of its own. **57 contracts** under 54 plans left this way (each of 30 read was a
  different school, madrasa, clinic or road); sub-heads of one project ("… Trade Fair 2020 …
  Sub-Head …") name the same places and stay. Check: works whose contracts name different "…
  Upazila"s = 0 (of 122 works with several contracts). C-320391 and C-346815 are now works of one
  contract each ("… in Kendua upazila", "… in Netrakona Sadar upazila").
- **A road named after a power sub-station is a road** (`etl.work_type_en1`): "Improvement of
  Panchbibi GC (REB sub-station)-Habibpurhat-Madhainagar GC Road", "Polly Biddut Sub-station
  (Ghior-Jabra Road) to … Road", "(REB Office Pacca road)", "PBS-Bila Nalai … Road" — the verb's
  object up to the first road word holds an electricity word (REB, PBS, sub-station, power,
  biddut, kV, grid) and no other object or separator. Drains "from (the) substation to" a road are
  drains. **Eid-gah** in its spellings ("eid gah", "eid ghah", "eidghah", "idgah", "eidga") is a
  religious or community place. 409 works changed type: about 380 to a religious or community place
  (239 from "other"; a boundary wall or a field of an Eid-gah, as for a mosque's), about 20 to road
  (12 from electricity). Titles naming an Eid-gah typed "other": 164 → 40; the reviewer's query for
  roads typed electricity: 16 → 5 (walls, a drain and a gas line at sub-stations, and one "R&H"
  name the separator rule keeps). T-1385724 is "Road work in Panchbibi upazila". Cases in
  `test_rules.sql`.
- **A pin in another union than its title names is headlined by its upazila**
  (`50_work.sql`, `bld.work_pin_sibling`): C-2699433 "… Koripara Eid-Ghah under Mokamtola Union
  … [Latitude:25.056593 Longitude:89.350461]" lies inside Deuli's outline. A title word before
  "union"/"UP" with the first five letters of the last word of a sibling union's name (Mokamtola /
  Mokamtala), and no name of the pin's own union in the title, marks it. The pin and its union stay;
  the headline names the upazila (as for town pins, round 4), and `work_place.named_place_id`
  (seq 1) holds the named union, which the work page states beside the pin's ("The record's title
  names Mokamtala Union; the coordinates fall in Deuli Union. The published record does not say
  which is right."). **279 works.** Check: such works headlined by the pin's union = 0.
- **Per-person rank counts only places with a population** (`70_stats.sql`): `n_siblings` is
  the places of the same ranking (with a per-person figure when the place has one, else all, ranked
  by value), and `n_siblings_left_out` those without a population; the place page adds "(1 more
  without a 2022 population figure are not ranked.)". Was: Bishwambharpur "4th of 12 upazilas in
  Sunamganj District" with Madhyanagar (no population) ranked 12th; 125 upazilas under 14 districts.
  Now "4th of 11 …". Check = 0.
- Built with `BUILD_PLACES=copy` (places unchanged), `--from 10` after a first run whose place-word
  function compared a column with itself (it split 99, every contract whose title differed);
  `etl/check/run.sh pub_next`: 76 passed, 2 failed — the new pin check counted 8 unions that share
  their upazila's name (the check now looks for the word "union" in the headline: 0) and the random
  sample found 5 warehouse differences against 4 allowed (portal lines the warehouse changed after
  the copy; the same records differ on the old pub; a second draw: 4). Swapped; `pnpm test:data`
  **78 passed**.
- **Not changed in the build:** a work's headline of several places ("চট্টগ্রাম ও আরও ১১টি জেলায়
  …"). Inside one of those places' own feed the app names that place ("গাজীপুরসহ ১২টি জেলায় …";
  `src/lib/data/headline-here.ts`).

### Review round 6 (10 Dec 2026, rebuilt and swapped 08:07 Dhaka)

- **A district tag read as its Sadar upazila is not the work's only place either**
  (`40_work_place.sql`, `bld.sadar_only`, `bld.sadar_named`). Round 1 dropped such a Sadar row only
  beside a place in another upazila; when it was the work's only place the work stayed in the Sadar
  upazila: C-18600 "… under Dupchachia Upazila, Bogura District" was "Road work in Bogura Sadar
  upazila"; Chowmuhani Pourashava's works (its office prints thana Begumganj) made up a fifth of
  Noakhali Sadar's page. A Sadar row (evidence `named_upazila`, `upazila_in_text`, `text_upazila`,
  `lot_location` or `office_upazila`) whose record never says Sadar is replaced, at P4:
  - by the upazila or pourashava of the same district its text names as "X Upazila" / "X
    Pourashava" (Paurashava, Pourashova, Municipality, উপজেলা, পৌরসভা; through `place_alias`, so
    "Dupchachia", "Matlab North", "South Sunamganj" are found; "Borhanuddin Pourashava" is the
    pourashava, "Borhanuddin Upazila" the upazila): evidence `named_upazila_not_sadar`, **987 works**;
  - else, for a pourashava's office not in the place list, by the upazila its tenders print as the
    office's thana, when that is another upazila of the district and the pourashava's own name is
    not the district's or a place of the Sadar (Feni Pourashava's office prints thana Sonagazi, but
    Feni town is in Feni Sadar: left): evidence `office_thana`, **764 works** (567 Chowmuhani →
    Begumganj, Haragach → Kaunia, Chengarchar → Matlab Uttar, Goalundo, Derai …).
  1,751 works, Tk 1,013 crore. Noakhali Sadar 2,717 → 2,148 works, Begumganj 2,313 → 2,880.
  Check: works only in a Sadar upazila whose title names another upazila of the district ("X
  Upazila/Pourashava/Municipality", read with the places' English names) = 0 (434 before).
- **Places of several tiers make "N other places"** (`50_work.sql` `bld.work_best`, `etl.headline`
  with tier `place`): C-318005, gunny bags for three districts' depots, was "Government purchase in
  Chandaikona union"; now "… in Chandaikona and 3 other places" / "চান্দাইকোনা ও আরও ৩টি জায়গায় …".
  All 1,213 works of mixed precision name the others now. The check "and N other" counts every
  place for "places" headlines (and upazilas for a pin headlined by its upazila).
- **English tier words are capitalised as the app's place names are** (`etl.place_phrase`): "Road
  work in Kapasia Upazila", "in Rayed Union", "in Pabna District" (was "upazila", "union",
  "district" beside "Kapasia Upazila" in the header). Plurals stay common nouns ("and 2 other
  upazilas"). The two upazilas whose Bangla name carries the word ("ডোমার উপজেলা", "সৈয়দপুর
  উপজেলা") no longer read "ডোমার উপজেলা উপজেলায়" (1,162 works).
- **A titled union matched by spelling, not by its first five letters** (`etl.same_name_word`:
  the same word, the same first five letters, one letter apart, or trigram similarity ≥ 0.5;
  a common last word — Nagar, Para, Hat, Pur, Tala … — only exactly; the sibling closest in
  spelling wins). Shajadapur / Shahjadapur, Kornibari / Karnibari, Lowrence / Lawrence. And a name
  the pin's union shares with its upazila ("Rampal") no longer counts as the title naming the pin's
  union. **806 works** headlined by their upazila (279 before), C-224664 "… in Sarail Upazila",
  C-641393 "… in Kamalnagar Upazila". New check (its own trigram reading): pins in a sibling union
  by another spelling, headlined by the pin's union, 287 → 21 (≤ 30 allowed: two-word names and
  directions the check reads as names).
- **Work type** (`etl.work_type_en1`): a hospital, health complex or clinic named beside an
  "institute" is a hospital unless the title names a place of teaching ("Mental Health Institute
  and Hospital", NICVD, NINS, NITOR): 580 works from school or college building to health
  building; 22 such titles left typed education (each names a school, college or academic
  building too). "Re-agent(s)" is medical supplies (941 works from "other"; 1,441 titles with
  "Re-agent" now typed something other than "other"); "air coolers" is equipment (about 300
  works). T-1390759 is "Health building work in Pabna District". Cases in `test_rules.sql`.
- **The office's district for a work not placed** (`60_firm_office.sql`): a work whose records have
  no office district (a tender newer than the warehouse's nightly `work_location`) takes its
  office's; 559 works on the old pub (235 open tenders) were in no place's feed. T-1391000 is in
  Dhaka's "unplaced works of its offices". Check: works whose office has a district but the work
  none = 0.
- **Not shown: `cancelled_at`** (app, `src/lib/data/record-detail.ts`): the day DeshMap's source
  first saw a cancellation (6,338 tenders on 12 August 2026) stays in `record.detail` for the build
  (`etl.cancelled_on`) but is left out of the work page's "every field" and the API's
  `records[].detail`.
- Built with `BUILD_PLACES=copy`, then `--from 50` (a Bangla tier fix) and `--from 40` (more
  pourashava spellings: "Pirganj Pourashova"; the shared upazila name); `etl/check/run.sh pub_next`
  **81 passed**; swapped 08:07. 37 stored AI texts stopped being current (35 not-placed tenders
  whose sheet now has the office's district, 2 hospital tenders retyped): the queue asks for them
  again.

### Review round 7 (10 Dec 2026)

- **A district's second Sadar** (`40_work_place.sql`, `bld.other_sadar`): Cumilla has Adarsha Sadar
  (U-87) and Sadar Dakkhin (U-83), and the warehouse reads "Sadar Dakkhin", "Sadar South", "Sadar
  Daksin", "Sadar D…" as the district's Sadar: about 306 works (Tk 185 crore) stood only in Adarsha
  Sadar, and U-83's page read "Tk 166 per person, 16th of 16". A Sadar row (warehouse text evidence,
  or the office's) whose text names the other Sadar — "Sadar" and its direction word in either
  order, glued to "Upazila" or not, dm_norm spellings (dakhin, daksin, dokhin, dakin, south,
  দক্ষিন) — is that upazila's (P4, evidence `named_other_sadar`); the first Sadar stays beside it
  only when the text names it by its own word ("Adarsha Sadar", "আদর্শ সদর"). **319 works**, 4 of
  them in both. Written for any district whose upazila is "<District> Sadar Dakkhin/Dakshin/South"
  (Cumilla only today). Check: works only in a district's first Sadar whose text names its second
  (the reviewer's pattern on the raw text, the warehouse's text evidence) = 0.
- **`place_alias`: a council website "<district>sadar" on a second Sadar is dropped**
  (`etl/places/build_alias.sql`, and `places_copy.sql` for a copied pub): "comillasadar" pointed at
  Sadar Dakkhin. Check = 0.
- **A facility named after another upazila** (`bld.facility_only`, `bld.facility_named`): an
  upazila read from the text whose every mention is followed by a facility's word (water
  treatment, WTP, paper mill, river, nodi, tunnel, fertilizer, hydro, EPZ, নদী; not bridge, power
  or gas field, which are usually in their upazila: "Nandail Bridge", "Haluaghat power supply")
  is dropped beside a place in an upazila the text names (29 works: "Karnaphuli Water Treatment
  Plant, Pomra, Rangunia"), and as the work's only place gives way to the one upazila the text
  names when no other upazila has that name (15 works: "Karnaphuli Hydro Power Station, Kaptai" →
  Kaptai). Left: Karnaphuli works whose text names no upazila (Karnaphuli EPZ in Patenga, the
  Karnaphuli Gas Distribution Company, "Karnaphuli river within port limit"), and the reviewer's
  51 P1 works with a P4 row in another upazila of the district. Check (Karnaphuli facility works
  beside Rangunia, Pomra, Chandraghona or Kaptai) ≤ 10.
- **Portal placeholders are not works** (`10_links.sql`): "পোর্টাল আপডেটের কাজ চলছে", "বর্তমানে
  পোর্টাল আপডেটের কাজ চলছে", "আপডেট চলছে দয়া করে অপেক্ষা করুন …", "এলজিএসপি-3 update" (21 lines).
  Check = 0.
- **Councils named from their web address** (`20_record.sql`): "2Notetulia Union Parishad" is "2 No.
  Tetulia Union Parishad" (108 offices, 792 records). The office id is the one of the name as
  collected: office links do not change. Check = 0.
- **A place with nothing in the year it is ranked by is not ranked** (`70_stats.sql`):
  `place_summary.rank_in_parent` is null where `taka_prev_fy` is 0 or null (rank() gave every
  union at Tk 0 the rank after the last one with money: Keroa read "2nd of 10"), and
  `n_tied_in_parent` (new) counts the others ranked the same. The page says "No works with a value
  in fiscal year 2025-26, so it is not ranked among the 10 unions in Raipur Upazila" and "(Tied
  with 1 other.)". Check: places ranked with no value = 0.
- Built with `BUILD_PLACES=copy`, then `--from 40` twice (facility words narrowed: "bridge",
  "power", "gas field" kept their upazilas; a facility-only place given way to the upazila named;
  "Sadar DaksinUpazila" glued). `etl/check/run.sh pub_next`: **86 passed, 1 failed** — tenders
  closing in the future 4,577 against the warehouse's 4,743: src's last hourly tender copy was
  02:56, eight hours older than the warehouse. Swapped 11:17 Dhaka, then `etl/refresh.sh tenders`
  (231 notices, 65 new works); `pnpm test:data` on pub **87 passed**. U-83 Cumilla Sadar Dakkhin
  651 works (Tk 826 per person last year, 16th of 16; Adarsha Sadar 878 works, Tk 884, 15th).

### Review round 8 (10 Dec 2026)

- **Development projects are placed by the places their title names** (`30_place.sql`,
  `bld.g_text`, `bld.g_hit`, `bld.g_place`): the district field is one district printed per
  project, often only the first of several ("পার্বত্য চট্টগ্রাম পল্লী অবকাঠামো উন্নয়ন" in Chattogram
  District, a Feni road in Dhaka, the Elenga–Hatikamrul–Rangpur highway only in Rangpur,
  "(খুলনা বিভাগ)" in Khulna District; 526 works at P5). Read from `title_bn` and `title`, dm_norm'd,
  names looked up by equality (one word or two, with or without a Bangla ending): the Hill Tracts
  ("পার্বত্য চট্টগ্রাম", "তিন পার্বত্য জেলা", "Chittagong Hill Tracts") → Rangamati, Khagrachhari,
  Bandarban (`project_hill_tracts`, 9 works); a list of division names before বিভাগ / Division
  (not "বিভাগীয়", the division's city; not "সড়ক বিভাগ") → its districts, less "(X ব্যতীত)"
  (`project_division`, 23); "বৃহত্তর X" / "greater X" → the districts made from X in 1984
  (`project_greater_district`, 12); district names (`project_title_district`, 535; a district's
  name followed by নদী/খাল is a river; a name that is also an upazila of another district —
  শেরপুর, কিশোরগঞ্জ, ফরিদপুর — is that upazila where the title names another place of its district);
  "X উপজেলা/পৌরসভা/Upazila" of one district (`project_title_upazila`, 11); the places of a road named
  by its ends, brackets and road numbers allowed between ("কুষ্টিয়া (ত্রিমোহনী)-মেহেরপুর-…-ঝিনাইদহ
  (আর-৭৪৫) আঞ্চলিক মহাসড়ক"; `project_title_road_ends`, 32). A road's other name in brackets
  ("(ঢাকা-চট্টগ্রাম পুরাতন মহাসড়ক)") and a highway's name before the section the project is on
  ("ঢাকা-চট্টগ্রাম জাতীয় মহাসড়ক (এন-১) (দাউদকান্দি-চট্টগ্রাম অংশ)" → Cumilla, Chattogram) are not where
  it is. A region ("রংপুর অঞ্চলে", "(ঢাকা জোন)", "উত্তরাঞ্চল", "উপকূলীয়", "দেশব্যাপী") has no outline: a
  project naming only one is P6 `project_wider_area` (30), and its page quotes the printed district;
  beside other places its named district is added (`project_title_region`). The printed district
  stays only when the title names it too, or when the title names no place (`project_district`,
  26). 108 projects printed "National" are now placed by their title. Results: G-be2353f8 →
  Khagrachhari, Rangamati, Bandarban; G-dd5c73da → Rangamati; G-a1338be8 → Feni; G-f678e8f1 →
  Tangail, Rangpur (road; its Sirajganj, Bogura and Gaibandha sections are not named in its title
  and not shown). The page says where a project's places come from ("From the project's title, the
  work is in these 3 districts: …" / "The project record prints one district: …"), not "somewhere in".
  Check (new, read on the raw title with the places' own names): projects in their printed
  district only whose title names the Hill Tracts, a division or another district = 0.
- **Spellings** (`etl/places/build_alias.sql`, `places_copy.sql`): রাঙামাটি, চট্রগ্রাম (district and
  division), যশোহর. ("রাংগামাটি" was already রাঙ্গামাটি to dm_norm.)
- **"হাট" and "ঘাট" are a market only as words** (`etl.work_type_bn`): not inside a place's name
  (হাটিকামরুল, হাটহাজারী, ঘাটাইল); "মহাসড়ক" is a road. G-f678e8f1 "Road work", was "Market or ghat".
  `test_rules.sql` cases.
- **A record with no place whose title names an upazila as such** ("… under Dohar Upazila of Dhaka
  District", "Moulovibazar District Kulaura Upazila", "Under Upazila: Charghat"; `etl.upazila_phrases`,
  `35_sharpen.sql` `bld.title_upazila`, evidence `title_upazila`, source `title_text`, P4): the word
  says upazila, so a pourashava of the same name (Dohar) does not block it; a name of several
  upazilas is the one in the district the title names ("of Dhaka District", `etl.district_phrases`)
  or else the office's; not the last of a list ("Bakerganj, …, Nalchity Upazila", "Lama & Alikadam
  upazila"); not "Sadar" alone; at most three. 766 records. The hourly update places a new work the
  same way (29 of 147 new works at 14:14); a new work it cannot place is P6 `no_location_yet`, and
  its page now says "A new work: DeshMap has not read where it is yet" instead of "could not tell
  from the record".
- Built with `BUILD_PLACES=copy`, then `--from 35` (the title reading narrowed by the district named
  and lists). `etl/check/run.sh pub_next`: **87 passed, 1 failed** — tenders closing in the future
  4,345 against the warehouse's 4,578 (src's tender copy behind the warehouse, as in round 7); the
  random field comparison found 6 then 3 differences of 495 in two runs (warehouse edits after the
  copy; 1% allowed). Swapped 14:14 Dhaka, then `etl/refresh.sh tenders` (395 notices, 147 new
  works); `pnpm test:data` on pub **88 passed**.


## Other sources (round 2, R1)

Records the warehouse already held that DeshMap did not use (round-2 plan, track R1;
`~/records/deshmap-round2/sources-and-ar-tech.md` A1). `planning_reader` can read every one of them
(checked 11 Dec 2026, one `count(*)` each). Each is copied by `etl/refresh.sh` like the e-GP
tables (`etl/export`, `etl/load`, `etl/lib/objects.tsv`; columns column by column in §2), made
into records by `etl/build/12_sources.sql`, placed by `etl/build/32_place_sources.sql` (and the
project-title reader of step 30, the sharpening of step 35) and joined into works by the usual
steps. Ids and kinds: "Ids" above. Not copied: ADB (non-commercial terms; owner), and the tables
§2 names as unusable.

**One work, never two.** A record about a work DeshMap already has joins it (`bld.member.link`):

| kind | joins | rule (`link`) |
|---|---|---|
| `adp_project` | the gov_projects project (G-) of the same ADP code (`gov_projects.fd_code`) | `adp_code` |
| `ecnec_approval` | the ADP project of the code the warehouse linked by exact Bangla name (`ecnec_project_link`); else the first approval of the same project (name without "(Nth revised)") | `ecnec_code`, `ecnec_revision` |
| `wb_award` | the e-GP work of the tender the warehouse's matcher found (`core.tender_match`, usable: W1/W2 without conflict); else of the one e-GP contract with the same package number (letters and digits), signed from 365 days before to 120 days after the notice, for the same taka value within 1% | `egp_tender_match`, `egp_package_value` |
| `wb_contract` | the award notice of the same project whose reference is the contract's (only when the contract's reference names one notice) | `wb_notice` |
| `bppa_award`, `bppa_noa` | the e-GP work of the matched tender (T1/T2/T3/T3V), else of the e-GP tender id the report prints | `egp_tender_match`, `egp_tender_printed` |
| `wb_contract` (not in an e-GP work through its notice) | the e-GP work of the one e-GP contract signed the same day, for 70 to 130 taka a dollar, with the same package number (letters and digits, at least 3; equal, or one ending the other; since the check of the stage-1 fixes also `etl.pkg_match` of `etl.pkg_key`s, "2024-25" = "2024-2025", "G-06a" = "G-06") or an alike title (trigram similarity at least 0.8); one contract of the package wins over others alike only by title; a reference with a lot number after e-GP's package, "…/D/03-2" for "…/D/03", inside the year's rate; its notice, when it is a work of its own, joins with it | `egp_package_day_value`; the notice `egp_through_contract` |
| `wb_award`, `bppa_award`, `bppa_noa` (a work of their own, value in taka) | the e-GP work of the one e-GP contract of the same value to the taka, signed or awarded within 3 days (a World Bank notice: signed from 365 days before to 120 days after it) with the same package number (as above) or alike words (similarity at least 0.6), or on any day with alike titles (0.8) | `egp_value_words` |
| `bppa_noa` (a work of its own) | the work of the one BPPA report of the same office (organisation), the same value to the taka and an alike title (0.8) | `bppa_report_value` |
| `aiib_contract`, `mdb_award` | the BPPA report the warehouse linked (`mdb_award_link`, tier `link`, one target) | `bppa_report` |
| `aiib_contract` (a work of its own) | the e-GP work of the one e-GP contract with the same package number, signed in the year AIIB reports, for 70 to 130 taka a dollar | `egp_package_year_value` |
| `ecnec_approval`, `aid_project`, `agency_project` (a work of their own) | the one project (gov_projects, or an ADP book project of its own) whose title is the same (`public.dm_norm`, "(Nth revised)" removed, at least 15 letters); a group of revisions joins when its approvals name one project | `project_title` |
| `aid_project`, `agency_project` (still a work of their own) | the one ECNEC approval, a work of its own, with the same title (as above) | `ecnec_title` |
| `wb_award`, `bppa_award`, `bppa_noa`, `mdb_award` (a work of their own, value in taka) | the e-GP work of the one e-GP contract with that value **to the paisa**, the same winner (`etl.firm_match` of `etl.award_firm_key`s: no "M/S", nothing after a bracket, a joint venture's partners together, alike at 0.8 trigrams; e-GP's award-page and contract-list names both tried), and either paisa in the value with package and title not plainly another contract, or the same package (`etl.pkg_match` of `etl.pkg_key`s: "2017-18" = "2017-2018") or alike titles (0.6); any date. The paisa as e-GP rounds them or as the Bank cuts them (Tk …184.079 is .08 or .07); two awards of one kind claiming one contract: the one whose package key is clearly closer (trigrams, 0.2 apart) keeps it (second check of the stage-1 fixes: KHUL/…/WD-8 had taken PABN/…/WD-6) | `egp_paisa_winner` |
| `wb_award` ↔ `wb_award`, `bppa_award` ↔ `bppa_award`, `wb_contract` ↔ `wb_contract` (round 1) | published twice: one package key, the same value, the same winner (World Bank notices also alike titles, 0.8); BPPA reports also not two invitation references (lots carry their own, "…-39" / "…-40") and the same delivery place, a place printed on one copy only counting as the same, or else the same reference, signing day and title (0.8: a copy printing the office's district); with no package key ("S-1") the same reference and package as printed; an individual's report with no firm printed by alike titles (0.6) on the same day (second check of the stage-1 fixes, 12 Dec 2026: the delivery-place condition had split B-9626 / B-9630 and seven more); World Bank contracts the same signing day and dollars to the cent, and the same winner or the same title | `wb_notice_twice`, `bppa_report_twice`, `wb_contract_twice` |
| `wb_award` ↔ `wb_contract` (round 2) | one project, one package (`etl.pkg_match`), the same dollars to the cent or the notice's taka for the contract's dollars inside the year's rate, and the same winner or alike titles (0.6) | `wb_award_contract` |
| `bppa_award` ↔ `wb_contract` (round 3) | one award: one package (`etl.pkg_match`), signed the same day, the taka for the dollars inside the year's rate (`etl.usd_taka_band`), or the same dollars to the cent when BPPA prints dollars; or, BPPA printing dollars, the same day and dollars to the cent with the same winner or alike titles (0.6) whatever packages they print | `bppa_wb_contract` |
| `bppa_award` ↔ `wb_award` (round 3) | the same value to the taka, and one package, or packages that do not differ with alike titles (0.6) or the same winner, or (Tk 1 lakh or more) alike titles (0.8) whatever packages they print; or, BPPA printing dollars, the same dollars to the cent and one package | `bppa_wb_notice` |
| `aiib_contract` ↔ `wb_award`, `wb_contract` (round 3) | co-financed: one package of 4+ letters and digits, and alike titles (0.6) or the same dollars within 1%; or one package of 3 ("PACKAGE GD-2") and the same dollars to the cent; or the same dollars to the cent and alike titles (0.6) whatever packages they print ("CA-01/SD9/DSIP/2020" and "SD9") | `aiib_wb` |
| `aid_project`, `relief_order`, `relief_local`, `agency_project` | — (a work of their own) | |

The package-and-value rule was measured on the notices the warehouse matched (the answer key,
10 Dec 2026): of 1,064 notices with exactly one such contract, 1,063 point at the matched tender
(by package number and dates alone: 1,028 of 1,071, not used). **Added after the independent
check of R1 (11 Dec 2026)**, which found hundreds of second works: the World Bank contract rule
was measured on the 947 contracts already in an e-GP work through their notice that it finds one
contract for: 941 point at that same tender (the other 6 at another tender of the same package);
it joins 305 contracts that were works of their own and 34 whose notice was (33 notices join
with them). The AIIB rule (AIIB prints a year, not a day) agrees on the 2 contracts already in an
e-GP work and joins 101. The title rule agrees on all 63 approvals the warehouse linked by code
that have such a title; it joins 106 approvals (with their revisions), 28 agency-list projects and
8 aid projects. A Bank contract a day off, or with a different package number, is not caught. The same rule finds 4 BPPA reports
(of 2,921 unmatched: 2,754 have no e-GP contract with their package number within 120 days at
all), so it is not used for BPPA.

**Added after the second independent check of R1 (11 Dec 2026)**, which found that the first
check of second works only repeated the join rule (0 by construction) while 189 World Bank
contracts, about 25 BPPA reports and 14 World Bank notices of the same day (or value), title and
value as an e-GP contract were still works of their own. Measured on the records already in an
e-GP work (the answer keys): the World Bank contract rule with alike titles or package numbers
that end one another points at the same tender 1,545 times in 1,548 (the package number alone:
941 of 947); the taka rule 479 of 479 BPPA reports, 80 of 80 BPPA notices, 1,521 of 1,521 World
Bank notices; the notice-to-report rule 38 of 38. A BPPA notice and report of one office with
one title and winner but no common value are **not** joined: on pairs both matched to e-GP that
reading agrees only 99 times in 110 (one firm wins several lots of one office), so about 170 such
pairs stay two works - they may be one award, nothing published proves it. Two rows of an agency
list with one title are not joined either (BMDF's lists repeat "Water Supply Pipeline" for
different towns; BWDB's name a river dug in two periods), nor two ERD projects of one title
(ERD files one project once per funder). The checks (`otherSources`) now read the pairs another
way - no package number, no "only one candidate", any date - and name what is left (see
"Measured after the second check"). A linked record adds no place to its work (the work is placed by
its own records) and does not change its address: the anchor is chosen by `etl.kind_rank`
(contract, tender, plan, portal line, project, then the R1 kinds).

**Added after the third independent check of R1 (11 Dec 2026)**, which found about 600 R1
records that were a second work of one contract between the R1 sources (a BPPA report and the
World Bank's contract or notice of it; an AIIB contract co-financed with the World Bank; a notice or
report the source published twice) and about 20 awards equal to an e-GP contract to the paisa
with the same winner, kept apart by the taka rule's date window or a title similarity just under
its threshold. The pair rules in the table above (`12_sources.sql`, after the e-GP joins): each
pair must have one candidate work on each side (a "twice" pair excepted: identical copies are one
award); the works a pair joins take the e-GP / project / council work when the group has one -
never two such works in one group (0 groups were) - else the record that keeps the address
(`etl.kind_rank`). The rate band (`etl.usd_taka_band`) is Bangladesh Bank's range for the year
(and the year before's low), 5% either side: the check's ratios (median 84.7 Tk/US$ in 2018, 106.4
in 2023, 122.7 in 2026) fall inside. Build of 11 Dec 2026: pairs `bppa_wb_contract` 375,
`bppa_wb_notice` 116, `aiib_wb` 456, `wb_notice_twice` 33, `bppa_report_twice` 116; 661 works joined
into another (0 groups with two e-GP works); `egp_paisa_winner` 23 awards. R1 works of their own
18,523 → 17,839 (AIIB contracts 342 → 159, BPPA reports 2,895 → 2,439, World Bank notices 3,978
→ 3,934). Read by hand: 8 pairs of each rule (40), the 3 notice pairs joined by title alone and the
first 21 paisa joins, all the same award (one package spelt two ways, one firm, one value). **Not joined:** a BPPA report and a World Bank
contract of one package and day whose ratio is outside the year's band (175 such pairs: an
individual consultant's taka is often 50-65 a dollar of the Bank's figure - not provably one
contract), and the finding's B-10043 place (below). The checks read the pairs another way (the
package as printed, no rate band, no winner keys): "R1 awards of their own that another R1
record publishes as the same award" and "… equal to one e-GP contract to the paisa, with the same
winner"; on the pub before these rules they found 730 and 24, after them 73 (allowed: 80, the
note lists them - co-financing shares, lots, out-of-band ratios, persons' reports) and 0.

**Added after the independent check of the stage-1 fixes (11 Dec 2026)**, which found one award
still 2-3 works where the pair rules did not reach: BPPA reports printed in dollars, the World
Bank's notice and contract of one award (the contract's reference names a notice only now and
then), AIIB packages of three letters and digits ("PACKAGE GD-2"), contracts the Bank published
twice; and 22 World Bank contracts with one e-GP contract of their package and day kept apart by a
year written two ways or a lot of the same title. The pairs now join in three rounds (a source's
own copies, then the Bank's notice and contract, then the pairs between sources), so a notice and
its contract count as one candidate; the rules added are in the table above (`wb_contract_twice`,
`wb_award_contract`, the dollar forms of `bppa_wb_contract` / `bppa_wb_notice` / `aiib_wb`, the
lot suffix and `etl.pkg_match` for `egp_package_day_value`; `etl.award_firm_key` reads "Limited"
as "Ltd"). Not joined: a notice whose taka for the contract's dollars is outside the year's rate
(91.9 Tk/US$ for a 2013 contract: not provably the same amount), an AIIB line that is a share of
the Bank's contract, two individual consultants hired the same day for the same fee ("Research
Analyst-4" and "-5"), lots of a package for a ratio outside the rate. Measured in
docs/handoff/30-stage1-fixes.md, "After the independent check".

**Stage** (`50_work.sql`, from each source's own status; `etl.kind_family`):
- an award published outside e-GP (`award`: World Bank, AIIB, IsDB, BPPA) counts as a signed
  contract when the work has no e-GP contract: `under_way` (no source publishes progress, so
  "completion not published" once a planned completion has passed - BPPA prints one); its
  taka value is the work's (the largest of the records, which repeat one award), never added to an
  e-GP contract's;
- `adp_project`: `under_way`, as gov_projects; its value is its latest allocation (ADP 2026-27,
  else the last book's), before the older gov_projects figure; it is not added to place totals
  (`70_stats.sql`, as G-); its approved period from the book is the planned start and completion;
- `aid_project`: ERD's `Completed` is `completed`, anything else `under_way`; `agency_project`:
  `completed` / `proposed` (planned) / everything else `under_way`. Neither sets
  `status_published`, so neither is ever called overdue;
- `ecnec_approval`, `relief_order`, `relief_local` (`order`): `planned` - an approval or an
  allocation order says nothing about the work being done; years old (fiscal year more than two
  behind, or past its end) it is "planned, no later news" (`etl.council_plan_stale`, the council
  wording; `src/lib/data/card.ts`). An approval's whole project cost is the value only of a work
  with nothing else (`value_kind` `estimate`) and is not added to place totals. Since the
  independent check of R1 such a work's date is labelled "Approved" (`E-`) or "Ordered" (`R-`,
  `DL-`), not "Tender was expected" (`planDateKind` in `src/lib/i18n/glossary.ts`), and its story
  says "Only the approval or allocation order has been published …", not the council's wording
  and not "Source: the council's website" (`no_news_order` in `src/components/work/story.ts`);
- `work.signed_at` of a work with no e-GP contract is the earliest signing day its outside awards
  print (World Bank contracts, BPPA reports, IsDB / AIIB notices; independent check of R1: it was
  empty for all of them). An award signed years ago stays `under_way` with "completion not
  published" (no source says more), exactly as e-GP's own contracts with no completion published
  (707,422 of them): `work.stage` is `under_way`, and every feed, place statistic and the API's
  counts show it as "completion not published" (`work_place.stage` = `completion_unpublished`
  through `etl.undated_unpublished`; measured after the second check of R1: all 4,459 R1 works
  signed before 2018 are `completion_unpublished` in the feeds, none "under way"). Search's
  stage order still ranks `under_way` second. **For the owner:** whether a contract signed
  years ago with nothing later published should have a stage of its own (it is the same question
  for e-GP's contracts).

**Money.** Taka where the source prints taka (World Bank notices in BDT, BPPA `value_bdt`, IsDB /
AIIB notices in BDT, ADP lakh × 100,000, ECNEC figures that passed the OCR reader's gates). Other
currencies are never converted: `detail.amount_usd` (World Bank contracts, AIIB, and since the
independent check of R1 BPPA reports, AIIB / IsDB notices, World Bank notices and BPPA notices
printed in dollars), `detail.amount_foreign` with `detail.amount_currency` (euros, yen … as
printed); shown as "US$ …" / "EUR …" in the page's header and money group
(`printedAmount` in `src/components/work/fields.ts`), and in OCDS in that currency. A BPPA notice
whose amount was only read from its letter (`letter_value_as_read`: currency not stated, and 26 of
the 34 that can be compared agree with the e-GP contract) is not a value; the header says "Printed
only in the award letter (see the source)", never "Amount not published". Agency lists' amounts
are as printed (no unit).

**Place** (`32_place_sources.sql`; areas only - none of these sources prints a coordinate or a
road code, and no centre is drawn): ERD's district list (P5 each, more than ten = national, P6
`project_wider_area`); a relief order's named upazilas (P4) and districts (P5), same limit; a
district relief office's district (P5) and an upazila PIO's upazila (P4: the programmes these offices
run are carried out there, as a council portal's works are in its council); an agency list's
upazila (P4, a name of one upazila only); ADP projects, approvals and agency projects also by the
places their title names (the gov_projects reader of step 30); awards by the sharpening rules of
step 35 over a BPPA report's delivery location, else the title (source `award_text` /
`title_text`, the BPPA office's district as the search area). Since the third check both are read
for a BPPA report, and the title is used instead when the two name places with no district in
common and the printed location is the buying office's own district (the report printed where
the office is): 17 reports ("… at BNS Titumir, Khulna" printed "Dhaka" by a Dhaka office), 14 of
them read right; "Sheikh Hasina Cantonment, Barishal" (in Patuakhali) is the known miss (3). The
finding's B-10043 ("… in Mirsarai EZ", printed "Barishal" by a Dhaka office) is not caught: Mirsarai
lies outside the reading's search area; it stays at Barishal District (now in WN-OP00063490's
work) until L2's gazetteer reads titles across the country. An agency list that names several
upazilas ("চুয়াডাঙ্গা সদর, দামুড়হুদা, মুজিবনগর") is placed in each (P4), at most ten, like a relief
order (independent check of R1) - only when every name it prints is read as one upazila: "ঘিওর,
দৌলতপুর, শিবালয়" (দৌলতপুর is an upazila in three districts) is not placed by its list, since
"somewhere in these 2 places" is not what it says (second independent check). Evidence codes: `aid_project_districts`,
`relief_order_places`, `relief_office_upazila`, `relief_office_district`, `agency_list_upazila`,
`project_*`, `text_*`, `not_stated`.

**Shown as.** The work page lists each record under a kind label that names its publisher
(`RECORD_KINDS` in `src/lib/i18n/glossary.ts`: "World Bank contract award notice", "Contract
award report (BPPA)", "Relief allocation order (DDM)" …), with every published field in Bangla
and English (`src/lib/i18n/record-fields.ts`) and its source link (always a full web address:
a relief office's notice is `https://<its portal>/pages/notices/…`, and a list that prints only a
path, BARD's, has no link; independent check of R1: these opened DeshMap's own 404; an ADP
project's link is the ADP 2026-27 allocation book it was read from); the money group shows an
outside award's value (or its dollars), an ADP book's allocation, an ECNEC approval's cost; the
story's plan step says "Approved by ECNEC" (with "Approved cost …", not "Allocation …": second
independent check of R1), "Allocation ordered" or "In the agency's or ERD's project list". A
relief office's own tender, quotation, schedule-sale or contractors' lottery notice is not a
record (`etl.relief_notice_kept`: it is not an allocation order, and the tender itself is e-GP's).
Titles of relief orders, relief offices' notices, agency lists and ECNEC approvals are decoded of
the HTML character references the collectors left in (`etl.html_text`: "&#39;ফণী&#39;"). A World Bank notice's winners that the
source withheld (an individual's) are left out of `detail.winners` instead of standing as empty
objects (third independent check of R1: 1,987 notices had `{}` there; now 0). The API's `records[]` carry `kind`, `detail.source` and `source` (the label).
OCDS: an outside award beside an e-GP process is one more `awardNotice` document naming its
source; a work of outside awards only is a release of its own (awards and contracts from those
records); ADP books, approvals, aid projects, relief orders and agency lists are not contracting
processes and are not in OCDS (as council works and gov_projects). Feeds, search, place and
office pages read `pub.work` as before. Search finds a new id as written with its hyphen.

**Measured** (`etl/refresh.sh full`, 11 Dec 2026, 03:08-04:12 Dhaka: copy 68 s, build 2,329 s,
checks 138 of 138 in 1,177 s, swap, OCDS export; the export again at 04:20 with the R1 releases):

| kind | records | joined to an e-GP work | joined to a project | works of their own |
|---|---|---|---|---|
| `adp_project` | 1,323 | - | 1,318 (G-, same code) | 5 |
| `ecnec_approval` | 778 | - | 89 (code) | 666 (47 approvals joined their project's first) |
| `wb_award` | 5,916 | 1,831 (1,809 matched, 22 package + value) | - | 4,085 |
| `wb_contract` | 10,432 | 1,603 (through their notice) | - | 5,806 (3,023 more joined a notice of its own) |
| `bppa_award` | 3,505 | 584 | - | 2,921 |
| `bppa_noa` | 2,748 | 602 (598 matched, 4 printed id) | - | 2,146 |
| `aiib_contract` | 459 | 2 (through a BPPA report) | - | 443 |
| `mdb_award` | 22 | - | - | 20 |
| `aid_project` | 461 of 1,335 (government-executed, not election) | - | - | 461 |
| `relief_order` | 1,068 of 1,242 (174 about MPs, seats, constituencies; 0 untitled) | - | - | 1,068 |
| `relief_local` | 430 of 703 (71 MP / election, 202 neither relief nor a work) | - | - | 430 |
| `agency_project` | 1,355 | - | - | 1,355 |

28,497 records, 19,406 new works (1,285,646 works in all after the swap and the first hourly runs). Best precision of the new works:
P3 16, P4 886, P5 4,580, P6 13,924 (none drawn). Stage: planned 2,216 (1,541 "no later news"),
under way 15,857 (15,218 "completion not published"), completed 1,333. Site kind: 10,880
purchases. OCDS: 15,421 more releases (WN 4,085, WC 5,806, B 2,921, BN 2,146, MC 443, MN 20), all
valid against the schema. Money that matches the warehouse to the taka (checks): ADP 2026-27
Tk 1,906,359,539,000 (of which Tk 74,062,682,000 for the 88 codes of 2026-27 with no readable name anywhere, not shown),
World Bank notices in taka Tk 381,903,204,579, World Bank contracts US$ 11,240,710,555, BPPA reports
Tk 601,924,701,655, AIIB US$ 2,025.84 million.

**Measured after the independent check of R1** (rebuilt 11 Dec 2026, 05:14-07:00 Dhaka: copy,
build, then steps 12-90 again after a rule fix, checks, swap):

| kind | records | joined to an e-GP work | joined to a project | works of their own |
|---|---|---|---|---|
| `adp_project` | 1,321 (2 about elections left out) | - | 1,316 | 5 |
| `ecnec_approval` | 777 (1) | - | 203 (89 code, 106 title, their revisions) | 559 |
| `wb_award` | 5,914 (2) | 1,864 (1,809 matched, 22 package + value, 33 through their contract) | - | 4,050 |
| `wb_contract` | 10,430 (2) | 1,942 (339 package + day + value, the rest through their notice) | - | 5,500 |
| `bppa_award` | 3,503 (2) | 583 | - | 2,920 |
| `bppa_noa` | 2,746 (2) | 601 | - | 2,145 |
| `aiib_contract` | 459 | 103 (101 package + year + value) | - | 342 |
| `mdb_award` | 22 | - | - | 20 |
| `aid_project` | 461 | - | 8 (title) | 453 |
| `relief_order` | 1,068 | - | - | 1,068 |
| `relief_local` | 386 (44 staff or office matters left out) | - | - | 386 |
| `agency_project` | 1,355 | - | 28 (title) | 1,327 |

28,442 records, 18,775 works of their own (631 fewer second works). gov_projects: 3 projects
about elections left out (1,348 shown). Best precision of the new works: P3 14, P4 1,092 (agency
lists naming several upazilas), P5 4,302, P6 13,367 (none drawn). Stage: planned 2,065 (1,457 "no
later news"), under way 15,380, completed 1,330; 11,411 carry a signing day (`work.signed_at`).
Award records with no title shown (a letter, a person's name, or nothing printed): BPPA notices
188 (87 before the check), BPPA reports 1 (0), World Bank contracts 72 (2), World Bank notices 15
(14); their headline is the work type and place. New checks (step `otherSources`, 55 with `counts`): every
R1 copy against the warehouse by high-water mark; the two kinds of second work = 0; titles naming
a person = 0; emails, mobile numbers or letters in R1 texts = 0; staff or office notices = 0;
links that are not web addresses = 0; printed amounts not carried = 0; election words in any R1
kind or gov_projects = 0 (by the rule, and by a plain word list). All 152 checks passed (1,181 s).
OCDS: 1,252,595 releases, of them 14,977 of outside awards (WN 4,050, WC 5,500, B 2,920, BN 2,145,
MC 342, MN 20; 444 fewer, now inside e-GP or project works); the export's schema sample (3,504)
all valid.

**Measured after the second check of R1** (11 Dec 2026: copy 08:01 by `etl/refresh.sh full`,
whose build I stopped after step 70 to correct the World Bank rule's title; steps 12-90 again under
the refresh lock, then `etl/check/run.sh pub_next`, `swap.sh` and the OCDS export: see
`docs/handoff/22-records-r1.md`):

| kind | records | joined to an e-GP work | joined to a project or approval | works of their own |
|---|---|---|---|---|
| `adp_project` | 1,321 | - | 1,316 | 5 |
| `ecnec_approval` | 777 | - | 233 | 551 |
| `wb_award` | 5,916 (the Election Commission's 2 back) | 1,938 (15 value + words, 92 through their contract) | - | 3,978 |
| `wb_contract` | 10,430 | 2,139 (529 package or title + day + value) | - | 5,369 (131 fewer) |
| `bppa_award` | 3,504 (B-11231 back) | 609 (24 value + words) | - | 2,895 |
| `bppa_noa` | 2,747 | 602 (1 value + words) | 5 (to a BPPA report, same value) | 2,140 |
| `aiib_contract` | 459 | 103 | - | 342 |
| `mdb_award` | 22 | - | - | 20 |
| `aid_project` | 461 | - | 8 | 453 |
| `relief_order` | 1,068 | - | - | 1,068 |
| `relief_local` | 375 (11 tender, quotation or lottery notices left out) | - | - | 375 |
| `agency_project` | 1,355 | - | 36 (28 project title, 8 ECNEC title) | 1,327 |

18,523 works of their own (252 fewer). Duplicate readings (checks): World Bank contracts of their
own with an e-GP contract of the same day, alike title (0.8) and 70-130 Tk/US$: 26, every one
with two to five such contracts (lots of one package: "Installation of 250 mm dia uPVC Pipe …",
"Re-excavation of khal …"), none with one (189 before); awards in taka of their own with an e-GP
contract of the same value and alike title on any day: 0. Best precision of the new works: P3 14,
P4 997 (an agency list is placed by its upazilas only when every name is read), P5 4,293, P6
13,219. Stage: planned 2,046, under way 15,147, completed 1,330; of the under way, the 4,455 signed
before 2018 are all "completion not published" in the feeds. Totals, shown + left out = the copy
to the taka or cent, the copy = the warehouse: World Bank notices Tk 381,903,204,578.71, World Bank
contracts US$ 11,240,710,555.23, BPPA reports Tk 601,924,701,654.83 (B-15666, the voter
registration system, Tk 255,555,555 left out), AIIB US$ 2,025,844,707.34. Award records with no
title shown: World Bank contracts 84 (72), notices 15, BPPA reports 1, notices 188. BPPA reports
with no office (a person's name, or none printed): 63. The Election Commission: 270 records name it
as ministry, organisation or office (e-GP's and R1's), none about elections, voting or voters. Checks:
157 of 157 (`etl/check/run.sh pub_next`, 1,198 s); OCDS 1,252,374 releases, the schema sample
(3,503) all valid.
