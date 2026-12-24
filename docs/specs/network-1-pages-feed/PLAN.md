# Network step 1: pages and feed — PLAN

Plan for [SPEC.md](SPEC.md). Written 24 Dec 2026 from the code on `main` (5977ede) and read-only
timings on the live database (pub built 24 Dec 2026 14:02 UTC). Words: "Now" is the new feed view,
"the switch" is `DESHMAP_NET_PAGES_FEED`, "card" is one builder session.

## 1. What exists and is reused

| Need | Reuse | Where |
|---|---|---|
| Work cards (title, stage, money, office, firm, place, badge) | `loadCards`, `loadCardsAligned`, `WorkCardData` | `src/lib/data/card.ts`, `types.ts` |
| Stage as the feed shows it (`completion_unpublished`) | `FEED_STAGE_SQL` | `src/lib/data/works.ts` |
| Works of an office / a firm, with paging | `getWorksByOffice` (index `work_office`), `getWorksByFirm` (`work_firm`) | `works.ts` |
| Sealed cursors and a page cap | `sealCursor(raw, scope, depth)`, `openCursor`, `maxFeedPages`, `encodeCursor` | `cursor-seal.ts`, `cursor.ts` |
| Dhaka "today" | `feedClock(now).today` | `src/lib/data/sections.ts` |
| Memo until the next build | `memo(key, compute)`, `pubBuiltAt()` | `src/lib/data/memo.ts` |
| Hourly load detection | `max(built_at) from pub.build_info`, `max(finished_at) from pub.load_log` | `worker/jobs/index.ts` |
| Request limit, same-origin, JSON answers | `rateLimit`, `ipKey(clientIp())`, `requireSameOrigin`, `json(…, {cache})`, `readJson` | `src/lib/http/` |
| A follow list read and not stored | `/api/follow/updates` (POST, `private, no-store`, 256 KB) | `src/app/api/follow/updates/route.ts` |
| Follow kinds, ids, device store | `FOLLOW_KINDS`, `normaliseFollowId`, `followKey`, `MAX_FOLLOWS`, `followItem` | `src/lib/follow/types.ts`, `state.ts` |
| Server follows (alerts, accounts) | `applyFollowOps`, `listFollows`, `app.follow` | `src/lib/follow/store.ts`, migration 150 |
| What is new for a followed item | `followUpdates`, `recentContractsOf`, `openTendersOf`, `newIds` | `src/lib/follow/updates.ts`, `watch.ts`, `news.ts` |
| Follow / Share buttons | `FollowButton {kind,id}`, `ShareButton {kind,id,title}` | `src/components/follow/`, `share/` |
| Follow / Share without first-load JS on `/` | lazy `FollowButton`, `ShareButton`, `preloadPlaceActions()` | `src/components/shell/HomeSheetLazy.tsx` |
| Panes, rail, `?pane=stories` | `PaneRail`, `PANES`, `paneHref`, `Panes` (dialog on wide screens) | `src/components/shell/` |
| "All works" view | `StoriesPane` unchanged, `/api/stories` | `src/components/story/StoriesPane.tsx` |
| Top offices / firms of a place | `getTopOffices`, `getTopFirms` (by taka; Now needs by count) | `src/lib/data/places.ts` |
| Words | bn/en pairs per namespace, `CLIENT_NAMESPACES` | `src/lib/i18n/messages/` |
| e2e set-up | phone 360×740, desktop 1440×900, `E2E_PORT`, `reuseExistingServer` | `playwright.config.ts` |
| First-load budget | `e2e/map-budget.spec.ts` (≤ 170 KB gzip; 169.1 KB today) | |

## 2. Decisions

**a. Where "Now" gets its rows.** Choice: a request-time SQL query over `pub.work` and
`pub.work_place` in a new `src/lib/data/now.ts`. Places at district level and above, and the
country, are wrapped in `memoLive()` (new in `memo.ts`: key = build + latest `load_log.finished_at`
+ Dhaka day, re-read once a minute). One pass per scope: the scope's work ids (index
`work_place_<tier>_feed`, or `work_office`, `work_firm`), joined to `pub.work` by key, a lateral
VALUES of the three events, filtered to the window, grouped for folding, ordered, limit 51.
Measured warm: upazila (median size) 27–29 ms, the busiest city corporation 136 ms, the busiest
district 0.49–0.70 s (memo after the first visitor), the country 0.36 s (parallel scan), the
largest office 34–51 ms. Alternative weighed: a precomputed `pub.work_event` table built in `etl/`
(every query a few ms). Not chosen: it changes the pub build and the hourly load, which another
session owns; it stays the option if the district first-visit wait proves too long. A union of
three joins was also tried: 40–48 ms and 333 ms, slower.

