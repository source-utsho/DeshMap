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

## Fixes after the independent check of R1 (11 Dec 2026)

Branch `r1-fixes` (one commit after `74c086b`; not merged to `main` by this session). Paths:
`etl/build/{00_rules,10_links,12_sources,32_place_sources,50_work,test_rules}.sql`,
`etl/check/reconcile.ts`, `src/components/work/{fields,story,StoryTimeline,PublishedFields,WorkCard}`,
`src/components/{search/SearchWorkCard,share/card/model}.ts(x)`, `src/app/w/[recordId]/page.tsx`,
`src/lib/i18n/{glossary,record-fields,messages/*/work}.ts`, `src/lib/ocds/{release,types}.ts`,
`src/lib/offline/speech.ts`, tests beside them, `e2e/other-sources.spec.ts`, docs (DATA, SOURCE, SPEC).

**State:** `pub` rebuilt with the fixes and swapped at 06:58 Dhaka on 11 Dec (copy 05:14 by
`etl/refresh.sh full`; its checks were stopped by me after two of my new checks failed on a rule
that was too wide; the rule fixed, steps 12-90 rebuilt under the refresh lock with `build.sh
--from 12`, then `check/run.sh pub_next` **152 of 152**, `swap.sh`, OCDS export). **The nightly at
07:10 runs the deployed release (no L1, no R1, no fixes): when it swaps (about 08:15) `pub` loses
R1 again** until this branch is deployed. It also leaves L1's `bld.wl` behind; the next run of
this code drops it before its copy (R1's fix), the deployed release's does not.

### Per finding

1. **Duplicates (major) - fixed.** World Bank contracts not in an e-GP work through their notice
   join the one e-GP contract with the same package number, the same signing day and 70-130 taka a
   dollar (answer key: 941 of 947 contracts already in an e-GP work agree); their own-work notice
   joins with them. AIIB contracts of their own: same package, same year, same value band (2 of 2
   agree). ECNEC approvals (and revision groups), ERD aid projects and agency-list projects of
   their own join the one existing project with exactly their title (63 of 63 code-linked
   approvals agree). Joined: 339 WB contracts (+33 notices), 101 AIIB, 106 approvals, 28 list
   rows, 8 aid projects; 631 fewer second works. The finding's examples: WC-1621390 is in
   C-645910's work, WC-1670814/WC-1859029/MC-8a043d86 in their e-GP works, E-6a93f79f… in
   G-f8fe1a0a…, AP-dcb630d9033f in G-5d6ee576…. Checks: both kinds of second work = 0.
   Not caught: a Bank contract signed a day off or with another package number.
2. **Letter text in BPPA notice titles (major) - fixed.** `etl.award_title` / `etl.letter_text`: a
   letter gives its first quoted item as the title, else none; `detail.reference_description` only
   when it is not a letter. BN-1645, BN-2474, BN-2543, BN-2756 carry no letter, email or phone
   (API and page checked by e2e). Check: emails, mobiles, letters in R1 texts = 0.
3. **Individual consultants named in titles (major) - fixed.** `etl.names_person` (title starts
   with an honorific; "contract with/awarded to Mr./Md. …"; an individual's method and an
   honorific with a name). 72 World Bank contracts, 15 notices, 188 BPPA notices have no title
   shown (some had none before). Places named after people in works contracts ("to Mr. Babul
   Saheb bari", "Dr. M. A. Wazed Miah Textile Engineering College") stay. Not caught: a person's
   name with no honorific in an individual's contract. Check: award titles naming a person = 0.
4. **Relief-office staff notices, invented headlines, broken links (major) - fixed.**
   `etl.relief_notice_kept` leaves out 44 more notices (staff matters always; office business
   unless it allocates): 386 relief-office records. Links are `https://<portal>/pages/notices/…`;
   BARD's path-only links are dropped (no link rather than a 404). A planned approval's or order's
   date reads "Approved" / "Ordered" (not "Tender was expected"); its old-plan story says "Only the
   approval or allocation order has been published …" with no council source. I could not open a
   portal link from here (the sites' certificates fail curl's check, and I was not allowed to skip
   it), so that the absolute address opens the notice is not verified.
5. **Dollars and other currencies said "Amount not published" (major) - fixed.**
   `detail.amount_usd` for BPPA reports, AIIB/IsDB notices, World Bank notices and BPPA notices in
   dollars; `amount_foreign` + `amount_currency` for euros, yen and others; page header, money
   group and OCDS show them as printed. A BPPA notice whose amount is only in its letter says
   "Printed only in the award letter (see the source)". BN-2756's story names its winner.
   B-13295 shows "US$ 11,00,000" (e2e). Check: printed amounts not carried = 0.
6. **`pnpm test:int` 121/122 (major) - fixed.** The OCDS count test now counts works with an
   outside-award record, independently of the anchor rule: 122 of 122.
7. **Election filter (minor) - fixed, with a ruling left for the owner.** `etl.election_work`
   (narrow: elections, voting, voters, constituencies, Members of Parliament, misspellings
   included) on ADP, ECNEC, awards, agency lists and **gov_projects** (3 G- projects left out: the
   out-of-country voting system, ICT in the electoral process, the MPs' building/hostel). The
   Parliament Secretariat's purchases and the EC's identity-card project (IDEA) stay. The check now
   covers every R1 kind and gov_projects, plus a plain word list.
8. **Upazilas not used (minor) - partly.** An agency list naming several upazilas is placed in
   each (P4 1,092 new works, was 886). Upazilas in ECNEC/ADP titles: not done (L2's gazetteer).
9. **`work.signed_at` empty, old awards "under way" (minor) - first part fixed.** `work.signed_at`
   is the earliest signing day of a work's outside awards when it has no e-GP contract (11,411
   R1 works). Old awards still count as `under_way` with "completion not published": a design
   question, written in DATA.md.
10. **Copy checks (minor) - fixed.** All 19 copies counted, by high-water mark (rows collected
    after the copy allowed, 10 deletions), the three derived tables without a time column within
    0.5%. ADP records link the 2026-27 allocation book. `imed_project_progress` documented as not
    used yet. AIIB/IsDB notices without a page address: the source has none (19 of 22). Generic
    headlines: not changed (the titles that remain say no more).
11. **Operations (minor) - unchanged by me:** see "State" above. Deploy this branch (after merge)
    with `deploy/deploy.sh` so the nightly keeps L1, R1 and these fixes.

### Tests (11 Dec, on the swapped pub)

- `test_rules.sql`: 16 stage cases and 344 rule cases pass (44 new for these fixes); `pnpm typecheck` clean;
  `eslint --ignore-pattern '.claude/**' .` clean; `pnpm test` 915 of 915; `pnpm test:int` 122 of 122.
- Checks: 152 of 152 (`etl/check/run.sh pub_next`, 1,181 s).
- e2e on 3259 (DESHMAP_ORIGIN unset): other-sources, work-page, api-v1, share-card, search-page,
  offline-read-aloud, data-pages on phone and desktop. First run 97 passed, 4 failed: the R1 test
  used WC-1889718 as "no e-GP record", and it is e-GP contract C-15015 (same package, same day) -
  now an example of the join; my 404 check used `page.goto` (console errors). After the fix
  other-sources: 12 passed, 2 skipped. The dev server Playwright started is stopped.
- Screenshots looked at: `e2e/screenshots/r1-check-bppa-notice-en-desktop.png` (BN-2756: no
  letter, "Printed only in the award letter", the winner in the story),
  `r1-check-relief-notice-bn-phone.png` (DL-4: "Ordered 19 April 2026", link to the portal).

### Left

- Deploy; owner: whether the Election Commission's own procurement counts as election-related,
  and ADB. L2-L4: upazilas in project titles, the generic headlines.

## Fixes after the second independent check of R1 (11 Dec 2026)

Branch `r1-fixes`, one more commit after `a938f31` (not merged to `main`). Paths:
`etl/build/{00_rules,12_sources,32_place_sources,test_rules}.sql`, `etl/check/reconcile.ts`,
`src/components/work/{story.ts,story.test.ts,StoryTimeline.tsx}`,
`src/lib/i18n/messages/{bn,en}/work.ts`, `e2e/other-sources.spec.ts`, docs (DATA §2 and "Other
sources (round 2, R1)", SOURCE "Found by the second independent check of R1").

**State of `pub`:** the 07:10 nightly (deployed release, no R1) swapped `pub` without R1 at about
07:58, as foreseen. This branch's `etl/refresh.sh full` then copied at 08:01 (the `bld.wl` view
was dropped before the copy as the first fix intended) and built; after its step 50 the new
duplicate reading still found 8 World Bank contracts with one same-day, same-title e-GP contract
(their descriptions start with a package number, so the rule must compare the record's cleaned
title). I stopped that run after step 70 (its build only; `pub` was untouched), corrected the rule,
and ran steps 12-90 again with `build.sh --from 12`, then `check/run.sh pub_next`, `swap.sh` and
the OCDS export, all under the refresh lock (script: same order as `refresh.sh`'s later stages).
Results: see "Tests" below. **The 12 Dec 07:10 nightly runs the deployed release again and will
drop R1 again** until this branch is merged and deployed (`deploy/deploy.sh`); it will also leave
`bld.wl` behind, which this branch's code drops before its own copy.

### Per finding

1. **Second copies of e-GP contracts (major) - fixed; the check is no longer self-confirming.**
   - World Bank contracts: same day and 70-130 Tk/US$, and the same package number *or* package
     numbers ending one another ("PIU/GAF-9" / "e-TENDERPIU/GAF-9") *or* alike cleaned titles
     (trigram 0.8); one candidate only. Answer key (contracts already in an e-GP work through their
     notice): 1,545 of 1,548 agree (package alone was 941 of 947). 529 contracts now joined (339).
   - World Bank notices, BPPA reports and BPPA notices of their own, in taka: the one e-GP contract
     of the same value to the taka, within 3 days (a notice: -365/+120 days) with the same package
     or alike words (0.6), or any day with alike titles (0.8). Answer keys: 479/479, 80/80,
     1,521/1,521. Joined: 24 reports, 15 notices (+ their contracts), 1 BPPA notice.
   - A BPPA notice joins a BPPA report of the same office, value to the taka and alike title
     (38/38 on the answer key): 5. **Not done, on purpose:** notice and report with the same
     title, office and winner but no common value (the check's 177): on pairs both matched to
     e-GP that reading is right only 99 times in 110 (one firm wins several lots of one office).
   - Agency-list (8) and aid projects of their own join an ECNEC approval of exactly their title
     (`ecnec_title`). Two list rows of one title are not joined (BMDF's "Water Supply Pipeline" is
     several towns); two ERD projects of one title neither (ERD files a project per funder).
   - The finding's examples: WC-1618526, MC-8a043d86…-1 and C-596316 are one work; C-597976,
     B-11611 and WC-1622302 one work; B-15087 in C-118104's; WN-OP00233672 in C-352707's;
     WC-1583308 in C-786859's.
   - Checks now read the pairs another way (no package number, no "one candidate", any date for
     taka): World Bank contracts of their own with a same-day, alike-title, 70-130 Tk/US$ e-GP
     contract: **26, every one with 2-5 such contracts** (lots; at most 30 allowed and none with a
     single candidate); taka awards with a same-value, alike-title e-GP contract: **0** (5 allowed);
     approvals, aid and list projects titled as a project or an approval: 0.
   - 252 fewer works of their own (18,523).
2. **An official shown as the winner (minor) - fixed.** `etl.firm_name_shown` refuses a
   government post with no firm word ("… ,Superintending Engineer", "Executive Engineer, RHD") and
   a firm's director named with an honorific. 8 winners/suppliers no longer shown (BN-2064,
   BN-4264, BN-1838, BN-2025, BN-1193, B-13746, B-13007, B-13745). OCDS takes the supplier from
   the same field, so it no longer lists them.
3. **Persons in titles and as the buying office (minor) - fixed.** `etl.names_person` also catches
   "Contract between <body> and <person>" (one "and", no "of/for/on" in the last part, not a
   works title), a hired post with "(MOHAMMAD …)" and "Mohammad/Muhammad … " after a code or
   comma (not before road, bari, school …): WC-1553401, WC-1518000, WC-1277565 and 9 more
   ("PMU-S-304: MOHAMMAD …", a letter "Dear …"). Two-bodies titles ("MOU between MOHFW and UNICEF
   for …", "Agreement between LGED and Bangladesh Bank") stay. New `etl.office_name_shown`: a
   BPPA report whose `pe_name` is a person (60) has no office (63 with none printed); B-13883 no
   longer says "Bought by Prof. Dr. …", and OCDS has no buyer for it.
4. **ECNEC cost labelled "Allocation" (minor) - fixed.** The plan step of an approval says
   "Approved cost …" / "অনুমোদিত খরচ …" (`amountKind: 'approved'`, unit test).
5. **Relief tender notices as orders; HTML references (minor) - fixed.** `etl.relief_notice_kept`
   leaves out a relief office's tender, quotation, schedule-sale, contractors' lottery and tender
   evaluation notices (DL-563, 580, 581, 247, 383, 470, 471 and the lotteries 407, 436, 446, 500,
   562, 690, 699: 375 relief-office records). New `etl.html_text` decodes `&#39;`, `&#34;`,
   `&quot;` … in relief, agency-list and ECNEC titles (0 left).
6. **DATA.md vs Election Commission procurement (minor) - fixed by making the rule consistent;
   ruling for the owner.** `etl.election_work` now ignores the Commission's name and reads what
   is bought (elections, voting, voters, ballots, EVMs, MPs, parliamentary constituencies):
   WN-OP00029349 and WN-OP00030810 (the Commission's disaster-recovery and call-centre purchases
   under the IDEA identity project) and B-11231 (a BWDB communication officer, "stakeholder
   constituencies") are back; B-15666 (voter registration system) stays out. DATA.md says so.
   **Owner:** should all of the Commission's procurement go instead (then e-GP's too: 270 records
   name it)?
7. **Money totals inside 2% (minor) - fixed.** Each R1 total is now two checks: shown + left out
   = the copy, to the taka (cent), with the left-out amount and count named; the copy against the
   warehouse within 2%. All four equal to the taka today. DATA.md lists them again.
8. **Old awards "under way" (minor) - measured, not changed; for the owner.** Every feed and the
   place statistics already show all 4,455 R1 works signed before 2018 as "completion not
   published" (`work_place.stage`), exactly as e-GP's 707,422 old contracts; only `work.stage`
   and search's ordering say `under_way`. A stage of its own would be one decision for e-GP and R1
   together. DATA.md "Stage" says so.
9. **"Somewhere in these N places" (minor) - fixed.** An agency list is placed by its upazilas
   only when every name it prints is one upazila; AP-694a28f12652 and AP-28bcd009a494 are now
   placed by their title's district (P5), AP-48ab04066cd9 is P6. Works at P4: 997 (1,092).

### Tests

- `test_rules.sql`: 16 stage cases, 374 rule cases (30 new), all pass (in the build).
- `pnpm typecheck` clean; eslint on the changed files clean; `pnpm test` 915 of 915.
- Checks: `etl/check/run.sh pub_next` **157 of 157** (1,198 s; `--only otherSources` 56 of 56
  beforehand), swap at 09:36 Dhaka, OCDS export 1,252,374 releases (schema sample of 3,503 all
  valid). Build of steps 12-90: 2,120 s.
- `pnpm test:int` 122 of 122 on the swapped `pub`.
- e2e on port 3259 (`DESHMAP_ORIGIN` unset), phone and desktop: other-sources 16 passed, 4
  skipped (desktop-only API tests); work-page, api-v1, share-card, search-page,
  offline-read-aloud, data-pages 89 passed, 15 skipped, 0 failed. First other-sources run: 5
  failures, all of the test, not the site: WC-1885548 (the "no e-GP record" example) is now
  joined to C-14278 by the new rule (replaced by WC-1880828, and WC-1885548 added to the join
  test); a BPPA report's office "Executive Engineer, RHD, Road Division, Naogaon" in BN-4264's
  work matched my too-wide text pattern (now the winner field itself is checked); the Bangla page
  needed `?lang=bn` after an English visit. The dev server Playwright started is stopped; nothing
  listens on 3259.
- Screenshots looked at: `e2e/screenshots/r1-check2-ecnec-bn-phone.png` (plan step "অনুমোদিত
  খরচ ৳ ৬৮০ কোটি"), `r1-world-bank-contract-en-desktop.png` (WC-1880828, "US$ 25,48,503.35",
  WATER BIRDS LIMITED). Not committed.
- The scratch schema `tmp_r1fix` used for the measurements is dropped.

### Run and test

```
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/refresh.sh full                      # or, on a built pub_next: etl/build/build.sh --from 12
node_modules/.bin/tsx etl/check/reconcile.ts --schema pub_next --only otherSources   # 56 checks, ~45 s
pnpm typecheck && pnpm test && pnpm test:int
unset DESHMAP_ORIGIN; E2E_PORT=3259 pnpm exec playwright test e2e/other-sources.spec.ts
```

### Left

- Merge `r1-fixes` and deploy (`deploy/deploy.sh`) before the 12 Dec 07:10 nightly, or R1 goes
  again (and `bld.wl` may block that night's copy).
- Owner: all of the Election Commission's procurement in or out (now: in, unless about
  elections, voting or voters); a stage of its own for contracts signed years ago with nothing
  later published (e-GP and R1 alike); ADB.
- About 170 BPPA notice/report pairs with one office, title and winner but no common value stay
  two works (not provable); 26 World Bank contracts with several same-day lots stay works of
  their own (which lot is not decidable from what is published).
- L2-L4: upazilas in project titles; titles that name a district (WC-1880828 "… of Cox's Bazar
  District") still leave some awards at P6.
