# Review rounds: findings and fixes

## Round 1 (9 Dec 2026)

The round-1 panel (`~/records/deshmap-snapshots/review-r1-verdicts.json`: three lenses, 43
findings, 17 major) reviewed main at `8e2c0aa`. The data fixes of rounds 3-4 were committed
before this round (`7396bfc`). An earlier fix session was stopped part-way; its edits (chip
placement in `src/lib/map/data-layers.ts`, `src/lib/map/server/tiles.ts`, `formatCount`'s short
unit) were kept, then changed (see finding 1). Numbering below follows the order of the JSON
file: 1-16 citizen journey and design, 17-29 security, privacy, performance and operations,
30-43 truth of what is shown.

### Data (etl/build, rebuilt and swapped)

`pub` was rebuilt with `etl/build/build.sh` (1,599 s), checked with `etl/check/run.sh pub_next`
(63/63 after aligning two new checks' readings with the build's) and swapped with `etl/build/swap.sh` at 18:31 Dhaka; `pnpm test:data` 63 passed. On the new `pub`: 72,471 `far_from_estimate` (none on sums across tenders), 2,040 `pin_union_from_text` rows. Three new checks, each 0 after
the fix and failing on the old `pub` (167, 1,447 and 1,470).

| # | Sev | Finding | Outcome |
|---|---|---|---|
| 30 | major | far_from_estimate and "X% more" on contracts of 2+ tenders added up | **Fixed.** `80_indicator.sql`: no `far_from_estimate` when the work's contracts come from two or more tenders (all 176 multi-contract works on 9 Dec). Page and story use `comparableToEstimate` (`src/lib/indicators`, same rule, plus rate/hire/<2%). Check "far_from_estimate on contracts of two or more tenders added up" = 0 (167 before); `story.test.ts` (C-451713 case). Linking itself unchanged: the contracts are real and the place totals count real money. |
| 35 | major | Pins named after the outline's union, not the union their text names | **Fixed.** `30_place.sql` `bld.wl_point_named`: a drawn pin within 2 km of the one union its text names is listed under that union (P1, evidence `pin_union_from_text`), unless it lies in a namesake (union or pourashava). 3,879 record rows. Checks: "pins outside the place they are listed under" allows exactly these; new "pins within 2 km of the union their text names listed under another union" = 0 (1,470 before). T-793614 now under Char Kadira. C-733367 ("jani pur union", two words) is not read by either reading and stays under Khoksa pourashava. |
| 36 | major | District tag read as its Sadar upazila | **Fixed.** `40_work_place.sql`: a Sadar upazila read from text is dropped when the text never says Sadar and the work has a place at P≤4 in another upazila of the district (1,419 work rows). New check = 0 (1,447 before). |

### Truth of what is shown (app)