**b. The rules as pure functions** in `src/lib/now/rules.ts`, each unit-tested:
`nowWindow(today, older)` → 30-day or 180-day bounds; `eventsOf(work, today)` → tender (Dhaka
date of `published_at`, not if stage is `cancelled`), signed (`signed_at`), due (`overdue = true`
and due date `greatest(planned_completion, status_end) < today`); every date `> today` dropped
(A7). `foldGroups(groups, max = 50)`: a group is (date, kind, office); more than 3 events → one fold
item, else its events one by one; stops at 50 items. `isThin(n30) = n30 < 5`; `widerReach(reach)`:
union → upazila → district → country. Alternative weighed: folding in SQL only. Not chosen: the
rules would be untestable without a database.

**c. "Following" without storing the list.** The "You follow" mark is decided on the device: each
item carries `recordId`, `officeId`, `firmId`, `placeIds` (union, upazila, district) and
`followMark(item, follows)` in `src/lib/now/follow-mark.ts` compares with the device store. The
"Following" chip POSTs the list to `/api/now/following` (same-origin, rate limit, `private,
no-store`, nothing written) as `/api/follow/updates` does. The server reads each target the cheap
way (work by key, office by `work_office`, firm by `work_firm`, place through the memoised place
query), merges, folds, pages. Alternative weighed: keep the list on the server for signed-in
people. Not chosen: A13 and SPEC §9 forbid it for others, and two paths would double the tests.

**d. The Feed pane.** The pane id stays `stories` (links and tests keep working). With the switch
on, the rail label is `t('now.rail')` (ফিড / Feed) and `Panes` renders a new lazy `FeedPane`
with two tabs: Now (new `NowView`) and All works (`StoriesPane`, not touched). With the switch off,
`Panes` renders `StoriesPane` exactly as today. The switch reaches `Panes` as a boolean prop
`network` from `page.tsx` through `HomeShell`. A25: Context7 (Next 16 docs) confirms a server
element passed as a prop into a client component is rendered on the server — but not inside a
`dynamic(…, {ssr:false})` tree, and `Panes` is one. So on a full load of `/?pane=stories`
`page.tsx` renders the first Now page as plain server HTML (`NowFirst`, links only) into a new
`HomeShell` prop `feedFirst`, which `HomeShell` shows in the pane's place until `Panes` mounts and
`FeedPane` takes over with the same data. Follow/Share on those items come from `HomeSheetLazy`.
Plain `/` gains nothing. Wide screens (A14): a server-HTML "Feed" link in the sheet panel, shown
from 1024 px (`hidden lg:inline-flex`), to `paneHref(here, 'stories')`, which `Panes` already opens
as a dialog. Alternative weighed: a separate `/feed` route. Not chosen: A1 wants Back to return to
the map, which the pane already does.

**e. Office follows end to end.** `FOLLOW_KINDS` gains `'office'`; `normaliseFollowId` for office
uses `parseNumericId` (as `getOffice`). Migration `160_follow_office.sql` widens only
`follow_kind_check`; `watch_target`, `follow_event` and `push_log` stay three kinds because push
for offices is out (§6). The alerts worker's `followers()` and `src/lib/push/digest.ts` skip
`kind = 'office'`. `followUpdates` gains an office branch: name and works from `pub.office`, new
tenders (published in 180 days) and newly signed contracts (signed in 180 days) by `work_office`
(41 ms for the largest office). `/following` gains an Offices group (`FollowedOffice`). The device
store and `/api/push` ops accept office through the shared zod schema. Alternative weighed: refuse
office ops on the server while the switch is off. Not chosen: no screen offers an office follow
while off, the widened check changes nothing a visitor sees, and one code path is simpler.

**f. Follower count.** `src/lib/follow/count.ts`: `followerCount(kind, id)` =
`count(distinct account_id) from app.follow where kind = $1 and target_id = $2 and account_id is
not null` (index `follow_target`; under 1 ms; 0 rows today). Pure `followerCountShown(n)` returns
null below 5. Read per page view, not memoised. Alternative weighed: a counter column kept by
trigger. Not chosen: a new write path for a number that is shown nowhere yet.

