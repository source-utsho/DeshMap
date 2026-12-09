# DeshMap architecture

How the code is put together, and the contracts that let several sessions build features at the
same time without editing each other's files. Read with `docs/SPEC.md` (what), `docs/DATA.md`
(the `pub` tables) and `docs/DESIGN.md` (how it looks).

## Module map

| Path | What | Owner |
|---|---|---|
| `src/proxy.ts`, `src/lib/security` | request gate (preview key), CSP nonce, `?lang=` | shell |
| `src/app/layout.tsx` | language, theme, the messages sent to the browser | foundation |
| `src/app/page.tsx`, `src/components/shell/HomeShell.tsx`, `src/components/map`, `src/lib/map` | the map route: map, sheet, search pill, near-me, layers | map (3241) |
| `src/app/w/[recordId]`, `src/components/work/*` (not `WorkCard`) | work page | work (3242) |
| `src/app/{place,firm,office}/…` | place, firm and office pages | place/firm/office (3243) |
| `src/app/search`, `src/app/api/search`, `src/components/search`, `src/lib/search` | search: the overlay, `/search`, `/api/search` ("Search" below) | search (3244) |
| `src/app/data`, `src/app/api/v1` | open data, public API | open data (3245) |
| `src/app/{contribute,me,admin}`, `src/components/contrib` | contributions, sign-in, moderation | contributions (3246) |
| `src/app/following`, `src/components/follow`, `public/sw.js`, `src/lib/offline` | follow, push, offline | follow/offline (3247) |
| `src/components/ai`, `worker/` (AI text) | "what this means" | AI text (3248) |
| `src/components/share` | share button and card | share |
| `src/app/{about,corrections}` | about, corrections | to be assigned |
| `src/lib/data` | **the data layer**: every read of `pub` | foundation |
| `src/lib/http`, `src/lib/ids`, `src/lib/identity` | route helpers, ids, device identity | foundation |
| `src/lib/i18n` | languages, glossary, message catalog | foundation (each namespace: its feature) |
| `src/components/ui` | the UI kit (`/styleguide`) | shell |
| `src/components/work/WorkCard.tsx`, `src/components/feed` | work card, feed sections, infinite list | foundation |
| `src/components/shell/PageFrame.tsx` | frame of every page that is not the map | foundation |
| `src/lib/format`, `src/lib/design`, `src/lib/theme` | numbers/dates, colour tokens, theme | shell |
| `db/migrations` | `app` schema, by number range (below) | each feature in its range |
| `etl/` | builds `pub` from the warehouse | data |

A feature changes files it owns. A shared file (`HomeShell`, `globals.css`, the UI kit, the data
layer, the message index) changes only through its owner; ask in your handoff when you need it.

## Request flow

`src/proxy.ts` (gate, CSP, `?lang=`) → `src/app/layout.tsx` (reads language and theme, sends the
`CLIENT_NAMESPACES` messages to `Providers`) → a page (server component) → `src/lib/data` →
Postgres `pub` (read only). Client islands get words from `useI18n()`, data as props, more pages
from `/api/feed`. State-changing requests (features to come) go through `src/lib/http`
(same-origin, rate limit) and `src/lib/identity`.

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
`sections.ts`, `key-date.ts`, `feed-source.ts`.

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
| `search(q, { limit })` | `{ exact, places, works, firms, offices }`: a record id or tender number → `exact`; places by prefix of any spelling (`dm_norm`); works by whole words, firms and offices by words with a prefix last word. The basic search the foundation started with; the product's search is `src/lib/search/server.ts` ("Search" below), and a new caller (the public `/api/v1/search`) should use that one |

`memo.ts` keeps slow aggregates in process memory keyed by `pub.build_info.built_at`.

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
(`feed:ip`, 600 per 10 min). `Cache-Control: private, max-age=60` — never shared while the preview
gate is on. Not the public API (`/api/v1`, open-data session).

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
  query; rate limited `search:ip` (1,800 per 10 min: every keystroke is a request, and many phones
  share one address); `Cache-Control: private, max-age=60`; `Server-Timing: search;dur=`.
- **The overlay** (`SearchOverlay`, the slot): full screen on a phone, a 34 rem panel dropping from
  the pill over a dimmed map from 1024 px. Its results panel (`SearchPanel.tsx`, 6.4 KB gzip) is
  loaded when the page is idle, never with the map. WAI-ARIA combobox (the input keeps focus,
  arrows move `aria-activedescendant`, Enter opens the active option, else the work a tender number
  names, else `/search?q=`); Enter and arrows are left to the keyboard while a phonetic keyboard is
  composing (`isComposing`, key 229); Escape, the back arrow and **the phone's back button** close
  it (it pushes one history entry; choosing a result replaces it, so back returns to the map).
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

