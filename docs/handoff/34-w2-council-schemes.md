# 34 — W2: council schemes collector (warehouse), and its fix round

W2 lives in the warehouse, not in this repo: code in `source-utsho/deshloop-data-engine`
(`engine/collect/council_schemes/{frame,parse}.py`, `engine/collect/harvest/council_schemes.py`,
`engine/build/council_schemes.py`), deployed to `~/code/deshbid-engine/engine`. DeshMap does not copy
its tables yet (that is R2). The rules R2 needs are in `docs/DATA.md`, section "Council schemes (W2)".

## Round 1 (PR #50, engine 85bd57d6, 11 Dec 2026)

- Reads `/pages/field-projects` and `/pages/projects` of 5,653 National Portal sites (4,599 unions,
  504 upazilas, 155 pourashavas, 322 upazila PIOs, 73 DRROs). The plan's `/site/view/project` is
  dead (302 to a 404).
- Polite: one request at a time, 2 s apart, 6 s per site, 9,000 a day, 40-minute runs, hourly at :05
  (`DeshLoop-Council-Schemes.timer`); every request is in the ledger before it is sent; robots.txt
  obeyed (250 sites answer 404; 6 Khulna sites serve a comment-only Cloudflare file, no rules).
- Tables: `council_site`, `council_scheme_entry`, `council_scheme_item`, append-only
  `council_scheme_load`; rebuilt by the nightly Engine-Build at 04:00. Raw pages go to
  `~/data/raw/government/national-portal/council-schemes/`.
- Records: `~/records/warehouse-rebuild-w2-council-schemes-20261211/`.

## Fix round after the independent check (PR #51, engine 7ffebbe9, 11 Dec 2026 14:25)

Per finding:

