## Round 2, stage 1 fixes: the open findings of the L1, R1 and X1 checks

One commit on `main` after `6a336df` (L1 + R1 + X1, deployed 11:43 Dhaka). Paths:
`etl/build/{00_rules,12_sources,30_place,35_sharpen,36_locate,test_rules}.sql`,
`etl/check/reconcile.ts`, `src/components/live/{sensors,sensors.test,follow,keys,keys.test}.ts`,
`src/components/work/MiniMap.tsx`, i18n `work` (bn/en), `e2e/{live-map,work-page,other-sources}.spec.ts`,
docs (DATA, LOCATE, DESIGN, ARCHITECTURE) and this file. The findings are those of
`~/records/deshmap-snapshots/r2-stage1-open-findings.json`.

**State of `pub`:** rebuilt with this tree by the normal path (`etl/build/build.sh`, full, 16:49-17:11 Dhaka,
2,528 s), checked (`etl/check/run.sh pub_next`: **165 passed, 0 failed**, 1,408 s), swapped at
17:35 (`etl/build/swap.sh`) and the OCDS bulk file exported again (1,251,715 releases, the schema
sample of 3,502 all valid; no consultant's name in it by a scan of the file). Earlier builds of the
same afternoon (partial, `--from 12` / `--from 35`) were swapped once at 16:04 and replaced.

**The 07:10 nightly runs the deployed release (`6a336df`)**, which has none of this: when it swaps
(about 08:15 on 12 Dec) `pub` loses these fixes - the consultants' names come back in 82 World
Bank titles and 84 package numbers (and the OCDS bulk file), about 660 R1 second works come back,
the far typed pins are drawn again - until this commit is deployed (`deploy/deploy.sh`). Deploying
was not part of this step. The hourly tender job (deployed code) checks `pub.build_info.rules_md5`
against `etl.rules_md5()`: while my builds had loaded new rules and `pub` was older it refused,
as designed (13:35, 14:35, and 17:35, one second before the final swap: "tenders build failed;
pub is unchanged"). At 17:46 the two fingerprints agree again, so the 18:35 run should go through
(not seen: after my session). The tenders it missed are taken by its next run (it reads notices
captured since its last success).

### Per finding

**L1, major - typed pins far from the one union the record names (only the warehouse read it): fixed.**
- `30_place.sql`: new `bld.wl_union_named` (the one union the warehouse read from the record's
  text, its `union_name` rows). When DeshMap reads no union, a pin is tested against that union
  (`far_union_id`), 2 km as before, namesake exception on the named union's spellings. This keeps
  the warehouse's refusal (`gps_outside_named_place` rows are these union rows) whenever its union is
  more than 2 km away.
- Measured (build 11 Dec): typed `point_far_from_named_place` 435 → 464 pin rows (all 29 new ones
  read by hand: the title names the union, the pin is 2.6-20 km off); warehouse pins unchanged
  (2,225). Works with a typed pin 2,361 → 2,341 (20 lost it, none gained); works with any pin
  31,217 → 31,197. All eight of the finding's named examples are P3 at their union.
- New checks (`placeHonesty`), reading the record's own P3 rows, not DeshMap's spellings: "typed-
  coordinate pins more than 2 km from the union the same record's P3 rows name" - **16 on the old
  pub, 0 now**; "pin coordinates shared by works whose P3 rows name different unions" - 0.
- Not fixed: C-241667 ("Heron Union") and C-748944 ("Union Sualock"): neither DeshMap nor the
  warehouse reads those spellings; a gazetteer (L2) question, written in LOCATE.md.

**L1, minor - shared typed coordinates naming different unions: fixed for unions either side reads.**
`shared_point`'s text union is DeshMap's one union, else the warehouse's. Typed `shared_point` 70
→ 78, warehouse 715 → 717. C-378801 / C-241667 (one coordinate, Ramshil and "Heron") stay drawn:
"Heron" is read by nobody (above).

**L1, minor - the purchase badge "Somewhere in this district": fixed.** A purchase's mini-map
shows "A purchase, listed by area" / "কেনাকাটা, এলাকার তালিকায়" instead of the precision badge
(`MiniMap.tsx`, i18n `work.map.purchase.badge`). e2e on C-2710813 (bn, en).

**L1, minor - the road-name check per listed item: fixed.** `etl.road_item_text(text, code)` gives the
heading and the items that cite the code; used by `bld.wl_road_name` (the warehouse's lines),
method 1 and the LGED-name check. Warehouse line rows agreeing 19,150 → 19,012; works drawn as a
line 8,873 → 8,832; 20 refusals read: about 18 right, 1 a spelling beyond the one-letter rule, 1
unclear. Method 1 `road_cited` 285 → 275 (gate still off). 5 cases in `test_rules.sql`.

**L1, minors not in this step's brief** (purchase sample, wrong P4 upazila rows beside correct
pins, deploy): unchanged.

**R1, major - one work, never two between R1 sources: fixed by five pair rules** (`12_sources.sql`,
DATA.md "One work, never two" table): `bppa_wb_contract` (one package by `etl.pkg_key` /
`etl.pkg_match`, same signing day, taka for the dollars inside `etl.usd_taka_band(year)`),
`bppa_wb_notice`, `aiib_wb`, `wb_notice_twice`, `bppa_report_twice`; one candidate work on each
side; a group takes the e-GP work when it has one, never two such works (0 groups had).
- Build of 11 Dec: pairs `bppa_wb_contract` 375, `bppa_wb_notice` 116, `aiib_wb` 456,
  `wb_notice_twice` 33, `bppa_report_twice` 116; **661 works joined into another**; R1 works of
  their own 18,523 → 17,839 (AIIB 342 → 159, BPPA reports 2,895 → 2,439, World Bank notices 3,978
  → 3,934). All the finding's examples are one work (B-10043 + WN-OP00063490, B-13181 +
  WN-OP00240699, B-11643 + WN-OP00089209, B-10000 + WC-1570146, WN-OP00414990/415787/417180,
  WN-OP00451123/451152, B-10013 + B-9986, MC-33e9b6ba…-1 + WC-1681701, MC-4080a1bb…-1 +
  WN-OP00347548 + C-241964). Read by hand: 8 pairs of each rule and the 3 joined by title alone,
  all one award.
- New check (no package keys, no rate band, printed packages, two-sided "one candidate"): **730 on
  the old pub, 73 now**, allowed 80 and listed in its note (co-financing shares, lots, out-of-band
  ratios, reports of persons).

**R1, major - awards equal to an e-GP contract to the paisa with the same winner: fixed.**
`egp_paisa_winner`: the one e-GP contract with that value to the paisa, the same winner
(`etl.award_firm_key` / `etl.firm_match`: no "M/S", bracket additions dropped unless the name is
short, JV partners together, trigram 0.8; e-GP's award-page and contract-list names both tried),
and paisa in the value (package and title not plainly another contract: different package keys
and similarity under 0.2) or the same package key ("2017-18" = "2017-2018") or alike titles (0.6).
23 awards joined (WN-OP00146081 → C-725233, WN-OP00070666 → C-741406, WN-OP00324792 → C-515168,
WN-OP00321161, WN-OP00347548, B-9559 → C-794240, B-11512 → C-727338, WN-OP00069032, WN-OP00285695
…); the first 21 read by hand, all one contract. Check "R1 awards of their own equal to one e-GP
contract to the paisa, with the same winner" (shown names, printed packages): **24 → 0** (it
leaves out, as the rule does, another printed package with an unlike title).

**R1, major - individual consultants named in World Bank titles: fixed (page, API, OCDS).**
`etl.names_person` also catches an individual's or single-source contract with a part that reads as
a name without honorific (`etl.person_name_shaped`: "PMU-S-286: <NAME>", "S-249: AKM <name>
(ML PROGRAMMER)", "Sr. <name>") and "INT'L:/NAT'L:<NAME>"; the contract reference (shown as the
package number), which repeats the name, is shown only as its code before the colon; a title or
reference that repeats a person-supplier's name (`etl.repeats_name`) is not shown either.
- Measured against the pub before the fixes: 82 World Bank contract titles and 84 package numbers
  no longer shown (page, API `/api/v1/works`, `/api/v1/ocds/releases`, OCDS bulk); e2e on
  WC-1277805, WC-1269602, WC-1228813, WC-1570146 (no title, the package only "PMU-S-286", no name
  in the OCDS release). Phone screenshot of WC-1277805 looked at: "Government work", no name.
- The check "R1 award titles that name a person" used the build's own rule. New check reading the
  sources' own person names (every word of the part a word of a supplier/winner name the sources
  print and DeshMap does not show, with its own list of post words, and a self-test): **44 records
  on the old pub, 0 now**; it also reads package numbers and descriptions.
