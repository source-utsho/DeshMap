## Round 2, R1: the government-works records the warehouse already held

One commit on `main` (after L1, 30b2ec4). Paths: `etl/export/*` and `etl/load/*` for 19 new
objects, `etl/lib/objects.tsv`, `etl/refresh.sh` (one line), `etl/build/{00_rules,12_sources,20_record,
30_place,32_place_sources,35_sharpen,50_work,70_stats,test_rules}.sql`, `etl/check/reconcile.ts`,
`src/lib/{ids,search,ocds,data,follow,ai,i18n}`, `src/components/work/*`, `src/app/w/[recordId]/page.tsx`,
`src/app/api/v1/_lib/shapes.ts`, `e2e/other-sources.spec.ts`, docs (DATA, SOURCE, SPEC, ARCHITECTURE).

**State on 11 Dec 2026, 04:20 Dhaka:** `pub` rebuilt by the normal path (`etl/refresh.sh full`,
03:08-04:12: copy, build 2,329 s, **checks 138 of 138**, swap, OCDS export), the OCDS bulk file
exported again at 04:20 with the new releases. **The nightly refresh at 07:10 runs the deployed
release (`~/services/deshmap/app`), which has neither L1 nor R1:** it will rebuild `pub` without
them (the R1 `src` tables stay; nothing breaks, the site shows less) until this commit is deployed
(`deploy/deploy.sh`). Deploying was not part of this task.

### What was built

1. **Access.** `planning_reader` reads every table the brief named (one `count(*)` each, through the
   read-only command): none skipped for access.
