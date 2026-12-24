# DeshMap architecture

How the code is put together, and the contracts that let several sessions build features at the
same time without editing each other's files. Read with `docs/SPEC.md` (what), `docs/DATA.md`
(the `pub` tables) and `docs/DESIGN.md` (how it looks).

## Module map

| Path | What | Owner |
|---|---|---|
| `src/proxy.ts`, `src/lib/security` | request gate (preview key), CSP nonce, `?lang=` | shell |
| `src/app/layout.tsx` | language, theme, the messages sent to the browser | foundation |
| `src/app/page.tsx`, `src/components/shell/{HomeShell,HomeSheet*,home-context}.tsx`, `src/components/map`, `src/lib/map`, `src/app/api/tiles`, `public/geo`, `scripts/build-nearme.ts` | the map route: map, data layers and tiles, sheet, search pill, near-me, place picker, layers and filters, legend ("The map route" below) | map (3241) |
| `src/app/w/[recordId]`, `src/components/work/*` (not `WorkCard`) | work page | work (3242) |
| `src/app/{place,firm,office}/…`, `src/components/{place,firm,office,charts}`, `src/lib/data/profiles.ts` | place, firm and office pages; the chart system | place/firm/office (3243) |
| `src/app/search`, `src/app/api/search`, `src/components/search`, `src/lib/search` | search: the overlay, `/search`, `/api/search` ("Search" below) | search (3244) |
| `src/app/data` (`content.ts`: every source with its credit), `src/app/robots.ts` | where the information comes from; no open data since card ND1 ("No data giveaway" below) | open data (3245) |
| `src/app/{contribute,me,admin,open-report}`, `src/components/{contrib,admin}` | contributions, sign-in, moderation, open reports (`/admin/corrections` reads the corrections form's requests) | contributions (3246) |
| `src/app/following`, `src/app/api/{follow,push}`, `src/components/{follow,offline}`, `src/lib/{follow,push,offline}`, `public/sw.js`, `worker/index.ts`, `worker/jobs` (job loop, alerts) | follow, alerts, offline, install, read aloud ("Follow, alerts and offline" below) | follow/offline (3247) |
| `src/components/ai`, `src/lib/ai`, `worker/ai`, `scripts/ai-*.ts` | "what this means": fact sheets, prompt, checks, queue, API worker, session export/import (docs/AI.md) | AI text (3248) |
| `etl/build/36_locate.sql`, the location rules in `etl/build/00_rules.sql`, `etl/build/fixtures/{site_phrase,chainage,typed_gps}_*.tsv`, `etl/gz/` (the gazetteer runner: `run.sh`, `export.sh`, `bijoy.py`, `kind_rules.sql` + `test_kind_rules.sql` (NSDI's kinds, K2), `build_feature.sql`, `check.sql`, `swap.sql`), `src/lib/loc` (`how.ts`, `eval.ts` gate scoring, `licence.ts` which coordinates stay out of the open files, `gold.ts` the gold set's classes, split and score), `scripts/loc-*.ts` (`loc-eval.ts`: method 3's back-test and gates, `--gold`; `loc-gold.ts`: the gold set's proposals, rows and walk sheet), `src/components/work/HowWeKnow.tsx` | round 2, the location engine (docs/LOCATE.md): methods 0-2 (L1), the gazetteer `etl/gz` and method 3 (L2), methods 4-6 (L3), agent sessions, method 7 (L4) | L1 (3251), L2 (3252), L3 (3253), L4 (3254) |
| `src/components/live` | round 2, the live map: follow, heading-up, heading cone, boundary notice, "Find it" chip (DESIGN.md "Live map") | live (3255) |
| `src/components/camera`, `src/lib/map/camera-tile.ts`, `src/lib/map/server/camera.ts` (the `cards` layer of `/api/tiles`) | round 2, the camera view: cards by bearing and distance, calibration, shutter (DESIGN.md "Camera view"; "The camera view" below) | camera (3256) |
| `src/components/story`, `src/app/s`, `src/app/@story`, `src/app/api/stories`, the three panes in `src/components/shell/{PaneRail,Panes,panes}.ts(x)` | round 2, the swipe shell (stories ← live map → camera) and stories (DESIGN.md "The three panes", "Stories"; "The three panes and stories" below) | shell/story (3257) |
| `src/components/now`, `src/lib/now` (rules, follow mark, suggestion picks), `src/lib/data/{now,suggest}.ts`, `src/app/api/now` | network step 1: the Feed pane's Now view, Pages to follow and their API; `src/components/page/PageHeader.tsx` and `src/lib/follow/count.ts`: one header and the follower count for work, place, firm and office pages ("Lists and `/api/feed`", "Follow, alerts and offline" below; `docs/specs/network-1-pages-feed/`) | network step 1 |
| `src/lib/switches.ts` | server switches for a step that ships in several cards: `netPagesFeed()`, `netSignup()` ("Server helpers") | foundation |
| `src/lib/auth/{contact,ways,code,join-proof,finish,area,position,facebook,delete,counts}.ts`, `src/lib/auth/send/`, `src/app/api/auth/{ways,code,join,area,position,here,way,account/delete,facebook}`, `src/app/auth/facebook/callback`, `src/components/join`, `src/components/admin/SignupCounts.tsx` | network step 2: sign-up by a code to an email or a mobile number, by Facebook or by a passkey; the area, a member's position, the ways on `/me`, deleting an account, the console's counts ("Sign-up (network step 2)" below; `docs/specs/network-2-sign-up/`) | network step 2 |
| `src/components/contrib/SiteConfirm.tsx`, the "Find it" list, the shutter's capture flow | round 2, capture, "Find it" and the `confirm` contribution (DESIGN.md "Capture and Find it", LOCATE.md method 8) | capture (3258) |
| `etl/export`, `etl/load`, `etl/build/12_sources.sql` (records and links), `etl/build/32_place_sources.sql` (places), the R1 kinds in `src/lib/ids/record.ts`, `src/lib/i18n/glossary.ts` (`RECORD_KINDS`, labels naming the source), `src/lib/i18n/record-fields.ts`, the R1 check step `otherSources` in `etl/check/reconcile.ts` | round 2, more records (track R): R1 = ADP books, ECNEC, World Bank, AIIB/IsDB, BPPA, ERD aid projects, DDM relief, agency lists (docs/DATA.md "Other sources (round 2, R1)"; handoff 22); R2 council schemes and agency works | records (3259; R1 ran on 3252) |
| `src/components/share`, `src/app/api/card` | share button and menu, Open Graph helper, share cards | work (3242) |
| `src/lib/indicators` | indicator thresholds and rules (the one place; tests against `etl.threshold`) | work (3242) |
| `src/app/corrections` | corrections page and its request form (`app.correction_request`); `review.ts` = the moderators' queue and decisions | work (3242) |
| `src/app/about` | about | open data (3245) |
| `src/app/{privacy,terms}` (each with a server-only `content.ts`), `src/components/legal` (`LegalDoc`, `LegalNote`), `src/lib/legal` (`facts.ts`: every cookie and how long things are kept, built from the constants the code uses and guarded by `facts.test.ts`; `text.ts`: the `**bold**` and `[label](/path)` reader) | privacy and terms pages, the line under each send button | legal (card 8a) |
| `src/lib/data` | **the data layer**: every read of `pub` | foundation |
| `src/lib/http`, `src/lib/ids`, `src/lib/identity` | route helpers, ids, device identity | foundation |
| `src/lib/i18n` | languages, glossary, message catalog | foundation (each namespace: its feature) |
| `src/components/ui` | the UI kit (`/styleguide`) | shell |
| `src/components/work/WorkCard.tsx`, `src/components/feed` | work card, feed sections, infinite list | foundation |
| `src/components/shell/PageFrame.tsx` | frame of every page that is not the map | foundation |
| `src/lib/format`, `src/lib/design`, `src/lib/theme` | numbers/dates, colour tokens, theme | shell |
| `db/migrations` | `app` schema, by number range (below) | each feature in its range |
| `etl/` | builds `pub` from the warehouse | data |
| `deploy/backup.sh`, `deploy/restore-drill.sh`, `src/lib/backup`, `src/components/admin/BackupStatus.tsx` | nightly backup of `app` and the photos, its restore drill, the age of the last good one in `/admin` ("Backups and restore") | launch (card 8b) |

A feature changes files it owns. A shared file (`HomeShell`, `globals.css`, the UI kit, the data
layer, the message index) changes only through its owner; ask in your handoff when you need it.

## Request flow

`src/proxy.ts` (gate, CSP, `?lang=`) → `src/app/layout.tsx` (reads language and theme, sends the
`CLIENT_NAMESPACES` messages to `Providers`) → a page (server component) → `src/lib/data` →
Postgres `pub` (read only). Client islands get words from `useI18n()`, data as props, more pages
from `/api/feed`. State-changing requests (features to come) go through `src/lib/http`
(same-origin, rate limit) and `src/lib/identity`. A POST to anything but `/api/` (a server
action runs on any path, "/w/x.html" and "/x.js" too) from another site is answered 403 by the gate
(review rounds 5-6): Next refused to run it but answered a bare 500 and logged a stack trace each
time. A same-site one whose body Next could not decode (`actionPostProblem`,
`src/lib/security/gate.ts`: JSON arguments that are not JSON, a multipart body without its boundary
or cut short, a type no action has) gets 400, one over the 1 MB action limit 413 (round 6): a
script can send the site's own Origin, and Next answered those with 500 and a stack trace too.

A card in a place's own feed names that place in a headline of several places ("গাজীপুরসহ ১২টি
জেলায় …", "… in Gazipur and 11 other districts"; `headlineHere`, `src/lib/data/headline-here.ts`,
applied in `getPlaceFeed` and `getFeedPage`; review round 5): the card leaves its place line out
there, and the built headline named whichever place came first. In a section of a larger place
("এ ছাড়া গাজীপুর জেলার কোথাও" in Kapasia's feed) it names that place (round 6).

A page that calls `notFound()` must not have a `loading.tsx` above it: a streamed response starts
with status 200 and cannot become a 404 (`node_modules/next/dist/docs/…/loading.md`, "Status
codes"). `/w` and `/place` therefore have none; wrap slow parts of a page in `<Suspense>` after the
not-found check instead.

## Data layer (`src/lib/data`)

Server only (`import 'server-only'`), typed results, hand-written parameterised SQL on the shared
`postgres` client, keyset pagination everywhere. Results are plain JSON (bigint ids and `numeric`
amounts as strings, dates `YYYY-MM-DD`, timestamps ISO), so they pass from server to client
components and out of `/api/feed` unchanged. Import from `@/lib/data`.

Isomorphic parts, importable from client code by file: `types.ts`, `filters.ts`, `cursor.ts`,
`sections.ts`, `key-date.ts`, `feed-source.ts`. **In browser code import `filter-params.ts` and
`feed-url.ts` instead of `filters.ts` and `feed-source.ts`:** they hold the same types and writers
without the zod parsers (zod is about 30 KB gzipped, which put the map route over its budget);
`filters.ts` and `feed-source.ts` re-export them, so server code is unchanged (map session, 9 Dec).

### Works (`works.ts`)

| Function | Returns |
|---|---|
| `getPlaceFeed(placeId, { filters?, limit = 5, now? })` | `PlaceFeed \| null`: the place and its sections, each with its first cards, a cursor and (when cheap) a count |
| `getFeedPage(placeId, section, { filters?, cursor?, limit = 20 })` | `Page<WorkCardData> \| null`: the next page of one section |
| `getWork(recordId)` | `WorkFull \| null`: any member record id → the work, its records (every published field), places (P1 point / P2 line as GeoJSON, never a geometry for P3–P6), trail of the best place, indicators with their source record, firm, office, last synced |
| `getWorksByFirm(firmId, { cursor?, limit })`, `getWorksByOffice(officeId, …)` | `Page<WorkCardData>` |
| `workIdOfRecord(recordId)` | the work id (for `app` tables, which store record ids) |

**Feed sections** (`sections.ts`; docs/SPEC.md §2). Default, in order: `tender_open` (closing
soonest first, from today), `under_way`, `overdue`, `planned_this_year` (plan date inside the
current fiscal year, earliest first), `finished_recently` (newest first). With a stage filter: one
section per chosen stage (`planned`, `tender_closed`, `completion_unpublished`, `completed`,
`cancelled` too); with a fiscal-year filter `planned` replaces `planned_this_year`. Then:
`also_parent` (a union's upazila-level P4 works) and `also_district` (the district's P5 works) —
"also somewhere in …", never mixed in as local; and for a district `unplaced` (P6 works its offices
buy, `work.office_district_id`). A division or the country merges its districts (plus the
unplaced, for the country). Sections with no works are left out, except `tender_open`.

Each card in a place's own section shows the place row that put it there (its precision); cards
elsewhere show the work's most precise place. The chip is the feed stage (`work_place.stage`, or
`feedStage()` from the work's columns): `overdue` and `completion_unpublished` replace
`under_way` where true.

**Filters** (`filters.ts`): `?stage=a,b&type=road,…&fy=2026-27|2023-24..2026-27&min=&max=` (taka).
`parseFeedFilters` drops what it cannot read; `feedFiltersToParams` writes them back. Type, year
and value need the work row, so a filtered scan reads at most 600 index rows per request (300 per
district for a division or the country) and returns a short — possibly empty — page with a cursor
to go on; `WorkList` continues by itself up to 4 empty pages, then shows "Show more".

### Places (`places.ts`), firms (`firms.ts`), offices (`offices.ts`), search (`search.ts`)

| Function | Returns |
|---|---|
| `getPlace(id)`, `getPlaceBySlug(slug)`, `resolvePlace(idOrSlug)` | `PlaceDetail` (tier, parent, district, division, population, bbox, centre, status, successor) — request-cached |
| `getPlaceAncestors(id, { includeSelf?, includeNational? })` | top-down trail |
| `getPlaceChildren(id)` | current children with summary numbers, ranked by `rank_in_parent` |
| `getPlaceSummary(id)` | `pub.place_summary` row |
| `getPlaceStats(id, 'year' \| 'type' \| 'stage', { fiscalYear? })` | `pub.place_stat` rolled up |
| `getTopFirms(id, n)`, `getTopOffices(id, n)` | most active in a district / upazila / union (memoised until the next rebuild) |
| `getPlaceOutline(id, 'z6' \| 'z9' \| 'full')` | GeoJSON string or null |
| `getFirm(id)`, `getFirmStats(id)` | firm with its debarment list; by year, offices, districts |
| `getOffice(id)`, `getOfficeStats(id)` | office; by year, firms, districts |
| `search(q, { limit })` | `{ exact, places, works, firms, offices }`: a record id or tender number → `exact`; places by prefix of any spelling (`dm_norm`); works by whole words, firms and offices by words with a prefix last word. The basic search the foundation started with; the product's search is `src/lib/search/server.ts` ("Search" below), and a new caller should use that one |

`memo.ts` keeps slow aggregates in process memory keyed by `pub.build_info.built_at`.

### Place, firm and office page figures (`profiles.ts`, owner place/firm/office)

Imported by file (`@/lib/data/profiles`), not through the index. Everything is memoised until the
next rebuild except `getRankedChildren`.

| Function | Returns |
|---|---|
| `getPlacePrecision(id)` | the place's works by the most exact place each has inside it (P1…P5; the country also P6). Adds up to `place_summary.n_works`; its last row is `n_placed_here_only` |
| `getRankedChildren(id)` | current children with last year's taka, per person, rank among the same tier, open tenders, `n_placed_here_only`, `n_unplaced_office` |
| `getPlaceParties(id, n)` | top firms and offices: district and below via `getTopFirms`/`getTopOffices`; a division adds up its districts' works; the country reads `firm`/`office` totals |
| `getFirmProfile(id)` | a firm's **contracts** (`record.firm_id`) by fiscal year, by their work's feed stage, by district (`work.district_id`), its offices, and the dominant-firm notes on its works. Years add up to `firm.n_contracts` and `firm.total_taka` |
| `getOfficeProfile(id)` | an office's works by fiscal year, feed stage, district; the firms holding most of its contract value (by contract); its dominant-firm notes |
| `getShapes(frameId, { size?, districts? })` | children outlines (or all 64 districts) projected into a box `size` units wide, simplified and snapped to whole units, as relative SVG paths (`ST_AsSVG`); the frame's own outline under them. A district's 64 districts at 480 units: 11 KB of path |

Measured on a cold process (9 Dec 2026): everything above ≤ 0.4 s except `getPlaceParties` for a
big district (3.0 s, Dhaka D-10) or a division (0.6–5.8 s, Dhaka division; it varies with what else
the database is doing) — the pages stream those lists in behind a skeleton. Warm: ≤ 1 ms (memo).
The place×firm / place×office rollup asked of the data session below would make them one index
read.

### Measured (EXPLAIN ANALYZE on the live `pub`, warm, 9 Dec 2026)

`src/lib/data/explain.int.test.ts` captures every query each call sends and explains it (best of
three); it fails above 100 ms. Run it after a schema change.

| Case | Queries | Slowest query, ms | Whole call, ms |
|---|---|---|---|
| feed, busiest district (D-10) | 13 | 0.4 | 2.3 |
| feed, busiest upazila (U-153) | 14 | 0.3 | 1.9 |
| feed, busiest city corporation (Dhaka North) | 14 | 0.4 | 2.0 |
| feed, busiest union | 16 | 0.3 | 2.1 |
| feed, Dhaka division | 9 | 0.3 | 2.0 |
| feed, Bangladesh | 9 | 6.2–7.1 | 7.1 |
| feed page 11 of a district section | 3 | 0.4 | 0.9 |
| filtered page, district, type=road / rare type | 4 | 0.8–1.9 | 2.8–3.7 |
| filtered page, Bangladesh, type=road | 5 | 11.8 | 9.8 |
| work page (most records) | 10 | 0.1 | 1.6 |
| firm works, biggest firm / office works, biggest office | 2 | 0.2 | 0.6 |
| place + ancestors + children + summary | 4 | 0.1 | 0.7 |
| place stats by year / type / stage | 3 | 1.1 | 1.1 |
| top firms + offices, busiest upazila (first call; then memoised) | 2 | 21–31 | — |
| search "kapasia road" / "road" / "rahman enterprise" | 5 | 2.6 / 0.7 / 1.6 | 3.6 / 1.8 / 1.9 |

Cold cache (first read after a rebuild) costs more: a district feed section with a rare filter read
5,000 rows in 0.5 s before the bounded scan was added; with it, 600 rows at most.
Under `next start`, whole pages answer in 20–45 ms (place, work, search) after the first request.

Asked of the data session (not done here, `etl/` is theirs): copy `work_type`, `fiscal_year` and
`value_taka` onto `work_place` (as `stage` and `sort_date` already are), so filtered feeds become
one index scan; a rollup `place_firm` / `place_office` for the top lists of big districts.

### Lists and `/api/feed`

`GET /api/feed?place=<id>&section=<key>[&filters][&cursor][&limit≤50]`, `?firm=<id>`,
`?office=<id>` → `{ items: WorkCardData[], nextCursor }` (`feed-source.ts` builds and parses the
query; `400` problem JSON for a bad query, `404` for an unknown place or section). Rate limited
(`feed:ip`, 200 per 10 min). `Cache-Control: private, max-age=60`. `limit` is at most 20; the
cursor is sealed (`src/lib/data/cursor-seal.ts`: signed with `DESHMAP_SESSION_KEY`, carrying its
depth), and after 10 pages (5 for a scope under `place:BD:`) `nextCursor` is null and `ended` true
(card ND1). A forged or old cursor ends the list too.

**Now (network step 1; each answers 404 while `DESHMAP_NET_PAGES_FEED` is not `on`).**
`src/lib/data/now.ts` carries the rules of `src/lib/now/rules.ts` (pure, tested; the int test checks
the two agree) in one SQL query per page: the scope's works by its feed index (`work_place`,
`work_office`, `work_firm`), a lateral VALUES of the three events, the window, grouped by (day,
kind, office) for folding, after the cursor. Window 30 days (`NOW_DAYS`); older = days 31–180
(`NOW_OLDER_DAYS`); at most 50 items (`NOW_PAGE`), a group never split; a fold above 3
(`FOLD_ABOVE`); thin below 5 (`THIN_BELOW`), with the next wider reach and, when empty, the first
wider reach that has items as `fallback`. Districts and wider are memoised by `memoLive`
(`memo.ts`: the build, the latest `pub.load_log`, re-read once a minute, and the Dhaka day).
Cursors are sealed with the scope `now:<place>:<reach>` (10 pages, the country too).

| Route | Does |
|---|---|
| `GET /api/now?place=&reach=&older=1&cursor=` | a page of a place's Now: `{ items, nextCursor, place, reach, older, thin?, wider?, fallback? }`; `feed:ip`, `private, max-age=60` |
| `GET /api/now?fold=<sealed>` | the works of one fold, at most 50; same limit and cache |
| `POST /api/now/following` `{ items: [{kind, id}], older?, cursor?, fold? }` | Now for what the device follows; same-origin, `now:following:ip` (120 / 600 s), body ≤ 256 KB, `private, no-store`; the list is read, never stored (SPEC §9) |
| `GET /api/now/suggest?place=` | Pages to follow (`src/lib/data/suggest.ts` `suggestFor`, `memo` by place and day): the upazila and its district, six offices, six firms, six works under way, each with its number; `feed:ip`, `private, max-age=300` |

The "You follow" mark is decided on the device (`src/lib/now/follow-mark.ts`); the row shows 6 and
refills a freed slot (`src/lib/now/suggest-pick.ts`). All four are own-pages only (`src/proxy.ts`).

## Search (`src/lib/search`, `/api/search`, `/search`, the overlay)

`search(q, { partial, page, limits })` in `src/lib/search/server.ts` (server only) answers the
overlay while typing (`partial`: the last word is a prefix) and the `/search` page. It returns
`SearchResponse` (`src/lib/search/types.ts`): `exact` (the work a record id or tender number
names), `intent` (a shortcut to a place's feed filtered by type or stage), `places`, `works`
(`WorkCardData`), `worksTotal`, `firms`, `offices`, `suggestions` (places spelled alike, only when
nothing else matched) and `words` (what to mark, `highlight.ts`).

- **Reading a query** (`query.ts`, `normalize.ts`, `intent.ts`, `terms.ts`; pure, unit-tested).
  "T-1048576", "t 1048576", "টেন্ডার নং ১০৪৮৫৭৬" are ids; a tender number of 5+ digits goes straight
  to its work, a shorter one ("2024", a year?) is offered first. Words: up to 6; one Latin letter or
  one Bangla letter is not a word; **Bangla words always match as prefixes** (রাস্তা → রাস্তার,
  রাস্তায়), Latin ones only while being typed. Each word is sent in every Unicode form the index
  may hold it (য় ড় ঢ় as one or two code points; joiners dropped; Bangla and ASCII digits). A word
  or run of up to 3 that is a place's exact spelling (`place_alias`, `dm_norm`) also matches all
  that place's one-word spellings ("comilla" finds "Cumilla" and "কুমিল্লা" in titles); a type
  word (রাস্তা, rasta, road, স্কুল …) also matches the words the data uses for that type and ranks
  works of that type first; tier words (upazila, ইউনিয়ন …) pick among places of one name; stage
  words (tender, টেন্ডার, চলমান) become the shortcut's filter and a ranking boost, not text.
- **Planning a works query** (`tsquery.ts`). GIN skips through a common whole word using a rare one
  ("kapasia & road" ~5 ms) but must collect every word a prefix matches ("kapasia & ro:*" 80 ms).
  So each word is costed from `pg_stats.most_common_elems` of `pub.work.search` (the 1,000 most
  common words and their share of rows, read once per build, `stats.ts`): a dear prefix is given
  to GIN as its common completions (roa → road | roads | …) and checked exactly on each row; a word
  in ≤ 50,000 rows (or words that seldom meet) leads an **index** search (GIN reads at most 10 rows
  per candidate, at most 300 candidates while typing, 1,000 on the page; more = "N+ works"; open
  tenders are then looked up beside it); when every word is common the search **walks** the
  `work_stage` index — open tenders by closing day, then under way, planned … newest first, at most
  2,500 rows per stage — and stops at the first screenful. Order: the named type first, then open
  tenders (closing soonest), under way, planned, closed, completed, cancelled; newest first.
- **Places**: prefix of any spelling (`place_alias_prefix`), exact spellings first, then larger
  tiers, then busier places (`place_summary.n_works`); "also written “Comilla”" only for real
  spellings (not the machine-joined `source = 'joined'` forms). Firms: name starts with the query
  (`firm_name_prefix` on `name_norm`), then every word in the name; offices: every word in name or
  organisation; the busiest first. Nothing at all: trigram suggestions (`place_alias_trgm`).
- **Safety**: every query is parameterised; words reach `to_tsquery` only quoted, with quotes and
  backslashes removed. Search runs on its own small pool (`db.ts`, `DESHMAP_SEARCH_POOL`, default 6)
  with `statement_timeout` 2 s, so a plan gone wrong costs one group, never a stuck shared pool;
  each group fails soft (comes back empty, logged).
- **`GET /api/search?q=&mode=instant|page&page=`** → `SearchResponse`; `400` problem JSON for a bad
  query; rate limited `search:ip` (600 per 10 min: every keystroke is a request, and many phones
  share one address; was 1,800 before card ND1); works at most 5 pages (`MAX_WORK_PAGES`); `Cache-Control: private, max-age=60`; `Server-Timing: search;dur=`.
- **The overlay** (`SearchOverlay`, the slot): full screen on a phone, a 34 rem panel dropping from
  the pill over a dimmed map from 1024 px. Its results panel (`SearchPanel.tsx`, 6.4 KB gzip) is
  loaded when the page is idle, never with the map. WAI-ARIA combobox (the input keeps focus,
  arrows move `aria-activedescendant`, Enter opens the active option, else the work a tender number
  names, else `/search?q=`); Enter and arrows are left to the keyboard while a phonetic keyboard is
  composing (`isComposing`, key 229); Escape, the back arrow and **the phone's back button** close
  it (it pushes one history entry; choosing a result replaces it, so back returns to the map).
  `HomeShell` itself loads `SearchOverlay` client-side once the page has started (`next/dynamic`,
  `ssr: false`; integration, for the map route's budget), so a pill pressed in the first moment
  opens the overlay as soon as its code arrives.
  On the map, a place chosen is handed to `onPlaceSelect` only after that entry has been popped
  (in the `popstate` handler): calling it first let the map's navigation start and the
  `history.back()` cancel it (found and fixed at integration).
  A keystroke asks at once (only input events less than 80 ms apart — a phonetic keyboard
  replacing a word, a paste — wait 30 ms to be merged); answers are cached for
  the visit; the last answer stays on screen while the next loads. Recent searches (queries and
  chosen results, at most 8) live in `localStorage` (`deshmap.search.recent.v1`) only — never sent.
- **`/search?q=`** renders on the server and works without JavaScript: places, a few works, firms,
  offices; `?kind=place|work|firm|office` shows one kind (works paged, `&page=`, 20 a page, at most
  25 pages); a record id or a 5+ digit tender number redirects to the work.

Asked of the data session (`etl/` is theirs; nothing in `pub` was changed for search):
- `work.search` keeps Bangla words as published: two encodings of য় ড় ঢ় (105,270 headlines use
  U+09DF), joiners, and every inflected form (সড়কের, সড়কে …). Search sends each word in both
  encodings and matches Bangla by prefix, but a prefix of a common Bangla word (সড়ক:* — 254,000
  works) cannot be skipped through. Building the column from NFC text without joiners, plus the
  stem of each Bangla word (endings -র -এর -য় -এ -তে -টি -গুলো cut), would make Bangla words whole
  words: faster, and exact.
- Package numbers are single tokens in `work.search` ("gpbridp-2/bog/shib/br-01/23-24"): the whole
  number or its start is found, a part from its middle ("BR-01") is not. A prefix or trigram index
  on `lower(record.package_no)` would allow it.
- The plan relies on `pg_stats` of `work/firm/office.search`; step 90's `analyze` provides them.

Measured (9 Dec 2026, live `pub`, machine load average 40–160 on 16 cores from other sessions):
- the whole server call (`pnpm test:int src/lib/search/search.int.test.ts` prints the table),
  typing 8 queries letter by letter plus 6 page queries, 94 calls: **median 10–12 ms, slowest
  25–38 ms** (it fails above 150 ms; a 2-letter Latin prefix searches places only);
- `/api/search` on `next start` by curl (rate limit, gate and JSON included): 18–40 ms, of which
  the search 13–31 ms (`Server-Timing`);
- in the browser on `next start` (desktop, `e2e/search-overlay.spec.ts` prints it), keystroke to
  results painted: median 84 ms at load average 86 (request 38 ms); 140–227 ms when the load was
  120–160 and the browser itself was starved (request 37–98 ms). Against `next dev` 220–770 ms.
  The phone project's slow-4G throttling adds 150 ms to every request by itself, so the phone
  is not measured against the budget.
- JS on `/`: 156.4 KB gzip (154.8 KB with the stub, +1.6 KB); the results panel is a separate
  7.1 KB chunk fetched when the page is idle. `/search` loads 148.5 KB of JS (no client code of
  its own); its HTML 21.3 KB gzip. HTML of `/` grew by 1 KB (the search words in the messages).

## No data giveaway (card ND1, 24 Dec 2026)

Owner: nobody gets the data from DeshMap in bulk (docs/SPEC.md §12). The public API (`/api/v1`),
`src/lib/ocds`, `scripts/export-ocds.ts` (`pnpm export:ocds`, and its step in `etl/refresh.sh`) and
`/data/download` were removed; `deploy/release.sh` smoke-tests `/` and `/search` instead. The old
bulk file in `$DESHMAP_EXPORT_DIR/public/` is no longer served; it was left on disk for the owner.

- **Own pages only.** `isOwnPagesOnlyPath(path)` (`src/lib/http`): every path under `/api/` but
  `/api/health` and `/api/card/` (a share card is fetched by chat apps, with no page behind them).
  `isOwnPageRequest(request)`: `Sec-Fetch-Site: same-origin`; when a browser sends none, an Origin
  or Referer of the site's own origin (Referrer-Policy `strict-origin-when-cross-origin` keeps the
  origin in it). `src/proxy.ts` answers a GET, HEAD or OPTIONS that fails with 403 problem JSON,
  after the preview gate and the undecodable-path check. The service worker's fetches are the
  page's own (same-origin), so they pass. No CORS headers anywhere. Route handlers can also call
  `requireOwnPage(request)`.
- **Caching.** Every data answer is `Cache-Control: private` (feed, stories, search, findit 60 s,
  near 120 s, tiles 300 s + `stale-while-revalidate` 3,600, outlines 1 h, roads, photos): a
  browser may keep it, no shared cache may. Offline mode is unchanged: the service worker's Cache
  API ignores `Cache-Control`.
- **Caps.** Feed 20 a page, 10 pages deep per place, firm or office (5 for the country); search 5
  pages; Find it 4 places. `WorkList` (`feed.ended`) and search (`search.works.ended`) say so at the end and suggest a smaller place or a filter.
- **Limits** ("Server helpers" below): lowered so a person never meets them and a copier is slowed.
- `src/app/robots.ts`: `Disallow: /api/` (`Allow: /api/card/`); pages stay indexable. Behind the
  preview gate `/robots.txt` answers 404 like everything else.
- Headers can be forged by a script; what an operator can add at the edge is in
  `docs/handoff/64-no-data-giveaway.md`.

## Shared UI

| Component | Kind | Props |
|---|---|---|
| `work/WorkCard` | renders on both sides (no hooks) | `{ work: WorkCardData, lang, headingLevel?: 'h2'\|'h3', now? }`; `workHeadline(work, lang)` |
| `feed/WorkList` | client | `{ source: FeedSource, initial, nextCursor, pageSize?, headingLevel?, auto? }` — infinite scroll (IntersectionObserver, 600 px ahead), "Show more", skeletons, retry |
| `feed/FeedSection` | client | `{ placeId, section: FeedSection, filters?, fiscalYear }` |
| `feed/FeedSections` | client | `{ feed: PlaceFeed }` — the whole feed, with the empty state |
| `feed/FeedSkeleton`, `FeedSectionSkeleton` | either | for Suspense fallbacks |
| `legal/LegalDoc` | server | `{ testId, title, lead, checked, contentsLabel, sections: LegalSection[], slots?, more, moreLabel }` — a long page of rules: h1, lead, "checked on" line, a contents list, sections with anchors; a body block is a paragraph, `{ list }` or `{ slot }` (a server-drawn part such as the cookie list) |
| `legal/LegalNote` | client | `{ className? }` — "By sending, you accept these rules: Terms of use · Privacy" under a photo or report send button (words in `common`) |
| `map/MapAttribution` | shared (no hooks) | `{ lang, t, inset? }` — © OpenStreetMap, Protomaps, "other sources" → `/data#sources`; `inset` sits it lower in a map with no bottom controls (the pin picker). The home map's copy is rendered by `src/app/page.tsx` and handed to `HomeShell` as `attribution` (server HTML, no first-load JS); the pin picker renders it with its own words |
| `shell/PageFrame` | server | `{ stub?, width?: 'page'\|'wide' }` — bar with the way back to the map, the following bell, language link, offline notice; a footer to `/about`, `/data`, `/corrections`, `/privacy`, `/terms` |

The UI kit (`src/components/ui`) and all of the above are on `/styleguide`.

**Charts** (`src/components/charts`, owner place/firm/office; one system, docs/DESIGN.md "Charts").
No charting library: HTML and small SVG on the tokens. Server components unless marked.

| Component | Kind | What |
|---|---|---|
| `ChartSection` | either | a block of figures: hairline above, heading, how it is counted, the figure, its caveats; `id` is the jump-link anchor |
| `YearChart` | client | value / number by fiscal year: columns, the chosen year in the accent, the running year lighter, a readout, a toggle, keys (radiogroup), a table of every number. Build its props on the server with `yearChartProps()` (`year-props.ts`) |
| `RankedBars` | either | ranked rows: name (link), figure, bar on a track, a second line; `numbered`, explicit `rank` for ties |
| `StageBreakdown` | either | a thin bar in the stage colours and one row per stage (icon, name, count, share); `hrefFor` makes rows links |
| `SegmentBar` | either | the thin bar alone |
| `ChoroplethMap` | either | SVG of a `ShapeSet` shaded in up to 5 quantile steps of the accent (`RAMP_SHARES`), none = surface, no figure = hatched, legend as a ramp min → max; shapes link to place pages but stay out of the tab order (the list beside it is the full version) |
| `LocatorMap` | either | the parent's children with this place in the accent: a key map |
| `DistrictMapList` | either | the 64 districts shaded by count + the ranked district list (firm and office pages) |
| `scales.ts` | isomorphic | `yearSeries` (window of 15 fiscal years ending with the current one; earlier, later and unknown years counted apart), `labelTier`, `quantileBreaks`, `classOf`, `classRanges`, `rampShare`, `RAMP_SHARES`, `PRECISION_SHARES`, `barShare` — all tested |

## The map route (`/`)

What is selected and how the map is filtered is the address (`src/lib/map/home-url.ts`):
`/?place=<id>&work=<recordId>&stage=&type=&fy=&min=&max=&metric=works|taka|per_person`. The server
page (`src/app/page.tsx`) renders the sheet for it — the country, a place (`getPlaceFeed`), or a
work's preview (`getWork`) — and hands `HomeShell` a `HomeView` (selection, filters, metric, the
legend, the data version, the selected place's chip). A tap on the map, a place picked, "near me"
and the filter panel are Next navigations in a transition (`router.push` / `replace`); the map
island is never rebuilt by one. The metric alone is changed with `history.replaceState` (no round
trip: the tiles hold every metric's shading).

**The way back (review round 1).** `src/lib/map/map-return.ts` keeps, for this visit only
(sessionStorage), the map address last shown and, per address, the sheet's stop and scroll;
`HomeShell` saves them as the sheet moves and restores them once on arrival by the browser's Back
(a `popstate` the module hears while other pages show) or by "back to the map"
(`src/components/shell/BackToMapLink.tsx` in `PageFrame`: the page's own place via `mapPlaceId`,
else the map as left, else the last place). `src/components/feed/kept-pages.ts` keeps a list's
loaded pages (up to 4 lists, 200 cards) so the scroll position has its cards to land on. Chips:
`dm-chips` (districts, exactly at the label point) and `dm-chips-local` (divisions, upazilas and
smaller: a step up or down, never sideways); a crowded chip gives way (`chipLayout`,
`data-layers.test.ts`, e2e "every number stands on its own place").

**Counting, and why the map agrees with the feed.** `src/lib/map/server/data.ts` reads the
`pub.work_place` rows of a feed stage (joined to their work's type, fiscal year and value) once per
data version into typed arrays, and counts them per place in JavaScript (`src/lib/map/counting.ts`,
unit-tested): a work once in every place it has a row in and once in each ancestor; open tenders
from today, as the feed. SQL over the same scope took 0.2 s per tier warm and seconds cold (30,000
primary-key reads into `pub.work`), too slow for a tile. In memory: the three "now" stages are
56,000 rows (~2 MB, read in ~0.5 s); all eight stages 1.34 M rows (~40 MB), read only when someone
filters by them. The **data version** is a hash of `build_info.built_at`, the oid of
`pub.work_place` (a nightly swap) and its insert/update/delete counters from `pg_stat_user_tables`
(an hourly run), checked at most every 10 s; a new version reloads everything. The page puts the
map's per-stage counts on the feed's section headings (`withMapTotals`) and draws the selected
place's chip from the same numbers, so the two always agree (`map.int.test.ts` checks the counts
against SQL over the feed's scope, for every kind of place and several filters).
**Deviation:** these reads of `pub` live in `src/lib/map/server/` (owned by the map session), not
in `src/lib/data`; they are server-only, parameterised, and read only `place`, `work_place`,
`work`, `build_info` and `pg_stat_user_tables`.

**Place page open tenders** (review round 4): the place page takes its "N tenders open now" and the
stage chart's open-tender bar from `placeNow` (the map's counts, closing today or later), not from
`place_summary.n_tender_open`, which is fixed at build time (`src/lib/data/live-open.ts`). A card's
chip, the work page, the API and the share card turn an open tender whose closing day has passed
into "tender closed" (`tenderStageNow`, glossary) until the hourly refresh catches up.

**Tiles** (`/api/tiles/[layer]/[z]/[x]/[y]`, `src/lib/map/server/tiles.ts`, names in
`src/lib/map/tile-schema.ts`): `places` = layer `places` (outlines of the zoom's tier: `geom_z6` to
zoom 7, `geom_z9` 8–10 and the full outline from 11, simplified to half a pixel; properties id,
tier, name, bbox, ramp step per metric) + layer `labels` (`place.centre`, the chip's words per metric
formatted by `src/lib/format` on the server); `works` = layers `pins` (P1 only) and `roads` (P2
only), from zoom 10, with the anchor record id, feed stage and work type. Query: the filters, `v`
(data version) and, for places, `lang`. Tiles are cut by `ST_AsMVT`, kept in memory (48 MB LRU,
`tile-cache.ts`), sent `private, max-age=300, stale-while-revalidate=3600` (card ND1: never shared),
204 when empty, with `Server-Timing`. `GET /api/tiles/outline/<placeId>` gives the selected place's
outline (GeoJSON, `geom_z9`; `geom_z6` for a division). Rate limit buckets `tiles:ip` (2,400 per
10 min) and `outline:ip` (300). Round 2 adds `cards` (the camera view's JSON tile, zoom 12 only; "The camera
view" below; bucket `cards:ip`, 180), cached in the same LRU under `cards/x/y|version|day`.

**Browser side.** `src/components/map/engine.ts` (the controller; MapLibre chunk) +
`src/lib/map/data-layers.ts` (sources, layers, click and hover, images painted on a canvas through
`setMissingStyleImageResolver`: pins with the work-type glyphs of `glyphs.ts`, the chip background,
the hatch). `EngineOptions` with `dataLayers: false` (and no `dataVersion`) gives a map without
DeshMap's layers: the contribution pin picker uses it (added at integration). The controller gained `setSelectedWork`, `setSelectedChip`, `setDataVersion`, `setHere`
and `PlaceTarget.instant`; `MapFilters` is now the feed's filters plus `metric`
(`src/lib/map/metric.ts`). Components: `MapLegend`, `FilterPanel` (+ `RangeSlider`), `PlacePicker`,
`MapDialog`; sheet parts `HomeSheet.tsx` (server) and `HomeSheetActions.tsx` (client,
through `home-context.tsx`). Round 2 (X1): "near me" is the live map's first fix
(`src/components/live`, "The live map" below); `useNearMe` and `near-me-locate.ts` are gone.

**Basemap** (review round 4): `/basemap/<tileset>/<z>/<x>/<y>.mvt` is a route handler
(`src/app/basemap/[...path]/route.ts`, rules in `src/lib/map/basemap-proxy.ts`) that fetches the tile
from `DESHMAP_TILES_UPSTREAM` (the deshmap-tiles service) and answers with the site's headers:
`private`/`public, max-age=31536000, immutable` (a tileset's name carries its extract date), an ETag
(304), nosniff and, during the preview, x-robots-tag. The rewrite in next.config.ts it replaces
passed tiles through with none of them. Only a tileset name and three numbers reach the tile server.
**Not compressed at the origin** (review round 5, not fixed): tiles leave unpacked, about 35% larger
than the tile server's gzip (four z6 tiles: 249 KB against 185 KB), and `next start` does not
compress `application/x-protobuf`. A route handler cannot pass the gzip on: Next drops its
`content-encoding` (`FORBIDDEN_HEADERS`, `next/dist/server/send-response.js`; the bytes then
arrive as a broken tile). Passing tiles on in the gate (`NextResponse.rewrite` to the tile server)
keeps the gzip, but the gate cannot see the status, so Next's own 500 while the tile server
restarts got the year-long Cache-Control, and Chromium served that cached 500 after the tile
server was back (tried in a browser in review round 5). So compression is the front's job: before
go-live, check on the Cloudflare zone that `application/x-protobuf` responses leave compressed
(not checked: nothing is deployed yet); any other front must be set to compress it.

**Near me** (`src/lib/map/nearme.ts`, `geo-codec.ts`): `scripts/build-nearme.ts` writes
`public/geo/<hash>/districts.json` (64 districts, coarse), `d/<districtId>.json` (its upazilas and
city corporations at `geom_z9`, unions and pourashavas a little coarser) and `places.json` (the
picker's tree), quantised to 1/10,000° and delta-encoded, plus `src/lib/map/geo-files.ts` with the
directory. Re-run it after the places change and commit the result. The browser reads the
districts, then the one district (and any neighbour within 2 km), and finds the upazila and union
by point-in-polygon; the position is never sent. `NearMeLookup.placeShape(districtId, placeId)`
(X1) hands the outline of a place it found, from the file already read, so the live map can measure
how far inside its union the phone is.

**The live map** (round 2, X1; `src/components/live`; docs/DESIGN.md "Live map", its "As built").
`start.ts` is all that loads with the route (the button's states and the "allowed before" flag
`deshmap.live.v1`); `LiveLayer.tsx` loads when the round button is first pressed, or at idle with the
other panels (`preloadParts`), or by itself on a visit that starts following. In it: `follow.ts`
(`LiveFollow`: the frame loop, the Marker with the dot, halo and cone, the camera, the pulses, the
counts read from the tiles), `sensors.ts` (`watchPosition`, the compass, battery saver, page
hidden), `area.ts` (the near-me lookup per fix, one lookup per page), `crossing.ts` (pure: how far
inside a place, the crossing rules, stillness), `geo-math.ts` (pure: easing, the short turn, the
follow camera's centre, pixel sizes, spoken distances), `permissions.ts` (`askCompass`, the flag's
writer), `buzz.ts`, `keys.ts` (pure: whether a camera move is an arrow-key pan, which lets go of
following), `LiveSettings.tsx` (the vibration switch in the layers panel). The shell
(`HomeShell`) owns the button and renders `<LiveLayer>` with a `LiveHandle` ref: `press(how,
compass)` and `release()` (called before any flight the shell makes, so following lets go of the
camera); what the first fix selects, the near-me card's updates and the picker on refusal are done
in `LiveLayer` through the shell's `selectPlace`, `setNearMeFound` and `openPicker`. A press asks
for the iPhone compass through the loaded live module (`liveCode.askCompass()`, synchronous inside
the press); a press before that module has loaded does not ask, the next one does. `selectPlace(choice, { fly: false })` selects a
place without moving the camera. The cards `LiveLayer` puts under the search pill carry
`data-live-card`: `LiveFollow` measures them (with the legend's `data-map-overlay`) to keep the dot
and its cone clear, and `LiveLayer` calls `overlaysMoved()` when one comes or goes. The near-me
card's union carries `sure` (`home-context.tsx`) when the live map took it by its crossing rules
with the accuracy circle inside; `NearMeCard` then says `live.card.in` ("now") instead of
`map.nearMe.union` ("probably"). The live words (`live` namespace) reach the route through
`<ClientMessages namespaces={['live']}>` in `src/app/page.tsx`: HTML, not JavaScript.

**Union numbers on the place tiles** (X1): at the union tier (zoom 10 and up) each place feature
also has `nw` (the works its chip counts) and `nx` (of them, the works with a site still to find:
no pin or road line, `work.best_precision` > 2, and not a purchase, `work.site_kind`), `nw` minus
`Counts.settled` (`src/lib/map/counting.ts`; the stage rows read `best_precision <= 2 or site_kind =
'purchase'` as `settled`). Checked against SQL in `map.int.test.ts`. The live map's notice
and "Find it" chip read them with `querySourceFeatures` on the phone: no request of its own.

**Motion sensors** (X1): the Permissions-Policy in `next.config.ts` allows `accelerometer`,
`gyroscope` and `magnetometer` for the site itself (they were `()`): Chrome gates
`deviceorientationabsolute` and `DeviceOrientationEvent.requestPermission()` behind them, and the
compass of the live map (and the camera view) needs them.

**The camera view** (round 2, X2; docs/DESIGN.md "Camera view", its "As built"). `Panes` loads
`src/components/camera/CameraPane.tsx` the first time the camera pane is shown (`next/dynamic`, its
own chunk with both languages' `camera` words, 9.4 KB gzip, plus the sensors chunk it shares with
the live layer, 4.3 KB) and gives it `active`, `onList`, `onMap`, `version` (the data version),
`openStory` and `onPlace` (`choosePlace` in `Panes`: back to the map, then, once the Back that left
the camera has landed, the shell's `selectPlace` with the sheet at half; `HomeShell` passes
`selectPlace` to `Panes` for it). The pane: the start card (nothing asked for before its button),
`getUserMedia` (rear camera), `LiveSensors` from `src/components/live/sensors.ts` for the position
(compass off there: its heading is the top of the phone), its own orientation listener for the
**back camera's** heading (`cameraHeading`), `AreaFinder` (`live/area.ts`) for the union, and a frame
loop that eases the heading and writes each card's `transform` straight to the DOM. Leaving the pane,
a story over it (`usePathname() !== '/'`: `active` alone stays true under an intercepted `/s/<rid>`)
or hiding the page stops the stream's tracks, the GPS and the compass. Pure rules in `ar-math.ts`
(+ tests): bearing, back-camera heading (`cameraHeading`, `readCompass`), the pane's field of view,
projection, merging a work's copies from several tiles (`mergeWorks`), nearest site or point of a
road, which works and in what order, when to fall back to the list, the cards' layout (the work
faced first; the rest counted when they find no room). Data: **`GET /api/tiles/cards/12/{x}/{y}`**
(`src/lib/map/server/camera.ts`, types and `tileBlock`, the nine tiles around the phone's own, in
`src/lib/map/camera-tile.ts`): the works of the works tiles' query (`workConditions({})`, P1/P2,
`&&` the tile) with `loadCards` for their card fields, `ST_AsGeoJSON` 5 decimals (lines simplified
by 0.00003°), and the tile's union-tier places with `nw`/`nx` from the map's in-memory counts.
JSON, `application/json`; 64 works and 24 KB raw / 2.3 KB gzip for the busiest tile, cut in about
20 ms (warm). Checked against SQL in `camera.int.test.ts`. Not saved by the service worker (offline
the pane says it could not fetch the works).

**The three panes and stories** (round 2, X3; docs/DESIGN.md "The three panes", "Stories", their
"As built"). The rail is `src/components/shell/PaneRail.tsx`, a server component that
`src/app/page.tsx` renders with each pane's address (`paneHref`, `panes.ts`) and hands to
`HomeShell` as `rail`: HTML, no first-load JavaScript. `HomeShell` mounts `Panes` (`next/dynamic`,
`ssr: false`, so its code loads after the page has started) and gives it `view`, `setStop` and a ref
it fills with `openStory`, which the map's `workClick` calls first: on a phone a pin opens its story.
`Panes.tsx` takes the rail's taps (a document click listener on `[data-pane-rail] a[data-pane]`), its
keys, and the sideways swipes that start on the rail, the sheet's handle or an open side pane
(document `pointerdown` in the capture phase, window `pointermove`/`pointerup`); it writes
`?pane=` with `history.pushState`/`replaceState` (Next's router keeps its own state in those entries,
so Back restores without a request) and follows `popstate`. Rules in `panes.ts` (pure, tested): the
pane of an address, the address of a pane, the swipe's axis, where a release settles, the drag offset.
It draws the stories pane (`src/components/story/StoriesPane.tsx`) and the camera pane
(`src/components/camera/CameraPane.tsx`, X2's) on demand, each its own chunk, and brings the `story`
words with it (both languages imported, ~1 KB). With the network step 1 switch on, `page.tsx` passes
`network` through `HomeShell` and `Panes` draws `src/components/now/FeedPane.tsx` in the stories
pane's place (tabs Now and All works = `StoriesPane`), which brings the `now` words itself (not in
`CLIENT_NAMESPACES`). On a full load of `?pane=stories`, `page.tsx` reads the first Now page and
renders `NowFirst` (a server component, links only) as `HomeShell`'s `feedFirst`; it is shown over
`Panes` until `FeedPane` is on screen with the same page (`nowFirst`), then dropped in that commit.
`NowFirst` copies the live markup class for class (client modules cannot be called from it);
`e2e/net1-first.spec.ts` holds the two to the same pixels, so change both together.

A story is a route: **`/s/[recordId]`** (`src/app/s/[recordId]/page.tsx`, a page of its own) and,
for soft navigations, **the intercepting route `src/app/@story/(.)s/[recordId]`** in the root
layout's `story` slot (`src/app/layout.tsx` renders `{story}` after `{children}`), so a story opened
in the app is drawn over the page that stays under it. `@story/default.tsx`, `@story/page.tsx` and
`@story/[...catchAll]/page.tsx` return nothing: without the catch-all a soft navigation from a story
to the work's page kept the story over it (a slot keeps its last page on soft navigation). The
overlay has a `loading.tsx` (its frame at once); the page has none (its 404). Both render
`src/components/story/Story.tsx`, a server component that reads `getWork` and draws the parts with
the work page's own components (`MiniMap`, `StoryTimeline`, `HowWeKnow`, `AiExplanation`,
`PhotoGallery` of approved photos through `listForRecords` with no author), wrapped in
`StoryViewer.tsx` (client: one part at a time, tap zones, swipes, keys, close, the next work).
Rules in `story-nav.ts` and `story-facts.ts` (pure, tested). The list a story was opened from is kept
in sessionStorage (`queue.ts`, `deshmap.story.queue.v1`) for "next work"; a module flag says whether
the story was opened in the app (close = Back) or from a link (close = the map at the work's place).
The stories pane's first view is **`GET /api/stories?place=&filters`** = `getPlaceFeed(place,
{ limit: 8 })` (rate bucket `feed:ip`, `private, max-age=60`); more of a section is `/api/feed`.

After the X3 check (handoff 33, "After the independent check"): a story's taps and swipes are read by **document listeners that stay
for the page's life** (`installFinger` in `StoryViewer.tsx`), not by the stage's own handlers: while a
view transition runs (the story fading in, a work sliding) the story's elements are only pictures and
the finger lands on `<body>` or on what lies under the story; while the next work is fetched its
`loading.tsx` skeleton (`data-story-skeleton`) stands in and no viewer is mounted. A press over the
stage counts in all three cases (its click is eaten, so nothing under the story is clicked);
`::view-transition { pointer-events: none }` and `touch-action: none` on the root during a transition
make it reach the page. React runs a new story's passive effects only after its view transition has
ended, so the viewer's listeners and the page's `inert` are set in the layout phase. A swipe made
before the next work has arrived goes on from that work (`storyGoingTo`, `queue.ts`). A part that
scrolls closes when pulled down at its top and opens the full page when pushed up at its foot, read
from the touch events (`edgeSwipe`, `story-nav.ts`), since the browser has taken the pointer by then.
`src/components/story/place-feed.ts` keeps what the stories pane had (feed, "more" pages, scroll) in
module state for the page's life, so Back from a work's full page brings the list back where it was;
a pin's story walks the same feed (`queueAround`; `subscribeQueue` tells the open story when its list
arrives). The where part never ends empty: `HowWeKnow` takes `fallback` lines (`whereFallback`,
`story-facts.ts`, from `mapCaption`/`unplacedSentence`, now pure in `src/components/work/minimap.ts`).

After the second X3 check (handoff 33, "After the second check"): a push that begins on a view
transition's pictures lands on `<body>` (`touch-action: none` then), where nothing scrolls, so
`installFinger` also listens to `pointermove`: once a finger has gone vertical (`heldAxis`), it sets
the current part's `scrollTop` (`dragScrollTop`, rebased if the next work arrives under the finger),
and on release lets it run on (`releaseVelocity`, `flingStep`, all in `story-nav.ts`, tested; the
fling uses `performance.now()`, not the frame's time, which can be before the lift and once flung a
part back to its top). A movement that scrolled is never a swipe. The where part's fallback starts with
`whereBasis` (`story-facts.ts`): one sentence per way an area was read, from `work_place.evidence`,
words in `story.where.basis.*`. `Panes.tsx` sets `data-keyed` on `<html>` on a key and clears it on a
pointer, and `globals.css` shows the ring of `.dm-pane`/`.dm-rail-tab` only then; back on the map with
the focus lost it goes to the map's tab, or on a wide screen (no rail) to the sheet's heading
(`mapFocus`).

## Slots

Final props, stub bodies. Replace the body in your own file; do not change the props without
saying so in your handoff (other pages already render them).

| Slot | Kind | Props | Owner | Stub does |
|---|---|---|---|---|
| `search/SearchOverlay` | client | `{ open, onClose, initialQuery?, onPlaceSelect?(place: { placeId, slug }) }` | search | **built** ("Search" above). With `onPlaceSelect`, choosing a place calls it (the map can fly there) instead of opening the place page; `HomeShell` does not pass it yet |
| `follow/FollowButton` | client | `{ kind: 'place'\|'work'\|'firm', id, className? }` (id: place id, the work's record id, firm id) | follow | **working**: a toggle (`aria-pressed`), the list on the device |
| `offline/ReadAloud` | client | `{ text, className? }`; `workSpeechText(card, lang, headline)` in `src/lib/offline/speech.ts` | follow/offline | **working**: browser speech, bn-BD voice first; hidden with no voice; on the work page (the work session's own `work/ReadAloud` was dropped at integration: one read-aloud button) |
| `share/ShareButton` | client | `{ kind: 'place'\|'work'\|'firm'\|'office', id, title, className? }` | share | **done**: native share sheet; else (or when it fails) a menu — WhatsApp, Facebook, copy link, the share picture |
| `contrib/ContributeEntry` | server | `{ recordId, className? }` | contributions | **filled**: three links (photos, pin, report) to `/contribute/[recordId]?add=` |
| `contrib/CitizenMedia` | server | `{ workId, className? }` | contributions | **filled**: approved photos (gallery), the approved pin, approved reports; the viewer's own waiting items; nothing when empty |
| `ai/AiExplanation` | server | `{ recordId, className? }` | AI text | working: the machine-written title and three lines for the work's current facts, labelled, with the official title beside it; nothing (and a queue request from the browser) when there is none (docs/AI.md) |
| `work/IndicatorList` | server | `{ indicators: WorkIndicator[], sourceUrls?: Record<recordId, url>, className? }` | work | **done**: fact + numbers (`src/lib/indicators`), rule, disclaimer, source link, "reply or ask for a correction" → `/corrections?record=&indicator=` |

Route stubs: the foundation's stubs (`/w/[recordId]`, `/place/[placeId]`, `/firm/[firmId]`,
`/office/[officeId]`, `/search`, `/following`, `/me`, `/contribute/[recordId]`, `/admin`, `/data`,
`/about`, `/corrections`) have all been replaced by their features; none is left (integration,
9 Dec 2026). `PageFrame stub` still exists for a new route.

## Work page, share cards, corrections (built by the work session)

- **`/w/[recordId]`**: any member id (any spelling) redirects (307) to `/w/<anchor_record_id>`,
  adding `?from=<member>` so the record list marks the one the visitor came by. Rules live in pure,
  tested modules beside the components: `work/story.ts` (the timeline: each step `done`,
  `missing` = not published, `not_yet`, `skipped`; the tender a contract came from is matched by
  tender id, so a cancelled earlier notice is history, not the contract's tender),
  `work/fields.ts` (every published field grouped as who / money / terms / firm / place, read from
  the record that knows it best, procurement methods and funding in plain words),
  `work/minimap.ts` (GeoJSON → SVG path, projection, simplification).
- **Mini-map** (`work/MiniMap.tsx`, data in `work/minimap-data.ts`): an inline SVG drawn on the
  server — no map library on the work page. The frame (a union's or road's upazila, an upazila's
  district, a district's division) with its children as hairlines; P1 = a 28 px HTML pin, P2 = the
  road line, P3-P5 = the place shaded with a dashed outline and labelled at `place.centre`, P6 =
  no map, the office's district named instead. A frame's drawing is memoised until the next
  rebuild (`memo`, keyed by frame and box size). `placeDrawing(placeId, box)` draws a place in its
  parent, for place cards.
- **Open Graph**: `shareMetadata({ kind, id, title, description, path, lang, siteName })`
  (`src/components/share/metadata.ts`) gives title, description, canonical, `og:*` and
  `twitter:*` with the card. The work, place, firm and office pages use it (the firm page keeps
  `og:type` `profile`; wired at integration). Image URLs are relative: production must set
  `DESHMAP_ORIGIN` (the layout's `metadataBase`).
- **`GET /api/card/[kind]/[id]`** (`kind` = work | place | firm | office; `?lang=en`, default
  Bangla): 1200×630 PNG, always the light theme. `card/model.ts` says what a card shows,
  `card/render.ts` draws it with sharp (shapes as SVG, words set by Pango in the site's own fonts,
  shaped by HarfBuzz). sharp's FreeType cannot read WOFF2, so `card/woff2.ts` decodes
  `src/app/fonts/*.woff2` to TrueType once per process into the OS temp dir (`card/fonts.ts`).
  Cached in memory by a hash of the card's content (also the ETag; `If-None-Match` → 304), at most
  two drawn at once; `Cache-Control: private` while the preview key is set, else public, 1 h.
- **`/corrections`**: explains source mistakes vs DeshMap's own, and a form (server action,
  works without JavaScript) that stores into `app.correction_request` (see migrations). A request
  is visible to its device ("sent from this device") and to moderators only. No name, phone or
  e-mail is collected. Moderators read the requests at **`/admin/corrections`** (added at
  integration): `status = 'new'` oldest first (index `correction_request_queue`), each marked
  `accepted` / `rejected` / `done` with an optional note (`review_note`, moderators only) through
  `POST /api/admin/corrections` (`requireAdmin`); `src/app/corrections/review.ts` writes the
  decision and its `app.moderation_log` row (action `correction`, migration 141) in one transaction.
  The sender sees the status on `/corrections`.
- **The letter** (`work/Letter.tsx`, a server component; `work/LetterPanel.tsx`, the client part):
  `work/letter-facts.ts` (server only, so `fields.ts` and the office names stay out of the client
  bundle) turns the page's `WorkFull` into `LetterFacts`: office via `publishedFields` and
  `officeNameFor`, post (`officialDesignation`, never `officialName`), the contract's own tender
  id and that tender's dates (a cancelled earlier notice is not the contract's tender), a package
  number only when it differs from the contract number, the value with its kind. `work/letter.ts`
  (pure, client-safe) composes the text: `composeLetter({ kind, facts, entries, today, origin,
  lang, t })`, `labelled` (a dotted line for a missing value), `wantedItems`, `letterFileName`,
  `dhakaToday`. The panel keeps what is typed in React state only: no form, no request, no
  storage; `useSyncExternalStore` gives the origin and Dhaka's date without a hydration mismatch.
  Copy uses `share/copy.ts` (`copyText`, shared with the share button); print adds
  `html.printing-letter` and a portal copy `[data-letter-print]` that `globals.css` alone shows in
  print; download is a `text/plain;charset=utf-8` Blob, no BOM.
- Measured under `next start` (9 Dec 2026): work pages 25-60 ms warm (first hit after start
  50-290 ms); C-520801's HTML 35.4 KB gzip (the outlines are written as integer relative paths:
  44.7 KB before), 191.7 KB gzip of JS (the place page's order); a card 140-450 ms to draw the
  first time, 11-20 ms from the cache, 19-30 KB PNG. JS on `/`: 155.3 KB gzip (unchanged within
  noise; nothing of this lands on the map route).

## i18n (`src/lib/i18n`)

- One message file per namespace and language: `messages/bn/<ns>.ts` (the source: `as const`,
  plain strings) and `messages/en/<ns>.ts` (`Translation<typeof source>`: every Bangla key, an
  English message may be `{ one, other }` chosen by `n`). Keys are `<ns>.<key>`:
  `t('feed.section.under_way')`, `t('common.count.works', { n })`. A key with placeholders does not
  compile without its values. `messages/index.ts` lists every namespace already: **add words only
  to your own namespace's two files**; nobody edits the index.
- Namespaces and owners: `common` (foundation), `map` (map), `feed` (foundation), `work` (work),
  `place`, `firm`, `office` (place/firm/office), `search` (search), `data` (the sources page), `contrib`,
  `admin` (contributions), `follow`, `offline` (follow/offline), `share` (share), `ai` (AI text),
  `about` (about/corrections).
- The letter's words live in `work` (`work.letter.*`). `work` is not a client namespace: `Letter.tsx`
  hands its `I18nProvider` only the `letter.*` and `money.*` keys, so the rest of `work` stays in
  the server HTML.
- `camera` (X2) likewise: `CameraPane.tsx` imports both languages' files into its own chunk and wraps
  itself in an `I18nProvider` with them (the X3 placeholder's `story.camera.coming.*` words are gone).
- `story` (X3) is not in `CLIENT_NAMESPACES` and not in the map route's HTML: `Panes.tsx` imports
  both languages' files into its own on-demand chunk; the story routes send it with
  `<ClientMessages namespaces={['story']}>`; the rail's words are rendered on the server.
- Round 2 adds four namespaces, created empty but for a `title` key in stage 0 (10 Dec 2026) so the
  index never needs editing: `live` (live map, 3255), `camera` (camera view, 3256), `story` (shell
  and stories, 3257), `loc` (location engine: "how we know where", method and basis words, the
  confirm question's words shared with capture; L1-L4, 3251-3254). None is in `CLIENT_NAMESPACES`
  yet: the map route's server page wraps its client parts in `<ClientMessages namespaces={['live']}>`
  (or the owner adds `live` to `CLIENT_NAMESPACES` after measuring it against the 170 KB budget, and
  says so). Camera and stories load on demand and bring their words with them. **X1 chose
  `ClientMessages`** (`src/app/page.tsx`): the live words ride in the map route’s HTML (0.7 KB
  gzip in Bangla, the words alone), not in its JavaScript, whose budget is spent to the byte.
- **X4 added a fifth round-2 namespace, `capture`** (the capture flow and the Find it list; capture,
  3258), and so edited `messages/index.ts` and `messages/types.ts` once. The home route sends it with
  `live` (`<ClientMessages namespaces={['live', 'capture']}>`: 1.7 KB gzip in Bangla, in the HTML, for
  the Find it dialog). The "Is this the site?" words are in `contrib` (`confirm.*`), the work page's in
  `loc` (`how.confirmed`, `how.review`, `how.hidden`, `ask.link`, `basis.confirmedBy`).
- Server: `const { lang, t } = await getT()` (`@/lib/i18n/server`). Client: `useI18n()`
  (`@/components/providers/I18nProvider`). Fixed language (worker, offline page):
  `t(lang, key)` from `@/lib/i18n/messages`.
- **The catalog is never bundled.** The browser gets only the request's language and only
  `CLIENT_NAMESPACES` (`common, map, feed, search, follow, share, offline`; `follow` is the
  largest, 1.7 KB gzip in Bangla, because /following and the alerts card are drawn in the browser;
  all seven 3.7 KB), as props from the root
  layout. A client component that needs another namespace is
  wrapped in `<ClientMessages namespaces={['contrib']}>` by its server page. A key whose namespace
  was not sent renders as the key and logs a console error (the e2e tests fail on it).
- `@/lib/i18n` (light, anywhere): languages, the **glossary** (stages incl. `completion_unpublished`,
  precision badges, work types, indicators, place tiers, value and record kinds, language names,
  stage date labels, `uiWord()` for the few words of components that render on both sides) and
  `placeName(place, lang, 'plain' | 'of' | 'in')` — "কাপাসিয়া উপজেলার", "ঢাকা বিভাগে".
- Long prose (the open-data guide, about, privacy, terms) goes in a server-only content module of
  its route, not in a namespace. The legal pages' titles are `about.privacy.title` and
  `about.terms.title`; the footer and send-button words are `common.nav.privacy`, `common.nav.terms`
  and `common.legal.beforeSend` (in `common` because the contribute and capture clients get it).

## Server helpers

- `src/lib/http`: `json(data, { status, cache })` (default `no-store`), `problem(status, type,
  title, detail)` and `badRequest` / `forbidden` / `notFound` / `tooManyRequests(retryAfter)`
  (RFC 9457), `isSameOrigin(request)` / `requireSameOrigin(request)` for every non-GET request
  (Origin against `DESHMAP_ORIGIN`, else the forwarded host; `Sec-Fetch-Site` when Origin is
  missing; neither → refused), `isOwnPagesOnlyPath(path)` / `isOwnPageRequest(request)` /
  `requireOwnPage(request)` for reads that answer the site's own pages only (card ND1, "No data
  giveaway"), `clientIp(headers)` (`CF-Connecting-IP`, `X-Real-IP`, first
  `X-Forwarded-For`; the app listens on 127.0.0.1 behind the tunnel, so these are the proxy's),
  `ipKey(ip)` (IPv6 by /64), `readJson(request, zodSchema, maxBytes = 16 KB)`.
- `src/lib/switches.ts` (`server-only`): switches read per request, so turning one on is a settings
  change and a restart, not a build. `netPagesFeed()` is on only for `DESHMAP_NET_PAGES_FEED=on`
  exactly (in `deshmap.env`); it is read by `src/app/page.tsx`, the work, place (`PlaceHeader`),
  firm and office pages and the `/api/now*` routes. Off is the site as before network step 1.
  `netSignup()` is on only for `DESHMAP_NET_SIGNUP=on` exactly; screens ask `signupLive()`
  (`src/lib/auth/send`), which also needs one way set up ("Sign-up (network step 2)" below).
- `src/lib/http/rate-limit.ts`: `rateLimit({ bucket, key, limit, windowSec }, db?)` → `{ allowed,
  remaining, resetAt, retryAfterSec }`, fixed windows in `app.rate_limit`, keys stored as keyed
  hashes; `pruneRateLimits()` for the worker. Name new buckets `<feature>:<what>`. Buckets in use:
  - card ND1 (24 Dec 2026) lowered the data buckets to a few times what one person uses, so a
    copier is slowed and a visitor never sees a 429; many phones share one address (carrier NAT),
    so they are not lower still:
  - `feed:ip` (200 / 600 s, was 600: `/api/feed`, `/api/stories`, `/api/now`, `/api/now/suggest`; a scroll
    asks a page every few seconds)
  - `tiles:ip` (2,400 / 600 s, was 6,000: `/api/tiles/*`; a map move asks 10–30 tiles)
  - `outline:ip` (300 / 600 s: `/api/tiles/outline/*`), `cards:ip` (180 / 600 s: the camera view's tiles)
  - `card:ip` (60 / 600 s, counted only when a card has to be drawn)
  - `corrections:ip` (10 / 3600 s), `corrections:identity` (20 / 86400 s)
  - `search:ip` (600 / 600 s, was 1,800: a keystroke is a request)
  - `near:ip` (180 / 600 s, was 600: `/api/near`), `roads:ip` (180 / 600 s, was 300: `/api/roads`;
    nine tiles a photo, so 20 photos in 10 minutes)
  - contributions, all in `src/lib/contrib/limits.ts`: `contrib:ip` 30/h, `contrib:identity` 12/h,
    `contrib:identity:day` 40/day, `media:upload:ip` 60/h, `media:upload:identity` 30/h, `media:ip`
    1,200/10 min (reading photos), `auth:ip` 40/10 min, `admin:signin:ip` 8/15 min, `admin:ip`
    600/10 min
  - follow and push: `follow:ip` (300 / 600 s), `follow:updates:ip` (120 / 600 s), `now:following:ip`
    (120 / 600 s, network step 1), `push:ip` (30 / h),
    `push:test:ip` (20 / h), `push:test:identity` (5 / h)
  - `ai:ip` (120 / 600 s, the AI-text request of a work page view)
  - `identity:new:ip` (30 / h: new device identities, inside `ensureIdentity`; route handlers use
    `identityOrRefusal()` to answer 429)
  - sign-up (network step 2), in `src/lib/contrib/limits.ts` but the last: `code:ip` 10/h (asking
    for a code), `code:check:ip` 30/10 min (checking one, and `POST /api/auth/way/add`), `code:mark`
    3/15 min and `code:mark:day` 8/day (codes to one address, key = its mark, in `requestCode`),
    `facebook:state` 1/day (key = the state: one return per Facebook sign-in), `pos:acct` 90/h (key
    = the account id, never a coordinate) and `pos:ip` 600/h (`/api/auth/position`, `/api/auth/here`;
    loose because of carrier NAT), `way:acct` 20/h (adding and removing ways, one bucket for both);
    the join, area, delete and Facebook addresses use `auth:ip`
  - `code:not_known` (a count, never a limit: sign-up sends whose outcome was not known, by way and
    sender, one window per Dhaka day; `notKnownToday()` in `src/lib/auth/code.ts`, card C15)
- `src/lib/ids`: `parseNumericId` (firm/office/work ids as strings), `parsePlaceRef` (id vs slug),
  `isPlaceId`, `slugify`, `workPath` / `placePath` / `firmPath` / `officePath`.
  `src/lib/ids/record.ts`: `parseRecordId` (every source's prefix and key shape: T/C/P numeric, L 12
  hex, G UUID, the R1 kinds; forgives case, spaces, Bangla digits), `formatRecordId`, `isRecordId`.
  Apart since the stage 1 integration so that the map route's first load, which needs only the
  paths and place ids, does not carry the table of seventeen sources (about 480 bytes gzip).
- `src/lib/identity`: anonymous device identity — `currentIdentity()` (read-only, server
  components), `ensureIdentity()` (route handlers and server actions only: creates the
  `app.identity` row on first use and sets the cookie `dm_id` = `<22-char id>.<HMAC-SHA256>` with
  `DESHMAP_SESSION_KEY`, httpOnly, SameSite=Lax, Secure on https, 400 days). Call it after the
  same-origin check and the IP rate limit. A blocked identity (`blocked_at`) is returned as such;
  refuse the action. `token.ts` (`sign`, `verifySigned`, purpose-bound) is for the auth session's
  own tokens too.

## Contributions, accounts and moderation (as built)

docs/SPEC.md §8. Code: `src/lib/auth` (passkeys, sessions, the console's key), `src/lib/contrib`
(rules, photos, the store), routes under `src/app/{contribute,me,admin}` and
`src/app/api/{auth,contrib,admin,media}`, components in `src/components/{contrib,admin}`, words in
the `contrib` and `admin` namespaces.

**Who someone is.** The device identity (`dm_id`, foundation) is the author of everything sent,
signed in or not. An account (`app.account`: display name + passkeys; no password; with the
sign-up switch on also email addresses, mobile numbers and a Facebook identity, kept only as marks
and locked values, "Sign-up (network step 2)" below) is recorded beside it on each contribution; signing in adopts the device's earlier
contributions. `dm_session` = signed random token, only its SHA-256 is stored (`app.session`, 180
days, with the device identity it was started on); signing out deletes the row **and the device cookie**, so a passed-on phone stops showing
the last owner's items. Passkeys (`@simplewebauthn/server` 14): discoverable (`residentKey:
required`), user verification preferred, attestation none; relying party = `DESHMAP_ORIGIN`'s host
(else the request's host: develop on `http://localhost:<port>`, browsers refuse an IP as a
passkey domain). A challenge lives five minutes in `app.auth_challenge`, its id in a signed
`dm_webauthn` cookie (path `/api/auth`, SameSite Strict) and is deleted on first use. The last
way in of an account cannot be removed: `removePasskey` and `removeWay` lock the account row and
count passkeys + ways, and remove one only while that is ≥ 2 (an account with no ways is answered
as before: its last passkey stays).

**What can be sent** (`src/lib/contrib/rules.ts`, unit-tested): one kind per submission —
`pin` (lng/lat inside Bangladesh, put down or looked at from zoom ≥ 15), `photos` (1–4 uploads of
this device, each tagged before/during/after; the tag is preset from the work's stage; optionally
`shows`, what the sender says the photos show: one of `PHOTO_SHOWS` in `photo-shows.ts`, stored in
`app.contribution.photo_shows`, read into `QueueItem.photoShows` for moderators only and never put
on `Contribution`, so no author's or public page can show it), `report`
(one of six categories + 1–500 letters counted as grapheme clusters, NFC, control and bidi
characters removed), `open` (an open report, about no work: photos as for `photos`, `shows`
required, `placeId` a union / pourashava / city corporation id, `roadCode` optional, `position`
optional {lng, lat, accuracy ≤ 1000 m}; below), `answer` (`openReportId` of an approved open
report + the `recordId` of the work it is said to be; below). At most 20 items waiting per author, 8 uploads not yet sent per device.
`POST /api/contrib` → 201 `{ id, status: 'pending' }`; `DELETE /api/contrib/<id>` withdraws one
of the author's own waiting items. Refusals are RFC 9457 problems whose `type` the pages map to
words (`no_such_work`, `zoom_in`, `outside_bangladesh`, `report_too_long`, `empty_report`,
`photos_not_found`, `too_many_pending`, `blocked`, `rate_limited`, …; for `open` also
`no_such_place`, `no_such_road`; for `answer` `no_such_report` (404) and `report_answered` (409)).

**Open reports (card 3a, 20 Dec 2026; docs/handoff/50-open-reports.md).** Kind `open` in
`app.contribution` (migration 144): `record_id` null, `place_id` (`UN-`, `PS-`, `CC-`), `road_code`,
`photo_shows` required, and `lng`/`lat`/`accuracy_m` only when the person attached their position;
checks in the table hold all of that. The route checks the place (any status, of those three tiers)
and the road against `pub` (`checkOpenWhere`, `src/lib/data/open-reports.ts`), rounds the position
to 6 decimals and refuses one outside Bangladesh. The position is cleared, like a photo's stored
place, when a moderator decides and when the author withdraws (`store.ts`). Pure rules in
`src/lib/contrib/open-report.ts` (ids, `openReportWhere`, `openReportLeaves` — what the screen says
leaves the phone — `canAttachPosition`, `openReportAccess`, `openReportPath`). Reads in `store.ts`:
`listOpenReports(placeId)` (approved, newest first, only while a photo is up, with the total),
`openReportsOnRoads(codes, perRoad)` and `getOpenReport(id, viewer)` (pending: author and moderators
only; else null → 404); `src/lib/data/open-reports.ts` adds the road names (`pub.road`) and the
place. Shown on `/open-report/[id]` (server page, noindex), on the place page
(`src/components/place/PlaceOpenReports.tsx`, area tiers only) and in the capture flow: each road
of `/api/roads` carries `reports` (the newest three: id, shows, date) and `reportsTotal` whatever
the gate, so the phone shows the road's reports without naming the road; a tile with reports is
cached five minutes, else an hour. The capture flow's side is `OpenReportWhere.tsx` with `keptRoad`
in `road-snap.ts` and the area from `AreaFinder` (`src/components/live/area.ts`). Shown only on the site's
pages; never a pin or a line; never in a work's figures.

**Answers (card 3b, 20 Dec 2026; docs/handoff/51-report-answers.md).** Kind `answer` in
`app.contribution` (migration 145): `record_id` is the work it names (checked against `pub` like any
record id), `open_report_id` the report (a foreign key within `app`, `on delete cascade`; a check
ties it to the kind). The partial unique index `contribution_answer_once` (report, identity) over
pending and approved rows and a route check (`ownAnswer` → 409 `report_answered`) allow one per
device per report; a rejected or withdrawn answer frees it. The route takes one only for a listed
report (`answerableReport`: approved, a photo up). Pure rules in `src/lib/contrib/answer.ts`
(`groupAnswers` — by work, in order of first approval, never by count — `answerOffer`,
`mergeChoices`, `toAnswerChoice`, `ANSWER_CHOICES_MAX`). Reads: `answersOfReport` (approved, by
approval), `ownAnswer`, `reportsAnsweredFor(recordIds)` (the work page: approved reports, still
listed, with an approved answer naming one of its member records); answers are kept out of
`listForRecords`, so they never count as the work's own contributions. `src/lib/data/open-reports.ts`
adds `answerChoices` (the works on the report's road by `pub.work_place.road_code`, plus the works
naming it while `road_named` is open, and the works of its union / pourashava / city corporation;
`FIND_IT_ORDER` stages, purchases, cancelled works and tenders past closing left out; 12 each) and
`reportAnswers` (the groups with each work's summary, and the viewer's own answer). The chooser's
search uses `/api/search`. Moderators see the report and the answers already approved
(`ReviewFacts.answer`, `review.ts`).

**Photos.** `POST /api/media` takes one photo as the raw body (≤ 9.5 MB: the request gate buffers
only 10 MB of a body; the page shrinks a bigger photo to 2,560 px JPEG first, losing its EXIF).
The type is decided by magic bytes (JPEG, PNG, WebP; sharp must agree), at most 60 megapixels,
at least 240 px on the short side. `readExif` (`exif.ts`, a bounds-checked reader of three tags)
takes `DateTimeOriginal` (+ offset; Bangladesh time when none) and GPS into `app.media`, then
sharp re-encodes upright (`autoOrient`) to WebP ≤ 1,600 px and a 480 px copy, writing no
metadata at all. Files: `$DESHMAP_DATA_DIR/uploads/<2>/<32 random>.webp` (+ `.t.webp`), names
unrelated to the public 22-character media id; the original is never written. The page uploads
one photo at a time (a new visitor's first request creates the identity; two at once would make
two). `GET /api/media/<id>[?size=thumb]` (`mediaAccess` in rules.ts): approved and not taken
down → everyone, `private, max-age=3600, must-revalidate` (so a takedown reaches browsers within
the hour; never shared, card ND1); anything else → only its author and moderators, `private, no-store`; otherwise 404. Always
`image/webp`, `nosniff`, a sandboxing CSP. The photo's GPS is shown to moderators only (as
"inside the work's place" or "N km from it"); its capture day is public.

**Moderation.** `/admin` (queue, oldest first, 15 a page, `?after=<id>`), `/admin/published`
(take down), `/admin/log`, `/admin/blocked`. Signed out, only the sign-in form renders and nothing
is loaded. `POST /api/admin/login {key, label}` compares SHA-256 digests with `timingSafeEqual`
(an unset or < 16-character key never matches), 8 tries per IP per 15 min, every attempt logged;
`dm_admin` is a separate signed cookie (SameSite Strict, 12 h, `app.admin_session`). Actions:
`/api/admin/moderate {contributionId, action: approve|reject|remove, reason}` (a reason for
anything but approval: one of `REJECT_REASONS`, stored as its key and shown to the author in
their language, or typed), `/api/admin/photo` (take one photo of a set down), `/api/admin/block
{identityId, action: block|unblock, reason}` (blocks the identity and the accounts it contributed
under, and rejects everything it has waiting). Each change and its `app.moderation_log` row are
one transaction; the app never updates or deletes log rows. For a pin the queue shows whether it
lies in the place the records name (`pointVersusPlace`) and which union/upazila it falls in; for a
photo set, what the sender tapped it shows ("their own choice; not checked"), above the photos.

**The daily queue alert** (card 3b). `POST /api/admin/push` (`requireAdmin`) with `action`:
`status {endpoint}` → `{on}`, `on {subscription, lang}` (503 `push_disabled` without VAPID keys),
`off {endpoint}`. Rows in `app.admin_push` (migration 151: endpoint, keys, lang, the admin's label,
`last_sent_at`, `failures`), kept apart from `app.push_subscription` so the alert never mixes with a
device's follow list; off deletes the row only, the browser's subscription stays for follow
alerts. The worker job `queue-alert` (`src/lib/push/admin.ts`, `admin-alert.ts`) is due once per
Dhaka day from 09:00 (`app.job_state` key `queue-alert:day`); it counts pending contributions (one
query a minute until it sends) and, when any wait, sends each row one notification (TTL 12 h,
opens `/admin`); an empty queue does not use up the day. "Gone" deletes the row, as does a tenth
failure in a row.

**Approved pins are P1 places** (`app.citizen_place`: record id, lng/lat to 6 decimals,
`precision = 1`, `source = 'citizen'`, the union / upazila / district it falls in on `pub.place`
outlines when approved; the row exists only while the pin is approved and is deleted when the pin
is taken down). This is docs/DATA.md §5's "citizen pin approved by a moderator": not in `pub`
(rebuilt every night) but in `app`. `getWork()` (data layer) lists them first among the work's
`places` with `source: 'citizen'`, `evidence: 'citizen_pin'`, and then reports `bestPrecision` 1.
A pin is never put on a centroid: it is where a person put it, zoomed to 15 or closer. The nightly
build, the map tiles and the place feeds do not read them yet (`citizenPlacesForRecords`,
`citizenPlacesForWork` in `src/lib/contrib` are the way in). (The contributions branch also wrote
this as a section "Citizen places as built" at the end of docs/DATA.md; it was moved here at
integration because docs/DATA.md was being edited by the data session. It can move back.)

**Site answers (round 2, X4; docs/LOCATE.md method 8).** A fourth kind, `confirm` ("Is this the
site?": a site's key and yes / no / not sure, never a position), sent from the contribute page's
"Site check" tab and the capture flow; refused with `no_such_site` or `already_answered`. Rules in
`src/lib/contrib/confirm.ts` (pure: keys, the outcome, what the phone decides), the tally in
`store.ts` (`siteVotes`, `pendingConfirm`, `sitesInQuestion`, `confirmGateOpen`), applied to a work's
places by `src/lib/contrib/sites.ts` (`withSiteAnswers`, called by `getWork`). Approving a photo set
asks `sitesOf(recordId)` (the moderate route passes it) for the work's pins and records a photo yes
for each pin within 300 m (`app.site_photo_vote`) before the photo GPS is cleared. The queue card
shows the answer, the site in words, the approved answers so far and the rule; a photo near a pin
says it will count as a yes; a "Pin it here" pin shows its accuracy. `/admin/sites` lists the sites
with an approved "no". The build's side: `etl/build/hooks/` (docs/LOCATE.md method 8).

**Capture and Find it (round 2, X4).** `src/components/capture/` (`CaptureFlow`, `FindIt`, `HereDot`,
`near.ts`), the page `/capture` (`?work=<record id>`, `&know=1`), and three read routes that never
take a position: `GET /api/near/12/<x>/<y>` (works with a pin or line in one zoom-12 tile, with their
sites' shapes and keys, `src/lib/data/capture.ts` `nearTile`; for the capture flow and, if it wants
it, the camera view), `GET /api/findit?places=<1-4 union or pourashava ids>` (`findItWorks`: works now
with no pin or line, not purchases, open tenders first) and `GET /api/capture/work?id=<record id>`
(`captureWork`). Words in the `capture` namespace, sent with the home route's `ClientMessages` (the
Find it dialog is loaded on demand from the live map's chip).

**The road you are on (card 1b, 20 Dec 2026; docs/handoff/47-road-snap.md).** `GET /api/roads/12/<x>/<y>`
(`roadTile` in `src/lib/data/capture.ts`): every LGED road line of one zoom-12 tile from `pub.road`,
clipped to the tile and simplified (~5 m), with per road its works (`roadLinks`: `pub.work_road`
basis `named`, each work under the road its title matches by the most ends when that is unique, any
stage but cancelled, no pin or line, not a purchase, FIND_IT_ORDER then newest, up to 8 with the
total). Links are sent only while the gate `road_named` is open (`roadNamedOpen`), and none while
`pub.work_road` does not exist. A route of its own, apart from `/api/near`, cached an hour (five minutes while the gate is open: `roadsCacheControl`), bucket
`roads:ip`. The phone asks for the same 3×3 block as `/api/near` (`nearRoads` in `near.ts`, called
by the camera's shutter beside `nearWorks`, and by the flow when it has a fix of ± 50 m or better)
and snaps itself to a road (`road-snap.ts`: `joinRoads`, `snapToRoad`, `roadWorks`).

**Reads of `pub` outside the data layer** (`src/lib/contrib/places.ts`, candidates to move):
`placeAtPoint`, `pointVersusPlace`, `memberRecordIds(workId)`, `workSummaries(recordIds)`.

**Housekeeping** — the worker's `contributions` job (hourly, `worker/jobs/index.ts`, wired at
integration): `purgeMedia()` (uploads never sent after a day; files of withdrawn/rejected/removed
items and taken-down photos after 30 days; rows of sent items stay), `pruneSessions()` (expired
sessions, console sessions, challenges).

## Sign-up (network step 2)

docs/SPEC.md §8 ("Accounts"); why each choice was made: `docs/specs/network-2-sign-up/PLAN.md` §2.
Everything here is behind `DESHMAP_NET_SIGNUP` ("Switching sign-up on and off" below). With the
switch off every address below answers 404 (POST-only addresses answer a GET with Next's 405),
`/me` and `/following` render as before, `page.tsx` does not read the session, and `/privacy`,
`/terms` and `/admin` are as before.

**Files** (`src/lib/auth`, server only unless said):
- `contact.ts` (pure, `node:crypto`): normal forms, masks, the two keys, `markOf`, `lock`, `unlock`,
  `sealDetail` (mark + locked + masked in one call). `ways.ts`: the store of ways (`waysOf`,
  `accountByMark`, `createAccountByWay`, `addWay`, `removeWay`, `isRefusedMark`, `MAX_WAYS` 5).
- `code.ts`: the code engine (`requestCode`, `checkCode`, `stoppedWays`, `dailyMax`,
  `notKnownToday`, `pruneLoginCodes`). `send/`: the senders and `senderFor`, `waysSetUp`,
  `signupLive` (`index.ts`); `message.ts` the text and the email.
- `join-proof.ts`: the `dm_join` cookie. `finish.ts`: `finishSignIn` (session, adopt the device's
  follows and items). `facebook.ts` (pure): config, dialog address, state, return path, the flow
  cookie, `facebookIdentity`.
- `area.ts`: `setArea`, `areaOf`, `startPlaceOf`, `setHere`, `hereOf`. `position.ts`:
  `receivePosition`, `storePosition`, `positionInfo`, `deletePosition`.
- `delete.ts`: `deleteAccount`. `counts.ts`: the console's numbers and notices.
- `testing/` (tests only): `e2e.ts` (`e2eAccount`, `readOutbox`, `cleanSignup`, `randomDetail`),
  `in-clear.ts` (`columnsHolding`: searches every `app` column for a value).
- Elsewhere: `src/lib/switches.ts` `netSignup()`; `src/lib/security/gate.ts` `previewGateOn()`;
  `src/lib/contrib/rules.ts` `checkPublicName` (refuses DeshMap, moderator, admin and look-alikes;
  not offices or officials); `src/lib/legal/facts.ts` (what Privacy says, tied to the code by
  `facts.test.ts`); `worker/jobs/housekeeping.ts` (deletes codes a day past their end).

**Addresses.** Every POST runs: switch → same origin + the per-address limit (`guardWrite`) → own
page (`isOwnPageRequest`, 403 `not_own_page`) → strict zod body (400 `bad_request`) → the work.
Refusals are problem JSON whose `type` the screens map to words (`lineFor` in
`src/components/join/join-client.ts`); 429 carries `retryAfter` and a `retry-after` header.

| Address | Body | Answers | Limit |
|---|---|---|---|
| `GET /api/auth/ways` | — | `{ ways, stopped, signedIn }`: ways set up in the sheet's order (mobile, email, facebook), code ways at today's stop | own pages only (proxy) |
| `POST /api/auth/code/send` | `{ way: email\|mobile, to }` | 200 `{ ok }` (`shown` = the code, `screen` sender only); 422 `invalid`, 400 `not_set_up`, 429 `wait` (60 s) / `limited` (per address), 503 `stopped` `{ open }`, 502 `failed`. Same answer whether an account exists or not: it never reads one | `code:ip` |
| `POST /api/auth/code/check` | `{ way, to, code }` | 200 `{ next: signed_in }` + `dm_session`, or `{ next: name }` + `dm_join`; 400 `wrong_code` `{ triesLeft }`, 410 `code_gone`, 422 `invalid`, 403 `refused` (a refused mark, told only after the right code) | `code:check:ip` |
| `POST /api/auth/join/finish` | `{ name }` + `dm_join` | 201 `{ created: true, displayName }` + `dm_session`; 200 `created: false` (the proof's account exists: signed in to it); 401 `no_proof`, 422 `name_empty\|name_too_short\|name_too_long\|name_reserved`, 403 `refused`, 409 `try_again` | `auth:ip` |
| `POST /api/auth/area` | `{ placeId \| null }` | 200 `{ area, followed }` (`followed: false` at the 200 cap); 422 `not_a_place`, 401 `signed_out`, 403 `blocked` | `auth:ip` |
| `POST /api/auth/position` | `{ lat, lng, accuracy, at, use: area\|here }` | `area`: 200 `{ area, followed, union }`; `here`: 200 `{ here, followed }`; 422 `outside\|too_coarse\|stale`, 409 `here_off`, 401, 403 `blocked`. Never answers the point | `pos:ip`, `pos:acct` |
| `DELETE /api/auth/position` | — | 200 `{ ok, deleted }` (also turns "keep" off; allowed when blocked) | `pos:ip` |
| `POST /api/auth/here` | `{ on }` | 200 `{ on: true }` or `{ on: false, deleted }`; 401, 403 `blocked` (on only) | `pos:ip` |
| `POST /api/auth/way/add` | `{ way: email\|mobile, to, code }` (code asked with `code/send`) | 201 `{ way }` (masked); 422 `wrong_code` `{ triesLeft }`, 410 `code_gone`, 422 `invalid`, 409 `not_set_up\|way_taken\|already_added\|too_many_ways`, 401, 403 `blocked`. A refused mark answers `way_taken` | `code:check:ip`, `way:acct` |
| `DELETE /api/auth/way/<id>` | — | 204; 404 `not_found`, 409 `last_way`, 401, 403 `blocked` | `auth:ip`, `way:acct` |
| `POST /api/auth/account/delete` | exactly `{ confirm: true }` | 200 `{ ok }`, session and `dm_id` cleared; 401, 400 | `auth:ip` |
| `POST /api/auth/facebook/start` | `{ purpose: join\|add, returnTo }` | 200 `{ url }` (the browser goes there with `location.assign`); 404 when Facebook is not set up, 400 `bad_return`, 401 `signed_out` (add) | `auth:ip` |
| `GET /auth/facebook/callback` | Facebook's `state`, `code` | 303 to `returnTo` with `#join=name\|done\|no\|retry\|refused\|taken\|too_many\|limited`; no readable flow cookie → its own 400 page in bn and en, linking `/?pane=stories#join=retry` | `auth:ip`, `facebook:state` |

Changed with the switch on: `PATCH /api/auth/account` uses `checkPublicName` (422 `name_reserved`);
`DELETE /api/auth/passkeys/<id>` answers 409 `last_passkey` only when no other passkey and no way is
left, and 403 `blocked` for a blocked account. The callback is outside `/api/` because the proxy
refuses every cross-site read of `/api/` and a return from Facebook is one. It checks the state
before it clears `dm_join` (a forged return leaves the person's own sign-in working), asks Facebook
for the token and `debug_token` (our app id, `is_valid`, `type: USER`, `user_id` as a string), keeps
only the app-scoped id, and never logs. Graph v27.0, scope `public_profile`, `redirect: 'manual'`,
bodies cut at 64 KB.

**Data: migration 161** (`161_signup.sql`, applied to `deshmap` and `deshmap_test` 24 Dec 2026).
`app.account` gains `made_by` (`passkey` default, `email`, `mobile`, `facebook`), `area_place_id`,
`here_on`, `here_place_id`, `here_set_at`; `app.follow` gains `auto` (the follow "Keep my area"
made; only such a follow is ever deleted by moving on). New tables:
- `app.account_way`: one way of an account: `way`, `mark` (unique per way), `locked`, `masked`
  (null for Facebook), `created_at`, `last_used_at`; cascade with the account.
- `app.member_position`: one row per member, replaced on every send: `locked` (JSON of lat, lng,
  accuracy, at) and `sent_at` in clear; cascade with the account. No history.
- `app.login_code`: one pending code per `(way, mark)`: `code_hash`, `tries`, `expires_at`. No
  address, locked or clear.
- `app.refused_mark`: `way`, `mark`, `key_version`, `reason` (the fixed word `blocked`): written when
  a blocked account is deleted; it outlives the account and refuses that way at join and add.
- `app.send_count`: codes sent per `(day in Dhaka, way, transport)`: the daily stop and the console.

**Marks and locked values** (`contact.ts`). One secret, `DESHMAP_CONTACT_KEY` (64 hex), and two keys
made from it with HKDF-SHA256 (salt `deshmap-contact`, info `mark:v1` and `lock:v1`):
- **Keyed hashes** (cannot be turned back): the mark, `HMAC-SHA256(mark key, way + ':' + normal
  form)`, base64url, 43 letters, in `account_way.mark`, `login_code.mark` and `refused_mark.mark`;
  the stored code, `HMAC(mark key, mark + ':' + code)`, in `login_code.code_hash`.
- **Encrypted** (AES-256-GCM under the lock key): the email, the number and the Facebook id in
  `account_way.locked`, the position in `member_position.locked`. One `bytea`: the key-version byte
  (`KEY_VERSION`, 1 now), a fresh 12-byte nonce, the ciphertext, the 16-byte tag; the kind is bound in
  as associated data (`deshmap-lock:v1:<kind>`), so a locked email never opens as a position.
  `unlock()` exists and is tested, and nothing outside tests calls it: no screen, file or message
  reads a stored detail or position.
- **In clear**: only the masked form (`r•••@example.com`, `01•••••••89`) the member sees on `/me`,
  `made_by`, the area and "here" place ids, and times.
- Normal forms: an email trimmed, lower-cased, NFC (dots and plus-tags kept); a number as
  `+8801XXXXXXXXX` from `01…`, `8801…`, `+8801…`, Bangla or Latin digits; Facebook's app-scoped id as
  given (digits, no leading zero).
- The version byte is what lets the secret change later: a second secret would be version 2 and a
  script would re-make each row under it (not built). Until then **changing the key locks every
  member out of their email, number and Facebook ways** (no mark matches) and makes every locked
  value unreadable.

**Codes** (`code.ts`): six digits, ten minutes, five tries, a new one after 60 seconds. A new code
replaces the row. `requestCode` runs: sender set up → address valid → one transaction (the 60
seconds, `code:mark` and `code:mark:day`, then the day's count `… where sent < max returning`) →
the send, outside the transaction. A failed or refused send puts the previous code back and gives
back the counts; a send whose outcome is not known (a timeout after the request left) keeps the code
and its counts and answers `{ ok: true }`, and is counted in `code:not_known`. `requestCode` never
reads `app.account`, `account_way` or `refused_mark`. `checkCode` is one `update … tries = tries + 1
… where tries < 5 returning`, a constant-time compare, then `delete … returning`, so five tries hold
under parallel guesses and a right code works once.

**The join proof.** A right code (or Facebook's yes) for an unknown mark sets `dm_join` (httpOnly,
SameSite Lax, 900 s, signed with `DESHMAP_SESSION_KEY` under `join:v1`): way, mark, masked form and
the locked detail, never the detail in clear. `join/finish` makes the account and its way in one
transaction (no account without a name), then signs in. The Facebook flow rides in the same cookie
under its own purpose (`join:facebook:v1`, 600 s: state, purpose, return path, the account for
"add"). `/privacy` lists `dm_join` only while the switch is on.

**Daily stops.** `DESHMAP_SMS_DAILY_MAX` (5,000 when not set) and `DESHMAP_EMAIL_DAILY_MAX`
(20,000); `0` stops the way, a value that is not a number falls back to the default. The count is
kept per transport, so `file` and `screen` sends never count against a real sender, and moving a
way to another sender starts a new count that day. `GET /api/auth/ways` lists a stopped way under
`stopped`; the sheet shuts it and offers the others.

**Senders** (`send/`; one file each plus one line in `SENDERS`; chosen by `DESHMAP_EMAIL_TRANSPORT`
and `DESHMAP_SMS_TRANSPORT`). A way is set up only when the contact key is valid and its sender's
own settings hold; a mobile sender that reaches a phone also needs a valid `DESHMAP_ORIGIN` (the
text's last line is `@<host> #<code>`, for Chrome's WebOTP). Facebook is set up when
`facebookConfig()` accepts `DESHMAP_FB_APP_ID` (digits) and `DESHMAP_FB_APP_SECRET`.
- `file`: one JSON file per message in `DESHMAP_OUTBOX_DIR` (absolute; mode 600, the folder 0700;
  refused when group or others can read it). Only when `NODE_ENV` is not `production` or
  `DESHMAP_E2E=1`: never on the live site.
- `screen`: sends nothing and hands the code back (`shown`); the sheet prints it under "Preview: no
  message was sent". Set up, and sending, only while `previewGateOn()` (`DESHMAP_PREVIEW_KEY` not
  empty), whatever the transport setting says.
- `postmark`: `POST https://api.postmarkapp.com/email` with `DESHMAP_POSTMARK_TOKEN` (header) and
  `DESHMAP_EMAIL_FROM`, plain text, no tracking, 10 s. 422 with 300 or 406 = refused.
- `alphasms`: `POST https://api.sms.net.bd/sendsms`, form body with `DESHMAP_ALPHASMS_KEY` (never in
  an address or a header), `DESHMAP_ALPHASMS_SENDER` when set, 8 s. 416 and 420 = refused. A failure
  logs one line with a reason word (`low_balance`, `not_authorised`, …), never the number or code.
  `alphaBalance()` feeds the console (asked at most once a minute, 2 s; low under 200 taka,
  `LOW_BALANCE_TAKA` in `counts.ts`). That the balance address takes POST is not yet confirmed.

**Screens** (`src/components/join`, words in the `join` namespace, which is not a client namespace:
it travels in the chunks that need it):
- `JoinButton` sits in three places, each only when `signupLive()` and nobody is signed in: the
  Feed (`feed-join` in `FeedPane`, words `now.join.*`), `/following` (`following-join`) and `/me`
  (in place of the passkey form). A tap imports `JoinSheetLazy` → `JoinSheet`, **one lazy chunk**
  with every step (`WaysStep`, `AddressStep`, `CodeStep`, `NameStep`, `AreaStep`, `PasskeyOffer`,
  `FacebookButton`), the `join` words in both languages and `@simplewebauthn/browser`. The sheet
  asks `GET /api/auth/ways` when it opens; `#join=` in the address opens it on that outcome.
- `JoinReturn` (Feed and `/following`, signed in): says "You are signed in." for a member back from
  Facebook and strips `#join=done`.
- The position screens: `WhereIAm.tsx` ("Where I am now": one `getCurrentPosition` on the press,
  high accuracy, 20 s, `maximumAge` 30 s, posted once with `use: 'area'`; `PlacedArea` offers the
  union one tap away), `HereToggle.tsx` ("Keep my area where I am", `role="switch"`; on/off only from
  the server's word, `hereOf` on the page or `turnHere`'s answer; imports `here-now.ts` on the first
  press), shared helpers in `position-client.ts`. The labels are `contrib.position.*` keys (Privacy
  names them), so inside the sheet `PositionWords.tsx` loads the `contrib` words in a chunk of their
  own. `AreaChooser.tsx` is the chooser (offered place, search, results, a slot for WhereIAm) that
  the sheet's `AreaStep` and `/me` both draw.
- On `/me`, signed in: `WaysPanel` (first load; `WayAdd` is its own chunk, fetched on the tap; "Add
  Facebook" is `FacebookButton purpose="add"`), the sections `me-area` (`AreaRow`: the area, Choose /
  Change loading `AreaChooser` on the press, `HereToggle`) and `me-position` (`PositionRow`: "stored,
  last sent …" or none, and "Delete it" → `DELETE /api/auth/position`), read with `areaOf`, `hereOf`
  and `positionInfo` (the time only, never the point), and `DeleteAccount` (first load;
  `DeleteAccountPanel` with its words is its own chunk).
- `here-now.ts` (its own chunk, 1.4 KB): imported by `Panes` only when the page's `signup.here` is
  set; sends one low-power fix per opening and then after 250 m and a minute, only while the tab is
  visible and only where the position is already allowed (never a prompt on opening).
- The map's start: `src/app/page.tsx`, only with the switch on, a session, an unblocked member and no
  place or work in the address, hands `startPlaceOf()` (the "here" place when on and set, else the
  area) to `HomeShell` as `signup.start`; it opens once per visit, so "Whole country" stays.
- Follows made by "Keep my area" carry `app.follow.auto`. A member's own follow tap of that place
  (`POST /api/follow`, `applyFollowOps(…, { byHand: true })`) clears `auto`, so moving on never
  removes a place the member followed; the whole list re-sent by the alerts card (`POST /api/push`)
  does not clear it. `setArea` also un-marks the area's follow.

**Deleting an account** (`deleteAccount`, one transaction, after the follow lock): the account row
goes, and with it (cascade) its ways, position, passkeys, sessions and challenges; its follows (the
`auto` one too) and the codes on their way to its marks are deleted; its waiting items are withdrawn;
its other items, their media and the moderation log rows about them move to one new identity that no
cookie holds (made only when there is something to move); a blocked account's marks are first copied
to `app.refused_mark`. Correction requests, push subscriptions and the device's own block stay with
the device. The screen then clears the device's follow list and reloads `/me#account-deleted`.

**Console.** `/admin`, switch on: `SignupCounts` (accounts by way today and in all, codes per way
against its stop, codes per sender, the preview notice, stopped ways, sender trouble). Numbers only;
no address, number, mark or coordinate on the page.

**Tests.** `pnpm test:e2e` runs `e2e/net2-off.spec.ts` with `DESHMAP_NET_SIGNUP=off` (every address
404, no Join button) and skips the other `net2-*`. `E2E_NET2=1` turns both network switches on and
runs only `e2e/net2-*.spec.ts` but `net2-off`, against a server with: a contact key made at random
per run, email by `file` (outbox `test-results/net2-outbox`, `DESHMAP_E2E=1` so it works under
`E2E_PROD=1`), mobile by `screen` (the e2e server always has a preview key), and a fake Facebook
(`e2e/fake-facebook.mjs`, 127.0.0.1, port `E2E_FB_PORT`, default `E2E_PORT + 500`, random app id and
secret) behind `DESHMAP_FB_DIALOG_URL` / `DESHMAP_FB_GRAPH_URL` (read only outside production or with
`DESHMAP_E2E=1`). Specs share the live `app` schema: each sends its own `x-real-ip` and
`x-forwarded-for` from 203.0.113.0/24 or 198.51.100.0/24, makes `e2e…` accounts with `@example.com`
addresses and random numbers, and removes only its own rows (`cleanSignup`). **No test writes,
resets or deletes a row of `app.send_count`, and none asserts a total from it**: a send through the
e2e server adds one under `file` or `screen`, as a real send would. The daily stop is proved in
`src/lib/auth/code.int.test.ts` on `deshmap_test`. A server already on the port is reused with
whatever settings it had: stop it between normal and `E2E_NET2=1` runs.

### Switching sign-up on and off (operator)

Before turning it on:
1. `DESHMAP_CONTACT_KEY` is set (64 hex: `openssl rand -hex 32`) and **a copy is kept off the
   server, apart from the database backups**. The nightly backup holds the `app` schema and the
   photos, not the settings file. A dump without the key shows nobody's email, number, Facebook id
   or position and cannot sign anyone in by those ways; a dump with the key can be read. Never store
   them together, and never change the key once members exist (see "Marks and locked values").
2. Migration 161 is applied (it is, on `deshmap`).
3. At least one way is set up, else the switch shows nothing (`signupLive()` is false) and `/me`
   keeps the passkey form. Until the owner's accounts exist, the private preview uses the `screen`
   sender for both ways (`DESHMAP_EMAIL_TRANSPORT=screen`, `DESHMAP_SMS_TRANSPORT=screen`). It works
   only while `DESHMAP_PREVIEW_KEY` is set: when the gate comes off, a way left on `screen` is simply
   not set up. Never `file` on the live site (it refuses in a production build anyway).
4. The build has the position screens ("Where I am now", "Keep my area where I am"): Privacy names
   those buttons, so the switch must never go on in a build without them.

On: add `DESHMAP_NET_SIGNUP=on` to the settings file and restart `deshmap-web` (the switch is read
per request; no build). Off: delete the line and restart. Off hides every address and screen;
accounts, ways and positions already stored stay in `app`, and members who also have a passkey can
still sign in with it.

What the owner supplies later, and where it goes (the settings file, then a restart; each way lights
up by itself):

| Value | Setting | Notes |
|---|---|---|
| Postmark server token, sender address on the DeshMap domain | `DESHMAP_POSTMARK_TOKEN`, `DESHMAP_EMAIL_FROM`, `DESHMAP_EMAIL_TRANSPORT=postmark` | the sender address must be confirmed in Postmark |
| Alpha SMS key (sms.net.bd), sender id if one is granted | `DESHMAP_ALPHASMS_KEY`, `DESHMAP_ALPHASMS_SENDER`, `DESHMAP_SMS_TRANSPORT=alphasms` | needs a valid `DESHMAP_ORIGIN`; check the balance call and delivery to all four operators first |
| Facebook app id and secret | `DESHMAP_FB_APP_ID`, `DESHMAP_FB_APP_SECRET` | in Facebook's app settings: the one valid OAuth redirect URI `<DESHMAP_ORIGIN>/auth/facebook/callback`, exactly; a Privacy address (`/privacy`), a Terms address (`/terms`) and a data-deletion instructions address (`/privacy#delete-account`), all of which anyone must be able to open, so outside the preview gate (the owner's word) before the app goes live |
| Daily stops, if not the defaults | `DESHMAP_SMS_DAILY_MAX`, `DESHMAP_EMAIL_DAILY_MAX` | |

**Proved against fakes only.** Postmark and Alpha SMS were tested with a fake `fetch` and Facebook
with the fake server; none of the three real services has been called. Each way must be tried once
on a real phone and account before it is trusted.

### Known, not built

- A sign-in made in the sheet on `/following` itself shows the account's list there only on the next
  visit (the page takes the server's list when it mounts; changes waiting on the device are sent and
  answered at once).
- With sign-up on, `/me` offers a new person the Join sheet only: making an account by a name plus a
  passkey is no longer offered (signing in with an existing passkey is the sheet's last option, and
  a member can add a passkey).
- The Terms and `checkPublicName` reserve DeshMap, moderator and admin, not the names of offices or
  officials.
- A signed-in member can make a second account through the join addresses (the sheet is not offered
  to a signed-in member, but the addresses do not refuse); the browser is then switched to the
  account of the address proved.
- Alpha SMS reasons are not stored by day; the console shows only the balance and the sends not known.
- A blocked account whose marks are not refused still signs in by a code and reads, as a passkey
  sign-in does; only deleting it refuses its ways.

## Follow, alerts and offline

**Follows live on the device.** `src/lib/follow/device.ts` keeps them in `localStorage`
(`dm-follow-v1`: items newest first, what was seen of each at the last visit, a queue of changes
for the server); every tab sees a change at once. Rules are pure functions with tests
(`state.ts`, `news.ts`, `view.ts`, `types.ts`). Ids are canonical (`normaliseFollowId`): a place
id (never a slug), a record id, a firm id, an office id (`parseNumericId`, like a firm's). At most
200 per device. The kind `office` (`FOLLOW_KINDS`, migration 160) is accepted everywhere the shared
zod schemas are; only screens behind the network step 1 switch offer it.

**The server keeps a list only when it must**: a device that turned on alerts (the worker needs to
know what to watch), or a signed-in person. `app.follow` is keyed by `identity_id` with a nullable
`account_id`. `accountIdOf()` (`src/lib/follow/owner.ts`) is the passkey session's account
(`currentAccount()`), and passkey sign-in and sign-up call `linkIdentityFollows(db, identityId,
accountId)` beside `adoptDeviceContributions` (wired at integration); `listFollows` /
`applyFollowOps` treat an account's rows as one list across its devices (tested in
`store.int.test.ts`), and `/following` sends the device's list once `GET /api/follow` says
`account: true`.

| Route | Does |
|---|---|
| `GET /api/follow` | the device's server-side list, `{ items, alerts, account }`; never creates an identity |
| `POST /api/follow` `{ ops }` | the device's queued changes, in order (same-origin, `follow:ip`) |
| `POST /api/follow/updates` `{ items: [{ kind, id, since, seen? }] }` | what is new for each item; the list is read and not stored (`follow:updates:ip`) |
| `GET /api/push` | `{ enabled, publicKey, subscribed }` |
| `POST /api/push` `{ subscription, lang?, ops?, replaces? }` | stores the browser's subscription and the whole list (503 without VAPID keys) |
| `DELETE /api/push` `{ endpoint? }` | forgets the subscription; with none left and no account, the list on the server too |
| `POST /api/push/test` | a test notification to this device now |

"What is new": a place's open tenders and a firm's contracts of the last 180 days are tracked by
record id (`src/lib/follow/watch.ts`, also used by the worker); the device sends the ids it saw
last time and the server answers which are new, with up to 5 cards each. A tender DeshMap learns of
late is still news. A work's change of stage is compared on the device. Something found new stays
marked for an hour, so a reload does not lose it. The last answer is kept (`dm-follow-view-v1`) and
shown offline with its time. An office's news (`recentOfficeNewsOf`) is its tenders published (not
cancelled) and contracts signed in the last 180 days, by `work_office`, ids `tender:<work_id>` and
`signed:<work_id>`; `/following` shows it in an Offices group (`FollowedOffice`).

**Follower count** (network step 1, `src/lib/follow/count.ts`): `followerCount(db, kind, id)` =
distinct `account_id` in `app.follow` for that target (index `follow_target`), so devices without
an account never count; `followerCountShown(n)` is null below `FOLLOWER_COUNT_FROM` (5). Read per
page view by `PageHeader`; a failed read leaves the count out. Who follows is never read.

**Push.** VAPID keys come from `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (optional `VAPID_SUBJECT`,
else `DESHMAP_ORIGIN`); without them push is off everywhere and says so. Endpoints are accepted
only on the browsers' push services, over https (`src/lib/push/endpoint.ts`); tests name their own
with `DESHMAP_PUSH_TEST_HOSTS`. Messages are built by `src/lib/push/digest.ts` in the language
the device subscribed in and sent with web-push's encryption over `fetch` (no redirects).

**The worker** (`pnpm worker` = `tsx --import ./worker/ai/node-hooks.mjs worker/index.ts`: the hooks
answer `server-only` with an empty module, so jobs can import server modules; `worker/index.ts`): a
loop that every minute asks each job in
`worker/jobs/index.ts` whether it is due (`--once`, `--force <job>`). `alerts` runs once after
each refresh of `pub` (`pub.build_info.built_at` or a new `pub.load_log` row): it looks at every
target a device with alerts follows (`app.watch_target`, `app.watch_seen`; a first look or a look
after 7 days only remembers), writes what is new to `app.follow_event`, and sends each follower one
digest per item, at most one in 24 hours (`app.push_log`, whose unique index also allows only one
per Dhaka day). Office follows are skipped (`ALERT_KINDS`, and `buildDigest` gives null): no push
for offices yet. `housekeeping` prunes rate limits, events (30 days), the push log (180 days) and
seen items (30 days after they leave the current set). `contributions` (hourly) purges photo files
and ends old sessions (see "Contributions"). `queue-alert` sends the moderators' daily queue
alert (see "Contributions": "The daily queue alert"). Other features add their job to `JOBS`. The AI text
API worker is **not** a job: it is `pnpm ai:worker` (docs/AI.md), to be put on a timer by the
owner once a key and a spending cap are set.

**Offline** (`public/sw.js`, `src/lib/offline`, `src/components/offline`):
- Pages are saved as they load, stamped `x-dm-saved-at` and `x-dm-title`. A page reached by a link
  inside the app never loads as a page, so `OfflineSaver` (in `Providers`) asks the worker to save
  it (`dm-save-page`). `/api/feed` answers are kept too (network first). They are `Cache-Control: private` (card ND1),
  which the Cache API ignores, so offline mode is unchanged.
- A page never saved gets `/offline`, served **without scripts** and with the list of saved pages
  put into `SavedPages`' empty `<ul id="dm-saved-list">`.
- The notice (`OfflineBanner`) reads the saved copy of the page on screen from the Cache API: "No
  internet — showing information saved 3 hours ago", or only "No internet" when this device has no
  copy of it.
- Push: `push` shows `digest.ts`'s message (badge `public/icons/badge-96.png`); a tap opens its
  page, never another site's; `pushsubscriptionchange` renews with the server.
- Install: `src/lib/offline/install.ts` keeps the browser's install offer; `/following` shows it
  (or the Home Screen steps on an iPhone, where push needs the app installed).

## `app` schema and migrations

`db/migrations/NNN_name.sql`, applied in order by `pnpm db:migrate` (recorded in
`app.schema_migration`); never edit an applied file. Each feature works in its own range, so
parallel branches never collide:

| Range | Feature |
|---|---|
| 010–099 | shared base (foundation): `010_app_base.sql` = `app.identity`, `app.rate_limit` |
| 100–149 | contributions and accounts: `100_accounts.sql` = `account`, `passkey`, `session`, `auth_challenge`, `admin_session`; `101_session_identity.sql` = `session.identity_id`; `110_contributions.sql` = `contribution`, `media`, `citizen_place`, `moderation_log`; `140_correction_request.sql` = `correction_request` (the corrections form, by agreement with the work session); `141_correction_review.sql` = the log action `correction` (integration) |
| 150–199 | follow and push: `150_follow_push.sql` = `app.follow`, `app.push_subscription`, `app.watch_target`, `app.watch_seen`, `app.follow_event`, `app.push_log`, `app.job_state`; `151_admin_push.sql` = `app.admin_push`, the browsers that get the moderators' daily queue alert (card 3b); `160_follow_office.sql` = `follow_kind_check` allows `office` (network step 1; `watch_target`, `follow_event`, `push_log` keep three kinds); 161–199 are the network's: `161_signup.sql` = network step 2's whole schema ("Sign-up (network step 2)" above); 151, 160 and 161 applied to `deshmap` |
| 200–249 | AI text: `200_ai_text.sql` = `app.ai_text`, `ai_spend`, `ai_request`, `ai_batch` (docs/AI.md) |
| 250–299 | open data (none: card ND1 removed it) |
| 300–349 | **round 2:** location answers and gates (docs/LOCATE.md): `300_location_gates.sql` = `app.loc_answer`, `app.loc_audit`, `app.loc_gate`, `app.loc_gate_eval` and the guard `app.loc_gate_guard` (a gate opens only on a passing measurement); applied 10 Dec 2026 on `deshmap` and `deshmap_test`. Gates live in `app` because `pub` is rebuilt nightly and `gz` is swapped whole at every reload; `301_gazetteer_lged_gate.sql` (L2) = the gate `gazetteer_lged_coords`: a pin whose point comes from the LGED 2005 school survey (licence unclear) is shown only after the owner rules, recorded as a passing `owner_decision` eval; applied 12 Dec 2026 on `deshmap`; `303_loc_gold.sql` (K5) = `app.loc_gold`, the gold set with its `split` (docs/LOCATE.md "The gold set"; the first app table with a geometry, so it enables PostGIS where missing); applied 23 Dec 2026 on `deshmap` and `deshmap_test`; `304_compound_gate.sql` (K4) = the gate `compound` (method 10, closed; bar: 95% of 100 read and 5% or fewer conflicts with typed pins, `typed_conflict_max`); applied 23 Dec 2026 on `deshmap` and `deshmap_test`; `305_loc_gold_unusable.sql` (K2) = `app.loc_gold.unusable`: a gold row set aside with its reason (the rows whose point came from LGED's school layer and found no OSM / NSDI point), skipped by every measurement; not yet applied; `307_road_code_renumbered_gate.sql` (B5b) = the gate `road_code_renumbered` (method 1, closed; bar: a hand read of 100 or more would-draw rows at 95%); not yet applied; `349_loc_answer_several_sites.sql` (L4) = the reason `several_sites` for the pick `multi_site` (instruction sheet dm-loc-2); not yet applied to `deshmap` |
| 142–149 | **round 2:** contributions additions, inside the contributions range: `142_site_confirm.sql` = the `confirm` kind (`app.contribution.place_key`, `answer`, `input_hash`), `accuracy_m` on pins ("Pin it here"), `app.site_photo_vote`, the view `app.site_vote` and the functions `app.site_outcome`, `app.site_tally` (docs/LOCATE.md method 8), by the capture session (3258), applied; `143_photo_shows.sql` = `app.contribution.photo_shows` (the type tap, photo sets only, card 2); **143 not yet applied to `deshmap`** (the ship step applies it); `144_open_reports.sql` = the `open` kind (`record_id` nullable, `place_id`, `road_code`, the open report's position, their checks, two partial indexes for approved open reports by place and by road; card 3a); **144 not yet applied to `deshmap`**: the ship step runs `pnpm db:migrate` before the deploy, since `/api/roads` reads its columns; `145_report_answers.sql` = the `answer` kind (`open_report_id`, its check, the unique index `contribution_answer_once`, an index of a report's answers; card 3b); **145 not yet applied to `deshmap`** (the ship step applies it before the deploy) |
| 350–399 | **round 2:** new record sources (track R): tables of their own in `app` only if people create something about them; mostly their `pub` side is the build's. New record-id prefixes are documented in docs/DATA.md first |

`app` tables refer to works by `record_id` (stable), never by a `pub` key, and never with a
foreign key into `pub` (the nightly swap refuses to run then).

## Backups and restore

What cannot be rebuilt is backed up every night: the whole `app` schema (every table, its
sequences, functions and views) and the photo files in `$DESHMAP_DATA_DIR/uploads`. `pub`, `gz` and
`etl` are rebuilt from the warehouse and are not backed up.

- **When:** `deshmap-backup.timer` runs `deploy/backup.sh` at 05:50 server time (`Persistent=true`:
  a night the machine was off is caught up when it starts). Units come from `deploy/units` and are
  installed by `deploy/deploy.sh` (`release_units`); never edit `~/.config/systemd` by hand.
- **What a night holds:** `~/backups/deshmap/<YYYY-MM-DD>/` (`DESHMAP_BACKUP_DIR`), mode 700:
  `deshmap-app-<day>.dump.age` (`pg_dump -n app -Fc`, read-only, encrypted with the age key
  `DESHMAP_BACKUP_KEY_FILE`), `deshmap-uploads-<day>.tar.gz.age`, `manifest.json` (rows per `app`
  table counted from the dump itself, photo files and bytes in the archive, file sizes) and
  `SHA256SUMS`. The log is `~/backups/logs/deshmap-backup.log` and the unit's journal.
- **Checks, each one fatal:** the dump is not empty; every table of the live `app` schema has its data
  in it; it has `schema_migration` rows; decrypting it and reading it back in full works; the photo
  archive decrypts and lists, and holds files when the folder has any. A run builds in
  `.partial-<day>` and is renamed to `<day>` only after all of them, so **a dated folder is always a
  good backup**. Any failure logs `FAILED: …`, removes the partial folder and exits 1, so
  `systemctl --user status deshmap-backup` shows it failed. A second run on a day already backed up
  says so and exits 0.
- **Kept:** 14 days, by the folder's date (`KEEP_DAYS=14`; the privacy page states it and
  `src/lib/legal/facts.test.ts` checks it). Only a run that just made a good backup deletes old ones.
- **Seen when it stops:** `src/lib/backup/status.ts` reads the newest dated folder's `manifest.json`
  (a folder from before manifests: its `SHA256SUMS` time). `/admin` shows the last good backup's time
  and age under the queue, and a warning when it is older than 26 hours or there is none
  (`BACKUP_STALE_HOURS`); the worker's hourly housekeeping line ends with `backup ok, N h old` or
  `BACKUP STALE: …` / `BACKUP MISSING: …`.
- **Off-site:** none yet (an outside service is the owner's decision). `backup.sh` copies and checks
  with `rclone` when `DESHMAP_BACKUP_REMOTE` is set; `deploy.sh` warns while it is not. Until then
  the backups, the database and the key share one disk: keep a copy of the key file off the server.
- **The contact key is not in the backup.** `DESHMAP_CONTACT_KEY` (network step 2) lives in the
  settings file, which the nightly backup does not copy. Members' emails, numbers, Facebook ids and
  positions are in the dump only locked, and their marks are made with it: a restored dump without
  the key cannot be read and signs nobody in by those ways; with the key it can be read. Keep a copy
  of the key off the server (if it is lost, those ways are lost for every member), and not beside the
  backup folders or their off-site copy: whoever holds a dump, its age key and the contact key can
  read every member's details.

**Restore drill** (rehearsal; touches nothing live): `deploy/restore-drill.sh [night folder]`
(default: the newest good one) checks `SHA256SUMS`, restores the dump into a new database
`deshmap_drill_<time>` and the photos into a new folder under `$TMPDIR`, prints rows per table as
recorded / restored / live now (live counted read-only), photo files the same way, and checks that
every photo still shown or waiting has both its files. It fails when a restored count differs from
`manifest.json`; live differences are listed only (live keeps changing). It drops the database and
the folder at the end (`KEEP=1` keeps them). Run it after any change to the backup.

**The real restore** (from the deployed checkout, after the drill passed on the night you chose):

```
set -a; . ~/services/deshmap/deshmap.env; set +a
cd ~/services/deshmap/app
B=~/backups/deshmap/2026-12-20                         # the night to go back to
deploy/restore-drill.sh "$B"                           # must end with DRILL OK
systemctl --user stop deshmap-web deshmap-worker deshmap-backup.timer
D=$(date +%Y%m%d)
# the app schema: keep the current one aside, restore the backup's
docker exec deshmap-pg psql -U deshmap -d deshmap -c "alter schema app rename to app_before_restore_$D"
age -d -i "$DESHMAP_BACKUP_KEY_FILE" "$B"/deshmap-app-*.dump.age \
  | docker exec -i deshmap-pg pg_restore -U deshmap -d deshmap --exit-on-error --single-transaction
# the photos: keep the current folder aside, unpack the backup's
mv "$DESHMAP_DATA_DIR/uploads" "$DESHMAP_DATA_DIR/uploads-before-restore-$D"
mkdir -m 750 "$DESHMAP_DATA_DIR/uploads"
age -d -i "$DESHMAP_BACKUP_KEY_FILE" "$B"/deshmap-uploads-*.tar.gz.age | tar -xzf - -C "$DESHMAP_DATA_DIR/uploads"
pnpm db:migrate                                        # migrations newer than the backup
systemctl --user start deshmap-web deshmap-worker deshmap-backup.timer
```

Then open `/admin` and a work page with photos. When all is well, drop what was kept aside
(`drop schema app_before_restore_<D> cascade`, `rm -rf` the old uploads folder); until then
`alter schema … rename` and `mv` undo it. The `etl` functions that read `app` name it in their
text, so they use the restored schema. Everything people did after the backup's night is lost.

## Development

Settings: `set -a; . ~/services/deshmap/deshmap.env; set +a` (never print or commit them).

Dev ports — one per session, so worktrees run side by side: **3241** map, **3242** work,
**3243** place/firm/office, **3244** search, **3245** open data, **3246** contributions,
**3247** follow/offline, **3248** AI. Round 2: **3251** L1 (typed coordinates, road IDs,
purchases), **3252** L2 (gazetteer, institutions), **3253** L3 (chainage, RHD), **3254** L4 (agent
location sessions), **3255** live map (X1), **3256** camera (X2), **3257** shell and stories (X3),
**3258** capture and Find it (X4), **3259** records (R1/R2); a review or fix session takes the port
of the area it works in. 3220 is the production site (`~/services/deshmap/app`): never stop it and
never run `pnpm dev` (which uses 3220) beside it — start dev servers with the port flag below. 3221 is
the basemap tile service (never start another). Never use 3210, 3230–3239 or 55436 (another project).

```
pnpm exec next dev --hostname 127.0.0.1 --port 3243
pnpm typecheck && pnpm lint && pnpm test       # unit tests, no database
pnpm test:int                                   # *.int.test.ts: live pub (read) + deshmap_test (write)
E2E_PORT=3243 pnpm test:e2e                     # starts (or reuses) next dev on that port
E2E_PROD=1 E2E_PORT=3243 pnpm test:e2e          # against next build && next start
pnpm db:migrate                                 # deshmap; the int tests migrate deshmap_test themselves
```

Location agent sessions (docs/LOCATE.md, method 7): `pnpm loc:export --task site|multi|stretch`,
`pnpm loc:import` (whole folder: the orchestrator, draws the audit; `--file`: a reader, quiet),
`pnpm loc:disagreements`, `pnpm loc:gate --task site|stretch --backtest <table> [--record]`; dry runs on
`deshmap_test` with `--test-db --candidates loc_pilot.loc_candidate --dir loc-pilot` after `pnpm loc:pilot
[--backtest N]` (real items from `pub`, read-only; `loc_pilot.loc_backtest` = works with a typed pin) and
`pnpm loc:synthetic --dir loc-pilot` (made-up answers).

AI text (docs/AI.md): `pnpm ai:export` / `pnpm ai:import` (session path: queue files answered by
agent sessions), `pnpm ai:worker [--dry-run]` (API path; needs `ANTHROPIC_API_KEY` and
`DESHMAP_AI_CAP_USD`). A script run with `tsx` that imports `src/lib/data` (whose `server-only`
marker only Next.js and vitest resolve) loads `--import ./worker/ai/node-hooks.mjs`, as these do.

Network step 1's e2e (`playwright.config.ts`): with `E2E_NET1=1` the dev server gets
`DESHMAP_NET_PAGES_FEED=on` and only `e2e/net1-*.spec.ts` runs (not `net1-off`); without it the
switch is forced off, those are skipped, and `e2e/net1-off.spec.ts` checks that nothing a visitor
sees has changed. Use an `E2E_PORT` of its own: a reused server may have the other setting. Each
test context sends its own `x-real-ip` (`e2e/fixtures.ts`, `testIp()`), so one full run does not
use up a rate limit (`feed:ip` is 200 in 10 minutes) for the next.

Network step 2's e2e: `E2E_NET2=1` turns both network switches on and runs only `e2e/net2-*.spec.ts`
but `net2-off`, with a random contact key, the `file` and `screen` senders and a fake Facebook; without
it `net2-off.spec.ts` runs with the sign-up switch off. Details and the rule about `app.send_count`:
"Sign-up (network step 2)", "Tests".

Integration tests write only to `deshmap_test` (`src/test/db.ts` `testSql()`), which
`src/test/int-setup.ts` migrates before they run. `pub` may be swapped by a nightly build while
you work: a "relation does not exist" error goes away after a minute.

## Performance budget (measured 9 Dec 2026, `next start`)

JS on `/`: 154.8 KB gzip in 9 files without the `noModule` polyfill (budget 170 KB; 153.3 KB
before this foundation); 156.4 KB with the search overlay (the search session, same method).
Follow/offline, measured against the foundation's build with one script (zlib level 9, every
`<script src>` but `noModule`): `/` 151.6 → 152.5 KB JS, HTML 11.0 → 12.6 KB gzip (the follow and
offline words, the offline saver); `/following` 161.6 KB JS, 7.9 KB HTML; a place page 185.5 →
189.1 KB JS (the follow button and the bell link). HTML of `/`: 58 KB, 11.2 KB gzip (the client
messages are in it). A place
page loads 189 KB gzip of JS (the feed's client components), HTML 21.8 KB gzip.
Network step 2 (24–25 Dec 2026, prod build, every `<script src>`, gzip -9): `/` 169.5 KB of 170
(173,579 B after the position screens; 169.2–169.4 with the switch off and on, card by card; the Join button is in
the lazy feed chunk, the sheet, the ways list's add form, the area chooser, the delete panel and the
"here now" sender in chunks of their own); `/me` for a member 163.4 → 172.6 KB (`WaysPanel`,
`ways-client`, `AreaRow`, `PositionRow`, the `DeleteAccount` stub). **`/` has 0.5 KB left.** `e2e/map-budget.spec.ts` runs
unchanged with the switch on.

After the map session (the feed now renders on `/`): **JS on `/` 167.9 KB gzip in 9 files** —
200.6 KB before zod was kept out of the browser (`filter-params.ts`, `feed-url.ts`) and the layers
panel and place picker were loaded on demand; `e2e/map-budget.spec.ts` fails above 170 KB (production
runs only). HTML of `/` (the country's feed): 187 KB, 26 KB gzip. Warm pages under `next start`: `/`
33 ms, a place 20–25 ms, a work preview 13 ms. Tiles: a cut 2–35 ms (busiest: zoom-7 and zoom-8
upazila tiles, 25–34 ms on a machine at load 30–50), then about 0 ms from memory; the very first
tile after a start or a data change waits about 0.7–0.9 s for the counts to load. Tiles leave
`next start` uncompressed (Next strips a route's `content-encoding`) as `application/x-protobuf`,
a type Cloudflare (the tunnel in front of the site) compresses by default; it does not compress
`application/vnd.mapbox-vector-tile` (review round 2). The busiest place tiles are 50–67 KB raw,
32–35 KB gzipped. Not measured through the tunnel yet (no public hostname during the preview).
"Near me" downloads 18 KB + about 17 KB (gzip) for a typical district, after the button is pressed.

With the full place, firm and office pages (same method, place/firm/office session): JS 187 KB
gzip on a place page, 186 KB on a firm or office page (the year chart is the only new client
code); HTML of a place page 32 KB gzip (a union) to 55 KB (Dhaka district: the figures, the small
maps and the first feed cards, each in markup and in the RSC payload), firm 44–56 KB, office 41 KB.
Warm pages answer in 30–130 ms; a cold process sends the first byte in 0.1–0.6 s and the
streamed firm/office lists after the times given under "Place, firm and office page figures".

**After integration (all eight features merged, 9 Dec 2026, same method, `next start`).** Merged as
they were, the map route loaded **175.1 KB** of JS: each feature's few KB (search overlay, the
offline saver, the real follow and share buttons on the place sheet, the follow store behind the
bell) landed in first-load chunks, because Turbopack groups a route's client components into
shared chunks whether or not the first view renders them, and `next/dynamic` in a server component
did not split them. Now `src/components/shell/HomeSheetLazy.tsx` (a client module) imports the place
sheet's follow and share buttons dynamically (still server-rendered when shown) and the bell
client-only, and `HomeShell` loads the search overlay client-side after the page starts. Measured:

| Page | JS (gzip, files) | HTML (gzip) |
|---|---|---|
| `/` (country) | **168.8 KB**, 9 — budget 170, only 1.2 KB to spare | 28.4 KB |
| `/?place=U-166` (Kapasia's sheet) | 168.8 KB, 9 (+ the buttons' chunk, loaded as it renders) | 26.6 KB |
| `/w/C-520801` | 154.8 KB, 8 | 40.2 KB |
| `/place/gazipur-kapasia` | 163.0 KB, 9 | 54.5 KB |

The next thing added to the map route must pay for itself: load it on demand, or find the bytes.

**Live map (X1, 10 Dec 2026, same method, `next start`, measured with every `<script src>` but
`noModule`, gzip -9).** Before: the deployed preview (round 1 as deployed, the same first-load code
as main at 6c65792) loads **174,075 bytes = 170.0 KB in 11 files**, five bytes under the budget (the
168.8 KB above is older). The live map loaded naively put it at 170.6 KB. Paid for by: the live code
in its own chunk (`LiveLayer`, loaded on the first press or at idle), its reactions to a fix in that
chunk too, `askCompass` and the flag's writer out of `start.ts`, `useNearMe`/`near-me-locate.ts`
gone, the button's filled and ringed states in `globals.css` (`[data-live]`) instead of class lists,
and the one arrow icon (`Navigation`) on the button, the country sheet's button and its line (was
`LocateFixed` there). After: **174,080 bytes = 170.0 KB in 11 files: exactly the budget,
`e2e/map-budget.spec.ts` passes with no byte to spare.** Whatever comes next on the map route (the
three-pane shell, X3) must load on demand or find bytes first.

**Stage 1 integration (11 Dec 2026, same method).** X1 merged with L1 and R1 measured **174,357
bytes = 170.3 KB**, over the budget: R1's record-id table (seventeen prefixes and their key shapes in
`src/lib/ids`) reached the first load through the shared ids module, though no first-load code
parses a record id. `parseRecordId` and its table moved to `src/lib/ids/record.ts`. After: **173,880
bytes = 169.8 KB in 11 files** on `/` and on `/?place=U-153`, 200 bytes to spare.

**Three panes and stories (X3, 11 Dec 2026, same method, `next start`, one build of the `x-phone`
branch).** Main before: **174,022 bytes** on `/` (58 bytes to spare: r1-fixes had moved it since the
stage-1 note above). What it cost: the rail is server HTML (0 bytes of JS); `Panes`, the stories pane,
the story viewer and the camera placeholder load on demand. Measured on the way: **a function
imported by a server component from a `'use client'` module** (`headlineTransition` from
`StoryCard.tsx`) put the story's client code into the map route's shared chunks (+113 bytes) and
would not have worked on the server anyway (it becomes a client reference): pure helpers live in
plain modules (`story-nav.ts`). The root layout's `story` slot alone changed nothing (174,022).
With everything: **173,357 bytes = 169.3 KB in 10 files** on `/`, `/?place=U-153` and
`/?place=U-153&pane=stories` (Turbopack regrouped the shell's chunks: one file fewer), **723 bytes to
spare**; `map-budget.spec.ts` logs 169.3 KB. The HTML of `/` grew from 32.7 to 34.0 KB gzip (the
rail's three icons and words, in the HTML and in the RSC payload). The grouping is Turbopack's
and can move by a few hundred bytes with any change to the map route's client modules: measure.

**Camera view (X2, 11 Dec 2026, same method, `next start`, the `x-phone` branch).** The camera pane
loads on demand; the map route's first load changed only by `selectPlace` handed to `Panes` and a
`formatMonthYear` in `src/lib/format`. Measured by `map-budget.spec.ts`: **168.9 KB in 10 files**
(169.3 before: Turbopack's grouping moved it down). The pane, when first opened: its chunk 9.4 KB
gzip, the sensors chunk 4.3 KB (shared with the live layer), then the near-me outline files and one
to four `cards` tiles.

**Legal pages (card 8a, 20 Dec 2026, same method, `next start`).** Main before: **169.1 KB in 10
files** on `/`. Adding `/privacy` and `/terms` alone put it at 170.6 KB in 11 files, with almost no
new code on `/`: one more `PageFrame` route made Turbopack split the map route's 55 KB app chunk in
two (a dummy route did the same, 170.4 KB), and the split costs about 1.5 KB of gzip. Paid for by:
the map credits rendered on the server (`attribution`, above) and `MapLegend` loaded with
`next/dynamic` (it renders nothing until the map has a tier, so the first paint is the same).
After: **169.1 KB in 11 files** on `/`. Turbopack's `minChunkSize` (30000 or 50000) also brought `/`
under the budget but duplicated shared code across routes (+18–20 KB over a six-page visit), so the
default stays.

**Network step 1 (24 Dec 2026, a production build at `c31a02c`, the step's switch on).** First-load
JS of `/` **169.1 KB gzip** and of `/?place=U-166&pane=stories` **169.1 KB**: budget 170, so about
**0.9 KB to spare**. The Feed pane, Now, Pages to follow and their words load with the pane
(`FeedPane` inside `Panes`, `now` not in `CLIENT_NAMESPACES`); the server's first Now page
(`NowFirst`) is HTML with the sheet's lazy Follow and Share buttons, so it adds no first-load
script. The next thing on the map route must still load on demand or find bytes first.
