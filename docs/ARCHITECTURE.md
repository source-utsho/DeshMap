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
| `src/app/search`, `src/components/search` | search page and overlay | search (3244) |
| `src/app/data`, `src/app/api/v1` | open data, public API | open data (3245) |
| `src/app/{contribute,me,admin}`, `src/components/contrib` | contributions, sign-in, moderation | contributions (3246) |
| `src/app/following`, `src/app/api/{follow,push}`, `src/components/{follow,offline}`, `src/lib/{follow,push,offline}`, `public/sw.js`, `worker/` (job loop, alerts) | follow, alerts, offline, install, read aloud ("Follow, alerts and offline" below) | follow/offline (3247) |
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
| `search(q, { limit })` | `{ exact, places, works, firms, offices }`: a record id or tender number → `exact`; places by prefix of any spelling (`dm_norm`); works by whole words, firms and offices by words with a prefix last word. Basic: the search session owns ranking |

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
| `search/SearchOverlay` | client | `{ open, onClose, initialQuery?, onPlaceSelect?(place: { placeId, slug }) }` | search | input; Enter → `/search?q=`; Escape closes; opened by the map's search pill (wired in `HomeShell`, focus returns to the pill) |
| `follow/FollowButton` | client | `{ kind: 'place'\|'work'\|'firm', id, className? }` (id: place id, the work's record id, firm id) | follow | **working**: a toggle (`aria-pressed`), the list on the device |
| `offline/ReadAloud` | client | `{ text, className? }`; `workSpeechText(card, lang, headline)` in `src/lib/offline/speech.ts` | follow/offline | **working**: browser speech, bn-BD voice first; hidden with no voice; on the work page |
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
  hashes; `pruneRateLimits()` for the worker. Buckets in use: `feed:ip` (600 / 600 s),
  `follow:ip` (300 / 600 s), `follow:updates:ip` (120 / 600 s), `push:ip` (30 / h),
  `push:test:ip` (20 / h), `push:test:identity` (5 / h). Name new ones `<feature>:<what>`
  (`contrib:ip`, `contrib:identity`, `api:ip`).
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

## Follow, alerts and offline

**Follows live on the device.** `src/lib/follow/device.ts` keeps them in `localStorage`
(`dm-follow-v1`: items newest first, what was seen of each at the last visit, a queue of changes
for the server); every tab sees a change at once. Rules are pure functions with tests
(`state.ts`, `news.ts`, `view.ts`, `types.ts`). Ids are canonical (`normaliseFollowId`): a place
id (never a slug), a record id, a firm id. At most 200 per device.

**The server keeps a list only when it must**: a device that turned on alerts (the worker needs to
know what to watch), or — once the contributions feature has accounts — a signed-in person.
`app.follow` is keyed by `identity_id` with a nullable `account_id`. For the accounts session:
replace `accountIdOf()` in `src/lib/follow/owner.ts` with your lookup and call
`linkIdentityFollows(db, identityId, accountId)` at sign-in; `listFollows`/`applyFollowOps`
already treat an account's rows as one list across its devices (tested in `store.int.test.ts`).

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
shown offline with its time.

**Push.** VAPID keys come from `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (optional `VAPID_SUBJECT`,
else `DESHMAP_ORIGIN`); without them push is off everywhere and says so. Endpoints are accepted
only on the browsers' push services, over https (`src/lib/push/endpoint.ts`); tests name their own
with `DESHMAP_PUSH_TEST_HOSTS`. Messages are built by `src/lib/push/digest.ts` in the language
the device subscribed in and sent with web-push's encryption over `fetch` (no redirects).

**The worker** (`pnpm worker`, `worker/index.ts`): a loop that every minute asks each job in
`worker/jobs/index.ts` whether it is due (`--once`, `--force <job>`). `alerts` runs once after
each refresh of `pub` (`pub.build_info.built_at` or a new `pub.load_log` row): it looks at every
target a device with alerts follows (`app.watch_target`, `app.watch_seen`; a first look or a look
after 7 days only remembers), writes what is new to `app.follow_event`, and sends each follower one
digest per item, at most one in 24 hours (`app.push_log`, whose unique index also allows only one
per Dhaka day). `housekeeping` prunes rate limits, events (30 days), the push log (180 days) and
seen items (30 days after they leave the current set). Other features add their job to `JOBS`.

**Offline** (`public/sw.js`, `src/lib/offline`, `src/components/offline`):
- Pages are saved as they load, stamped `x-dm-saved-at` and `x-dm-title`. A page reached by a link
  inside the app never loads as a page, so `OfflineSaver` (in `Providers`) asks the worker to save
  it (`dm-save-page`). `/api/feed` answers are kept too (network first).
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
| 100–149 | contributions and accounts |
| 150–199 | follow and push: `150_follow_push.sql` = `app.follow`, `app.push_subscription`, `app.watch_target`, `app.watch_seen`, `app.follow_event`, `app.push_log`, `app.job_state` |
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
before this foundation). Follow/offline, measured against the foundation's build with one script
(zlib level 9, every `<script src>` but `noModule`): `/` 151.6 → 152.5 KB JS, HTML 11.0 → 12.6 KB
gzip (the follow and offline words, the offline saver); `/following` 161.6 KB JS, 7.9 KB HTML; a
place page 185.5 → 189.1 KB JS (the follow button and the bell link). HTML of `/`: 58 KB, 11.2 KB gzip (the client messages are in it). A place
page loads 189 KB gzip of JS (the feed's client components), HTML 21.8 KB gzip.
