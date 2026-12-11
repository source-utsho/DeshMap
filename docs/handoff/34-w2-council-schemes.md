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

## Fix round 2 after the second independent check (PRs #52, #54, #56; 11 Dec 2026, 15:10-16:55)

**Deadline handled: nothing W2 withheld goes offsite at the 12 Dec 07:30 raw backup.**
`raw-backup.timer` (`~/bin/raw_backup_offsite.sh`) copies `~/data/engine` and `~/data/raw` to B2
every night. It only copies (it never deletes), and B2 keeps old versions. Two things were done
before tonight's run:
- **Quarantine moved.** It was in `~/data/engine/pipeline/council_schemes/quarantine` (209 files:
  the 24 original pages, 4 old redacted copies, 1 orphan, 180 parse-cache files). It is now in
  `~/data/withheld/council_schemes/quarantine` (mode 700). No backup job copies that folder.
  - All 209 files were checked by sha256 after the move.
  - The harvester now puts quarantine there itself (`DESHLOOP_WITHHELD`).
- **Offsite hold.** The raw backup script has a new OFFSITE HOLD.
  - Files listed in `~/data/withheld/offsite-hold/raw.exclude` are left out of the copy and out of
    the Friday check.
  - Each line must be an anchored path with no wildcard. A list with any other line makes the
    script refuse that folder and fail.
  - The list now holds **25** raw pages: the 24, plus putimaraup.dinajpur placed at 16:11 (see 1).
  - Checked with the real rclone on the real folder: 436 of the 461 council files are eligible for
    the copy, so all 25 held pages are left out.
  - The installed `~/bin/raw_backup_offsite.sh` is byte-identical to main.
- **What the owner decides:**
  - (a) Remove the 25 pages with `raw_store_remove`. The dry run is
    `~/records/warehouse-rebuild-w2-fixes2-20261211/live_run.sh rawplan`. Removal needs
    `--expect-files 25 --expect-lines 25 --write`, then `load_raw_register --write`. Afterwards,
    empty the hold list.
  - (b) Keep them on the server only. The hold stays as it is.
  - Whether `~/data/withheld` is deleted.
  - Purging after a copy: if a page ever reaches B2 (for example, the hold list is emptied before a
    removal), `rclone delete --b2-hard-delete b2enc:raw-live/raw/<path>` removes the current
    version. Older versions need `rclone cleanup` on that path, or a lifecycle rule in the B2
    console, because the crypt remote hides version names.

Per finding:

1. **Major: quarantine goes offsite.** Fixed as described above.
   - Tests: `tests/test_raw_backup_offsite_hold.py` (7 tests: stub rclone, and the real rclone
     local to local) and a quarantine-location test in the W2 file.
   - Also found and fixed: the live rescreen with parse/3 crashed at 15:46. It hit a quarantine
     file of the same name, because a parse cache is named by the page's sha256 alone. It had
     already moved 4 redacted pages, and state.json still pointed at them.
   - The timer was stopped from 15:47. PR #54 makes quarantine never collide (a `~2` suffix),
     saves state before the later steps, and resumes a cut-off rescreen from `rescreen.jsonl`.
     It is covered by a test.
   - Live: resumed 4, 0 state entries point at missing files.
2. **Major: the owner question on house names was understated.** Restated with measured counts.
   - Both tables now carry `names_house`:
     - `benefit` = a tubewell, latrine or solar panel at a house, or "at the house";
     - `landmark` = "from X's house to Y's road".
   - The words for house (বাড়ী, বাড়ি) are matched as whole words, so place names such as
     নয়াবাড়ী do not count.
   - Each load records the counts in `checks.names_house`. Live loads at 16:11 and 16:5x (11,473
     entries, 1,791 lines; both give the same counts):
     - entries: 393 benefit, 3,580 landmark;
     - lines: 67 benefit, 821 landmark.
   - The first check measured more (1,109 titles), but its pattern also matched -বাড়ী place names.
   - About 13% of sites are read so far, so expect roughly 7 times these counts by the end of the
     first pass.
   - **Owner, two questions:**
     - (a) Landmark names in work names: keep, as the preview already shows from
       `portal_local_work`?
     - (b) Household benefits: show, or withhold?
   - `docs/DATA.md` says R2 must not show `benefit` rows until the owner rules.
