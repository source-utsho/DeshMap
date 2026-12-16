# DATA.md history: review rounds 2–8 (9–10 Dec 2026)

Moved out of `docs/DATA.md` on 16 Dec 2026 so that DATA.md holds only the current rules. Each section is the record of what one review round changed and measured. The rules themselves are in DATA.md, the SQL comments and `etl/check/reconcile.ts`.

## Review round 2 (9 Dec 2026, rebuilt and swapped 21:30 Dhaka)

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

## Review round 3 (9 Dec 2026, rebuilt and swapped 23:27 Dhaka)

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

## Review round 4 (10 Dec 2026, rebuilt and swapped 02:56 Dhaka)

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

## Review round 5 (10 Dec 2026, rebuilt and swapped 05:38 Dhaka)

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

## Review round 6 (10 Dec 2026, rebuilt and swapped 08:07 Dhaka)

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

## Review round 7 (10 Dec 2026)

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

## Review round 8 (10 Dec 2026)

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


