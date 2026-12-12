## Round 2, stage 1 fixes: the second independent check's findings

One commit on `main` after `1ade713` (handoff 30), **not deployed**. Paths: `etl/build/{00_rules,12_sources,30_place,test_rules}.sql`,
`etl/check/reconcile.ts`, `src/lib/loc/{how,how.test}.ts`, i18n `loc` (bn/en), `e2e/{work-page,other-sources}.spec.ts`,
docs (DATA, LOCATE) and this file. The findings are those of the independent check of handoff 30's "After the
independent check" section (6 major, 7 minor).

**State of `pub`:** rebuilt by the normal path (`etl/build/build.sh`, full, places run, 04:28-05:18 Dhaka on 12 Dec,
2,954 s), checked (`etl/check/run.sh pub_next`: **175 passed, 0 failed**, 1,917 s), swapped at 05:50 Dhaka
(`etl/build/swap.sh`; `pub.build_info.rules_md5 = etl.rules_md5()`), and the OCDS bulk file exported again (1,251,524
releases, the schema sample of 3,502 all valid). Two partial builds (`--from 12`, 02:34 and 03:13) were checked in
part and never swapped; a first `BUILD_PLACES=copy` build was stopped. The hourly tender job (deployed code) did nothing at
02:35, 03:35 and 04:35 (a build held the lock) and refused at 05:35 ("tenders build failed; pub is unchanged": my
build had loaded newer rules than `pub`, as designed) - seen in its journal; the fingerprints agree again since the
05:50 swap, so the 06:35 run should go through (not seen: after my session). Its next run takes the missed notices. **The 07:10 nightly runs the deployed release and will undo this** (see "Deploy").

### Per finding

**Major - exact pins 5-30 km from the pourashava their text names: fixed.**
- `30_place.sql`: new `bld.pin_pourashava` - the one or two words before a pourashava word ("Pourashava",
  "Pouroshova", "Paurashava", "Municipality", পৌরসভা) matched with the pourashavas of the pin's district, the
  office's and the upazilas the text names (same name, one letter off for five letters or more, consonant
  skeleton; an exact spelling wins over one a letter off, so "Nabiganj" is not also Habiganj). New flag
  `point_far_from_named_pourashava`: every match has an outline and the pin lies more than about 2 km from all of
  them, from every union the text names (either reading or the loose one), and is not in a union the text names
  ("Paschim Gohira … Union Raozan Pourashava" pinned in Gahira; "Union Lama Pourashava" in Lama union, the town's
  namesake - 17 rows read, kept as pins). P4 at the pourashava. 36 of 330 pourashavas have no outline; a text naming
  one of them is not tested (written in DATA.md).