| # | Sev | Finding | Outcome |
|---|---|---|---|
| 31 | major | Stale plans shown as live "Planned" | **Fixed.** Cards, work page, share card and read-aloud carry `planStale` (`src/lib/data/card.ts`): chip "পরিকল্পনায়, টেন্ডার দেখা যায়নি / Planned, no tender seen" (`stageChipLabel`), story's tender step says no tender was seen in two fiscal years (`story.test.ts`). Place-page stage block still counts them under Planned (no per-place stale count in `pub`; deferred). OCDS `tender.status` unchanged. |
| 32 | major | "The records do not say where" when DeshMap could not read it | **Fixed.** P6 wording everywhere says DeshMap could not tell from the record (work panel, feed section, place precision lines, firm/office counts, /data); en badge "Place not known" (DATA.md §5 changed accordingly). The P6 panel shows the record's own location text (`writtenLocation`, tested): C-705274 shows "Motijheel Thana Dhaka". |
| 33 | major | Country/division "Under way" counted overdue twice; API underWay too | **Fixed.** `getPlaceSummary().nUnderWay` and the feed heading total leave the overdue out (`place_summary.n_under_way` includes them). Int test: summary + overdue = column, feed heading = summary = stage block (BD, DIV-5). |
| 34 | major | Council works: start date labelled "Tender was expected", every finished one "On the planned day" | **Fixed.** `stageDateLabel(…, { council })`: "কাজ শুরুর কথা (ছিল) / Work (was) to start" for `L-` works; no late/early/on-time for a council work's single printed end date (`story.test.ts`). |
| 37 | major | AI validator accepted false stage claims, Bangla-script names, numbers in words | **Fixed.** `validate.ts`: rule `claim` (finished, cancelled, signed/awarded, late, under way, bids, exact site — each allowed only when the sheet supports it; a denial right after is not a claim), Bangla name markers (মেসার্স, ট্রেডার্স, মোহাম্মদ …) need the sheet to carry them, numbers in words checked as digits (not এক/one/নয়). All 12 probes of the review are refused (`validate.test.ts`); the stored texts still pass (`validate.int.test.ts`). |
| 38 | minor | Unit-rate contract compared with package estimate | **Fixed** with 30 (`isRateOrHire` = `etl.is_rate_or_hire`, int test compares them). |
| 39 | minor | Two due dates on one page | **Fixed.** An overdue card's key date is the indicator's due date; the work page's top date and the status step use the later of planned finish and a current status's end, and say the contract's own date when it differs. |
| 40 | minor | API firm `ongoing` counted completion-not-published | **Fixed.** `/api/v1/firms/{id}` counts stages as the firm page (`ongoing`, `overdue`, `completionUnpublished`); int test. |
| 41 | minor | Work-type misclassifications in headlines | **Deferred**: classifier accuracy (83% holdout) is a data-build task; the card now shows the official title under the headline, which makes a wrong type visible. |
| 42 | minor | Election Commission procurement shown | **Not changed: owner decision** (already listed in 10-integration). |
| 43 | minor | P6 Bangla badge differs on the mini-map; citizen pins split precision | Title **fixed** ("স্থান জানা নেই"). Citizen pins reaching cards/tiles: **deferred** (no approved pin exists; known since integration). |

### Citizen journey and design

