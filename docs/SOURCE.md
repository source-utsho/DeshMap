# Source copy (`src` schema)

What `etl/refresh.sh` copies from the warehouse into DeshMap's own database, what each table holds,
how the tables join, and the traps. Everything that builds `pub` reads `src` only and never the
warehouse. All counts and rates below were measured in DeshMap's database on 9 Dec 2026 after the
run `full-20261209T035358`; re-measure with the queries in §4 and `etl/lib/fill_rates.sh`.

The place sources (`src.area`, `src.area_alias`, `src.hdx_*`, `src.lged_road_segments`, …) are
copied by `etl/places/run.sh` and described in `docs/DATA.md` ("Places as built"), not here.

## 1. Running it

```
cd ~/work/deshmap
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/refresh.sh full       # nightly: copy everything (about 70 s), then places, build, checks, swap
etl/refresh.sh copy       # only the copy into src (no later stages)
etl/refresh.sh tenders    # hourly: new / changed tenders, their lots, extras, status, plan packages (about 10 s)
etl/refresh.sh status [n] # what the last n runs loaded (src.load_log)
```

**Full copy.** For each object in `etl/lib/objects.tsv`, in order and one at a time, the warehouse
runs `COPY (select <named columns> from <one table or view>) TO STDOUT` (`etl/export/<name>.sql`)
through the read-only command of `docs/DATA.md` (read-only transaction, `statement_timeout` 30 min,
`lock_timeout` 20 s, `nice`). The stream is counted (`etl/lib/csvcount.py`, CSV-aware) and gzipped
to `$DESHMAP_EXPORT_DIR/next/<name>.csv.gz` via a `.tmp` file that is renamed only when every part
of the pipe succeeded. A failed export is retried after 60 s and again after 10 min, then the run
stops with src untouched. While the next export runs, up to four finished files load in parallel
into `src_next.<name>`: table from `etl/load/<name>.sql` (text before `-- @after-copy`), `COPY …
FROM STDIN (FORMAT csv, HEADER match)`, **row count compared with the export count — any difference
fails the run** — then primary key, join indexes and `ANALYZE` (text after the marker). Only when
all 21 tables arrived whole are they moved into `src` in **one transaction**, together with one
`src.load_log` row each; then `next/` becomes `current/`. A failure at any point leaves `src` and
`current/` as they were (tested: export to a missing container, and a forced count mismatch).

**Later stages** — `later_stages()` in `etl/refresh.sh`, each stopping the refresh on failure
with `pub` untouched:
1. `etl/build/build.sh` — builds every `pub` table in the staging schema `pub_next` from `src`,
   the place spine first (`etl/places/run.sh pub_next`), then `etl/build/NN_*.sql` in name order,
2. `etl/check/run.sh pub_next` (DATA.md §7 and "Build as built"),
3. `etl/build/swap.sh` — `pub_next` becomes `pub` in one transaction.
They get `DESHMAP_RUN_ID`, the settings and `DESHMAP_LOCK_HELD=1` in their environment (run by
hand, `build.sh`, `swap.sh` and `etl/places/run.sh` take the refresh lock themselves). A run started
from a release folder that is no longer live once it has the lock (a deploy held the lock and switched
`~/services/deshmap/app` meanwhile) re-runs itself from the live release, keeping the lock (fd 9;
`take_lock` in `etl/refresh.sh`, tested by `bash etl/refresh.test.sh`; review round 5). The hourly run calls
`etl/build/tenders.sh` with `DESHMAP_TENDERS_SINCE` (see below); it updates `pub` only while the
rules in schema `etl` are the ones `pub` was built with (`pub.build_info.rules_md5`). Details:
`docs/DATA.md`, "Build as built".

**Hourly tenders run.** High-water marks are read from `src` itself (`max(captured_at)` of
`egp_tender_detail` and `egp_tender_lot`, `max(extracted_at)` of `egp_tender_notice_extra`), less
an overlap of 6 hours (`DESHMAP_TENDER_OVERLAP`), so a late-committed row is never missed and the
run is right whatever ran before. Exports (`etl/export/tenders/*.sql`):
- notices with `captured_at > since` — **the warehouse has no index on `captured_at`** (checked in
  `pg_indexes`: only the primary key, `app_id` and `project_code`); the sequential scan costs about
  0.2 s. `tender_id > last` would use the key but misses notices re-read after an amendment, so the
  time filter is the cheapest safe one;
- all lots and notice extras of those tender ids (primary-key lookups) plus any lot / extra read
  since its own mark (no index on those time columns either; 66 MB and 97 MB heaps, 0.2–0.3 s);
- the whole status view (five columns, about 1.5 s; status changes on old tenders too);
- the plan packages, package officials and package lots of the plans (`app_id`) those tenders point
  to, by the warehouse indexes on `egp_app_package(app_id)` and `egp_app_package_lot(app_id, pkg_id)`.
  The base table is read, not the view (the view's `office_id` lookup scans a 481 MB table with no
  index); the view's cleaning rules are repeated in the export and `office_id` is copied from other
  packages of the same plan already in `src`.
Each export is loaded into `src_incr` with its count checked, then one transaction upserts into
`src` (lots of re-read notices replaced as a set; status made equal to the view; a plan package that
came back under a new warehouse id replaces the old row) and writes `src.load_log` rows with mode
`tenders`. More than 10,000 changed notices stops the run: run `full`.
Rows deleted in the warehouse are only removed by the nightly full copy.

**Lock.** Both modes take `flock` on `$DESHMAP_EXPORT_DIR/.refresh.lock`: `full`/`copy` wait up to
two hours, `tenders` exits 0 at once if anything else is running. `etl/build/build.sh`,
`etl/build/swap.sh` and `etl/places/run.sh` run by hand wait for the same lock (the places script
replaces `src` place tables and swaps into its target schema, `pub` by default);
`etl/build/tenders.sh` run by hand exits 0 if it is held. If the copy stage dies, the loads still running in the background are stopped.
`etl/refresh.sh status` warns when `src` was copied after the live `pub` was built (a nightly
build, check or swap failed; the failed run itself exits non-zero).

**Between 04:00 and 06:00 Asia/Dhaka** the warehouse rebuilds some tables; an export that cannot
get its lock within 20 s fails and is retried 1 and 10 minutes later. Schedule `full` after 06:00
(DATA.md says 07:10).

**`src.load_log`** (kept across runs): `run_id`, `mode` (`full`/`tenders`), `object`, `started_at`,
`finished_at`, `rows_exported`, `rows_loaded`, `rows_total`, `export_seconds`, `load_seconds`,
`export_bytes`, `high_water` (the expression in `objects.tsv`, over the loaded table), `status`.

### Last full run (9 Dec 2026, 03:54 Dhaka)

Copy stage 67.5 s wall-clock (exports 34 s in series; loads overlap them). Places stage 100 s.

| src table | warehouse object | rows | export s | load s | csv.gz MB |
|---|---|---|---|---|---|
| `egp_tender_detail` | `public.egp_tender_detail` | 205,959 | 1.7 | 10.6 | 74.5 |
| `egp_tender_status` | `public.egp_tender_export (view)` | 205,959 | 1.2 | 0.8 | 1.0 |
| `egp_tender_lot` | `public.egp_tender_lot` | 237,042 | 0.6 | 3.2 | 16.3 |
| `egp_tender_notice_extra` | `public.egp_tender_notice_extra` | 205,903 | 0.5 | 5.1 | 7.8 |
| `egp_debarments` | `public.egp_debarments` | 1,043 | 0.1 | 0.6 | 0.2 |
| `firm_debarment` | `public.firm_debarment` | 1,042 | 0.1 | 0.6 | 0.2 |
| `core_firm` | `core.firm` | 63,121 | 0.2 | 0.7 | 1.0 |
| `core_firm_name` | `core.firm_name` | 63,477 | 0.1 | 0.8 | 1.4 |
| `national_portal_office` | `public.national_portal_office` | 5,170 | 0.1 | 1.0 | 0.2 |
| `portal_local_work` | `public.portal_local_work` | 38,581 | 0.4 | 9.1 | 3.2 |
| `gov_projects` | `public.gov_projects` | 1,567 | 0.1 | 1.1 | 0.5 |
| `egp_cms_contract` | `public.egp_cms_contract` | 188,294 | 0.7 | 2.3 | 25.0 |
| `egp_experience` | `public.egp_experience` | 188,088 | 0.7 | 2.6 | 30.1 |
| `work_location` | `public.work_location` | 2,349,409 | 3.0 | 12.8 | 36.3 |
| `firm_contract` | `public.firm_contract` | 907,694 | 2.4 | 7.5 | 119.5 |
| `egp_contracts` | `public.egp_contracts` | 907,694 | 2.8 | 9.6 | 133.9 |
| `egp_award_detail` | `public.egp_award_detail` | 907,291 | 2.5 | 11.1 | 119.9 |
| `egp_award_page_extra` | `public.egp_award_page_extra` | 894,531 | 3.3 | 6.0 | 84.0 |
| `egp_app_plan_line` | `public.egp_app_plan_line (view over egp_app_package)` | 1,136,567 | 10.5 | 24.6 | 212.9 |
| `egp_app_package_official` | `public.egp_app_package` | 1,136,567 | 1.0 | 1.8 | 7.6 |
| `egp_app_package_lot` | `public.egp_app_package_lot` | 1,136,488 | 1.8 | 5.2 | 73.5 |
| **total** | | 10,781,487 | 33.8 | | 949 |