- Measured (build of 12 Dec): `point_far_from_named_pourashava` **255 pin rows** (64 typed, 191 the warehouse's), P4. Works
  with any pin **30,026 → 29,816**, with a typed pin 2,221 → 2,181, P1 rows 30,259 → 30,049. With the glued words
  and the reading fixes below `point_far_from_named_place` also grew: typed 628 → 634, warehouse 3,482 → 3,533.
- The finding's examples, all P4 at their pourashava: C-363614 (Sakhipur), C-126895 (Chapai Nawabganj), C-672707
  (Singra), C-709339 (Raozan), C-767444 (Narail), C-405098 (Kahaloo), C-738396 (Matiranga), C-657264 (Jhalokathi),
  C-90232 (Bhaluka), C-240068 (Nabiganj), C-603813 (Nangalkot).
- Read by hand: a random 40 of the 268 refusals of the first version (seed `md5(rid||'s2pou')`): each text says
  "under / Union X Pourashava" and the pin lies 2.2-57 km outside it; the 17 whose pin lies in a union the text
  names are now exempt (above). The 2.2-3 km ones (Kushtia, Charfasson, Harinakunda, Chandanaish) may be outline
  age - the same 2 km band as for unions applies.
- New flag text on the work page (`loc.how.typed.why.point_far_from_named_pourashava`, bn/en, unit test).
- New check "pins more than 2 km from the pourashava their text names" (its own reading, first word one letter
  off, the pin's and the office's district, exempting a pin in a union the text names): **137 on the old pub**,
  **1** now (allowed 1: C-364056, "Tetulia Union" pinned in Tentulia, which the build reads and the check does
  not).

**Major - a coordinate refused on one record drawn as exact from its twin record: fixed.**
- `30_place.sql`: after the flags, every pin of a work within about 20 m of a pin another record of the same work
  had refused (union, pourashava or upazila test) gets `point_refused_in_work` with that refusal's place and
  precision. Page sentence: "another record of this work gives the same coordinates, and they lie more than 2 km
  from the place that record names" (bn/en, unit test).
- Glued words are split before any reading (`bld.pin_text`: "MosqueUnion" → "Mosque Union", "UnionDhulashar" →
  "Union Dhulashar", "PourashavaLatitude"), so most of the twins are now refused by their own text.
- All 11 of the finding's works have no pin now: P-155044, P-1951970 (`point_refused_in_work`, Shibganj), P-138633,
  P-138684, P-72238, P-141705, P-1281403, P-534481 (`point_refused_in_work`, Panti), P-138685, P-73424, P-141702.
  Rows: `point_refused_in_work` 11 pin rows (10 the warehouse's, 1 typed).
- New check "works drawn more than 2 km from the place another of their records refused its pin for": **0** (allowed 0).

**Major - the loose check's allowance hid real far pins; it could not see pins with no union: fixed.**
- `bld.pin_union_fuzzy`: "Union X Upazila" is the upazila's name X also when spelled a letter off ("Paikot Union,
  Kahalo Upazila": C-2724972 is drawn again, in Paikar); but "Union: X, Upazila: Y" with an upazila's name Y after
  "Upazila" reads X as the union (C-748805 → P3 Mohanpur union, C-221564 → P3 Gauripur, C-748778 → P3 Godagari);
  "Union: Pourashava" is a label (C-368921 is drawn again, in Dhamrai Paurashava); "Paschin Char Umed Union"
  matches Paschim Char Umed by its core (C-8570 → P3); "Chardukhiya UP" matches Purba and Paschim Char Dukhia by the
  name with "char" but no direction word (C-659453 → P4 Faridganj, two candidates).
- Check: `coalesce(bool_or(u.place_id = p.union_id), false)` (the NULL hid 1,168 pins), glued words split, the
  note lists up to 12 distinct records. Value now **9 pin rows on 5 records** (allowed 9, listed in `L1_LOOSE_ALLOWED`).
- Still drawn: C-748805 keeps a P4 row at Mohanpur *upazila* - the warehouse's own `named_upazila` reading of
  "Mohonpur, Upazila", which DeshMap does not override (left).

**Major - consultants named in World Bank titles and package numbers: fixed.**
- `etl.names_person` also catches "Contract of <Name> for a period of …" / "Agreement with <Name> as …"
  (`etl.person_name_shaped`, or `etl.western_name_shaped` for an individual's method), "<Name> has signed …" /
  "<Name> signed / accepted …" (the "<Name> is recommended" branch widened), "NAT'L:<NAME>-<subject>" with a single
  dash, a description naming the supplier's proprietor "of the one part and Md. <Name>, <village>", and one opening
  "(<Name>) Director, …". `etl.repeats_name` counts a word a letter apart ("EXAMPL" / "EXAMPLE").
- WC-1884431 and WC-1862172: no title (and so none in WN-OP00404938's work or the OCDS file); WC-1228826/27/29/31:
  no package number; B-12460, B-15468: no description. Measured with the source rows of the finding before the
  build (`deshmap_test`), then in the API (see e2e).
- The check "R1 titles naming an individual consultant in the shapes …" reads the new shapes too ("Contract of
  <Name> for a period", "<Name> has signed", "NAT'L:<NAME>-" as package number, "of the one part and Md.", an
  officer by rank as office): **8 on the old pub** (B-11873, B-12460, WC-1228826/27/29/31, WC-1862172,
  WC-1884431), **0** now.

**Major - BPPA reports published twice split or never joined: fixed.**
- `etl.ref_key` (new): BPPA's invitation reference without its date (", dt. …", "Issue date: …", "Dated 08 January
  2023"), a leading "No." / "Contract No.", and leading zeros ("E-06" = "E-6"). `bppa_report_twice` now: no two
  different references (lots carry their own, "…2022-39" / "-40"); a delivery place printed on one copy only is the
  same place; two places with the same reference, signing day and title (0.8) are one report (a copy printing the
  office's district); no package key ("S-1", "NA") → the same reference and package as printed; and one reference,
  the same value to the paisa (a value with paisa) and an alike winner (`etl.firm_match` or trigrams 0.5, for
  "Secruritry"), whatever the packages print.
- One work now: B-9626/B-9630, B-9566/B-9567, B-9741/B-9759, B-9919/B-9955, B-9708/B-9714/B-9715, B-13875/B-13886,
  B-12531/B-12588, B-13795/B-13796, B-9957/B-9976, B-12553/B-12558, B-12554/B-12556, B-9457/B-9464, B-15589/B-15590,
  and by the reference rule B-13285/B-13437, B-9931/B-9953, B-9743/B-9749 (seen in `bld.x_member` of the final build:
  `bppa_report_twice` 87 links, works joined in round 1 121 → 131).
- Lots stay two: B-12260/B-12261 (FSD pills, refs -39/-40). Nine pairs the old build had joined are apart again
  because their references differ: B-12482/B-12483 (-71/-72), B-15256/B-15266 (.148/.149), B-12970/B-12992,
  B-12995/B-13059, B-11461/B-11463, B-11462/B-11464, B-11876/B-11885, B-13784/B-13786 (ICT/NCT), B-11327/B-11329
  ("(Lot-2)" on one), B-11345/B-11346 ("(Lot-1)"), B-11831/B-11833 ("-435" / "-43"). The reference is what tells lots
  apart; I judged these lots or separate contracts, not copies.
- Checks: "BPPA report published twice" (in the R1 one-award check) reads short packages by reference and package as
  printed, a place on one copy only, and one reference with the same value to the paisa; "works holding two BPPA
  reports of one value delivered to different places" now needs both places printed and two references: **0**.

**Minor - shared coordinates and the 2 km band (C-331443/C-331791, C-743269, P-1949828, C-221214, C-392976): not
fixed.** Each needs a rule of its own (a coordinate shared by two records that name a union and "Pourashava"; an
upazila test inside the band); left, with the earlier residues.

**Minor - deploy: not done (outside this step).** See "Deploy".

**Minor - World Bank NS10 three works; contracts 1-2 days from their e-GP contract; out-of-band BPPA ~ World Bank
pairs: not fixed.** Left as the R1 check's note lists them.

**Minor - the Khulna notice joined to the Sirajganj/Natore contract: fixed.** `paisa_egp` matches e-GP's value
rounded or cut to the paisa (the Bank cuts .079 to .07), and two awards of one kind that claim one contract keep it
for the one whose package key is clearly closer (trigrams, 0.2 apart). C-323606's work holds WN-OP00285476 (its own
notice) and not WN-OP00285695 (Khulna, now a work of its own); WN-OP00240869 joins C-429839's work by the cut paisa.
WN-OP00329999 (a whole-taka value, other package) stays apart. The paisa check leaves out an award when the
contract's work already holds one of the same kind and value: **0** (`egp_paisa_winner` 20 links).

**Minor - a proprietor, a director, an officer by rank: fixed.** B-12460, B-15468 descriptions not shown (above);
`etl.office_name_shown` takes a rank and name ("Brig. Gen (Rtd.) Md. …, ndc PEngg.") as no office, or as the post
after it. B-11873 has no office (and no OCDS buyer).

**Minor - year-0024 dates: fixed.** `etl.plausible_date` (none before 1971) on the BPPA reports' signing, NOA,
completion and advertisement dates and the notices' NOA and publication dates. B-13720 and the nine others have no
signing date; the work's stage date comes from what else it has.

**Minor - headlines: partly fixed.** A title opening with "Feasibility Study …" / "Study on …" is consultancy whatever
it builds; a BPPA notice that cancels an award (`etl.cancels_award`: BN-2374, the only one of 2,749) is not a record
(the R1 count check leaves it out too). Not fixed: BN-1281 "Government work" for a purchase, WC-1567659's firm "THE
BRIDGE" hidden (a name with no firm word: the safe side).

**Minor - deploy / B-10043: not done.** B-10043's place stays for L2, as DATA.md says.

### Run, test

```
set -a; . ~/services/deshmap/deshmap.env; set +a
etl/build/build.sh && etl/check/run.sh pub_next && etl/build/swap.sh
node_modules/.bin/tsx scripts/export-ocds.ts
unset DESHMAP_ORIGIN DESHMAP_PREVIEW_KEY; E2E_PORT=3252 pnpm exec playwright test e2e/work-page.spec.ts e2e/other-sources.spec.ts
```
Rule cases (made-up names only) are tried in `deshmap_test` first: load `etl/places/dm_norm.sql`, then
`00_rules.sql` with `PGOPTIONS=-c check_function_bodies=off`, then `test_rules.sql`.

Results: (12 Dec 2026, on the final pub)
- `test_rules.sql` 16 stage + 487 rule cases (25 new) pass, in `deshmap_test` and in the build; work-type fixture
  275/300 (unchanged); `test_locate_fixtures.sh` typed 121/121.
- `pnpm typecheck`, `pnpm lint` clean; `pnpm test` 91 files / 969 tests; `pnpm test:int` 22 files / 123 tests.
- Checks 175 of 175 (above); the loose check's 9 rows read one by one (two site lists, C-122646 and C-173428; three
  pins in the place their text names that the check misreads: C-2699788 "South Durgapur Union" in Dakshin Algi
  Durgapur, C-607748 "Union Neguary" in Nigair, C-661234 "Union Nazipur" in Nazipur Paurashava).
- e2e on 3252 (`DESHMAP_ORIGIN`, `DESHMAP_PREVIEW_KEY` unset), `work-page` + `other-sources`, phone and desktop:
  **49 passed, 9 skipped, 0 failed**, the two new tests included (C-363614 and P-138633 not drawn; the API test of
  this round's names, copies, dates, paisa and BN-2374).
- Phone screenshots (360×740, not committed) looked at: C-363614 en ("Sakhipur Paurashava", "Somewhere in this
  upazila", "they lie more than 2 km outside the pourashava (town) the record names"), P-138633 bn (ধুলাসার, "এই
  ইউনিয়নের কোথাও", no "সঠিক স্থান"), WC-1884431 en ("Government work", no name), B-9626 en (one work with B-9630),
  C-748805 en (P3 Mohanpur union, Godagari).
- Pages and API of WC-1884431, WC-1862172, WN-OP00404938, WC-1228831, B-12460, B-11873 on the dev server: none of
  the finding's names. OCDS file: 0 hits for the consultants' names, the proprietor's and the director's; the officer of
  B-11873 appears 46 times and the proprietor's name 1,006 times only as e-GP's own contact official
  (`contactPoint`) and e-GP contractors of plans and contracts - e-GP's published names, outside these findings
  (owner's ruling in DATA.md).
- My dev server on 3252 is stopped; 3220 / 3221 untouched. The rules I loaded into `deshmap_test` are dropped; the
  seven `etl.loc_*` functions are kept.

### Deviations (docs updated)

- `L1_LOOSE_ALLOWED` is 9 after reading the records (listed in `reconcile.ts`); `L1_POU_ALLOWED` 1
  (C-364056); `L1_TWIN_ALLOWED` 0.
- The pourashava test exempts a pin in a union the text names (17 rows); a pourashava without an outline is not
  tested.
- Nine BPPA pairs the old build joined are apart (different references), listed above.
- Handoff number 31 (the brief gave none; 30 was the previous step's).

### Deploy

**Not deployed (outside this step).** The 07:10 nightly on 12 Dec runs the deployed release `6a336df`, which has
neither this commit nor `1ade713` / `f3c1f9e`: its swap (about 08:15) brings back what all three fixed, until they are
deployed (`deploy/deploy.sh`). The hourly tender job refuses while the rules loaded by a build are newer than `pub`
(as designed); see "State of `pub`".

### Left

- Deploy (above).
- C-748805's P4 row at Mohanpur upazila (the warehouse's own reading); shared-coordinate and band residues (C-331443 /
  C-331791, C-743269, P-1949828, C-221214 / C-221535, C-392976, C-173428); R1 pairs listed in the check's note (NS10,
  WB ~ e-GP 1-2 days apart, out-of-band BPPA ~ World Bank); BN-1281's headline; "THE BRIDGE"; B-10043 (L2).
