# 35 — W3: agency notice files and lists (warehouse), and its fix round

W3 lives in the warehouse, not in this repo: code in `source-utsho/deshloop-data-engine`
(`engine/collect/agency_notice_pdfs/{frame,extract,parse}.py`, `engine/collect/harvest/agency_notice_pdfs.py`,
`engine/build/agency_notice_pdfs.py`, `engine/build/bwdb_projects.py`), deployed to
`~/code/deshbid-engine/engine`. DeshMap does not copy its tables yet (that is R2). The rules R2 needs
are in `docs/DATA.md`, section "Agency notice files (W3)".

## Round 1 (PR #53 fetcher, PR #55 parser and tables; engine b89d73ad, 11 Dec 2026)

- Fetches every file the 62 notice boards of `agency_notice` link: 54,332 distinct files, 51,884 on
  one Oracle object store, 2,435 on two dead portal hosts. 2 requests in flight, 1 s between starts,
  30,000 a day, 40-minute runs hourly at :05 (`DeshLoop-Agency-Notice-Files.timer`), robots.txt
  obeyed, a ledger line before every request. Files are kept byte for byte in `~/data/raw`.
- Text layer read with PyMuPDF. About 85% of files are scans; they are listed
  `reading_pass = 'needed'`.
- Tables: `agency_notice_file`, `agency_notice_file_notice`, `agency_notice_work`, append-only
  `agency_notice_file_load`, and `bwdb_project` (BWDB lists typed: district, upazila, constituency,
  two cost figures, months, project id, brief link).
- Records: `~/records/warehouse-rebuild-w3-agency-pdfs-20261211/`.

## Fix round after the independent check (PR #57, 11 Dec 2026)

Per finding:

1. **Blocker, privacy: allottee names with fathers' names in `agency_notice_work`. Fixed.**
   Lottery results and every kind that is not a works notice give no rows. A table whose rows are
   personal names (no work word, two or more name words such as MD., MST., BEGUM, LATE, or the
   father/mother words) makes the file a `person_list` with no rows. The builder refuses a load that
   holds a row of such a kind or a name the screen catches. Names are not loaded into a locked table
   yet (the owner's rule of 11 Dec allows that table; it is follow-up work shared with W2).
2. **Major, wrong e-GP links. Fixed.** An id glued to a letter (OCR's `t351627` for 1351627) is not
   read; the row is `egp_link = 'unclear'`. Every printed id is checked against e-GP's publication
   date (exact from `egp_tender_detail_dated`, else the median date of the 50 nearest ids):
   `confirmed`, `not_in_egp`, `date_mismatch`, `unclear`, `unchecked`. `tender_id` is set only when
   confirmed (or not_in_egp on a text file); `tender_id_printed` keeps the printed number.
3. **Major, parse quality. Improved and measured.** Copy lists, contact lines, bidding instructions,
   EOI prose and eligibility lines are no longer works; a row that ran into the footer is cut there;
   `name_suspect` marks rows cut in the wrong place. A fresh random sample of 30 rows checked against
   the PDFs: 21 right, 3 partly right, 4 wrong and marked, 2 wrong and unmarked (round 1: about 4 of
   30 right). Rows whose description cell wraps above its serial number (LGED Cumilla, Pirojpur ADB)
   are still cut wrongly; they are marked, not repaired (needs position-aware reading).
4. **Major, scope: scans not read, agency lists not complete. Still open.** Recorded as open in
   PLAN W3's status line; see "Open" below.
5. **Minor, BWDB completed list: second figure called expenditure. Fixed.** It is `unlabelled`.
6. **Minor, records. Fixed.** This handoff, the DATA.md section and PLAN W3's status line.
7. **Minor, disk estimate. Corrected.** Files average about 1.05 MB: about 57 GB in the lake plus
   57 GB in `~/data/raw` for the full pass, within the 313 GB free.

**Live (PR #57, engine 2e3d277f, deployed 18:55; load 2 at 18:56, `--accept-shrink` by design):**
6,649 files stored so far (text 355, scanned_ocr 393, scanned 5,347, text_broken 541); 491 work rows
(was 889: the 357 lottery and 180 other-kind rows are gone), 110 marked `name_suspect`; 4 person lists;
0 rows of a lottery or other kind, 0 RAJUK allottee rows; e-GP links confirmed 334, not_in_egp 24,
date_mismatch 3, unclear 5; no row joins tender 106311, 1010259 or 351627. Catalog 0 differences,
schema drift none. `bwdb_project` completed rows say `unlabelled`. A follow-up (PR #58, parser v3.1)
drops 25 rows of an RHD training nominee list (officials' names and posts, not works) that load 2
still held; it reaches the tables with its deploy and the next build.

## Open

- The reading pass of the scanned files (about 44,000-47,000 when the pass ends), by session
  agents, sampled first; the personal-data rule applies (one scan is a teachers' list with mobile
  numbers).
- LGED `ProjectList.aspx` beyond page 1 (needs a paged ASP.NET fetcher) and the ~95 BWDB project
  brief PDFs.
- Names of private persons into a locked table (shared with W2).
- Whether a work name that names a private person's house as a place may be shown (the same open
  question W2 asked the owner).