Warehouse `count(*)` taken right after the run equalled every row count above.

## 2. Tables

General rules:
- **Times.** Columns ending `_at` of type `timestamptz` are instants (stored UTC; the warehouse
  wrote them correctly). Columns of type `timestamp` (no zone) and the parsed `*_local` / `*_at`
  columns from e-GP text are **Dhaka wall-clock** as printed — compare them with
  `now() at time zone 'Asia/Dhaka'`, never with `now()`. `egp_contracts.scraped_at` is Dhaka
  wall-clock although it is a capture time. DeshMap's database runs in UTC.
- **Text dates.** e-GP prints `DD-Mon-YYYY[ HH:MI]` (a few `DD/MM/YYYY`). They are parsed in
  DeshMap by `src.egp_text_timestamp` / `src.egp_text_date` (same results as the warehouse's
  `egp_text_timestamp`; checked identical to `egp_tender_detail_dated` on all 205,959 notices;
  NULL for anything not a real date) into **stored generated columns**, so the
  raw text and the parsed value sit side by side. Bangla portal dates: `src.bn_text_date`. Money
  printed as text: `src.text_number`. Every filled tender date parsed (0 failures); 23 lot start
  dates did not.
- **District on a record is the buying office's district**, never where the work is. Only
  `work_location` says where the work is (9–14% of placed records are outside the office district).
- "filled" = not NULL and, for text, not blank, as a share of the table's rows.

### Tenders

