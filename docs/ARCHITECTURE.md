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
| `follow/FollowButton` | client | `{ kind: 'place'\|'work'\|'firm', id, className? }` (id: place id, the work's record id, firm id) | follow | toast "coming soon" |
| `share/ShareButton` | client | `{ kind: 'place'\|'work'\|'firm'\|'office', id, title, className? }` | share | native share sheet, else copies the link |
| `contrib/ContributeEntry` | server | `{ recordId, className? }` | contributions | **filled**: three links (photos, pin, report) to `/contribute/[recordId]?add=` |
| `contrib/CitizenMedia` | server | `{ workId, className? }` | contributions | **filled**: approved photos (gallery), the approved pin, approved reports; the viewer's own waiting items; nothing when empty |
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
  hashes; `pruneRateLimits()` for the worker. Buckets in use: `feed:ip` (600 / 600 s); the
  contributions feature's, all in `src/lib/contrib/limits.ts`: `contrib:ip` 30/h,
  `contrib:identity` 12/h, `contrib:identity:day` 40/day, `media:upload:ip` 60/h,
  `media:upload:identity` 30/h, `media:ip` 1,200/10 min (reading photos), `auth:ip` 40/10 min,
  `admin:signin:ip` 8/15 min, `admin:ip` 600/10 min. Name new ones `<feature>:<what>`
  (`api:ip`).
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

## Contributions, accounts and moderation (as built)

docs/SPEC.md §8. Code: `src/lib/auth` (passkeys, sessions, the console's key), `src/lib/contrib`
(rules, photos, the store), routes under `src/app/{contribute,me,admin}` and
`src/app/api/{auth,contrib,admin,media}`, components in `src/components/{contrib,admin}`, words in
the `contrib` and `admin` namespaces.

**Who someone is.** The device identity (`dm_id`, foundation) is the author of everything sent,
signed in or not. An account (`app.account`: display name + passkeys, no phone, e-mail or
password) is recorded beside it on each contribution; signing in adopts the device's earlier
contributions. `dm_session` = signed random token, only its SHA-256 is stored (`app.session`, 180
days, with the device identity it was started on); signing out deletes the row **and the device cookie**, so a passed-on phone stops showing
the last owner's items. Passkeys (`@simplewebauthn/server` 14): discoverable (`residentKey:
required`), user verification preferred, attestation none; relying party = `DESHMAP_ORIGIN`'s host
(else the request's host: develop on `http://localhost:<port>`, browsers refuse an IP as a
passkey domain). A challenge lives five minutes in `app.auth_challenge`, its id in a signed
`dm_webauthn` cookie (path `/api/auth`, SameSite Strict) and is deleted on first use. The last
passkey of an account cannot be removed.

**What can be sent** (`src/lib/contrib/rules.ts`, unit-tested): one kind per submission —
`pin` (lng/lat inside Bangladesh, put down or looked at from zoom ≥ 15), `photos` (1–4 uploads of
this device, each tagged before/during/after; the tag is preset from the work's stage), `report`
(one of six categories + 1–500 letters counted as grapheme clusters, NFC, control and bidi
characters removed). At most 20 items waiting per author, 8 uploads not yet sent per device.
`POST /api/contrib` → 201 `{ id, status: 'pending' }`; `DELETE /api/contrib/<id>` withdraws one
of the author's own waiting items. Refusals are RFC 9457 problems whose `type` the pages map to
words (`no_such_work`, `zoom_in`, `outside_bangladesh`, `report_too_long`, `empty_report`,
`photos_not_found`, `too_many_pending`, `blocked`, `rate_limited`, …).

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
down → everyone, `public, max-age=31536000, immutable` (`private, …` while the preview key is
set); anything else → only its author and moderators, `private, no-store`; otherwise 404. Always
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
lies in the place the records name (`pointVersusPlace`) and which union/upazila it falls in.

**Approved pins are P1 places** (`app.citizen_place`: record id, lng/lat, the union / upazila /
district it falls in on `pub.place` when approved; removed again when the pin is taken down).
`getWork()` (data layer) adds them to `places` with `source: 'citizen'`, `evidence:
'citizen_pin'`, and `bestPrecision` 1. The map tiles and place feeds do not read them yet
(`citizenPlacesForRecords`, `citizenPlacesForWork` in `src/lib/contrib` are the way in).

**Reads of `pub` outside the data layer** (`src/lib/contrib/places.ts`, candidates to move):
`placeAtPoint`, `pointVersusPlace`, `memberRecordIds(workId)`, `workSummaries(recordIds)`.

**Housekeeping for the worker** (not scheduled yet): `purgeMedia()` (uploads never sent after a
day; files of withdrawn/rejected/removed items and taken-down photos after 30 days; rows of sent
items stay), `pruneSessions()` (expired sessions, console sessions, challenges).

## `app` schema and migrations

`db/migrations/NNN_name.sql`, applied in order by `pnpm db:migrate` (recorded in
`app.schema_migration`); never edit an applied file. Each feature works in its own range, so
parallel branches never collide:

| Range | Feature |
|---|---|
| 010–099 | shared base (foundation): `010_app_base.sql` = `app.identity`, `app.rate_limit` |
| 100–149 | contributions and accounts: `100_accounts.sql` = `account`, `passkey`, `session`, `auth_challenge`, `admin_session`; `101_session_identity.sql` = `session.identity_id`; `110_contributions.sql` = `contribution`, `media`, `citizen_place`, `moderation_log` |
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
before this foundation). HTML of `/`: 58 KB, 11.2 KB gzip (the client messages are in it). A place
page loads 189 KB gzip of JS (the feed's client components), HTML 21.8 KB gzip.