1. **Blocker, privacy: names of private persons in the tables and the raw store. Fixed for the
   tables and all future pages; the 24 pages already in the raw store need the owner's word.**
   - Person markers (whole words পিতা, পিতামৃত, পিং, মাতা, স্বামী, স্ত্রী, জনাব, জনাবা, সভাপতি; ID and
     mobile labels; S/O) now withhold a title (NULL, `screen.title_withheld`), a description (one
     marker is enough; its numbered scheme lines are still read, each marked line dropped), any other
     entry text, and `detail_url` (the CMS writes the title into the address). Place names such as
     মাতাপুর and নাপিতা are not markers.
   - Scheme lines with a marker in any cell, or whose name is a label (the label/value table that
     put a ward-committee chair's name into `ward_text`), are dropped. An entry that is a list of
     persons (নামের তালিকা, উপকারভোগী, ভিজিডি/ভিজিএফ, শ্রমিক তালিকা) keeps no attachment link.
   - `screen()` now removes everything the parser would not keep: unread columns and tables, label
     rows, every element whose text names a person, commented-out cells (the CMS leaves the title
     in an HTML comment), and title slugs in addresses. Only a page it leaves unchanged goes to the
     raw store. The builder never places a raw page the current screen would change.
   - The builder's leak check covers every text column taken from the page, the files and the
     addresses, and looks for markers as well as numbers (the CMS's hex ids are not numbers).
   - On a new parser version the harvester re-screens every kept page once (also
     `python -m collect.harvest.council_schemes --rescreen`). Live: 24 raw pages became redacted,
     4 old redacted copies were redacted again, and 1 orphan and 180 old parse-cache files were
     found. All of them were moved to `~/data/engine/pipeline/council_schemes/quarantine/`. Nothing
     was deleted.
   - Test fixtures that held names were replaced by their screened copies. The private engine
     repo's git history still has the originals.
   - **Measured live (load 2):**
     - leaks 0;
     - the 5 evidence titles are NULL with `title_withheld`, and the bogaup description is NULL;
     - the evidence lines from sadarpurup, udakhaliup and charjabbarup are gone;
     - the uttardaup VGF list's link is gone;
     - a whole-word marker scan over every entry and item text column finds 0 and 0;
     - entries are still 3,669, and items went from 698 to 681.
   - **Open, owner's word needed:**
     - removing the 24 pages from `~/data/raw`. The dry run (`live_run.sh rawplan`) finds 24
       files, 24 catalogue lines and 538,718 bytes. These pages went in after the 07:30 raw backup,
       so no backup holds them yet; the next backup is 12 Dec 07:30;
     - deleting the quarantine folder;
     - whether scheme names like "X's house to Y's road" or "X's house: deep tubewell" (38 such
       titles so far, with no parent's name) may be kept.
2. **Major: all 393 Sylhet sites had no P-codes. Fixed.**
   - The district is now found by its own BBS code, which is unique in the country, and the
     division is the district's parent. The portal prints Sylhet as 70; OCHA's code is 60.
   - Live: 0 Sylhet sites lack a division code. Entries with no division code went from 246 to 8:
     DRRO and standalone pourashava hosts with no codes at all.
3. **Major: wrong union P-codes labelled exact or close. Fixed.**
   - Union sites are never matched to a Paurashava unit, a city ward or a "(part)" unit.
   - Vowels are no longer all dropped. A leading vowel is kept as a class, so Arpara and Raipur
     differ.
   - North/South/East/West and Uttar/Dakshin/Purba/Paschim must agree, even when glued to the
     name ("Faridgonjsouth" matches "Dakshin Faridganj").
   - Bangla titles are matched exactly by the host's name (`host_name`).
   - A code claimed by two different unions goes to neither (`conflict`).
   - Live:
     - exact 2,926, close 1,132, conflict 3, none 538: 88.2% of unions have a code, up from 79%;
     - every wrong match the check named now has none or the right unit (Dakshin Faridganj,
       Dakshin Meher, Dakshin Roysree);
     - the 4 codes still shared each belong to one union listed under two hosts
       (`x.dhaka.gov.bd` and its own district).
4. **Minor: PLAN W2 bullet 2 is mostly not delivered. Recorded, not built.**
   - The PIO/DRRO food-for-work, cash-for-work, TR and 40-day lists sit on menu-reached static and
     file pages, mostly as attachments. Detail pages and attachments are not read either.
   - Recorded in `docs/DATA.md` "Council schemes (W2)" and as a status note under W2 in
     `~/records/deshmap-round2/PLAN.md`, which also corrects the dead address.
5. **Minor gaps. Fixed except the last one.**
   - Orphan pages: a site's pages are now staged and committed only when its read is recorded, and
     the old orphan was quarantined.
   - Leak-check scope: widened as described under finding 1.
   - Beneficiary-list links: dropped.
   - robots claim: corrected in both LOGs.
   - Ledger day: each request now counts on the Dhaka day it is sent.
   - **Not fixed:** the COMMENT on `council_scheme_load` (migration 0016) still describes `leaks`
     as phone/ID numbers only. Fixing it needs a small migration.

Process: fresh clone `~/work/warehouse-rebuild/w2-council-schemes`, branch `w2-fixes`, then:

1. Scratch (55434) on a copy of the live lake: rescreen and load passed, leaks 0.
2. PR #51: CI `engine` passed. Merged as 7ffebbe9.
3. `engine-deploy.sh GO` (it waited for main's CI).
4. Live rescreen and build, then `catalog --live-diff` (0 differences) and `schema_drift` (none).

Tests: `tests/` 5,058 passed, 234 skipped; `collect/tests` 2,894 passed, 15 skipped. The W2 file has 42 test functions (73 cases), 11 of
them new. The timer was stopped from 13:42 to 14:24 so no page was read with the old screen;
the 14:05 run was skipped, and the timer's catch-up run started at 14:24 with the new code.

Records: `~/records/warehouse-rebuild-w2-fixes-20261211/` (LOG, UNDO, `live_run.sh` steps
`rescreen | build | verify | resume | rawplan`).

## What is left

- Owner: the raw-store removal and the quarantine (see 1), and the household-benefit titles.
- First pass: the run is hourly at :05 and the first pass now ends about 1 to 2 hours later than
  the first estimate (around midnight 12/13 Dec). The 13 Dec 04:00 build should then carry it all.
  Check progress with `python -m collect.harvest.council_schemes --status`.
- Upazila codes: 398 sites have none, either because the upazila is newer than the 2020 edition or
  because the portal's upazila code differs from OCHA's. A name fallback within the district would
  recover some of them.
- R2: copy into DeshMap under the rules in `docs/DATA.md` "Council schemes (W2)".
