## Handoff: the `pub` build (what citizens see). It is built, checked, swapped in and live.

### Where I departed from the contract
All of these are written down in the new section "Build as built (`pub`)" at the end of `docs/DATA.md`.

1. **`overdue` needs a published status.** A work is overdue only when it is `under_way`, its planned completion has passed, **and** a status source still shows it unfinished: an eCMS line or experience certificate, or a portal line marked বাস্তবায়নাধীন.
   - About 75% of contracts have no status source at all (eCMS covers 19%).
   - Those works stay `under_way` with the new column `status_published = false` and are never called overdue.
   - 691,665 works are `under_way`, unpublished and past their planned completion. The app should say "completion not published" for them, not "under way".
2. **The office key leaves out the ministry.** `office_id` is a hash of organisation + office name. e-GP names ministries differently from list to list, so with the ministry in the key about 80% of contract offices would not match their plan office.
3. **Every table has extra columns**, listed in DATA.md. The ones the app will meet:
   - `record`: `source_key`, `tender_id`, `office_name`, `package_no`.
   - `work`: `title_bn`, `status_published`, `n_plans`, `n_tenders`, `n_contracts`.
   - `work_place`: `road_code`, `office_district_id`, `record_id`, `stage`, `sort_date` (copied from the work so a feed is one index scan).
   - `work_place.union_id` holds a union **or a pourashava**.
4. **Two kinds of work have no evidence-based stage.**
   - Portal lines with no status are `planned`.
   - ADP projects are `under_way`.
5. **Place statistics do not split values.** A work counts its full value in every place it has a row for and in their ancestors. Works with no place count only in the national row, plus `n_unplaced_office` under the office's district.
6. **`etl/refresh.sh` later stages are rewired** to: `build.sh` (which builds places into `pub_next`), then `check/run.sh pub_next`, then `swap.sh`. The copy-stage transaction now first drops the build's views on `src`. The "later stages" paragraph in `docs/SOURCE.md` §1 is now out of date; that file is not mine to edit.

### What exists
- **`etl/build/`:**
  - `build.sh` (runner)
  - Numbered steps `00_rules`, `10_links`, `20_record`, `30_place`, `35_sharpen`, `40_work_place`, `50_work`, `60_firm_office`, `70_stats`, `80_indicator`, `90_search_index`
  - `test_rules.sql`: 16 stage cases and 39 other cases, run on every build
  - `test_work_type.sh` with `fixtures/work_type_labels.tsv` (300 labelled titles) and `fixtures/work_type_holdout.tsv` (100)
  - `views.sql`, `swap.sh`, `tenders.sh` + `tenders.sql` (hourly), `places_copy.sql` (development only)
- **`etl/check/`:** `reconcile.ts` (`pnpm test:data`), `run.sh`, `queries.sql` (the EXPLAIN set).
- **Schemas:**
  - `etl` holds the rule functions. They are not swapped; the hourly run uses them too.
  - `bld` holds working tables, rebuilt every night.

| `pub` table | rows (after the nightly run + 2 hourly runs) |
|---|---|
| `record` | 2,288,814 (plan 1,136,567 · contract 907,694 · tender 205,971 · local_work 37,015 · project 1,567) |
| `work` | 1,375,823 |
| `work_place` | 1,428,388 |
| `firm` | 80,880 |
| `office` | 16,011 |
| `place_stat` | 257,766 |
| `place_summary` | 5,525 |
| `indicator` | 241,230 |
| `load_log` | 217 |
| `place` / `place_alias` / `road` | 5,554 / 17,531 / 25,622 |

### How to run
```
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/refresh.sh full                       # copy → build → checks → swap
etl/refresh.sh tenders                    # hourly → etl/build/tenders.sh
etl/build/build.sh [--from NN | --only NN]   # BUILD_PLACES=copy skips the 100 s place rebuild
etl/check/run.sh [schema]                 # pnpm test:data checks pub
etl/build/test_work_type.sh [fixture]
```

### Measured
**Runtime.**
- The real `etl/refresh.sh full` (06:13–06:32 Dhaka) passed with rc 0 in **1,127 s**: copy 71 s, build 979 s, checks 76 s, swap under 1 s.
- `refresh.sh tenders` took 16 s. The first hourly run updated 49 tenders and created 3 new works; `pub` integrity held afterwards.

**Checks.** 18 of 18 passed. Counts, contract value sum (Tk 7,732,080,407,965.26 on both sides), open tenders and the 201-record field-by-field sample all match the warehouse. Placement is at or above the warehouse at every level and kind.

**Failure tests.**
- A bad `place_id` makes the checks exit 1.
- The swap refuses when an outside view depends on `pub`.
- The first two real runs died with `/dev/shm` full (parallel hash joins on the 1 GB container); `pub` stayed untouched. The build now runs with `enable_parallel_hash=off`.

**Linking (works by member records).**

| members | works |
|---|---|
| plan + contract | 540,009 |
| plan only | 403,577 |
| contract only | 189,381 |
| plan + tender + contract | 169,058 |
| plan + tender | 23,923 |
| tender + contract | 9,048 |
| tender only | 2,245 |
| portal works / projects | 38,582 |

- **Contract → plan without a tender notice:** linked by package number + office name. It reaches 540,817 contracts and agrees with the tender route on 99.97% where both exist.
- **Many-to-one:** one plan package is one work.
  - 1,586 packages have more than one tender.
  - 194 packages have 2–22 contracts. Their values are summed, and the firm shown is the one with the largest contract.

**Stages.**

