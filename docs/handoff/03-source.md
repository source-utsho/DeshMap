## Handoff: source copy (`src` schema). It works and has been checked against the warehouse.

**Departures from the contract** (recorded in the new "Source copy as built" section at the end of `docs/DATA.md`):
1. **`gov_projects` now leaves out two things.** `latitude`/`longitude` are no longer copied: the 526 ADP rows that have them share only 52 points, which are district or upazila centres, and pinning them would break the "never pin a centroid" rule. The 40 rows with no `data_source` are also left out: all were created on 28 Mar 2026 and are the old app's made-up seed rows ("Local contractor", round amounts). The table now has 1,567 rows instead of 1,607.
2. **Tenders are copied from the base table `egp_tender_detail`, not the `_dated` view.** The three dates are parsed again in DeshMap. I compared them with the warehouse view and they match on all 205,959 tenders. Status comes from `egp_tender_export` into a separate `src.egp_tender_status` table (the previous session's choice, which I kept).

**What I fixed in the previous session's work:**
- **Hourly lot replacement.** The hourly run deleted all of a tender's lots whenever any one lot arrived because of its own timestamp, which could drop lots that were not re-sent. It now replaces lots as a set only for tenders whose notice was exported that hour (`etl/refresh.sh`).
- **`gov_projects` export and load files** changed as in item 1 above (`etl/export/gov_projects.sql`, `etl/load/gov_projects.sql`).

Everything else matched the brief:
- **Columns:** every warehouse column of the 21 objects was checked against DATA.md §2. Only allowed columns are exported, and each export file says what it drops.
- **Safety:** the lock, the retries and the watermark logic are all correct.
- **Failed exports:** a file is written to `.tmp` and renamed only on success, and `current/` is replaced only after all 21 tables have loaded.

**Failure tests I ran:**
- An export pointed at a container that does not exist: it tried three times, exited 1, and left `src`, `current/` and `load_log` unchanged.
- A row count changed on purpose: the run stopped with "ROW COUNT DIFFERS", exit 1, and `src` was unchanged.
- An hourly run started while the lock was held: it logged "another refresh is running" and exited 0.

**Runs:**
- **`etl/refresh.sh full`** (03:53:58 Dhaka): rc 0.
  - Copy stage took 67.5 s. Exports run one at a time and add up to 33.8 s; loads overlap them.
  - It then ran the places hook (100 s); the build, checks and swap hooks were skipped because those scripts don't exist yet.
- **`etl/refresh.sh tenders`**: rc 0 in about 10 s (53 tenders, 1,840 lots, 620 plan packages).
- **Warehouse counts:** `count(*)` in the warehouse equalled every `src` row count.

| src table | rows | load s |
|---|---|---|
| egp_tender_detail | 205,959 | 10.6 |
| egp_tender_status | 205,959 | 0.8 |
| egp_tender_lot | 237,042 | 3.2 |
| egp_tender_notice_extra | 205,903 | 5.1 |
| egp_app_plan_line | 1,136,567 | 24.6 |
| egp_app_package_official | 1,136,567 | 1.8 |
| egp_app_package_lot | 1,136,488 | 5.2 |
| egp_contracts | 907,694 | 9.6 |
| egp_award_detail | 907,291 | 11.1 |
| egp_award_page_extra | 894,531 | 6.0 |
| egp_cms_contract | 188,294 | 2.3 |
| egp_experience | 188,088 | 2.6 |
| firm_contract | 907,694 | 7.5 |
| core_firm / core_firm_name | 63,121 / 63,477 | 0.7 / 0.8 |
| egp_debarments / firm_debarment | 1,043 / 1,042 | 0.6 / 0.6 |
| work_location | 2,349,409 | 12.8 |
| portal_local_work / national_portal_office | 38,581 / 5,170 | 9.1 / 1.0 |
| gov_projects | 1,567 | 1.1 |

`src.load_log` also exists; it keeps one row per object per run.

**Join match rates** (measured in DeshMap's database):

| Join | Match |
|---|---|
| tender → notice extra | 99.97% |
| tender → status | 100% |
| tender → lot | 82.0% |
| tender → plan package (`app_id` + `package LIKE package_no || ' %'`), all tenders | 94.5% (890 match more than one package) |
| same, tenders open now | 92.7% (4,231 of 4,566) |
| contract → award detail | 99.96% |
| contract → award page | 98.55% |
| contract → eCMS | 19.4% (36% for 2016 contracts, 2.7% for 2026) |
| contract → tender notice | 19.6% |
| contract → firm_contract | 100% |
| work_location → contract / tender / plan | 100% of rows each |
| records that have a work_location row | 100% contracts / 99.94% tenders / 99.97% plans |
| local work → portal office (`host = subdomain`) | 95.2% |

29% of lots (68,197) belong to tenders that are not in `egp_tender_detail`.

**Where DATA.md was wrong or incomplete:**
- `egp_contracts` has exactly one row per `tender_id`, so the "+ lot" part of the contract join is not needed.
- `value_taka` is also one taka low on 5.8% of rows.
- Only lot 1 of each tender exists.
- `observed_live` means "seen open at least once", not "open now".
- The row counts for `work_location` (2,349,808 in DATA.md) and `egp_app_package_lot` (1,136,067) were out of date; they are now 2,349,409 and 1,136,488.

**What the build session must know** (all of it is in `docs/SOURCE.md`, which lists every column with its type, fill rate and meaning, plus the joins and traps):
- **Contract value:** show `egp_award_detail.contract_value_taka`.
- **Linking `work_location` to contracts:** join `record_no = egp_contracts.id`, never `pkg_lot_id` (376k rows would falsely match).
- **Times:** columns with no time zone, and the parsed `*_local` columns, are Dhaka wall-clock time, and so is `egp_contracts.scraped_at`.
- **Bid counts:** they are not printed for tenders published from Oct 2025, so they are NULL there, not 1.
- **eCMS status is stale:** 15,717 contracts marked "Ongoing" ended more than a year ago.
- **Firm identity:**
  - Use `tenderer_id` where it exists, otherwise `contractor_key`.
  - 5,546 name keys belong to more than one firm account, so never merge firms by name.
  - `tenderer_id = 0` is a placeholder, not a firm.
  - Debarment matching is by name only.
- **Opening date:** 712 tenders print an opening date before the closing date; the warehouse shows the closing date instead.
- **Office address:** the district printed on a record is the buying office's district, not where the work is.
- **Portal works:** drop the 109 `is_header_repeat` rows. They have no stable source id, so the `L-` record id must be built from `(host, source_path, row_no)`.
- **Hook points** in `etl/refresh.sh`:
  - `etl/build/[0-9]*.sh`, `etl/check/run.sh` and `etl/build/swap.sh` are called from `later_stages()`.
  - `etl/build/tenders.sh` is called by the hourly run with `DESHMAP_TENDERS_SINCE`.

**Open questions and limits:**
- **"Admin-only" tables:** the warehouse's own notes mark `egp_award_page_extra`, `egp_cms_contract`, `work_location` and `portal_local_work` as "Admin-only". I copied them because the owner's ruling in DATA.md §2 allows them, but the owner should confirm.
- **Full scan each hour:** the warehouse has no index on `captured_at`, `extracted_at` or the lots' `captured_at`. The hourly run therefore scans these tables in full, about 0.2–0.3 s each.
- **Deleted rows:** rows deleted in the warehouse are removed only by the nightly full copy.
- **Places hook:** a `full` run calls `etl/places/run.sh`, which swaps into `pub` with `DROP … CASCADE`. Today nothing depends on those tables.
- **Repeat runs:** both of today's runs fell before the 04:00–06:00 warehouse rebuild window. I have not seen the retry-after-10-minutes path run against a real lock.

**Files changed** (not committed):
- `/home/deshloop/work/deshmap/etl/refresh.sh`
- `/home/deshloop/work/deshmap/etl/export/gov_projects.sql`
- `/home/deshloop/work/deshmap/etl/load/gov_projects.sql`
- `/home/deshloop/work/deshmap/docs/DATA.md` (new section added at the end)
- `/home/deshloop/work/deshmap/docs/SOURCE.md` (new)

**How to run:**
```
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/refresh.sh full|copy|tenders|status
etl/lib/fill_rates.sh [table]   # re-measures the fill rates in SOURCE.md
```