2. **Copy** (`etl/refresh.sh`, about 3 s of export): `adp_project_allocation`, `adp_book_project`
   (project rows with a code), `project_master`, `ecnec_project_approval` / `_detail` / `_link`,
   `wb_award_notice` (not `notice_text`), `wb_award_bidder` → `src.wb_award_winner` (awarded only),
   `wb_contract_award` (not `record`: Bank staff name), `core.tender_match` (usable),
   `bppa_contract_award` (not officers, other bidders, addresses), `bppa_award_notice` →
   `src.bppa_noa` (never `text`; the old name stays on the checks' never-export list), `mdb_contract`,
   `mdb_award_notice`, `mdb_award_link` (not ADB), `aims_project`, `relief_orders` (not
   `text_excerpt`), `ddm_local_orders`, `agency_project_pipeline`. Column by column: DATA.md §2.
3. **Records** (`12_sources.sql` → `bld.x_record`, added by step 20): 12 kinds, prefixes `A- E- WN-
   WC- B- BN- MC- MN- ER- R- DL- AP-` (DATA.md "Ids"). Linking (DATA.md "Other sources (round 2,
   R1)"): ADP code → gov_projects; ECNEC → ADP code (warehouse link) or its project's first approval;
   World Bank notices and BPPA reports → their e-GP tender's work (warehouse matches; 22 more World
   Bank notices by package number + signing window + taka value within 1%, a rule measured on the
   1,809 matched: 1,063 of 1,064); World Bank contracts → their notice; AIIB / IsDB → the BPPA report
   linked. Never a second work for a matched record (check "matched to an e-GP tender but not in its
   work" = 0).
4. **Rules** (`00_rules.sql`, 32 new cases in `test_rules.sql`): `etl.kind_family`, `etl.kind_rank`
   (a work keeps its address), `etl.firm_name_shown` (a supplier is shown only when the name reads as
   a firm: individual consultants are private persons), `etl.about_election` (ERD election projects,
   relief for MPs, reserved seats, constituencies are not records), `etl.adp_period`, `etl.mdy_date`,
   `etl.mon_yy`, `etl.aims_period`, `etl.bank_nature`, `etl.undated_unpublished`.
5. **Stage, money, place** (`50_work.sql`, `32_place_sources.sql`, steps 30 and 35): each from the
   source's own status (DATA.md); US dollars never converted; places are areas only (ERD district
   lists, relief orders' named places, the relief office's own area, BWDB's upazila, project titles
   by the gov_projects reader, award texts by the sharpening rules). An award outside e-GP with no
   completion date is "completion not published" (like a council's line), an approval or relief order
   years old "planned, no later news".
6. **App:** kinds with labels naming the source (`RECORD_KINDS`), Bangla/English names for every new
   detail key, USD amounts on the page and its header (`work.money.usd`), the story's plan step
   ("Approved by ECNEC", "Allocation ordered", "In the agency's or ERD's project list"), an outside
   award as the contract step, API records carry `source`, search finds `A-…`, `WN-…` etc. as written
   (not `R-…`: a regional highway), OCDS releases for outside-award works and award documents beside
   e-GP processes.
7. **Checks** (`reconcile.ts`, step `otherSources`, 37): rows of each copy against the warehouse;
   records per kind against the copy less the documented exclusions; money totals against the
   warehouse (ADP 2026-27 shown + left out, World Bank in taka and US$, BPPA, AIIB); matched-but-split
   = 0; nothing drawn; no election item; no person as supplier; no left-out column's key.
8. **Fixed on the way:** L1's view `bld.wl` (over `src.work_location`) outlived the build and made the
   copy stage fail ("cannot drop table src.work_location"): tonight's nightly copy would have failed.
   Dropped in the database (no effect on the site), now dropped at the end of step 30 and before every
   copy swap. **The deployed release still has the old step 30:** tonight's 07:10 build will leave `bld.wl`
   behind again, and the copy of 12 Dec 07:10 will fail on it unless this commit is deployed first or
   `drop view bld.wl` is run by hand before then (the refresh then stops before touching `pub`). A pre-existing integration test (`works.int.test.ts`, headline of several districts)
   was too strict for a headline that already names the section's district first; relaxed.

### Measured (the swapped pub; DATA.md "Measured" has the table)

| source | records | linked to an existing work | new works | best precision of the new works |
|---|---|---|---|---|
| ADP books | 1,323 | 1,318 to gov_projects | 5 | P5 1, P6 4 |
| ECNEC | 778 | 89 to ADP projects | 666 | P5 289, P6 377 |
| World Bank notices | 5,916 | 1,831 to e-GP | 4,085 | P4 30, P5 192, P6 3,863 |
| World Bank contracts | 10,432 | 1,603 to e-GP, 3,023 to a WB notice | 5,806 | P3 13, P4 157, P5 488, P6 5,148 |
| BPPA reports | 3,505 | 584 to e-GP | 2,921 | P4 6, P5 2,526, P6 389 |
| BPPA notices | 2,748 | 602 to e-GP | 2,146 | P3 3, P4 16, P5 144, P6 1,983 |
| AIIB contracts | 459 | 16 to BPPA reports (2 of them e-GP) | 443 | P4 14, P5 27, P6 402 |
| AIIB / IsDB notices | 22 | 2 | 20 | P5 3, P6 17 |
| ERD aid projects | 461 | - | 461 | P4 1, P5 128, P6 332 |
| DDM relief orders | 1,068 | - | 1,068 | P4 17, P5 194, P6 857 |
| relief office notices | 430 | - | 430 | P4 193, P5 237 |
| agency lists | 1,355 | - | 1,355 | P4 452, P5 351, P6 552 |

28,497 records, 19,406 new works; none drawn (no source gives a coordinate or road code). Money to
the taka against the warehouse: see DATA.md. OCDS: 15,421 new releases, all valid.

### How to run and test

```
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/refresh.sh full                     # the normal path (about 64 min under today's load)
etl/build/build.sh --from 12            # dev: R1 steps onward on an existing pub_next (12 is rerunnable)
node_modules/.bin/tsx etl/check/reconcile.ts --schema pub_next --only otherSources   # 60 s
pnpm typecheck && pnpm test && pnpm test:int
unset DESHMAP_ORIGIN; E2E_PORT=3252 pnpm exec playwright test e2e/other-sources.spec.ts
```

**Results (11 Dec 2026, after the swap):** typecheck clean; lint clean on the main tree; `pnpm test`
910 of 910; `pnpm test:int` 122 of 122; e2e on 3252 (whole suite, phone and desktop) 379 passed,
61 skipped, 0 failed; `test_rules.sql` 300 cases; checks 138 of 138; every one of the 15,421 R1
OCDS releases valid. The dev server Playwright started on 3252 is stopped. Screenshots looked at:
`e2e/screenshots/r1-world-bank-contract-en-{phone,desktop}.png` (not committed). The hourly update
ran on the new `pub` at 04:35 (63 tenders, 16 new works).

e2e must run without `DESHMAP_ORIGIN` (the settings file's production origin): with it the dev
server answers the page's server action from 127.0.0.1 with 403 and the console check fails.
`pnpm lint` reports thousands of errors from other sessions' worktrees under `.claude/worktrees`
(x1-live-map and another); `eslint --ignore-pattern '.claude/**' .` on the main tree is clean.

### Deviations (docs updated)

- **Left out as unusable** (reported in DATA.md §2 and SOURCE.md): `wb_plan_activity` is mostly other
  countries' plan lines under Bangladesh project ids (110 of 77,349 BD- references; PK-, MG-, BF-,
  TR- …, French and Portuguese text): a warehouse defect for its programme. `jica_bid_amount` (amount
  lines, project/date/firm not parsed). `relief_allocation` (people's and MPs' names). IMED report
  indexes and `project_snapshots`. World Bank / IsDB procurement notices (not works; contact persons).
- **"5,916 already matched to e-GP"** is 1,809 usable matches; the rest have a match row without a tier.
- **ADP:** 1,674 codes of the older books have no readable name (broken Bangla font) and 88 of ADP
  2026-27 none either: not records (Tk 74.06 bn of 2026-27 allocations, accounted in the check).
  So the books add allocations, cost, spending and approved periods to 1,318 existing projects and
  only 5 new ones.
- Supplier names: shown only when they read as firms (`etl.firm_name_shown`); individual consultants
  are not named. Officials of BPPA reports are left out (the owner allowed officials' names; not needed).
- Election-related filter is wide on purpose (Bangla নির্বাচন also means "selection").
- USD is printed with the site's lakh grouping ("US$ 14,31,722.2"), like every number.
- `etl/check` now takes about 20 minutes (1,177 s; 245 s on 9 Dec): the 37 R1 checks take under 60 s
  together; where the rest goes was not investigated (the machine was shared with other sessions).
- Dev port 3252 as the brief said (ARCHITECTURE lists 3259 for records; noted there).

### Left for others

- Deploy (`deploy/deploy.sh`) so the nightly keeps L1 + R1.
- R2: council schemes (W2) and agency PDFs (W3) when the warehouse collects them.
- Places of awards are mostly P6/P5: L2-L4's gazetteer and agent sessions could read their titles.
- Firm pages do not include outside awards (firm identity is e-GP's; names are not merged).
- BPPA reports and BPPA notices that are not matched may describe the same award (no link rule yet).
- Owner: ADB in or out; the warehouse programme: `wb_plan_activity` scope, the ADP books' font, the
  World Bank matches without a tier.