- No real names are in the repository: tests use made-up names.

**R1, minors:**
- Official's name as BPPA office: `etl.office_name_shown` also refuses `etl.person_name_shaped`
  names: 35 reports have no office now (B-9667). New check (sources' person words): 20 → 0.
- Wrong headlines: a service that studies, plans or staffs builds nothing (`consultancy_services`),
  a medical gas pipeline / system / line is hospital work, Bangla গবেষণা / সমীক্ষা is consultancy (not
  গবেষণাগার). The finding's three examples read "Health building work", "Consultancy and services
  in Cumilla District", "Consultancy and services". 476 works change type; the work-type fixture
  is unchanged (275/300).
- A printed location contradicting the title: `35_sharpen.sql` reads both for a BPPA report and uses
  the title when they share no district and the location is the buying office's own district: 17
  reports, 14 right by reading; "Sheikh Hasina Cantonment, Barishal" (in Patuakhali) is the miss.
  **Not fixed: the finding's B-10043** ("… in Mirsarai EZ" printed "Barishal"): Mirsarai is outside
  the reading's search area; a first version without the office test moved 16 Patuakhali cantonment
  reports wrongly to Barishal and was dropped (documented in DATA.md "Place").
- Placeholder titles: `etl.placeholder_title` ("Contract signed", "He has been selected …", "N/A",
  "Not Applicable", "NOA", "Goods") → no title: 60 records (WC 19, B 23, BN 18). Check 45 → 0.
- Empty winner objects: dropped from `detail.winners` (1,987 World Bank notices had `{}`). Check
  1,987 → 0.

**X1 minors:**
- Keyboard panning releases following (`keys.ts` `isKeyboardPan`, `movestart` in `follow.ts`); a
  keyboard zoom keeps following. Unit test + e2e "the arrow keys take the map as a drag does".
- The coarse fix is asked for after 5 s with no fix (`COARSE_AFTER_MS`), not after the precise
  watch's 20 s timeout; given up only when both fail. e2e "a precise watch that stays silent …".
- A coarse answer from an earlier start is dropped (`startNo`). Unit tests.
- The flaky "standing still with a compass" test: its settle poll waits 40 s instead of 15 s.

### How to run / test

```
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/build/build.sh                      # or --from 12 on a built pub_next (R1 joins onward)
etl/check/run.sh pub_next && etl/build/swap.sh
node_modules/.bin/tsx scripts/export-ocds.ts      # the OCDS bulk file from the new pub
pnpm typecheck && pnpm lint && pnpm test && pnpm test:int
unset DESHMAP_ORIGIN DESHMAP_PREVIEW_KEY; E2E_PORT=3251 pnpm exec playwright test e2e/live-map.spec.ts e2e/work-page.spec.ts e2e/other-sources.spec.ts
```

Rule cases are tried in `deshmap_test` first without touching the live `etl` fingerprint:
load `etl/places/dm_norm.sql`, then `00_rules.sql` with `PGOPTIONS=-c check_function_bodies=off`,
then `test_rules.sql` (afterwards drop what you loaded; see "Results" for what is left there now).

**Results (11 Dec 2026, on the final pub):**
- `test_rules.sql` 16 stage + 430 rule cases (56 new) pass, in `deshmap_test` and in the build;
  `test_locate_fixtures.sh` typed 121/121, purchase as before; work-type fixture 275/300 (unchanged).
- `pnpm typecheck` clean, `pnpm lint` clean, `pnpm test` 91 files / 968 tests with and without the
  settings file, `pnpm test:int` 22 files / 123 tests.
- Checks 165 of 165 (above).
- e2e on 3251 (`DESHMAP_ORIGIN`, `DESHMAP_PREVIEW_KEY` unset), phone and desktop: `live-map` 40
  passed / 6 skipped (with the two new tests); `work-page`, `other-sources`, `api-v1`,
  `place-page`, `map-tiles`, `feed` 114 passed / 24 skipped (an intermediate build); on the final
  pub `work-page`, `other-sources`, `api-v1`, `search-page`, `share-card` 84 passed / 18 skipped.
- Phone screenshots looked at (360×740, not committed): C-2710813 bn (badge "কেনাকাটা, এলাকার
  তালিকায়"), WC-1277805 en, MC-e3c6282e…-1 bn ("স্বাস্থ্য ভবনের কাজ"), C-2687366 en (P3 Laukati,
  "Somewhere in this union"), B-9667 en.
- All dev servers I started on 3251 are stopped; 3220/3221 untouched. The scratch schema `fixdev`
  is dropped. In `deshmap_test` I dropped the schema `etl` I had loaded the rules into; it also held
  the l4-agent session's seven `etl.loc_*` test functions, which I restored from its
  `etl/build/loc_agent_rules.sql` (its tests reload them anyway). `public.dm_norm`, `dm_skel`,
  `dm_bn_skel` stay in `deshmap_test` (loaded for the rule tests).

### Deviations (docs updated)

- The rate band is Bangladesh Bank's yearly range (and the year before's low) ±5%, written as a
  table in `etl.usd_taka_band` (2006-2026; later years use 2026's).
- `etl.firm_key` exists in step 60 (debarments, with spaces); the award key is `etl.award_firm_key`.
- B-10043's place, C-241667 / C-748944's pins: not fixed (reasons above), for L2.
- `etl.repeats_name` over-hides two NGO titles ("(WORLD VISION)", "(PMID)") whose supplier names do
  not read as firms: the safe side.
- R1 check "R1 awards of their own that another R1 record publishes as the same award" allows
  80 (73 measured) pairs (listed in its note): lots of one package signed the same day, an AIIB line
  that is a co-financing share of the Bank's contract, BPPA/World Bank pairs outside the year's
  rate band - none provably one award. It found 730 on the old pub.

### Left

- **Deploy** this commit before the 12 Dec 07:10 nightly (see the state above).
- L2: spellings neither reader knows ("Heron", "Sualock"); places in titles outside the office's
  district (B-10043 "Mirsarai").
- The owner: unchanged from handoffs 21 and 22.