| # | Sev | Finding | Outcome |
|---|---|---|---|
| 1 | major | Chips on the wrong place / over India; tap chose another place | **Fixed.** No chip ever moves sideways: a district's chip stands exactly on its label point (half a line up or down still put small districts' chips on a neighbour at z6.2, measured), a division's may step 1.6 lines up or down, an upazila's or union's half a line (`dm-chips` / `dm-chips-local`, `chipLayout`). A crowded chip gives way; the towns keep their names. English "9.6k works". New e2e "every number stands on its own place" (grid of probes: the fill under each chip's centre is its own place; phone + desktop, country view and z6.2). Phone country view: 5 of 8 division chips (Dhaka, Mymensingh, Barishal give way to names), each on its own division. Two tries were dropped: a division layer above the names hid capitals' names; exact anchors for divisions left 1 chip. |
| 2 | major | Feed cards indistinguishable | **Fixed.** Card shows the official title (2 lines) under the headline; inside a place's own feed the place line is dropped (badge kept). Card dates use full month names (finding 8). `card-lines.test.ts`. |
| 3 | major | "Back to the map" went to the country | **Fixed.** `BackToMapLink`: the page's own place (place pages), else the map as left in this visit, else the last place; it restores the sheet too. e2e. |
| 4 | major | Back lost the feed position | **Fixed.** Sheet stop and scroll kept per map address (sessionStorage), loaded feed pages kept per list; restored on Back and on "back to the map". e2e (Back and back-to-map: stop full, scroll ≈ before). |
| 5 | major | After near me no work visible | **Improved, not fully.** Near-me card compact (union line, one row of actions, caption), the place summary two quiet lines (stage counts are the section headings right below; kept for screen readers), actions one fixed-height row. First card top at the full stop 483 px with headline, title and value in sight (was ~728) — e2e asserts < 560 px; at half it is still below the fold (830 px, was 1,075): the half stop is 52% of the screen and the map has to stay visible. The near-me card is its own lazy chunk (map route budget). |
| 6 | major | First screen names a button not on screen | **Fixed.** The peek line now points at the round near-me button by its icon and place ("ওপরে ডানের গোল বোতাম চাপুন, বা খুঁজুন" / "Tap the round button at the top right, or search"). Opening the country at half was tried and dropped: the map shrank and capitals' names and chips vanished. e2e (`sheet.spec.ts`: the line is in view, the button is top right). |
| 7 | minor | View Transitions promised but not built | **Docs fixed** (DESIGN.md says what is built). Not built. |
| 8 | minor | Abbreviated Bangla months on cards | **Fixed** (WorkCard, SearchWorkCard). |
| 9 | minor | axe: legend name mismatch, dl structure, links by colour only, region | **Fixed**: legend's name is its visible words + sr-only ranges; `ComparisonBar` and /data dl valid; links in `p`/`dd` underlined; attribution is a `footer`, skip link in a `nav`. Not re-run with axe. |
| 10 | minor | Vocabulary | **Fixed** 1-4 (মানচিত্র, ভাষা ও চেহারা, এখনো, /me empty state; unused `contrib.entry.action` removed). 5 (P2 "এই রাস্তায়" on cards) **deferred**: glossary is fixed in DATA.md §5. |
| 11 | minor | Chips under legend/attribution at upazila zoom | **Deferred**: needs symbol collision with HTML overlays (MapLibre cannot); chips now never sit off their place. |
| 12 | minor | National feed opens with emptiest records; key unreachable | **Deferred: design decision** for the owner (sort order and where the key goes). |
| 13 | minor | Small layout breaks at 360 px | **Fixed** 1 (non-breaking "এ পর্যন্ত"), 2 (one action row: "এলাকার পাতা", follow, share as an icon), 3 (search tabs scroll in one row), 4 (link-styled). 5-6 deferred (desktop brand twice; framed pages' small map not built). |
| 14 | minor | 404 keeps the home title, no search | **Fixed**: own title (also from the work, place, firm and office pages' metadata when the record is missing — the root not-found's alone did not reach the browser's title), noindex, a search box; e2e. |
| 15 | minor | Source id after every field | **Fixed**: the record most of a group's facts come from is named once; only exceptions carry their own (`groupSource`, tested). |
| 16 | minor | Bangla agency names on English pages | **Fixed** for known agencies (`officeNameFor`, either encoding of য়), place parties and office title. |

### Security, privacy, performance, operations

| # | Sev | Finding | Outcome |
|---|---|---|---|
| 17 | major | Offline work page kept the last owner's waiting report after sign-out | **Fixed.** Viewer-specific blocks carry `data-dm-private` (own pending items, /corrections own requests); `public/sw.js` never saves such a page and deletes an older copy (`isPrivatePage`, `sw.test.ts`); sign-out also forgets saved pages (`forgetSavedPages`). Not re-run in a production browser. |
| 18 | major | Backup timer certain to fail | **Fixed.** `install.sh` makes an age key (`backup-key.txt`) and writes `DESHMAP_BACKUP_KEY_FILE`; `deploy.sh` refuses without a readable key (and without `DESHMAP_ORIGIN`, finding 23) before changing anything; `backup.sh` uses `DESHMAP_DATA_DIR`. The live settings file was not touched: run `deploy/install.sh` once before the first deploy, and keep a copy of the key off the server. No OnFailure alert (no alert channel exists). |
| 19 | minor | CLS 0.122 when follow/share load | **Fixed** by the fixed-height single action row. Not re-measured. |
| 20 | minor | Bulk OCDS file only had the general limit | **Fixed.** `ocds-bulk:ip` 5/day for downloads of more than half the file, `ocds-bulk-range:ip` 200/day for smaller ranges. No automated test (it would spend the day's allowance). |
| 21 | minor | NUL in OCDS release id → 500 | **Fixed.** No second decode; only a well-formed record id reaches the database; int test. |
| 22 | minor | zod shipped to /me, /contribute, /admin; CSP eval probe | **Fixed.** Request schemas moved to `src/lib/contrib/bodies.ts`; `rules.ts` has no zod (unit test). Production build, JS gzip without `noModule`: /me 159.6 KB (was 188.7), /contribute 161.4 (190.5), /admin 155.7 (184.8); none of their chunks holds zod's `Function("")` probe any more. |
| 23 | minor | DESHMAP_ORIGIN not set or checked | **Fixed** in `deploy.sh` (refuses) and `install.sh` (says so). The value itself is the owner's to set. |
| 24 | minor | e2e default port = production port | **Fixed.** `playwright.config.ts` refuses port 3220 while `deshmap-web.service` is active. |
| 25 | minor | Failed admin sign-ins logged under attacker-chosen names | **Fixed.** Actor `anonymous`, the typed name in `detail.label`; e2e updated. |
| 26 | minor | Photo GPS kept forever | **Fixed.** Cleared when a set is decided (`moderate`) and hourly for anything not waiting (`forgetDecidedGps`, worker); int test. Existing decided rows in the live `app` are cleared on the worker's first run. |
| 27 | minor | Tiles uncompressed | **Deferred.** Next drops a route's own `content-encoding` and does not compress this type; needs a front proxy (or the CDN) to gzip `application/vnd.mapbox-vector-tile`. |
| 28 | minor | /api/health ignored the database | **Fixed.** `select 1` (2 s), 503 when down; deploy waits for `"db":true`; e2e. |
| 29 | minor | Cookieless POST created identities without bound | **Fixed.** `identity:new:ip` 30/h inside `ensureIdentity` (routes answer 429 via `identityOrRefusal`); identities unseen 30 days that never did anything are pruned hourly (`pruneIdentities`, int test). |

### Tests

| Run | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint` | clean (lint's one warning is in `.claude/worktrees/integration`, not main's code) |
| `pnpm test` | 705 passed (76 files) |
| `pnpm test:int` | 120 passed (22 files; live `pub` after the swap + `deshmap_test`) |
| `etl/check/run.sh pub_next`, `pnpm test:data` | 63 passed, 0 failed |
| e2e, `E2E_PROD=1` (port 3252) | **313 passed, 0 failed**, 51 skipped (8.9 min); JS on `/` 169.5 KB gzip (budget 170) |
| e2e, dev server (port 3250, see below) | **310 passed, 0 failed**, 54 skipped (final run on the committed code) |

**Port note.** A `next dev` started on 3250 at 17:42 by the session stopped at the pause was
still running from this folder (PID 3429286, parent gone). Next refuses a second dev server per
folder, and stopping that process was refused to this session by the permission system, so the
dev e2e ran against it (`E2E_PORT=3250`; it serves this working tree with hot reload, and the
preview key matched). It is still running: stop it (`kill 3429286`) before using 3220. Servers
this session started (`next start` on 3252) are stopped.

Earlier runs in this round, for the record: the first full dev run had 12 failures, all from
changes made while it ran or from expectations this round changed on purpose (the sheet's start,
chip layers, the 404 title); a production run went 1.4 KB over the map budget (fixed by loading
the sheet memory, kept pages and the near-me card lazily); "Back" restoration failed in
production because the router renders the map inside its own `popstate` handler before the
memory heard the event (fixed: the decision waits a task).

### Left for the next round / the owner

- **Owner decisions**: finding 12 (national feed order; where the stage/precision key lives),
  42 (Election Commission procurement), and the settings `DESHMAP_ORIGIN` and the backup key
  (run `deploy/install.sh` once; keep `backup-key.txt` off the server too).
- **Deferred, with reasons above**: 7 (View Transitions not built), 10.5 (P2 badge wording on
  cards), 11 (chips under the legend), 13.5-6, 27 (tile gzip needs a front proxy), 31's place-page
  split of stale plans and OCDS status, 41 (classifier), 43's citizen pins in cards and tiles.
- **Map route budget margin is 0.5 KB** (169.5 of 170): anything new there must load on demand.
- **Not re-measured**: axe (finding 9), CLS (19), the offline sign-out journey in a production
  browser (17, unit-tested), the bulk-file limit (20).
- Phone country view shows 5 of 8 division chips (the others give way to capitals' names): honest,
  but a reviewer may want a different answer (e.g. shorter chips at the country view).
- The live `app.media` rows decided before this round still hold GPS until the worker's
  `contributions` job first runs (it is not installed yet).