**g. One page header.** New server component `src/components/page/PageHeader.tsx`: kind label,
`h1` name, one facts line, Follow, Share, the record line (§5 words for office and firm; "made from
the public record" for place and work), the follower count when shown. Used by `/w/[recordId]`,
`/place/[placeId]` (inside `PlaceHeader`), `/firm/[firmId]`, `/office/[officeId]`. It replaces
only today's title block; the rest stays under it, in today's order (see card C4). Alternative
weighed: four similar headers. Not chosen: A15 says "the same header".

**h. Pages to follow.** `src/lib/data/suggest.ts`: `suggestFor(placeId)` = the upazila and its
district, the top 6 offices by works there, top 6 firms by contracts there, top 6 under-way works
by value there; each with its reason number. Measured: upazila 0.2–120 ms per list, busiest
district 0.42–0.47 s; wrapped in `memo` (build key; the numbers are whole-record counts). The
device filters out followed pages, shows 6, and fills a freed slot from the rest. "See all"
(A22) is a dialog in the pane grouped Places, Offices, Firms, Works, from the same answer.
Alternative weighed: national lists only. Not chosen: A20 asks for the feed's place.

**i. The switch.** `DESHMAP_NET_PAGES_FEED`, read only on the server by `netPagesFeed()` in new
`src/lib/switches.ts` (exact `'on'` is on; anything else, or unset, is off). Why a module: one
place to read it and one unit test. What it hides is in §5. A24 is proved by the whole e2e run
with the switch off plus `e2e/net1-off.spec.ts`.

## 3. Data

| What | Detail |
|---|---|
| New migration | `db/migrations/160_follow_office.sql`: `alter table app.follow drop constraint follow_kind_check, add constraint follow_kind_check check (kind in ('place','work','firm','office'))`. Why: A19. Nothing else in `app` changes. Rehearse on scratch, then `migrate.py --apply --live` after deploy. |
| New tables | none |
| `pub` read | `pub.work` (`published_at`, `signed_at`, `planned_completion`, `status_end`, `overdue`, `stage`, `office_id`, `firm_id`, `value_taka`), `pub.work_place` (feed indexes), `pub.office`, `pub.firm`, `pub.place`, `pub.build_info`, `pub.load_log` |
| `pub` written | nothing; no `etl/` change |
| `app` read | `app.follow` (counts only) |
| Numbers (24 Dec) | 30 days: 10,893 works published (10,836 not cancelled), 13,868 signed, 202 due and overdue. 180 days: 43,641 / 56,989. Future-dated: 0 published, 1 signed |

Item sent to the client (`NowItem`): `{ key, event: 'tender'|'signed'|'due', date, card:
WorkCardData, officeId, firmId, placeIds }`. A fold: `{ key, event, date, officeId, officeName, n,
open: sealed }`. Only fields already on the work card (A5): no contact column is selected.

## 4. Routes and screens

| Route / screen | New or changed | Server / client |
|---|---|---|
| `GET /api/now?place=&reach=&older=&cursor=` | new; 404 while off | server; `feed:ip` bucket (200 / 600 s); sealed cursor scope `now:<place>:<reach>`; `private, max-age=60` |
| `GET /api/now?fold=<sealed>` | new; the works of one fold, ≤ 50 | server, same guards |
| `POST /api/now/following` | new; 404 while off | server; same-origin; bucket `now:following:ip` 120 / 600 s; body ≤ 256 KB; `private, no-store`; writes nothing |
| `GET /api/now/suggest?place=` | new; 404 while off | server; `feed:ip`; `private, max-age=300` |
| `/` rail | label ফিড / Feed when on | server HTML (`page.tsx` → `PaneRail`) |
| `/` pane `stories` | `FeedPane` (tabs Now, All works) when on | client, lazy inside `Panes` |
| `/?pane=stories` full load | first Now page as HTML (`NowFirst`) | server (A25) |
| `/` sheet panel, ≥ 1024 px | "Feed" link | server HTML |
| `/w`, `/place`, `/firm`, `/office` | `PageHeader` when on | server; buttons are the existing client ones |
| `/following` | Offices group | client (`FollowingView`) |

New components live in `src/components/now/` (`FeedPane`, `NowView`, `NowItemCard`, `NowFold`,
`ReachRow`, `NowFirst`, `Suggestions`, `SuggestAll`). `src/components/feed/` is the sheet's
existing feed and is not used for this. New words: namespace `now` (bn/en), loaded by `FeedPane`
itself (as `Panes` loads `story` today), not added to `CLIENT_NAMESPACES` (budget).

## 5. The switch

| | |
|---|---|
| Name | `DESHMAP_NET_PAGES_FEED` in `~/services/deshmap/deshmap.env`; `on` = on; default off |
| Read | `netPagesFeed()` in `src/lib/switches.ts`, server only (`import 'server-only'`); called in `src/app/page.tsx`, the four page routes, the `/api/now*` routes |
| Hidden while off | rail word stays গল্প; no `FeedPane`, Now, Following chip, Pages to follow; `/api/now*` answer 404; no wide-screen Feed link; old headers on the four pages; no follower count; no office Follow button anywhere |
| Not hidden | migration 160 and the `'office'` follow kind (no screen can reach them while off) |
| Proof of A24 | full e2e run with the switch unset passes with no test changed; `e2e/net1-off.spec.ts` asserts the old rail word, no Now tab, `/api/now` 404, `data-testid="page-header"` absent, no office Follow button |
| e2e with it on | `playwright.config.ts`: when `E2E_NET1=1`, `webServer.env` adds `DESHMAP_NET_PAGES_FEED: 'on'`, `testMatch` is `net1-*.spec.ts` minus `net1-off`; otherwise `net1-*` is ignored except `net1-off`. Run on its own `E2E_PORT` (reuseExistingServer would pick up an off server). |

Risk to check in C1: the pages read the switch at request time only if they are rendered per
request. They use `getT()` today; the builder confirms with a build log that none is static.

## 6. Cards

| Order | Card | Runs beside | Checks made true | About |
|---|---|---|---|---|
| 1 | C1 Switch, Now data and API | C2 | A3, A5, A7, A9, A10, A11, A13, A24, A26 | 0.5M |
| 1 | C2 Office follows | C1 | A19 | 0.4M |
| 2 | C3 Feed pane | C4 | A1, A2, A4, A6, A8, A12 | 0.6M |
| 2 | C4 Page header and follower count | C3 | A15, A16, A17, A18 | 0.4M |
| 3 | C5 First page from the server, wide-screen link | C6 | A14, A25 | 0.4M |
| 3 | C6 Pages to follow, layout pass | C5 | A20, A21, A22, A23 | 0.4M |
| 4 | C7 Docs, after the walk when the switch goes on | — | (none; §7 of SPEC) | 0.15M |

Seven cards, about 2.9M tokens, more than the 3–5 hoped for: the step has four separate surfaces
(feed data, feed screen, headers, office follows) and A25 alone is a risky card. C3 waits for C1
and C2; C4 waits for C2; C5 and C6 wait for C3. Side-by-side pairs touch different files (checked
against the lists below; `messages/index.ts` is C3's only).

### C1 — Switch, Now data and API

- Goal: `/api/now` and `/api/now/following` give correct, folded, paged events; the switch exists.
- Read: `works.ts` (`getFeedPage`, `sealedPage`, `continueFrom`, `FEED_STAGE_SQL`), `cursor-seal.ts`,
  `memo.ts`, `sections.ts` (`feedClock`), `src/app/api/feed/route.ts`, `src/app/api/follow/updates/route.ts`,
  ARCHITECTURE "Lists and /api/feed".
- Touch: new `src/lib/switches.ts`, `src/lib/now/rules.ts`, `src/lib/data/now.ts`
  (`getNowPage(scope, {reach, older, cursor})`, `getNowFold(sealed)`, `getNowFollowing(items, opts)`),
  `src/app/api/now/route.ts`, `src/app/api/now/following/route.ts`; `memo.ts` (add `memoLive`);
  `playwright.config.ts` (E2E_NET1); new `e2e/net1-off.spec.ts`, `e2e/net1-api.spec.ts`.
- Tests first: `src/lib/switches.test.ts`; `src/lib/now/rules.test.ts` (window, events, fold at
  3/4 events, 50 cap, thin, wider reach, future and cancelled); `src/lib/data/now.int.test.ts`
  (busiest upazila page ≤ 50, ordered, no date > today, no tender on a cancelled work, `due` only
  with `overdue`, cursor continues without repeats, country fallback non-empty, fold opens ≤ 50,
  item keys ⊆ card fields); following int test counts `app.*` rows before and after.
- Out of bounds: any screen; `etl/`; `pub` schema; `FOLLOW_KINDS` (C2).

### C2 — Office follows

- Goal: an office can be followed on the device and on the server; `/following` lists it with its
  new tenders and contracts; alerts ignore it.
- Read: `src/lib/follow/{types,schemas,state,updates,watch,store}.ts`, `worker/jobs/alerts.ts`
  (`followers`, `checkTarget`), `src/lib/push/digest.ts`, `FollowingView.tsx`, `FollowedItems.tsx`,
  migration 150, ARCHITECTURE "Follow".
- Touch: `db/migrations/160_follow_office.sql`; `types.ts` (kind, `normaliseFollowId`), `updates.ts`
  (office branch, `officesNow`), `watch.ts` (`recentOfficeNewsOf`), `alerts.ts` and `digest.ts`
  (skip office), `FollowingView.tsx`, `FollowedItems.tsx` (`FollowedOffice`), bn/en `follow.ts`.
- Tests first: `types.test.ts` office ids; `updates.int.test.ts` office branch (largest office:
  tenders and contracts within 180 days, newest first); `store.int.test.ts` office op stored;
  `worker/jobs/alerts.test.ts` office follow is skipped; e2e `net1-following.spec.ts` (office
  seeded in the device store shows in the Offices group with what is new).
- Out of bounds: push for offices, `watch_target`/`follow_event`/`push_log` checks, office page.

### C3 — Feed pane

- Goal: with the switch on, the rail says ফিড, the pane opens on Now, All works is today's list.
- Read: `src/app/page.tsx`, `PaneRail.tsx`, `panes.ts`, `Panes.tsx`, `HomeShell.tsx` (props, the
  `Panes` line), `StoriesPane.tsx`, `place-feed.ts`, DESIGN "three panes" and "Stories", `e2e/panes-stories.spec.ts`.
- Touch: `page.tsx` (switch, rail label, `network` prop), `HomeShell.tsx` (pass `network`),
  `Panes.tsx` (pick `FeedPane`), new `src/components/now/{FeedPane,NowView,NowItemCard,NowFold,ReachRow}.tsx`,
  `src/components/now/Suggestions.tsx` as a stub returning null (C6 fills it), `src/lib/now/follow-mark.ts`,
  `src/lib/now/client.ts` (fetchers), bn/en `now.ts`, `messages/index.ts`, new `e2e/net1-feed.spec.ts`.
- `FeedPane` props are final here: `{ view, first?: NowFirstData }`, so C5 does not touch it.
- Tests first: `follow-mark.test.ts` (work, office, firm, each place tier, nothing followed);
  `now/words.test.ts` (the §5 sentences in both languages; no "late/delayed/failed/abandoned" or
  their Bangla in any `now` string); e2e: rail word and Back (A1), tabs and All works equal to
  `panes-stories` cards (A2), item parts (A4), heading and reach row (A8), Older, fold opens, thin
  line, Following chip and mark, empty chip → Pages to follow (A12).
- Out of bounds: `StoriesPane`, `/api/stories`, `CLIENT_NAMESPACES`, the four pages.

### C4 — Page header and follower count

- Goal: the four pages share `PageHeader` with the record line and the count from 5.
- Read: `src/app/{w/[recordId],place/[placeId],firm/[firmId],office/[officeId]}/page.tsx`,
  `src/components/place/PlaceHeader.tsx`, `FollowButton.tsx`, `ShareButton.tsx`, DESIGN "Components",
  the four `e2e/*-page.spec.ts`.
- Touch: new `src/components/page/PageHeader.tsx`, `src/lib/follow/count.ts`; the four pages and
  `PlaceHeader.tsx` (switch on → `PageHeader`, off → today's block, untouched); bn/en `common.ts`
  (`page.*` words, §5 lines).
- What each header takes: work — stage chip and type become the facts line; h1; Follow/Share leave
  the action row (Read aloud stays there). Place — breadcrumb and locator map stay; subtitle and
  population become the facts line. Firm — address becomes the facts line; account id and
  debarment stay under. Office — organization and district become the facts line; ministry and
  address rows stay under; Follow (office) is added.
- Tests first: `count.test.ts` (`followerCountShown` 0–4 null, 5 shown); `count.int.test.ts`
  (only rows with an account counted); e2e `net1-pages.spec.ts`: same header parts on all four
  (A15), record lines (A16), follow without account on all four, undo, reload, on `/following`
  (A17), no follower text anywhere at 0 (A18).
- Out of bounds: everything under the header; `/` route.

### C5 — First page from the server, wide-screen link

- Goal: `/?pane=stories` reads without scripts; `/` keeps ≤ 170 KB; desktop gets a Feed link.
- Read: `page.tsx`, `HomeShell.tsx` (sheet, `Panes`), `HomeSheetLazy.tsx`, `map-budget.spec.ts`,
  ARCHITECTURE "Performance budget", C3's `FeedPane` props.
- Touch: `page.tsx` (render `NowFirst` only when `pane=stories` and on), `HomeShell.tsx` (`feedFirst`
  slot shown until `Panes` mounts), `Panes.tsx` (hand the data to `FeedPane`), new
  `src/components/now/NowFirst.tsx` (server, links and lazy buttons only), the sheet panel link
  (`page.tsx` `sheetHeader`), e2e in a new `net1-first.spec.ts`.
- Tests first: e2e with `javaScriptEnabled: false` sees the first Now items on `/?pane=stories`;
  script total of `/` and of `/?pane=stories` each ≤ 170 KB (same counter as `map-budget`);
  desktop 1440 px: Feed link visible, opens the dialog; phone: link hidden.
- Out of bounds: `NowView` logic, `StoriesPane`, new client imports in `page.tsx`.

### C6 — Pages to follow, layout pass

- Goal: the Pages to follow row and See all; every new screen passes 360 px and 44 px.
- Read: `places.ts` (`getTopOffices`, `getTopFirms`), `profiles.ts` (`getPlaceParties`), C3's
  `Suggestions` stub and `NowView` slot.
- Touch: new `src/lib/data/suggest.ts`, `src/app/api/now/suggest/route.ts`,
  `src/components/now/{Suggestions,SuggestAll}.tsx`, `src/lib/now/suggest-pick.ts`, bn/en `now.ts`
  (suggest words only), new `e2e/net1-suggest.spec.ts`, `e2e/net1-layout.spec.ts`.
- Tests first: `suggest-pick.test.ts` (followed pages removed, 6 shown, next fills a freed slot,
  reason uses record numbers); `suggest.int.test.ts` (busy upazila gives places, offices, firms,
  works, ordered by count/value); e2e: row on top with nothing followed, after item 2 otherwise
  (A20), one tap replaces (A21), See all groups (A22); layout at 360 px for the pane, the four
  headers, `/following`: no sideways scroll, targets ≥ 44 px, bn/en key parity (A23).
- Out of bounds: the Now query, page headers.

### C7 — Docs (when the switch goes on)

Rewrites, by section: SPEC.md "Routes", §2 Feed (rail word, Now, All works), §5 firm/office pages
(header, record line), §9 Follow (office kind, follower count, Following chip); DESIGN.md "three
panes", "Stories" (now inside Feed), "Components" (PageHeader) and "Words"; ARCHITECTURE.md
"Module map", "Lists and /api/feed" (add `/api/now*`), "Follow" (office, count), app schema and
migrations (160), "Performance budget" (the `/?pane=stories` figure). Mark the step done in
`docs/specs/README.md`.

## 7. Tests per check

| Check | Card | Proved by |
|---|---|---|
| A1 | C3 | e2e `net1-feed.spec.ts` "rail opens the feed, Back returns to the map" |
| A2 | C3 | e2e `net1-feed.spec.ts` "Feed word, Now first, All works unchanged" |
| A3 | C1 | unit `now/rules.test.ts` "three events"; int `now.int.test.ts` "due only when overdue" |
| A4 | C3 | e2e `net1-feed.spec.ts` "an item shows its parts and opens the work" |
| A5 | C1 | int `now.int.test.ts` "item fields are card fields" |
| A6 | C3 | unit `now/words.test.ts` |
| A7 | C1 | unit `rules.test.ts` "future and cancelled"; int "no date after today" |
| A8 | C3 | e2e `net1-feed.spec.ts` "heading and reach row" |
| A9 | C1 | unit `rules.test.ts` "window and 50"; int "cursor continues"; e2e `net1-feed` "Older" |
| A10 | C1 | unit `rules.test.ts` "fold above 3"; int "fold opens ≤ 50" |
| A11 | C1 | unit `rules.test.ts` "thin and wider"; int "country fallback"; e2e `net1-feed` "thin line" |
| A12 | C3 | unit `follow-mark.test.ts`; e2e `net1-feed.spec.ts` "Following chip" |
| A13 | C1 | int `now.int.test.ts` "following writes nothing"; e2e `net1-api` `no-store` header |
| A14 | C5 | e2e `net1-first.spec.ts` "desktop Feed link opens the dialog" |
| A15 | C4 | e2e `net1-pages.spec.ts` "one header on four pages" |
| A16 | C4 | e2e `net1-pages.spec.ts` "record lines" |
| A17 | C4 | e2e `net1-pages.spec.ts` "follow, undo, reload, Following page" |
| A18 | C4 | unit `count.test.ts`; int `count.int.test.ts`; e2e "no follower text at 0" |
| A19 | C2 | int `updates.int.test.ts` office; e2e `net1-following.spec.ts` |
| A20 | C6 | int `suggest.int.test.ts`; e2e `net1-suggest.spec.ts` "row position" |
| A21 | C6 | unit `suggest-pick.test.ts`; e2e `net1-suggest` "one tap replaces" |
| A22 | C6 | e2e `net1-suggest.spec.ts` "See all groups" |
| A23 | C6 | e2e `net1-layout.spec.ts`; existing bn/en types keep keys equal |
| A24 | C1 | full e2e run with the switch off; e2e `net1-off.spec.ts` (kept green by every card) |
| A25 | C5 | e2e `net1-first.spec.ts` "no-JS first page" and "budget"; `map-budget.spec.ts` unchanged |
| A26 | C1 | e2e `net1-api.spec.ts` "50 cap, depth cap, 429, private cache, foreign origin refused on POST" |

## 8. Risks

| Risk | What it does | Handling |
|---|---|---|
| A3 read literally | "not shown as finished" also matches about 15,100 works a month (80,800 in 180 days) whose completion the source never publishes | plan uses `overdue = true` (202 a month, = SPEC §8); SPEC A3 now says so |
| SPEC §8 future count | 431 future-published not reproduced: 0 by Dhaka date, 1 signed | SPEC §8 corrected (the first count compared a time with a date) |
| A25 | the only server HTML must sit outside the ssr:false `Panes`; JS has 0.9 KB to spare | `NowFirst` has no new client code; budget measured on two URLs |
| District and country cost | first visitor after a load waits 0.4–0.7 s | `memoLive`; `pub.work_event` in `etl/` is the fallback option |
| Hourly load | `memo` keys on the build only, so Now would miss hourly news | `memoLive` adds `load_log.finished_at` |
| Office follows in old code | alerts or digest could treat an office as a missing firm | C2 skips office there, with a test |
| Static pages | a statically rendered page would bake the switch value at build | C1 confirms the pages render per request |
| A13 | a server-side mark would need the list | the mark stays on the device |
| Seven cards | above the 3–5 hoped for | each is narrow; C7 is docs only |

## 9. Measured

| Card | Builder tokens | Reviewer tokens | Fix tokens | Notes |
|---|---|---|---|---|
| C1 | 135,409 | 97,211 (+100,843: the review ran a second time when the session was restarted; same result) | none | 20 min build, 3 min review; no blocker or major. Minors: forged cursor answers 200 with an empty list; following-fold token not bound to the list; country list goes 10 pages deep (feed gives 5). Planner (before the cards): 108,424. Country query 0.87 s, not 0.36 s as planned; query flattened |
| C2 | 89,221 | 82,266 | by the orchestrator | 12 min build, 2.5 min review; no blocker or major. Minors: Following subtitle does not name offices; counts cut at the 300 cap. Three unit tests were left failing (two expected the office kind to be refused, one Bangla string had no Bangla letter): the builder and the reviewer ran a subset; fixed on the step branch |
| C3 | 94,155 | 115,043 | none (two edge cases go to C6) | 27 min build, 6 min review; no blocker or major. Minors, for C6: a place whose first answer is empty can show the Older heading with nothing under it; the heading and one item fill a 360×740 screen. Not checked by anyone yet: Show more on a place with a second page, an office followed from its page, wide screen, the script budget |
| C4 | 80,370 | 80,245 | by the orchestrator | 23 min build, 3 min review; no blocker or major. Minors: empty Following text did not name offices (fixed on the step branch); the count does not look at closed accounts (none exist yet: for step 2); count of 5 or more never seen with real data. Not checked by anyone: Share, dark theme, wide screen |
| C5 | 80,340 | 101,716 | at the join with C6 | 23 min build, 5 min review; no blocker or major. Script total of `/` and of `/?pane=stories`: 169.1 KB each on a production build (limit 170). Minors: with scripts off the tabs, chips, Follow, Share and Show more look tappable and do nothing; on a wide screen closing the dialog returns focus to the sheet heading, not the Feed button. `NowFirst` copies the live pane's classes by hand: any spacing change in C6 must be mirrored; the only guard is the position test in `net1-first.spec.ts` |
| C6 | 88,340 | 114,822 | by the orchestrator | Review found three majors, all in "Pages to follow" (A22 did not hold in full): Escape in "See all" also closed the feed; the first Follow inside "See all" closed it (the row moved, was drawn afresh and took the dialog with it), and so did following the last page offered; one Follow moved the row from the top to under the second item. Fixed on the step branch, tests first (7 new e2e in `net1-suggest`): the row's place is settled when the feed opens for a place and no Follow moves it; "See all" is held by the feed view, claims Escape and gives the focus back; in "Following" a Follow keeps the list on screen until the new one is here and does not jump to the top; the waiting row and the loaded row are one height. Join with C5: the server's first page takes C6's spacing and keeps the row's room, so the hand-over still moves nothing; with scripts off, what only scripts can work is not drawn. A work's suggestion is named by the record's title (5,482 works under way share the headline "Government work"). Known limit: a visitor who already follows something and opens the feed's address directly sees the list move up once at load (the server cannot know what a device follows). After the fix: typecheck and lint clean, 1,329 unit tests pass, switch-on e2e 55 passed. The fix was then read by a separate reviewer (94,372 tokens): no blocker or major, eight minors. Taken: the row no longer disappears from a list that has only older items; "See all" closes on a change of place; "See all" shows names in full; one region named "Pages to follow", not two; in "Following" the row stays under the finger when the list is asked again (found by a test the review asked to be made stricter); two tests made stricter and one added (the row under the second item stays put). Left as they are: the row's place is not settled again when the pane is closed and opened without a change of place; in place mode the row is not drawn over a list error. |
| C7 | 85,343 | 90,009 | by the orchestrator (one line) | Docs only. Review: no blocker or major. Two minors: the hand-off said the standing docs use 0.86 s for the country query (they carry no figure; the line was corrected); SPEC and DESIGN both say the rail's word (left as it is). Checked against the code by the reviewer: 30 and 180 days, 50 per page, fold above 3, thin below 5, both rate limits, the count from 5, six suggestions, the switch's exact value. Not checked by the reviewer: the JS size (measured at the gate), pixel sizes in DESIGN. |

Agent tokens for the step, all cards: about 1.64 million (ceiling told to the owner: 2.4 million).

### Gates and walk (24–25 December 2026, step branch `net1-step`)

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint` | both clean |
| `pnpm test` | 129 files, 1,329 tests pass |
| `pnpm test:int` | 34 files, 198 tests pass |
| End-to-end, switch on, dev server (`E2E_NET1=1`, phone and desktop) | 80 pass, none fail |
| End-to-end, switch on, production build (`E2E_PROD=1 E2E_NET1=1`) | 81 pass, none fail |
| First-load JS, production build | 169.1 KB gzip on `/` and on the feed's address (limit 170) |
| End-to-end, switch off, the whole older suite (A24) | 497 pass, 10 fail, 111 skipped; none of the ten comes from this step (below) |
| Walk, 360×740, production build, switch on, Bangla and English, light and dark | no step fails; no console error; no sideways scroll |

The ten failures of the switch-off run, each run again by itself:

- Six are the test bench. The passkey tests (`auth-passkey.spec.ts` four times and once more at
  line 138, `integration.spec.ts:46`) open the site as `http://localhost:<port>`, because a browser
  refuses an IP address as a passkey's site. The run's server was started with
  `DESHMAP_ORIGIN=http://127.0.0.1:<port>`, so the same-site check answered 403. Against a server
  started with `DESHMAP_ORIGIN=http://localhost:<port>` all six pass. One run cannot serve both
  spellings: run the passkey files against a second server.
- Three fail the same way on `main` (`c2ce017`), which this step does not change there:
  `contrib-api.spec.ts:75` (a made-up media address now answers 403 where the test expects 404),
  `photo-shows.spec.ts:50` and `capture.spec.ts:188` (the works on the LGED road are not listed).
  This step touches neither those tests nor the request gate, the media route, the roads or the
  capture screen.
- One is the clock: `language-theme.spec.ts:47` ran as a tender's closing time passed, so the
  server wrote "closes" and the browser "closed" on an older work card. It passes when run again.
  The older card has this at any closing minute; it is not part of this step.

The test bench now gives every test its own visitor address (`e2e/fixtures.ts`, `x-real-ip`).
Without it one full run on one machine reaches the feed's limit of 200 requests in ten minutes and
later tests get 429.

Two screenshots went into the branch by mistake (`s-en.png`, `s-bn.png`, pictures of the feed with
public record data only) and were removed in the next commit; they stay in the branch's history.

Walk notes, none a defect of this step: office names are in English in the Bangla pages (the record
has only the English name); a suggestion card with a one-line name has empty room under it; on a
place page the population line can wrap with its dot at the start of a line.