## Shared UI

| Component | Kind | Props |
|---|---|---|
| `work/WorkCard` | renders on both sides (no hooks) | `{ work: WorkCardData, lang, headingLevel?: 'h2'\|'h3', now? }`; `workHeadline(work, lang)` |
| `feed/WorkList` | client | `{ source: FeedSource, initial, nextCursor, pageSize?, headingLevel?, auto? }` — infinite scroll (IntersectionObserver, 600 px ahead), "Show more", skeletons, retry |
| `feed/FeedSection` | client | `{ placeId, section: FeedSection, filters?, fiscalYear }` |
| `feed/FeedSections` | client | `{ feed: PlaceFeed }` — the whole feed, with the empty state |
| `feed/FeedSkeleton`, `FeedSectionSkeleton` | either | for Suspense fallbacks |
| `shell/PageFrame` | server | `{ stub?, width?: 'page'\|'wide' }` — bar with the way back to the map, language link, offline notice |

The UI kit (`src/components/ui`) and all of the above are on `/styleguide`.

## Slots

Final props, stub bodies. Replace the body in your own file; do not change the props without
saying so in your handoff (other pages already render them).

| Slot | Kind | Props | Owner | Stub does |
|---|---|---|---|---|
| `search/SearchOverlay` | client | `{ open, onClose, initialQuery?, onPlaceSelect?(place: { placeId, slug }) }` | search | **built** ("Search" above). With `onPlaceSelect`, choosing a place calls it (the map can fly there) instead of opening the place page; `HomeShell` does not pass it yet |
| `follow/FollowButton` | client | `{ kind: 'place'\|'work'\|'firm', id, className? }` (id: place id, the work's record id, firm id) | follow | toast "coming soon" |
| `share/ShareButton` | client | `{ kind: 'place'\|'work'\|'firm'\|'office', id, title, className? }` | share | native share sheet, else copies the link |
| `contrib/ContributeEntry` | server | `{ recordId, className? }` | contributions | link to `/contribute/[recordId]` |
| `contrib/CitizenMedia` | server | `{ workId, className? }` | contributions | renders nothing |
| `ai/AiExplanation` | server | `{ recordId, className? }` | AI text | renders nothing |
| `work/IndicatorList` | server | `{ indicators: WorkIndicator[], sourceUrls?: Record<recordId, url>, className? }` | work | working: fact + numbers, rule, disclaimer, source link |

Route stubs (each marked `ROUTE STUB — owner …` at the top, using `PageFrame stub` and real data
where trivial): `/w/[recordId]`, `/place/[placeId]` (id or slug; a place that is not current
redirects to its successor), `/firm/[firmId]`, `/office/[officeId]`, `/search`, `/following`,
`/me`, `/contribute/[recordId]`, `/admin`, `/data`, `/about`, `/corrections`.

## i18n (`src/lib/i18n`)

- One message file per namespace and language: `messages/bn/<ns>.ts` (the source: `as const`,
  plain strings) and `messages/en/<ns>.ts` (`Translation<typeof source>`: every Bangla key, an
  English message may be `{ one, other }` chosen by `n`). Keys are `<ns>.<key>`:
  `t('feed.section.under_way')`, `t('common.count.works', { n })`. A key with placeholders does not
  compile without its values. `messages/index.ts` lists every namespace already: **add words only
  to your own namespace's two files**; nobody edits the index.
- Namespaces and owners: `common` (foundation), `map` (map), `feed` (foundation), `work` (work),
  `place`, `firm`, `office` (place/firm/office), `search` (search), `data` (open data), `contrib`,
  `admin` (contributions), `follow`, `offline` (follow/offline), `share` (share), `ai` (AI text),
  `about` (about/corrections).
- Server: `const { lang, t } = await getT()` (`@/lib/i18n/server`). Client: `useI18n()`
  (`@/components/providers/I18nProvider`). Fixed language (worker, offline page):
  `t(lang, key)` from `@/lib/i18n/messages`.
- **The catalog is never bundled.** The browser gets only the request's language and only
  `CLIENT_NAMESPACES` (`common, map, feed, search, follow, share, offline`), as props from the root
  layout (about 2.6 KB gzip of HTML today). A client component that needs another namespace is
  wrapped in `<ClientMessages namespaces={['contrib']}>` by its server page. A key whose namespace
  was not sent renders as the key and logs a console error (the e2e tests fail on it).
- `@/lib/i18n` (light, anywhere): languages, the **glossary** (stages incl. `completion_unpublished`,
  precision badges, work types, indicators, place tiers, value and record kinds, language names,
  stage date labels, `uiWord()` for the few words of components that render on both sides) and
  `placeName(place, lang, 'plain' | 'of' | 'in')` — "কাপাসিয়া উপজেলার", "ঢাকা বিভাগে".
- Long prose (the open-data guide, about) goes in a server-only content module of its route, not
  in a namespace.

## Server helpers

- `src/lib/http`: `json(data, { status, cache })` (default `no-store`), `problem(status, type,
  title, detail)` and `badRequest` / `forbidden` / `notFound` / `tooManyRequests(retryAfter)`
  (RFC 9457), `isSameOrigin(request)` / `requireSameOrigin(request)` for every non-GET request
  (Origin against `DESHMAP_ORIGIN`, else the forwarded host; `Sec-Fetch-Site` when Origin is
  missing; neither → refused), `clientIp(headers)` (`CF-Connecting-IP`, `X-Real-IP`, first
  `X-Forwarded-For`; the app listens on 127.0.0.1 behind the tunnel, so these are the proxy's),
  `ipKey(ip)` (IPv6 by /64), `readJson(request, zodSchema, maxBytes = 16 KB)`.
- `src/lib/http/rate-limit.ts`: `rateLimit({ bucket, key, limit, windowSec }, db?)` → `{ allowed,
  remaining, resetAt, retryAfterSec }`, fixed windows in `app.rate_limit`, keys stored as keyed
  hashes; `pruneRateLimits()` for the worker. Buckets in use: `feed:ip` (600 / 600 s), `search:ip` (1,800 / 600 s). Name new
  ones `<feature>:<what>` (`contrib:ip`, `contrib:identity`, `api:ip`).
- `src/lib/ids`: `parseRecordId` (T/C/P numeric, L 12 hex, G UUID; forgives case, spaces, Bangla
  digits), `formatRecordId`, `parseNumericId` (firm/office/work ids as strings), `parsePlaceRef`
  (id vs slug), `slugify`, `workPath` / `placePath` / `firmPath` / `officePath`.
- `src/lib/identity`: anonymous device identity — `currentIdentity()` (read-only, server
  components), `ensureIdentity()` (route handlers and server actions only: creates the
  `app.identity` row on first use and sets the cookie `dm_id` = `<22-char id>.<HMAC-SHA256>` with
  `DESHMAP_SESSION_KEY`, httpOnly, SameSite=Lax, Secure on https, 400 days). Call it after the
  same-origin check and the IP rate limit. A blocked identity (`blocked_at`) is returned as such;
  refuse the action. `token.ts` (`sign`, `verifySigned`, purpose-bound) is for the auth session's
  own tokens too.

## `app` schema and migrations

`db/migrations/NNN_name.sql`, applied in order by `pnpm db:migrate` (recorded in
`app.schema_migration`); never edit an applied file. Each feature works in its own range, so
parallel branches never collide:

| Range | Feature |
|---|---|
| 010–099 | shared base (foundation): `010_app_base.sql` = `app.identity`, `app.rate_limit` |
| 100–149 | contributions and accounts |
| 150–199 | follow and push |
| 200–249 | AI text |
| 250–299 | open data |

`app` tables refer to works by `record_id` (stable), never by a `pub` key, and never with a
foreign key into `pub` (the nightly swap refuses to run then).

## Development

Settings: `set -a; . ~/services/deshmap/deshmap.env; set +a` (never print or commit them).

Dev ports — one per session, so worktrees run side by side: **3241** map, **3242** work,
**3243** place/firm/office, **3244** search, **3245** open data, **3246** contributions,
**3247** follow/offline, **3248** AI. 3220 is the default `pnpm dev`; 3221 is the basemap tile
service (never start another). Never use 3210, 3230–3239 or 55436 (another project).

```
pnpm exec next dev --hostname 127.0.0.1 --port 3243
pnpm typecheck && pnpm lint && pnpm test       # unit tests, no database
pnpm test:int                                   # *.int.test.ts: live pub (read) + deshmap_test (write)
E2E_PORT=3243 pnpm test:e2e                     # starts (or reuses) next dev on that port
E2E_PROD=1 E2E_PORT=3243 pnpm test:e2e          # against next build && next start
pnpm db:migrate                                 # deshmap; the int tests migrate deshmap_test themselves
```

Integration tests write only to `deshmap_test` (`src/test/db.ts` `testSql()`), which
`src/test/int-setup.ts` migrates before they run. `pub` may be swapped by a nightly build while
you work: a "relation does not exist" error goes away after a minute.

## Performance budget (measured 9 Dec 2026, `next start`)

JS on `/`: 154.8 KB gzip in 9 files without the `noModule` polyfill (budget 170 KB; 153.3 KB
before this foundation); 156.4 KB with the search overlay (the search session, same method). HTML of `/`: 58 KB, 11.2 KB gzip (the client messages are in it). A place
page loads 189 KB gzip of JS (the feed's client components), HTML 21.8 KB gzip.