#### `src.egp_tender_detail` — one e-GP tender notice per row (205,959 rows)
From `public.egp_tender_detail` (base table; the `_dated` view's parsing is redone here).
Published 2 Nov 2011 – today, mostly 2023 onward; Limited Tendering and Direct Procurement notices
need a login on e-GP and are mostly absent. Key `tender_id`. Indexes: `app_id`, `captured_at`.
Dropped: `raw_sha256`, `raw_bytes`, `capture_source` (collector bookkeeping).

| column | type | filled | meaning |
|---|---|---|---|
| `tender_id` | bigint | 100.0% | e-GP tender id; key |
| `ministry` | text | 100.0% | ministry of the buying office |
| `organization` | text | 100.0% | agency / department |
| `procuring_entity_code` | text | 22.0% | office code as printed |
| `procurement_nature` | text | 100.0% | `Works`, `Goods`, `Goods (Framework Agreement)`, `Physical Services`, … |
| `event_type` | text | 100.0% | `TENDER`, `RFQ`, `PPS`, `RFA`, … |
| `procurement_method` | text | 100.0% | as printed, e.g. `Open Tendering Method (OTM)`, `Request For Quotation (RFQ)` |
| `source_of_funds` | text | 100.0% | as printed (`Government`, `Own Fund`, `Government, Aid or Grant`, …) |
| `project_code` | text | 99.9% | project code as printed (`Not applicable` on 69%) |
| `project_name` | text | 93.3% | project name as printed |
| `app_id` | text | 100.0% | id of the Annual Procurement Plan the tender belongs to (all numeric); joins `egp_app_plan_line.app_id` |
| `invitation_ref` | text | 99.8% | office's own reference number |
| `package` | text | 100.0% | `<package no> <package description>`; the prefix joins the plan package |
| `category` | text | 100.0% | procurement category text |
| `brief_description` | text | 100.0% | what is bought or built (English); the main text for titles |
| `evaluation_type` | text | 100.0% | e.g. lot-wise, package-wise |
| `eligibility` | text | 100.0% | who may bid, free text |
| `official_name` | text | 100.0% | inviting official as printed (allowed, DATA.md §2) |
| `city` | text | 100.0% | office's city as printed |
| `thana` | text | 100.0% | office's thana as printed |
| `district` | text | 100.0% | **the buying office's district**, old spellings (`Perojpur`); canonical in `egp_tender_status.district_canonical` |
| `publication_date` | text | 99.8% | text `DD-Mon-YYYY HH:MI` |
| `closing_date` | text | 99.7% | text, same format |
| `opening_date` | text | 93.5% | text, same format; 712 rows print an opening before the closing (see traps) |
| `amendment_text` | text | 10.8% | amendment / corrigendum note |
| `document_price` | text | 81.2% | tender document price, text taka |
| `mode_of_payment` | text | 82.2% | how the document fee is paid |
| `captured_at` | timestamptz | 100.0% | when the collector last read the notice (UTC instant); the hourly high-water column |
| `published_at_local` | timestamp (parsed) | 99.8% | parsed `publication_date`, Dhaka wall-clock (no zone) |
| `closes_at_local` | timestamp (parsed) | 99.7% | parsed `closing_date`, Dhaka wall-clock |
| `opens_at_local` | timestamp (parsed) | 93.5% | parsed `opening_date` as printed, Dhaka wall-clock |
| `document_price_taka` | numeric (parsed) | 81.2% | parsed `document_price` |

#### `src.egp_tender_status` — status of each tender (205,959 rows)
The five columns the view `public.egp_tender_export` adds to the notice. Key `tender_id`, same set
as `egp_tender_detail`. `observed_live` 35,800 / `unobserved` 163,407 / `cancelled` 6,752.
**"Open now" is not a status:** use `closes_at_local > now() at time zone 'Asia/Dhaka' and status
<> 'cancelled'` (4,566 tenders at 04:00 on 9 Dec).

| column | type | filled | meaning |
|---|---|---|---|
| `tender_id` | bigint | 100.0% | key; same set as `egp_tender_detail` |
| `district_canonical` | text | 100.0% | office district on the warehouse vocabulary (`Pirojpur`, `Khagrachhari`) |
| `status` | text | 100.0% | `observed_live` (seen open on the portal at least once — **not** "open now"), `cancelled`, `unobserved` |
| `cancelled_at` | timestamptz | 3.3% | when the cancellation was first seen |
| `last_observed_at` | timestamptz | 20.7% | last time the tender was seen on a live/cancel list or as an open notice |

#### `src.egp_tender_lot` — the lot of a tender notice (237,042 rows)
Key `(tender_id, lot_index)`; index `captured_at`. Nothing dropped.

| column | type | filled | meaning |
|---|---|---|---|
| `tender_id` | bigint | 100.0% | tender id (68,197 rows have no row in `egp_tender_detail`, see traps) |
| `lot_index` | integer | 100.0% | always 1 (only the first lot of a notice is held) |
| `lot_no` | text | 100.0% | lot number as printed |
| `identification` | text | 100.0% | lot description |
| `location` | text | 100.0% | lot location free text (place of work as typed by the office; often just the office town) |
| `security_bdt` | text | 100.0% | tender security, text taka |
| `security_usd` | text | 0.2% | tender security in USD, text |
| `tentative_start` | text | 100.0% | text `DD-Mon-YYYY` |
| `tentative_completion` | text | 100.0% | text `DD-Mon-YYYY` |
| `captured_at` | timestamptz | 100.0% | when read (UTC instant) |
| `security_taka` | numeric (parsed) | 100.0% | parsed `security_bdt` |
| `tentative_start_on` | date (parsed) | 100.0% | parsed date |
| `tentative_completion_on` | date (parsed) | 100.0% | parsed date |

#### `src.egp_tender_notice_extra` — further notice fields (205,903 rows)
Key `tender_id`; index `extracted_at`. Dropped: `documents` (only labels of an empty table),
`source_file`, `raw_sha256`, `raw_bytes`.

| column | type | filled | meaning |
|---|---|---|---|
| `tender_id` | bigint | 100.0% | key; joins `egp_tender_detail` |
| `division` | text | 59.5% | division of the office as printed |
| `procurement_type` | text | 100.0% | `NCT` / `ICT` |
| `invitation_for` | text | 98.8% | single / two stage text |
| `tender_status` | text | 84.6% | portal status **as of capture** (`Contract Awarded`, `Cancelled`, `Being processed`, `Amendment/Corrigendum issued : N`) |
| `budget_type` | text | 100.0% | `Revenue` / `Development` / `Own Fund` |
| `development_partner` | text | 6.7% | donor name when aid-funded |
| `doc_last_selling` | text | 99.9% | text date-time |
| `pre_meeting_start` | text | 99.8% | text date-time |
| `pre_meeting_end` | text | 99.8% | text date-time |
| `security_last_date` | text | 88.7% | text date-time |
| `security_office` | text | 0.0% | office taking the security (almost never printed) |
| `security_valid_upto` | text | 85.6% | text date |
| `tender_valid_upto` | text | 96.8% | text date |
| `document_available` | text | 98.8% | text |
| `document_fees` | text | 88.7% | text |
| `official_name` | text | 99.9% | inviting official (allowed, §2) |
| `official_designation` | text | 99.9% | their designation |
| `official_address` | text | 99.9% | office address |
| `official_phone` | text | 100.0% | office phone |
| `official_fax` | text | 23.5% | office fax |
| `official_email` | text | 0.1% | office e-mail (rarely printed) |
| `extracted_at` | timestamptz | 100.0% | when read (UTC instant) |
| `doc_last_selling_at` | timestamp (parsed) | 99.9% | parsed, Dhaka wall-clock |
| `pre_meeting_start_at` | timestamp (parsed) | 99.8% | parsed, Dhaka wall-clock |
| `pre_meeting_end_at` | timestamp (parsed) | 99.8% | parsed, Dhaka wall-clock |
| `security_last_at` | timestamp (parsed) | 88.7% | parsed, Dhaka wall-clock |
| `security_valid_on` | date (parsed) | 85.6% | parsed date |
| `tender_valid_on` | date (parsed) | 96.8% | parsed date |

### Plans (Annual Procurement Plan packages)

#### `src.egp_app_plan_line` — one planned package per row (1,136,567 rows)
From the person-free cleaned view `public.egp_app_plan_line` over `egp_app_package` (plan years
2016-17 onward; 102,580 rows for 2026-2027). Key `id`; unique `(app_id, pkg_id, pkg_type)`; index
`app_id`. All view columns are kept. 710 rows have no estimate.

| column | type | filled | meaning |
|---|---|---|---|
| `id` | bigint | 100.0% | warehouse package id; key; `work_location.record_id` for kind `plan_package` |
| `app_id` | text | 100.0% | plan (APP) id; joins `egp_tender_detail.app_id` |
| `pkg_id` | text | 100.0% | package id within the plan |
| `pkg_type` | text | 100.0% | `Package` or `RevisePackage` (382) |
| `office_id` | integer | 99.9% | the plan's e-GP office id (from the view; the hourly run copies it from other packages of the same plan) |
| `ministry` | text | 100.0% |  |
| `division` | text | 66.6% | ministry division |
| `organization` | text | 100.0% | agency |
| `pe_office` | text | 100.0% | buying office name |
| `project_name` | text | 100.0% | project; `Not Applicable` on 59% |
| `app_code` | text | 99.6% | office's plan code |
| `financial_year` | text | 100.0% | `2025-2026` form (July–June) |
| `budget_type` | text | 100.0% | `Revenue` / `Development` / `Own Fund` |
| `advance_procurement_app` | text | 100.0% | yes/no text |
| `district` | text | 100.0% | **the office's district** |
| `procurement_nature` | text | 100.0% | `Works`, `Goods`, `Goods (Framework Agreement)`, `Physical Services` |
| `emergency_type` | text | 100.0% | `Normal`, `Urgent(Catastrophe)`, `National disaster` |
| `advance_procurement_pkg` | text | 100.0% | yes/no text |
| `package_no` | text | 100.0% | package number; the tender `package` starts with it followed by a space |
| `package_description` | text | 100.0% | what is planned |
| `category` | text | 100.0% |  |
| `approving_authority` | text | 100.0% | `HOPE`, `AO`, `PE`, … |
| `pq_requires` | text | 76.2% | pre-qualification yes/no |
| `procurement_method` | text | 100.0% |  |
| `procurement_type` | text | 100.0% | `NCT` / `ICT` |
| `package_type` | text | 100.0% |  |
| `source_of_fund` | text | 100.0% |  |
| `development_partners` | text | 13.0% | donors |
| `est_cost_taka` | numeric | 99.9% | estimated cost in taka; NULL when under Tk 1,000 (view rule) |
| `days_to_signing` | integer | 100.0% |  |
| `date_advertisement` | date | 99.7% | planned date; NULL when outside FY start − 2 y … FY end + 10 y (view rule) |
| `date_submission` | date | 99.7% | planned date, same rule |
| `date_opening` | date | 99.7% | planned date, same rule |
| `date_evaluation_report` | date | 99.7% | planned date, same rule |
| `date_approval_award` | date | 99.8% | planned date, same rule |
| `date_noa` | date | 99.7% | planned date, same rule |
| `date_signing` | date | 99.8% | planned date, same rule |
| `date_completion` | date | 99.8% | planned completion, same rule |
| `n_lots` | integer | 100.0% | lots in `egp_app_package_lot` (1 for 99.98%) |
| `is_partial` | boolean | 100.0% | page read incompletely |
| `row_key` | text | 100.0% | warehouse's natural key |
| `loaded_at` | timestamptz | 100.0% | when loaded (UTC instant) |

#### `src.egp_app_package_official` — officials on the plan page (1,136,567 rows)
`id, procuring_entity, signed_by` from the base table `egp_app_package` (the view leaves them out;
officials on plan pages are allowed by DATA.md §2). Key `id`, one row for every plan line.

| column | type | filled | meaning |
|---|---|---|---|
| `id` | bigint | 100.0% | = `egp_app_plan_line.id` |
| `procuring_entity` | text | 100.0% | official named as procuring entity on the plan page (allowed, §2) |
| `signed_by` | text | 99.9% | official who signed the plan (allowed, §2) |

#### `src.egp_app_package_lot` — lots of a planned package (1,136,488 rows)
Key `id`; index `(app_id, pkg_id, pkg_type)`. Nothing dropped.

| column | type | filled | meaning |
|---|---|---|---|
| `id` | bigint | 100.0% | key |
| `app_id` | text | 100.0% | joins the package on `(app_id, pkg_id, pkg_type)` |
| `pkg_id` | text | 100.0% |  |
| `pkg_type` | text | 100.0% |  |
| `lot_seq` | integer | 100.0% |  |
| `lot_no` | text | 100.0% |  |
| `lot_description` | text | 100.0% | lot description |
| `qty` | numeric | 100.0% | quantity |
| `unit` | text | 100.0% | unit |
| `est_cost_taka` | numeric | 100.0% | lot estimate (raw, without the view's Tk 1,000 rule) |
| `row_key` | text | 100.0% |  |
| `loaded_at` | timestamptz | 100.0% | UTC instant |

### Contracts

#### `src.egp_contracts` — one awarded contract per row (907,694 rows)
The e-GP awarded-contracts list. Key `id`; unique `pkg_lot_id`; index `tender_id`
(**`tender_id` is unique here too**: one contract per tender). Signed 26 Dec 2011 – today.
Dropped: `project_code_checked_at` (bookkeeping).

| column | type | filled | meaning |
|---|---|---|---|
| `id` | integer | 100.0% | warehouse contract id; key; **`work_location.record_id` for kind `contract`** (not `pkg_lot_id`) |
| `pkg_lot_id` | bigint | 100.0% | e-GP package-lot id; unique |
| `tender_id` | bigint | 100.0% | tender id; unique in this table (one contract per tender) |
| `ministry` | text | 100.0% |  |
| `ref_title` | text | 100.0% | reference no. + title as listed |
| `title` | text | 100.0% | contract title |
| `procuring_entity` | text | 100.0% | buying office |
| `procurement_method` | text | 100.0% |  |
| `district` | text | 100.0% | **office district** as printed |
| `canon_district` | text | 100.0% | same on the warehouse vocabulary (differs on 64,772 rows: spellings) |
| `signing_date` | date | 100.0% | contract signing date (= `egp_award_detail.signed_on` on all but 2 rows) |
| `contractor` | text | 100.0% | winning firm as listed |
| `value_crore` | numeric | 100.0% | value in crore (3 decimals) |
| `value_taka` | bigint | 100.0% | `value_crore` × 10⁷: **rounded to Tk 10,000, and 5.8% one taka low** (see traps) |
| `value_raw` | text | 100.0% | value text as printed |
| `value_entry_unit` | text | 4.4% | set only where the warehouse checked the unit (`crore`, `taka`, `USD`, …) |
| `value_confidence` | text | 4.4% | `high` / `none` (none = foreign currency, value not in taka) |
| `detail_url` | text | 100.0% | path of the award page on e-GP (`/resources/common/ViewAwardedContracts.jsp?pkgLotId=…&tenderid=…`); prefix `https://www.eprocure.gov.bd` |
| `project_code` | text | 41.1% |  |
| `project_name` | text | 40.8% |  |
| `source_of_funds` | text | 41.1% |  |
| `scraped_at` | timestamp | 100.0% | **Dhaka wall-clock, no zone** (= `firm_contract.observed_at` at time zone Asia/Dhaka) |

#### `src.egp_award_detail` — the award page of a contract (907,291 rows)
Key `tender_id`; index `tenderer_id`. Dropped: **`bo_company_name`, `bo_status`** (beneficial
owner, never exported), `raw_sha256`, `raw_path`, `capture_source`.

| column | type | filled | meaning |
|---|---|---|---|
| `tender_id` | bigint | 100.0% | key; joins `egp_contracts.tender_id` |
| `procuring_entity` | text | 100.0% |  |
| `award_for` | text | 100.0% | lot / package awarded |
| `project_name` | text | 100.0% |  |
| `package_no` | text | 100.0% |  |
| `package_name` | text | 100.0% |  |
| `noa_date` | text | 100.0% | text `DD-Mon-YYYY` |
| `signing_date` | text | 100.0% | text `DD-Mon-YYYY` |
| `tenders_sold` | integer | 85.2% | documents sold; **not printed for tenders published from Oct 2025** |
| `tenders_received` | integer | 85.2% | bids received; same gap (NULL ≠ 0) |
| `tenders_responsive` | integer | 85.2% | bids found responsive; same gap |
| `contract_value_taka` | numeric | 100.0% | **exact contract value in taka** (paisa kept); the value to show |
| `supplier` | text | 100.0% | winning firm as printed on the award page |
| `supplier_location` | text | 100.0% | firm address as printed |
| `authorised_officer` | text | 100.0% | official who signed the award (allowed, §2) |
| `officer_designation` | text | 100.0% |  |
| `tenderer_id` | bigint | 14.8% | e-GP tenderer account id when the page prints it (only newer pages) |
| `procurement_method` | text | 100.0% |  |
| `captured_at` | timestamptz | 100.0% | UTC instant |
| `noa_on` | date (parsed) | 100.0% | parsed notification-of-award date |
| `signed_on` | date (parsed) | 100.0% | parsed signing date |

#### `src.egp_award_page_extra` — more award-page fields (894,531 rows)
Key `tender_id`. Dropped: `raw_sha256`, `raw_path`, `reader_version`.

| column | type | filled | meaning |
|---|---|---|---|
| `tender_id` | bigint | 100.0% | key; joins `egp_contracts.tender_id` |
| `ministry` | text | 100.0% |  |
| `agency` | text | 100.0% |  |
| `pe_code` | text | 22.1% | office code |
| `pe_district` | text | 100.0% | office's district |
| `invitation_ref` | text | 99.5% |  |
| `budget_source` | text | 100.0% |  |
| `development_partner` | text | 4.4% |  |
| `project_code` | text | 1.4% |  |
| `advertisement_text` | text | 100.0% | advertisement date as printed |
| `advertisement_at` | timestamp | 100.0% | parsed, Dhaka wall-clock |
| `planned_start_text` | text | 95.4% |  |
| `planned_start` | date | 95.4% | planned start (parsed by the warehouse) |
| `planned_completion_text` | text | 100.0% |  |
| `planned_completion` | date | 100.0% | planned completion at signing (proposed / expected, see `completion_label`); before `planned_start` on 1,437 rows |
| `completion_label` | text | 100.0% | `proposed` (old template) / `expected` (new, from Oct 2026) |
| `contract_no` | text | 86.4% | old template only |
| `contract_description` | text | 86.4% | old template only |
| `work_location` | text | 99.8% | **place of work typed by the office** (free text; not used by the warehouse locator — DeshMap sharpening input) |
| `jv_share` | text | 0.1% | joint-venture shares text |
| `perf_security_in_time` | boolean | 86.4% | performance security given in time |
| `signed_in_time` | boolean | 86.4% | contract signed in time |
| `template` | text | 100.0% | `old` / `transitional` / `new` page template |
| `matches_detail` | boolean | 100.0% | page value, supplier and NOA date agree with `egp_award_detail` |
| `read_at` | timestamptz | 100.0% | UTC instant |

#### `src.egp_cms_contract` — e-GP contract management list (188,294 rows)
One row per line of the eCMS harvest (append-only). Key `line_no`; indexes `tender_id`,
`tenderer_id`. `Completed` 165,788 / `Ongoing` 22,506. Dropped: `source_file`, `source_sha1`,
`source_sha256`, `raw_path`.

| column | type | filled | meaning |
|---|---|---|---|
| `line_no` | integer | 100.0% | line of the harvest file; key |
| `cms_ref` | text | 100.0% | eCMS reference |
| `tender_id` | bigint | 93.8% | tender id (NULL on 11,683 lines) |
| `tenderer_id` | bigint | 100.0% | e-GP tenderer account (0 on 86 lines = unknown) |
| `pe_office` | text | 100.0% | buying office |
| `nature` | text | 100.0% |  |
| `proc_type` | text | 100.0% |  |
| `procurement_method` | text | 100.0% |  |
| `package` | text | 100.0% |  |
| `supplier` | text | 100.0% | firm |
| `contract_amount_bdt` | numeric | 100.0% | contract amount in taka (exact) |
| `contract_start` | date | 100.0% | contract start |
| `contract_end` | date | 100.0% | contract end (planned or actual; see traps) |
| `dates_raw` | text | 100.0% | dates as printed |
| `status` | text | 100.0% | `Completed` / `Ongoing` **as of the first harvest of the line** |
| `is_exception_method` | boolean | 100.0% | contract by an exception method (direct procurement etc.) |
| `loaded_at` | timestamptz | 100.0% | UTC instant |

#### `src.egp_experience` — experience certificates (188,088 rows)
Built nightly by the warehouse from the eCMS corpus: one certificate per contract that names a
tenderer, with certificate number and issue date. Key `experience_id`; indexes `tender_id`,
`tenderer_id`. Nothing dropped.

| column | type | filled | meaning |
|---|---|---|---|
| `experience_id` | text | 100.0% | key |
| `certificate_no` | text | 100.0% | experience certificate number |
| `issued_on` | date | 85.1% | certificate issue date — the nearest thing to a completion date |
| `tender_id` | bigint | 93.8% |  |
| `tenderer_id` | bigint | 100.0% |  |
| `supplier` | text | 100.0% |  |
| `supplier_key` | text | 100.0% | normalised firm name |
| `procuring_entity` | text | 100.0% |  |
| `ministry` | text | 100.0% |  |
| `nature` | text | 100.0% |  |
| `proc_type` | text | 100.0% |  |
| `procurement_method` | text | 100.0% |  |
| `package` | text | 100.0% |  |
| `contract_amount_bdt` | numeric | 100.0% | with warehouse corrections |
| `start_date` | date | 100.0% | with warehouse corrections |
| `end_date` | date | 100.0% |  |
| `status` | text | 100.0% | `Completed` / `Ongoing` |
| `is_exception_method` | boolean | 100.0% |  |
| `corpus_captured_at` | timestamptz | 100.0% | UTC instant |

### Firms (stable identity, display name, debarment)

#### `src.firm_contract` — each contract with its winner identified (907,694 rows)
Built nightly by the warehouse: every row of `egp_contracts` (`contract_id = id`, 100%) with the
winning firm linked to an e-GP tenderer account where possible. Key `contract_id`; indexes
`tenderer_id`, `contractor_key`, `tender_id`. Nothing dropped.

| column | type | filled | meaning |
|---|---|---|---|
| `contract_id` | integer | 100.0% | = `egp_contracts.id` (all rows); key |
| `tender_id` | bigint | 100.0% |  |
| `pkg_lot_id` | bigint | 100.0% |  |
| `award_for` | text | 99.9% |  |
| `procurement_method` | text | 100.0% |  |
| `ministry` | text | 100.0% |  |
| `procuring_entity` | text | 100.0% |  |
| `district` | text | 100.0% | office district |
| `title` | text | 100.0% |  |
| `signing_date` | date | 100.0% |  |
| `value_taka` | bigint | 100.0% | `egp_contracts.value_taka` with warehouse corrections (430 rows differ: zero values, foreign currency); still rounded |
| `contractor` | text | 100.0% | firm name as listed (= `egp_contracts.contractor`) |
| `contractor_key` | text | 100.0% | normalised firm name (lower case, punctuation and `M/S` removed); never NULL |
| `contractor_location` | text | 99.9% | firm address |
| `tenders_received` | integer | 85.1% |  |
| `tenders_responsive` | integer | 85.1% |  |
| `tenderer_id` | bigint | 82.1% | e-GP tenderer account of the winner where linked; **the stable firm identity** |
| `link_basis` | text | 82.1% | `award_page`, `experience_certificate`, `name_address`, `name_only`, NULL |
| `link_confidence` | numeric | 82.1% | 1.00 except `name_only` (0.87) |
| `experience_status` | text | 19.4% | `Completed` / `Ongoing` from the experience certificate, else NULL |
| `observed_at` | timestamptz | 100.0% | UTC instant |

#### `src.core_firm` — one e-GP tenderer account per row (63,121 rows)
From `core.firm`. Key `tenderer_id`. Firm names and counts only (the table holds nothing about
owners). Every `firm_contract.tenderer_id` is here (745,327 of 745,327).

| column | type | filled | meaning |
|---|---|---|---|
| `tenderer_id` | bigint | 100.0% | e-GP tenderer account id; key (`0` is a placeholder account, not a firm) |
| `name` | text | 100.0% | most printed name — the display name |
| `spellings` | integer | 100.0% | number of distinct spellings |
| `award_pages` | integer | 100.0% | award pages naming it |
| `cms_contracts` | integer | 100.0% | eCMS lines naming it |
| `experience_certificates` | integer | 100.0% |  |
| `wb_bids` | integer | 100.0% | World Bank bid records |
| `sources` | integer | 100.0% | number of sources naming it |
| `built_at` | timestamptz | 100.0% | UTC instant |

#### `src.core_firm_name` — every spelling of an account's name (63,477 rows)
From `core.firm_name`. Key `(tenderer_id, name)`; index `firm_key`.

| column | type | filled | meaning |
|---|---|---|---|
| `tenderer_id` | bigint | 100.0% | key part |
| `name` | text | 100.0% | one spelling; key part |
| `firm_key` | text | 100.0% | normalised name (same rule as `contractor_key`) |
| `award_pages` | integer | 100.0% | counts for this spelling |
| `cms_contracts` | integer | 100.0% |  |
| `experience_certificates` | integer | 100.0% |  |
| `wb_bids` | integer | 100.0% |  |

#### `src.egp_debarments` — e-GP debarment register as scraped (1,043 rows)
Live and Archive tabs, old rows kept as history. Key `id`; index `firm_norm`. Nothing dropped.

| column | type | filled | meaning |
|---|---|---|---|
| `id` | integer | 100.0% | key |
| `firm` | text | 100.0% | debarred firm |
| `firm_norm` | text | 100.0% | normalised name |
| `country` | text | 100.0% |  |
| `address` | text | 100.0% | firm address |
| `area` | text | 100.0% |  |
| `debar_period` | text | 100.0% |  |
| `debar_from` | date | 100.0% |  |
| `debar_to` | date | 100.0% |  |
| `debarred_by` | text | 100.0% | debarring authority |
| `reason` | text | 100.0% |  |
| `status_tab` | text | 100.0% | `Live` / `Archive` tab of the e-GP register |
| `scraped_at` | timestamptz | 100.0% | UTC instant |
| `first_seen` | timestamptz | 6.3% |  |
| `last_seen` | timestamptz | 98.8% |  |
| `source` | text | 98.8% | which read of the register |

#### `src.firm_debarment` — cleaned current debarment list (1,042 rows)
The warehouse's merge of the e-GP register (`eprocure`) and the BPPA list (`bppa_mirror`); e-GP rows
the newest full read no longer shows are left out. Key `debarment_key`; index `firm_key`. 162 active.

| column | type | filled | meaning |
|---|---|---|---|
| `debarment_key` | text | 100.0% | key |
| `source` | text | 100.0% | `eprocure` / `bppa_mirror` |
| `firm` | text | 100.0% |  |
| `firm_key` | text | 100.0% | joins `firm_contract.contractor_key` (name match only) |
| `address` | text | 100.0% |  |
| `scope` | text | 88.6% |  |
| `debar_period` | text | 100.0% |  |
| `debar_from` | date | 100.0% |  |
| `debar_to` | date | 100.0% |  |
| `debarred_by` | text | 100.0% |  |
| `reason` | text | 98.8% |  |
| `is_active` | boolean | 100.0% | debarment in force now (162 rows) |
| `is_stayed` | boolean | 100.0% | stayed by a court |

### Where the work is

#### `src.work_location` — place of work per record (2,349,409 rows)
Rebuilt nightly by the warehouse from each record's own text (rules only). One row per place; a
record naming several places has several rows (`place_seq`). Key `(kind, record_id, place_seq)`;
index `(kind, record_no)`. Dropped: `reader_version`.

| column | type | filled | meaning |
|---|---|---|---|
| `kind` | text | 100.0% | `contract` / `tender` / `plan_package` |
| `record_id` | text | 100.0% | text id of the record: `egp_contracts.id` / `egp_tender_detail.tender_id` / `egp_app_plan_line.id` |
| `place_seq` | smallint | 100.0% | place number within the record (a record can name several places) |
| `n_places` | smallint | 100.0% | places for this record |
| `precision` | text | 100.0% | `point`, `road`, `union`, `upazila`, `city_corporation`, `district`, `national`, `not_stated` |
| `evidence` | text | 100.0% | which rule placed it (`gps_confirmed`, `gps_only`, `road_code_mapped`, `named_upazila`, `office_district_in_text`, …) |
| `confidence` | text | 77.4% | `high` / `medium` / `low`; NULL when `not_stated` |
| `area_id` | text | 77.4% | the most precise area (`area_id` of `pub.place`) |
| `district_area_id` | text | 77.4% | district of the place of work |
| `district_en` | text | 77.4% |  |
| `upazila_area_id` | text | 51.1% |  |
| `upazila_en` | text | 51.1% |  |
| `union_area_id` | text | 2.2% |  |
| `road_code` | text | 11.6% | LGED road code read from the text |
| `road_in_map` | boolean | 11.6% | the code exists in `lged_road_segments` (draw as a line only when true) |
| `lat` | float8 | 2.4% | typed GPS latitude (precision `point` only) |
| `lon` | float8 | 2.4% | typed GPS longitude |
| `matched_words` | text | 77.4% | the words that matched |
| `conflict` | text | 0.5% | `gps_outside_named_place`, `road_code_vs_named_upazila`, `gps_outside_office_district`, … |
| `office_district_area_id` | text | 100.0% | buying office's district (always filled) |
| `office_district_en` | text | 100.0% |  |
| `differs_from_office` | boolean | 77.4% | place of work is outside the office district |
| `office_name` | text | 90.8% | buying office name |
| `read_at` | timestamptz | 100.0% | UTC instant of the nightly build |
| `record_no` | bigint (parsed) | 100.0% | record_id as bigint (parsed in DeshMap) — join on this |

Rows and records by kind and precision:

| precision | contract rows | tender rows | plan rows | DeshMap P |
|---|---|---|---|---|
| point | 25,670 | 19 | 30,570 | 1 (typed GPS: `gps_confirmed` / `gps_only`) |
| road | 54,601 | 4,997 | 61,490 | 2 only when `road_in_map` |
| union | 20,664 | 304 | 24,807 | 3 |
| upazila | 412,965 | 74,098 | 491,200 | 4 |
| city_corporation | 10,091 | 2,819 | 13,288 | 4 |
| district | 236,653 | 71,676 | 281,972 | 5 |
| national | 101 | 29 | 123 | 6 (no place) |
| not_stated | 188,732 | 63,315 | 279,225 | 6 |

`conflict` is set on 12,826 rows (9,069 `gps_outside_named_place`): a point that disagrees with the
place named in the text; decide in the build whether to keep such a pin.

### Local works and projects

#### `src.portal_local_work` — works listed on union / upazila portals (38,581 rows)
Bangla, as printed, a June 2026 snapshot (frozen). 37,216 union lines, 1,365 upazila lines. Key
`(source_path, row_no)`; index `host`. Dropped: `record` (raw JSON; only the page URL is taken),
`action_text` (link label), `source_sha256`. Roster rows with people's names were removed by the
warehouse when collected. There is no stable source id: `L-` record ids must be built from
`(host, source_path, row_no)` or a hash of them.

| column | type | filled | meaning |
|---|---|---|---|
| `level` | text | 100.0% | `union` / `upazila` |
| `host` | text | 100.0% | portal website; joins `national_portal_office.subdomain` |
| `portal_name` | text | 100.0% | portal title (Bangla) |
| `page_url` | text | 100.0% | URL of the page the line is on |
| `standard_header` | boolean | 100.0% | the page used the standard column labels |
| `is_header_repeat` | boolean | 100.0% | **a repeated header row, not a work** (109 rows): drop |
| `serial_text` | text | 99.1% | serial number as printed |
| `title` | text | 97.1% | work title (Bangla) |
| `description` | text | 57.5% |  |
| `files_text` | text | 13.1% | attachment labels |
| `allocation_taka_text` | text | 64.1% | allocation as printed |
| `allocation_other` | text | 28.1% | in-kind allocation (rice / wheat tonnes) |
| `allocation_taka` | numeric | 46.9% | taka allocation read as a number |
| `start_text` | text | 83.9% | start date as printed (Bangla digits) |
| `end_text` | text | 82.9% | end date as printed |
| `ward` | text | 57.3% | ward |
| `updated_text` | text | 82.5% |  |
| `progress_text` | text | 15.3% |  |
| `status_text` | text | 62.6% |  |
| `project_name` | text | 66.3% | programme as printed (এলজিএসপি, টিআর, কাবিখা, কাবিটা …) |
| `source_path` | text | 100.0% | key part (saved page) |
| `row_no` | integer | 100.0% | key part |
| `loaded_at` | timestamptz | 100.0% | UTC instant |
| `start_on` | date (parsed) | 53.8% | parsed `start_text` (NULL for filler years before 1990) |
| `end_on` | date (parsed) | 43.4% | parsed `end_text` |

#### `src.national_portal_office` — the portal websites with BBS codes (5,170 rows)
Snapshot of 18 Jul 2026 (frozen). A list of websites, not a register of places. Key
`portal_row_id`; index `subdomain` (unique in practice). Dropped: `record` (raw JSON; the union's BBS
code and names are taken from it), `cluster_id`, `source_path`, `source_sha256`, `row_no`.

| column | type | filled | meaning |
|---|---|---|---|
| `level` | text | 100.0% | `division` / `district` / `upazila` / `union` |
| `office_id` | text | 100.0% |  |
| `portal_row_id` | text | 100.0% | key |
| `subdomain` | text | 100.0% | website host; unique |
| `parent_id` | text | 100.0% |  |
| `title_en` | text | 100.0% |  |
| `title_bn` | text | 100.0% |  |
| `office_type_code` | text | 100.0% |  |
| `division_bbs` | text | 100.0% | BBS code |
| `division_en` | text | 100.0% |  |
| `district_bbs` | text | 99.8% |  |
| `district_en` | text | 99.8% |  |
| `upazila_bbs` | text | 95.1% |  |
| `upazila_en` | text | 98.6% |  |
| `union_bbs` | text | 77.0% | from the raw record JSON |
| `union_en` | text | 77.7% |  |
| `union_bn` | text | 77.7% |  |
| `loaded_at` | timestamptz | 100.0% |  |

#### `src.gov_projects` — ADP and other projects of the retired citizen app (1,567 rows)
Frozen since June 2026. 1,350 ADP rows (Planning Commission), 217 e-GP rows. Key `id`.
**Open columns only.** Never exported: `responsible_official`, `mp_name`, `constituency_number`, the
citizen-report columns, the RTI / ACC columns. Also left out: the old app's own judgements
(`status`, `audit_*`, `project_intelligence`); **`latitude`, `longitude`** (526 ADP rows share 52
points — district / upazila centres — so they would be pins on centroids); and **the 40 rows with
no `data_source`**, all created on 28 Mar 2026, which are the old app's seed rows (round
allocations, "Local contractor", invented coordinates). `upazila`, `union_name`, `location_text`
are empty on every kept row: these projects can be placed by district at best.

| column | type | filled | meaning |
|---|---|---|---|
| `id` | uuid | 100.0% | uuid; key (`G-<id>`) |
| `title` | text | 100.0% |  |
| `title_bn` | text | 100.0% |  |
| `description` | text | 100.0% |  |
| `description_bn` | text | 95.9% |  |
| `source` | text | 100.0% | `ADP` / `e-GP` |
| `data_source` | text | 100.0% | `adp` / `egp` |
| `adp_project_id` | text | 86.2% | ADP project id (ADP rows) |
| `fd_code` | text | 86.2% |  |
| `ministry_name` | text | 86.2% |  |
| `agency_name` | text | 86.2% |  |
| `sector_name` | text | 86.2% |  |
| `sub_sector_name` | text | 86.2% |  |
| `project_type_name` | text | 86.2% |  |
| `priority_name` | text | 86.2% |  |
| `approval_status_name` | text | 86.2% |  |
| `funding_status` | text | 86.2% |  |
| `responsible_authority` | text | 100.0% | implementing agency (an organisation, not a person) |
| `responsible_authority_bn` | text | 100.0% |  |
| `contractor` | text | 13.8% | e-GP rows only |
| `district` | text | 100.0% | district text; `National` on 824 rows |
| `upazila` | text | 0.0% | empty |
| `union_name` | text | 0.0% | empty |
| `union_name_normalized` | text | 0.0% | empty |
| `location_text` | text | 0.0% | empty |
| `allocated_amount` | bigint | 100.0% | allocation in taka |
| `total_project_cost` | bigint | 86.2% |  |
| `past_allocation` | bigint | 86.2% |  |
| `gob_amount` | bigint | 79.7% |  |
| `foreign_aid_amount` | bigint | 21.3% |  |
| `is_foreign_aid` | boolean | 86.2% |  |
| `capital_allocation` | bigint | 72.3% |  |
| `revenue_allocation` | bigint | 74.3% |  |
| `cumul_exp_total` | bigint | 86.2% | cumulative spending |
| `cumul_exp_capital` | bigint | 64.1% |  |
| `cumul_exp_revenue` | bigint | 65.6% |  |
| `utilization_rate` | numeric | 86.2% |  |
| `financial_breakdown` | jsonb | 86.2% | jsonb: `cost_by_source`, `past_allocation`, `cumulative_expenditure`, `this_year_allocation` |
| `project_start_date` | timestamp | 86.2% |  |
| `deadline` | timestamp | 100.0% |  |
| `duration_years` | numeric | 86.2% |  |
| `created_at` | timestamp | 100.0% | old app bookkeeping |
| `updated_at` | timestamp | 100.0% |  |

### Other sources (round 2, R1)

Copied by the same `etl/refresh.sh` (19 more objects in `etl/lib/objects.tsv`, about 3 s of export
in all); what each becomes is docs/DATA.md "Other sources (round 2, R1)", the columns left out
are listed at the top of each `etl/export/<name>.sql`. Traps found while building on them (11 Dec 2026):

- **ADP books' Bangla names cannot be shown.** The books' font turned conjuncts into private-use
  characters ("িমা সািকট হাউজ সসারণ"); only the approved period "(01/07/2020 - 30/06/2024)" is read
  from `project_name_raw`. Names come from `adp_project_allocation`, `project_master`, gov_projects
  (`fd_code` = the ADP code; `adp_project_id` is the retired app's own number) or the English book
  of 2025-26. Of 2,997 codes, 1,674 have no readable name anywhere and are not records.
- **`project_master.name_en` is often Bangla**; `adp_project_allocation` has no name for 238 of its
  1,163 codes (88 of them new in 2026-27, not in any book or list).
- **`wb_plan_activity` is not Bangladesh's.** 77,349 rows under 61 Bangladesh project ids, but the
  references are other countries' (PK-, MG-, MR-, TR-, BF-, SO-, AR- …; 110 BD-), descriptions are
  run-on table cells and several are French or Portuguese. Not copied; for the warehouse programme.
- **"5,916 World Bank notices matched to e-GP"**: `wb_egp_match` has a row for each, but only 1,809
  are usable matches (W1 965, W2 844; `core.tender_match.usable`). DeshMap links those, plus 22 by
  package number, signing window and taka value (rule measured on the 1,809: 1,063 of 1,064 agree).
- **BPPA reports**: 584 of 3,505 contract award reports and 598 of 2,749 notices are matched to an
  e-GP tender (plus 4 notices by the tender id they print). Of the others, 2,754 have no e-GP
  contract with their package number within 120 days: they are mostly procurement outside e-GP.
- **Money units**: World Bank contracts and AIIB lists are in US dollars (`amount_usd`,
  `value_usd_million`), never converted; World Bank notices give `signed_price` in the contract's
  currency (taka for most); BPPA `value_bdt` is taka; agency lists' amounts are as printed (unit not
  stated: not used as a value); ADP books are in lakh taka (× 100,000).
- **Dates**: DDM's `order_date` and `publish_date` are month first ("4/12/2022" = 12 April);
  agency lists print "JUL-76 JUN-79"; AIMS "06 Nov 2012 — 30 Sep 2018".
- **Persons**: World Bank, AIIB and BPPA name individual consultants as suppliers; the World Bank
  writes "INDIVIDUAL CONSULTANT". `relief_orders.text_excerpt` and `relief_allocation.rows` name MPs
  and private persons (not copied).
- **Election items**: ERD has "Strengthening Election Management" projects; DDM orders allocate by
  MP, reserved women's seat ("মহিলা আসন - ৩৪২") or constituency ("(জয়পুরহাট-২)"). Not records.

Found by the independent check of R1 (11 Dec 2026):

- **`bppa_award_notice.reference_description` is often the whole letter**, not a description:
  "To: <addressee> … House# …, Road No# … This is to notify you that … <official>, Deputy
  Secretary, Ph: …, <personal email>". 143 titles over 300 characters, 17 with an email, 6 with a
  mobile number came from it. `etl.award_title` takes the first quoted item ("for ‘Procurement of
  …’") or nothing; `letter_value_amount` is read from the letter, carries no currency (a dollar
  letter's figure is not dollars), and agrees with the e-GP contract in 26 of 34 comparable cases.
- **Individual consultants are named in titles**, not only as suppliers: World Bank contracts
  "S-248: MD. … (UPM SPECIALIST)", "Contract with Mr. …", BPPA notices titled by the person's name.
- **World Bank prior-review contracts are often e-GP contracts too** (same package number, same
  signing day, dollars × 70-130 = the e-GP taka): 339 were not linked through their notice. AIIB's
  list prints the year only; package number + value + year finds 101 e-GP contracts.
- **ECNEC approvals and BWDB list rows repeat gov_projects projects by name** (exact title after
  normalising: 106 approvals, 28 list rows, 8 ERD projects) where the warehouse has no code link.
- **Currencies**: `bppa_contract_award.value_currency` is USD for 501 rows (245 with an amount) and
  EUR for 95 (33); `wb_award_notice.currency` has 12 non-BDT codes (USD 262, EUR 21, JPY 8, and a
  few odd ones for Bangladesh notices - BBD, XOF, XAF, BYN, TND - kept as printed).
- **Relative links**: `ddm_local_orders.detail_url` is a path ("/pages/notices/…") on the office's
  portal (`portal`); `agency_project_pipeline.source_url` of BARD's list is a path with no site.
- **Relief offices publish staff and office matters** in the same notice list: passport
  clearances, joining letters, transfers, leave and Hajj of named staff, office orders, tag-officer
  lists, meeting minutes (`etl.relief_notice_kept`).

Found by the second independent check of R1 (11 Dec 2026):

- **Package numbers differ between the World Bank's and e-GP's copy of one contract** by a prefix
  or a letter: "BMWSSP/W-13" against "BMWSSP/WD-13", "PIU/GAF-9" against "e-TENDERPIU/GAF-9",
  "EMCRP/WD-12" against "Package No. W-12". Same day, same value and alike titles are what tie
  them (189 contracts were missed by the package number alone).
- **BPPA reports and notices and World Bank notices repeat e-GP contracts without a match row**:
  the same value to the taka, the same signing or award day (± 3), and the same package or words
  (`core.tender_match` has no row for them). B-15087 and C-118104 even print one package number.
- **A BPPA notice and a BPPA report of one office, title and winner are not always one award**:
  one firm wins several lots of an office (on pairs both matched to e-GP, 11 in 110 are different
  contracts). Only the same value to the taka ties them.
- **`bppa_contract_award.pe_name` is sometimes the official, by name** ("Dr. …", "Md. …,
  Executive Engineer, LGED, Satkhira", a Mayor): 60 reports. `bppa_award_notice.successful_tenderer`
  / `consultant_name` is sometimes the signing official ("… ,Superintending Engineer", "Executive
  Engineer, RHD") or a firm's director by name ("Mr. … Director, … JV").
- **Individual consultants named without an honorific**: "PMU-S-304: MOHAMMAD …", "… CONSULTANT,
  RHD(MOHAMMAD …)", "Contract between <foundation> and <person>".
- **HTML character references in relief titles**: `relief_orders.title` and
  `ddm_local_orders.title` carry `&#39;`, `&#34;`, `&quot;` (14 titles).
- **Relief offices publish their own procurement notices** in the notice list: tender schedule
  sales, quotations, contractors' lotteries, tender evaluation meetings (14 notices).
- **The Election Commission's purchases mention it by name** in the title ("… for Bangladesh
  Election Commission"); the name alone is not about elections.

- **RHD's GIS (W8, card K7).** `rhd_work_package` (layer PMP_All: one row per drawn part of a package, `package_key` the package number in lower case without spaces; 677 rows with a key, 269 keys, 24 Dec 2026, some parts with no geometry) and `rhd_road_line` (layer Highway_info_from_field_2025: one row per stretch of an N/R/Z road from `start_chainage_km` to `end_chainage_km`, the stretches following each other; 3,639 rows, 999 roads, 132 with no geometry). One field row has no road number (a bypass by name only) and is not copied. The geometry is GeoJSON text in the export, a PostGIS geometry after the copy (`etl/load/rhd_*.sql`): the warehouse cannot parse GeoJSON itself. Licence `rhd-gis`.
- **LGED's urban schemes (card LG1).** `lgcrrp_scheme`: one row per scheme of LGED's urban programme
  (LGCRRP MIS, 339 towns), key `scheme_id`; a package (one contract, one DeshMap work) has several
  schemes. 7,945 rows, 7,709 with a drawing (7,047 with lines, 820 with markers, 158 both; 236
  none), 2,880 package keys as `etl.lgcrrp_key` reads them. The warehouse copied the site's public
  town pages once, on 25 Dec 2026, before the site closes on 31 Dec 2026: the table is frozen, and
  copying it each night is the simplest correct thing. Join key `package_name` as the site writes it
  (`LGCRRP/<town>/2021-22/W-01`, spacing, commas, padding and town spellings vary; e-GP writes the
  same number its own way), read by `etl.lgcrrp_key` on both sides. Drawing: `lines` (GeoJSON
  MultiLineString, only paths of two or more points; 19 one-point lines were dropped at the
  warehouse's load) and `markers` (MultiPoint), as `line_geom` and `marker_geom` after the copy;
  `drawn_m` is the warehouse's own length on the sphere, `scheme_length_m` the stated length in
  metres (`length_unit` Kilometer × 1000), `geo_tags_correct` the engineer's tick. Photo positions
  (`photo_before|during|final_lat|lon`) are positions only: the files are not on the public site.
  Traps: a stated length whose unit says Kilometer for a figure that is metres ("150 Kilometer" for
  a 151 m drain) fails the length part, as it should; town and district ids are the site's own,
  not BBS codes; six town names stand in two districts (Durgapur, Faridpur, Gopalpur, Pirganj,
  Sherpur, Shibganj: `unit_name` says which, "Sherpur Paurashava (Bogura)") and the package number
  has no district, so a match is checked against `district_name` (spelt the site's way: Laxmipur,
  Coxsbazar, Jhalokathi, Netrokona, Panchagar, Chapainawabganj, "…gonj"; `etl.lgcrrp_district_key`
  makes them BBS's); scheme names hold chainages whose dash was lost ("Ch 00.0019.50m"), shaped
  like coordinates; `scheme_status` and `is_road_map` are the site's codes with no stated meaning and
  are not copied. Its terms: none stated (licence `lgcrrp-mis`, a private matching aid: the rows
  never leave DeshMap).
- **Researched footprints (card RF1).** `researched_footprint`: one row per audited finding "this
  contract's site is here" (the sources lane's card S23), key `row_id` (`<batch>:<work_id>:R<n>[<i>]`,
  stable between reloads). Batches `pilot`, `t1` (100 crore and more), `t2` (50-100), `t3` (25-50),
  later `t4`-`t9`. The warehouse reloads it at each reading checkpoint: a row a newer file drops stays,
  with `in_latest_file` false; `loaded_at` is the checkpoint's load time (the high-water). 2,577 rows
  not held for 1,349 works on 25 Dec 2026 13:44 (61 held, not copied). What is left out and why: the
  top of `etl/export/researched_footprint.sql`. The load **leaves out a row** (it can then never draw)
  with an unknown batch, class or list, a point without a position, half a position, position text that is not a number, a position
  outside the box 20.5-26.7 N, 88.0-92.7 E, a km mark that is not a decimal number, free text in a
  code column or a bad host name: one warning line per check in the load log, the counts in the
  table's comment ("Left out at the load: {…}"). It **refuses the whole file** (the whole nightly copy
  then stops: `src` and `pub` keep the last good copy) for a duplicate row id, a held row, a header
  that is not the load's column list, or more than 20% of the rows left out. `src.load_log`'s
  `rows_loaded` counts the rows copied in, before any is left out. It assumes no row count. Traps:
  `work_id` is the work at the time of reading, not the key of the fact: join by `record_id` (a
  build's work id is not stable); `pt_in_work_upazila` empty means unknown (most of these works have
  no upazila in DeshMap), and like `near_*_m`, `shared_point_n` and `line_crosses_work_upazila` it is
  the warehouse's computation on its own lists, never proof; `lon` and `lat` are text exactly as the
  reader stored them (`lon_num`, `lat_num` are the numbers), and a point a reader stored for an
  OpenStreetMap way or an outline is that object's worked-out centre, not a site; `km_from`/`km_to`
  are text as stated; `source_host` is empty when the reader wrote a warehouse reference or words
  instead of a web address (624 rows); `near_*` are the nearest object of the same coarse kind, not
  the same institution.

## 3. Joins (measured in DeshMap's database)

| join | on | result |
|---|---|---|
| tender → notice extra | `tender_id` | 99.97% of tenders; no orphan extras |
| tender → status | `tender_id` | 100% |
| tender → lot | `tender_id` | 82.0% of tenders have their lot; **68,197 of 237,042 lots (29%) belong to tenders not in `egp_tender_detail`** (older notices whose page was never kept); always `lot_index = 1` |
| tender → plan package | `p.app_id = t.app_id and t.package like p.package_no \|\| ' %'` | 94.5% of all tenders (194,583); 890 match more than one package; by status: unobserved 94.9%, observed_live 94.6%, cancelled 83.7%; **open now 92.7%** (4,231 of 4,566 get an estimate). Exact `package = package_no` matches 2 only, so the prefix rule is the join. 95.0% of tender `app_id`s exist in the plans |
| plan package → lot | `(app_id, pkg_id, pkg_type)` | 1 lot for 1,136,342, none for 156, 2–4 for 69 (= `n_lots`); no orphan lots |
| plan package → officials | `id` | 100% |
| contract → award detail | `tender_id` | 99.96% (907,291 of 907,694); no orphan award rows |
| contract → award page extra | `tender_id` | 98.55%; no orphans |
| contract → eCMS | `tender_id` | **19.4% overall**, by signing year: 2016 36%, 2019 30%, 2022 24%, 2024 8.5%, 2026 2.7% (the eCMS harvest lags); 93.7% of eCMS lines find a contract, 11,683 lines have no `tender_id`; 281 tenders have 2–5 eCMS lines |
| experience → eCMS | `(tender_id, tenderer_id)` | 93.8% |
| contract → tender notice | `tender_id` | **19.6% only** — tender notices are mostly 2023 onward, contracts go back to 2011; a contract without a notice is normal |
| contract → firm_contract | `contract_id = id` | 100%, same `tender_id` and `pkg_lot_id` |
| firm_contract → core_firm | `tenderer_id` | 82.1% of contracts carry a `tenderer_id`; all of those are in `core_firm` |
| firm_debarment → firm_contract | `firm_key = contractor_key` | 859 of 1,042 debarment rows name a contract winner (name match, not identity) |
| work_location → contract | `kind = 'contract' and record_no = egp_contracts.id` | 100% of 949,477 rows; 100% of contracts have a row |
| work_location → tender | `kind = 'tender' and record_no = tender_id` | 100% of 217,257 rows; 99.94% of tenders have a row (the 129 missing were captured after the nightly build) |
| work_location → plan | `kind = 'plan_package' and record_no = egp_app_plan_line.id` | 100% of 1,182,675 rows; 99.97% of packages have a row |
| local work → portal office | `host = subdomain` | 95.2% of lines (36,716 of 38,581); 4,505 of 4,777 hosts |

## 4. Traps

- **`egp_contracts.value_taka` is not the contract value.** It is `value_crore × 10⁷`: rounded to
  Tk 10,000 (94% of rows end in 0000) and **52,897 rows (5.8%) are one taka low** (`…9999`, a float
  truncation: 0.172 crore → 1,719,999). Show `egp_award_detail.contract_value_taka` (exact, with
  paisa on 76% of rows); it is within Tk 10,000 of `value_taka` on all but 124 rows.
  `firm_contract.value_taka` equals `egp_contracts.value_taka` except 430 warehouse corrections
  (zero values, foreign currency); 123 contracts are in USD / EUR / GBP / JPY (`value_confidence = 'none'`).
  165 award values are under Tk 1,000 (one is 0).
- **Do not join `work_location` contracts on `pkg_lot_id`.** `record_id` is `egp_contracts.id`;
  376,496 rows would also match some unrelated `pkg_lot_id`.
- **Lots: only the first.** `egp_tender_lot.lot_index` is 1 on every row; a multi-lot notice shows
  lot 1 only.
- **`observed_live` ≠ open.** See `egp_tender_status`.
- **Opening date.** 712 notices print an opening date before the closing date; the warehouse export
  view shows the closing date instead. `opens_at_local` here is the printed value — apply
  `greatest(opens_at_local, closes_at_local)` if you follow the warehouse.
- **Bid counts missing for new tenders.** `tenders_sold/received/responsive` are not printed for
  tenders published from Oct 2025 (NULL, not 0): 133,477 recent awards lack them. A single-bidder
  indicator must not treat NULL as 1.
- **eCMS status is stale.** The harvest is append-only and keeps the status of a line's first
  harvest: 15,717 `Ongoing` lines ended over a year ago. Use `contract_end` together with status,
  and prefer `egp_experience` / `firm_contract.experience_status` (certificate issued =
  completed). `contract_end` is the end printed in eCMS; 4 lines end before they start. There is no
  progress percentage and no payment data. The table keeps no per-line harvest date (`loaded_at` is the
  reload time, the same for every line), so DeshMap treats an `Ongoing` whose `contract_end` is more
  than a year old as no status at all (DATA.md, "Stage and overdue").
- **`egp_tender_status.cancelled_at` is when the warehouse first saw the cancellation**: 6,338
  tenders carry the back-fill day 2026-08-12; since then 99% are seen within two weeks of closing.
- **Planned completion** (`egp_award_page_extra.planned_completion`) is the plan at signing; 1,437
  rows are before `planned_start`. The new award template (Oct 2026) labels it "expected".
- **Firm identity.** Stable firm = `tenderer_id` when present (82.1% of contracts), else the
  normalised name `contractor_key`. One `contractor_key` can belong to several accounts (common
  names: 5,546 keys map to 2 or more `tenderer_id`s), so never merge accounts by name; 169 accounts
  carry 2 keys. `tenderer_id = 0` is a placeholder (5 contracts, 86 eCMS lines): treat as unknown.
  Display name: `core_firm.name` (most printed spelling) for an account, else
  `firm_contract.contractor`. `link_basis = 'name_only'` (61,683 contracts, confidence 0.87) is the
  weakest link. Firm names are sometimes a proprietor's personal name — they are published as the
  winning firm and may be shown (DATA.md §2).
- **Debarment matching is by name.** `firm_debarment.firm_key = contractor_key` can hit a different
  firm of the same name; say "a firm of this name is on the debarment list" unless a
  `tenderer_id` confirms it.
- **District spellings.** `district` columns are as printed (`Norshingdi`, `Perojpur`); use
  `egp_contracts.canon_district` / `egp_tender_status.district_canonical` or `work_location`'s area ids.
- **Text placeholders.** `project_name = 'Not Applicable'` on 59% of plan lines; tender
  `project_code` is often a placeholder too.
- **Plan estimates.** `egp_app_plan_line.est_cost_taka` is NULL under Tk 1,000 and planned dates
  outside FY − 2 y … FY + 10 y are NULL (the view's rules; the hourly export repeats them).
  `egp_app_package_lot.est_cost_taka` is raw.
- **New tenders have no place yet.** `work_location` is rebuilt nightly (last `read_at` 8 Dec 16:14
  Dhaka); notices captured since have no row until the next build.
- **Portal works.** Drop `is_header_repeat` rows. `allocation_taka` is NULL where the allocation is
  in kind (`allocation_other`, rice / wheat tonnes). Dates use Bangla digits; years before 1990 are
  the portal's empty-field filler and parse to NULL. `is_header_repeat` catches only repeated
  standard headers: about a quarter of the lines have a programme name in `title` ("কাবিখা",
  "টিআর", "এলজিএসপি-২"; the work, if any, is then in `description`), a table header ("প্রকল্পের
  নাম") or a total ("মোট"), and 380 titles are only the collector's roster redaction mark (DATA.md,
  "Portal lines that are not works").
- **A demonstration tender.** `egp_tender_detail` holds e-GP's own test notice (tender 18659: "This
  is an Invalid Tender. This is used to explain corrigendum process in egp system", published 2016,
  closing 2028).
- **`work_location.union_area_id` is filled on 9% of point rows** (2.2% of all rows), so it cannot
  tell whether one coordinate carries works in different unions; and 9,069 `gps_outside_named_place`
  conflicts show that typed points are often off. DeshMap reads the union named in the text itself
  (DATA.md, "Pins that are not a site").
- **Plan lines of one package.** An APP revision often re-enters a package under a new `pkg_id`
  (same `app_id`, package number, office, year and description; sometimes a revised estimate) and
  keeps the old line: both are in `egp_app_plan_line`. Package numbers ("W-1") are reused every year
  and by every office of an organisation.

## 5. What is not copied

Everything in DATA.md §2's never-export list. Also not copied, as not needed or duplicated:
`egp_tender_detail_dated` (parsing redone here), the other columns of `egp_tender_export`,
`core.contract_firm` (a copy of `firm_contract`'s identity columns), `egp_award_bo`, raw hashes and
file paths everywhere.