3. **Minor: leaks = 0 is true by construction.**
   - `checks.review_possible_names` now uses an independent word set: honorifics, relation words
     (স/ও, জং, মৃত, পুত্র, কন্যা) and list words. It reports counts and the first 25 keys, and it is
     never a refusal.
   - The `leaks()` docstring and the table note now say plainly that leaks uses the screen's own
     markers.
   - Reading those hits found real misses, all now in the screen and covered by tests:
     - an honorific name followed by an allotment (KABIKHA lists printing each project chair);
     - a scheme cell that is a numbered list of people;
     - Bijoy-typed text (a member list read through `collect/bijoy.py`);
     - Bangla স/ও and ডি/ও;
     - "সভা পতি" written with a space (PR #56, parse/4).
   - Every remaining hit on the live load was read: landmarks without a house word (mosque,
     market, "X's land"), a UP chairman, and contractors' names in `progress_text`. `DATA.md`
     tells R2 to show `progress_text` only through `etl.firm_name_shown`.
4. **Minor: 40-day/EGPP and allowance entries kept their links.** Fixed: `_PERSON_LIST` now
   covers ৪০ দিনের, ইজিপিপি/EGPP, কর্মসৃজন, হতদরিদ্র and the whole word ভাতা. Covered by a test.
5. **Minor: leftover scratch copies with names.** Not deleted (owner's list). They are in
   `/tmp/claude-1000/-home-deshloop/cf93928d-e306-45ae-a873-a8031bae2193/scratchpad/`:
   - `probe/s/` (3 of 96 pages);
   - `r2s2/check-W2-council-schemes-collector-1-0/` (`boga.html`, `kazirabad.html`,
     `desc_hits.txt`).

   They are not offsite, and /tmp is cleared on reboot.
6. **Minor: the note on `council_scheme_load`.** Fixed by migration 0017, applied in scratch and
   live. Column comments are still absent, as on other warehouse tables.
7. **Minor: LOCATE expects village names.** `docs/LOCATE.md` and `DATA.md` now say there is no
   village column. Village names sit in the text, and `location_text` is filled only when a table
   has a location column.
8. **Minor: twin hosts, the demo site, the timer comment.**
   - The 4 twin pairs are listed in `DATA.md` with a de-duplication rule for R2.
   - `demo*`/`test*` hosts are no longer in the frame; the frame now has 5,652 sites.
   - The timer unit's comment now describes the immediate run when a stopped timer is started
     again (installed, daemon-reload).

Process: as before (clone → PR → CI `engine` → merge → `engine-deploy.sh GO` → live steps).
- Scratch 55434 rehearsals ran on copies of the live council lake, including one copy of the state
  exactly as the 15:46 crash left it.
- Tests: `tests/` 5,082 passed, 234 skipped. `collect/tests` 2,893 passed; one gate test is flaky
  under `-n 4` and passes alone; it is unrelated.
- Records: `~/records/warehouse-rebuild-w2-fixes2-20261211/` (LOG, UNDO, `scratch_run.sh`,
  `live_run.sh` steps backup-script | timer-unit | migrate | rescreen | build | verify | rawplan,
  `raw_backup_offsite.sh.before`).

Live state at hand-off (11 Dec, 16:55):
- Running engine b89d73ad, which contains PR #56 and parse/4.
- Last load: leaks 0, 11,473 entries, 1,791 lines, review 96 texts (26 outside house texts).
- `catalog --live-diff` shows 0 differences; `schema_drift` shows none.
- Raw store: 461 council pages. The screen changes 25 of them, exactly the 25 in the offsite hold.
- Lake: 528 pages, none changed by the screen.
- The council timer was stopped from 15:47 to 16:55 (the 16:05 run was skipped) and has been
  started again.

What is left:
- Owner: the 25 raw pages (remove, or keep on the server under the hold); `~/data/withheld`; the
  two house-name questions; the scratch leftovers in finding 5.
- Watch the 12 Dec 07:30 raw backup.
  - `~/backups/logs/raw-backup.log` should say "holding back 25 file(s) of /home/deshloop/data/raw".
  - New W2 raw pages are screened before they are placed. If a later screen change dirties another
    placed page, add its path to the hold list the same day.
- The review hits are a list for a person to read. After each pass, read
  `council_scheme_load.checks.review_possible_names.first_keys`.
- Bijoy text is now read for markers only; the tables keep it as printed.
- Merge: the DeshMap branch `w2-council-fixes` (this file, `DATA.md`, `LOCATE.md`).