| stage | works |
|---|---|
| under_way | 755,717 (overdue 21,703) |
| planned | 436,232 |
| completed | 157,706 |
| tender_closed | 16,168 |
| cancelled | 5,426 |
| tender_open | 4,574 |

**Placement, share of works.** Columns are P1 point / P2 road / P3 union / P4 upazila / P5 district / P6 not placed.

| | all time, before | all time, after | last 12 months, before | last 12 months, after |
|---|---|---|---|---|
| P1 point | 2.5 | 2.5 | 2.1 | 2.1 |
| P2 road | 4.7 | 4.7 | 2.3 | 2.3 |
| P3 union | 4.1 | 4.6 | 1.8 | 2.3 |
| P4 upazila | 41.7 | 44.0 | 35.1 | 36.5 |
| P5 district | 24.8 | 24.0 | 27.1 | 27.5 |
| P6 not placed | 22.3 | 20.2 | 31.7 | 29.3 |

By kind, all time:
- Contract works: P6 20.3 → 17.3, P3 1.9 → 2.7, P4 43.8 → 47.3.
- Tender works: P6 27.0 → 24.3, P3 0.3 → 1.3.
- Plan-only works and portal works are unchanged: they have no award or lot text to read.

**Sharpening.**
- 78,265 records sharpened (68,872 award texts, 9,393 lot texts).
- 3 samples of 300 rows read by hand: 96%, then 97%, then 97.0% after tightening (291 of 300).
- The 9 wrong rows in the last sample (Chattogram city names like Pahartali that match rural unions, roads named after their ends, a power-line route) are fixed by the final three rules; I re-checked all 9.
- 78 scattered-road rows were moved from P2 to P4. This is documented and allowed in the check.

**Work-type classifier.**
- **Tuned set** (300 titles; the rules were tuned on it, so this figure is optimistic): 90.3% right. Precision:

| type | precision | type | precision |
|---|---|---|---|
| repair_maintenance | 0.98 | road | 0.98 |
| it_office_supplies | 1.00 | other | 0.91 |
| water_sanitation | 0.80 | vehicles_equipment | 0.86 |
| building_education | 0.79 | irrigation_embankment | 0.88 |
| religious_community | 0.94 | electricity | 0.83 |
| bridge_culvert | 0.82 | building_other | 0.63 |
| food_relief | 1.00 (n=4) | medical_supplies | 1.00 (n=4) |

- **Held-out set** (100 titles labelled after tuning; this is the honest figure): 81% right, 83% when the answer is not `other`. Precision: road 0.96, repair_maintenance 0.81, water_sanitation 0.88, it_office_supplies 0.88, building_education 0.60, vehicles_equipment 0.67.
- The build fails if accuracy on the tuned set drops below 85%.

**Firms and debarment.**
- 3,646 firms match a debarment-register name. Matches: 914 by name and district, 4,262 by name only.
- 80 are marked `debarred` now: in force, and either matched by district or the only firm with that name.
- 10 examples (register name ↔ DeshMap firm, in force):
  1. KOI-TECH ↔ KOI-TECH (same address)
  2. M/S. H.S Engineers, Pirojpur ↔ M/S H.S. AND ENGINEERS, Pirojpur
  3. Shimran Mayan Trade International
  4. M/S. H.S Engineers ↔ M/S. H.S Engineers, Pirojpur
  5. M/S Rupali Construction (same address)
  6. Medi Square, Gaffur Tower (twice)
  7. M/S. Motin Enterprise, Kaharol (same address)
  8. M/S. AL-AMIN TRADERS, Siddhirganj ↔ AL-AMIN TRADERS, Mizmizi
  9. M/S. AL-AMIN TRADERS ↔ a second AL-AMIN TRADERS, Fatullah
  10. (the remaining in-force match from the same query; see `bld.firm_debar`)

**Indicators.** single_bidder 126,525 · far_from_estimate 67,839 · dominant_firm 25,163 · overdue 21,703.

**Query times** (EXPLAIN ANALYZE on the live `pub`):

| query | time |
|---|---|
| upazila feed page | 0.38 ms |
| district open-tender feed | 0.96 ms |
| work page | 1.4 ms |
| firm page | 0.11 ms |
| office page | 0.15 ms |
| z12 tile bbox | 1.3 ms |
| work search | 2.8 ms |
| office search | 0.13 ms |
| place prefix search | 0.02 ms |
| fuzzy firm search, very common name ("rahman enterprise", 24k candidates) | **111 ms** |

### Left or doubtful
- `under_way` without a published status (691,665 works) and old `planned` packages with no tender are honest but unhelpful. The app should treat them carefully, and the owner should decide whether an "assumed finished" state is wanted.
- **Hourly limits:** new tenders get no place (P6) until the nightly run, and statistics, indicators, firms and offices are only refreshed nightly.
- **Fixtures:** they hold 400 real titles; portal titles name private people's houses, as published. Remove them if the public repo should not carry them.
- **Not confirmed with the owner:** the "Admin-only" warehouse tables (award `work_location` text, `work_location`, portal works) are used as the source session's report noted.
- ADP projects have no `source_url`.
- **Firm ids for name-only firms** are hashes and can lump together different firms that share a name.
- **Debarment** is matched by name only, so it stays a "name on the list" signal, not proof of identity.
- **Process warning:** never edit `etl/build/*` while a build is running. Bash reads the script as it goes, and one of my runs died that way.

### Files (not committed)
- `/home/deshloop/work/deshmap/etl/build/*` and `/home/deshloop/work/deshmap/etl/check/*` (new)
- `/home/deshloop/work/deshmap/etl/refresh.sh` (later stages, view guard)
- `/home/deshloop/work/deshmap/docs/DATA.md` (new "Build as built" section)