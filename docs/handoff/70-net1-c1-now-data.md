# 70 — Network step 1, card C1: switch, Now data and API

Card `docs/specs/network-1-pages-feed/cards/01-now-data.md`, branch `net1-c1-now-data`. No
migration, no `pub` or `etl/` change, no screen, no `FOLLOW_KINDS` change; nothing deployed.

## What is there

- `src/lib/switches.ts`: `netPagesFeed()`, on only for `DESHMAP_NET_PAGES_FEED=on` exactly, read on the server.
- `src/lib/now/rules.ts`: the rules as plain functions (three events, the 30 / 180-day windows, fold
  above 3, 50 a page without splitting a group, thin below 5, the next wider reach).
- `src/lib/data/now.ts`:
  - `getNowPage(placeId, {reach, older, cursor})`;
  - `getNowFold(token)`;
  - `getNowFollowing(follows, {older, cursor})`;
  - `getNowFollowingFold(follows, token)`.

  All of them use one grouped SQL query per page, built on the scope's feed index. Districts and
  wider are memoised with `memoLive`.
- `src/lib/data/memo.ts`: `memoLive(key, compute, now)`. Its key is the build, the latest
  `pub.load_log.finished_at` (re-read once a minute) and the Dhaka day.
- `GET /api/now?place=&reach=&older=1&cursor=` or `?fold=`. It sits behind the proxy's own-page
  check, shares the `feed:ip` limit (200 per 10 min) with /api/feed, and is cached `private, max-age=60`.
- `POST /api/now/following {items, older?, cursor?, fold?}`. It is same-origin only, limited by
  `now:following:ip` (120 per 10 min), cached `private, no-store`, and writes nothing.
- `playwright.config.ts`, `E2E_NET1=1`:
  - with it, only `net1-*` minus `net1-off` runs, with the switch on;
  - without it, the switch is forced `off` and `net1-*` is ignored, except `net1-off`.

## Checks

| | holds? | how |
|---|---|---|
| A3 | holds | int: every event of the busiest upazila, the busiest district, and folds is recomputed from the work's own `pub.work` columns with `eventsOf`. `due` only with `overdue = true`, and the count over 10 pages equals the SQL count. |
| A5 | holds (data) | int: item and card keys are a subset of the work card's keys; no contact-like key and no BD mobile number in the JSON. The fold carries only the office name. |
| A7 | holds | unit: future and cancelled cases. int: nothing after today, and no tender on a cancelled work. |
| A9 | holds | unit and int: order, the 30-day and 31–180-day windows with no repeat, at most 50 items, groups never split. e2e: at most 50 items through the API. |
| A10 | holds | unit: 3 stays 3, 4 folds, a missing office never folds. int: a real fold opens to n works of that day, kind and office; a tampered token gives null. |
| A11 | holds (data) | int: a union with no works gives `thin`, `wider: 'upazila'` and a non-empty `fallback`. The "one line" is a screen, so it is not part of this card. |
| A13 | holds | int: rows in app.follow, watch_target, watch_seen, follow_event and push_log for the test's own ids are the same before and after. Neither route has a write; the only write is the rate-limit bucket (a hashed IP). |
| A24 | partly checked | `net1-off.spec.ts` passes (11 passed, 1 skipped on desktop): /api/now and the POST give 404, the rail says গল্প with no এখন, no `page-header`, no Follow on an office. The full e2e run is barred by the card, so I did not run it. |
| A26 | holds | e2e: at most 50 items, the Cache-Control headers, 403 without an own-page header, 403 from another origin, 429 on the 201st GET and the 121st POST, and a country walk ending `ended` within 10 pages. |

`/`, `/w`, `/place`, `/firm` and `/office` render per request. Each awaits `getT()`, which reads
`headers()` and `cookies()`. `/`, `/w` and `/place` also read `searchParams`. Nothing in `src/app`
has `generateStaticParams`, and `cacheComponents` is off. The Next 16 glossary
(`node_modules/next/dist/docs/app/glossary.md`, "Dynamic rendering" and "Prerendering") says that
using request-time APIs makes a route dynamic. I did not run a build.

## Timings

Taken in one process on 24 Dec 2026, live pub, through `getNowPage`. "First" is the first call in a
fresh process; "older" is the 31–180-day window.

| scope | first | again | older | older, page 2 |
|---|---|---|---|---|
| U-166 Kapasia upazila | 62–151 ms | 16–19 ms | 19–23 ms | |
| CC-rangpur (median size) | 36 ms | 11 ms | 16 ms | |
| CC-dhaka_south (busiest upazila tier) | 143–224 ms | 91–93 ms | 89–95 ms | 107 ms |
| D-18 Dhaka district | 0.48–1.66 s | 0 ms (memo) | 0.40–0.43 s | 0.42 s |
| country | 1.10 s | 0 ms (memo) | 0.81 s | 0.73 s |

- Following U-166 plus D-18: 0.39 s.
- The country's group query alone in psql, warm: 0.87–0.89 s, with 2 parallel workers.

## What proved wrong in the plan

- **The country is not 0.36 s.** I measured 0.87 s in psql. This may be load from other sessions.
- **Grouping inside a subquery** (the plan's shape, with an outer keyset) loses the parallel scan:
  2.0 s for the country. The flat query, with the cursor in WHERE on the group keys, takes 0.87 s.
- **`stage_at` is no lower bound** for event dates. 13 published-after-stage cases, 616
  signed-after-stage cases and 5,120 cancelled works with null `stage_at` were found, so every work
  of the scope is scanned.
- **The cursor scope is `now:…`.** `maxFeedPages` gives 5 pages only to `place:BD:`, so the
  country's Now list goes 10 deep. Changing that means editing `cursor-seal.ts`, which is outside
  the card.

## Notes

- **Office follows** are read by `getNowFollowing`, but the POST schema uses `FOLLOW_KINDS`, so the
  route accepts `office` only once C2 adds it.
- **A division** on the map is reported as reach `district`, the reach enum having no division.
  `widerReach` then offers the country.
- **E2E POSTs** send `Sec-Fetch-Site`, not `Origin`. With the settings loaded, `DESHMAP_ORIGIN` is
  the deployed origin, which a 127.0.0.1 test server never matches.

## Tests run

- `pnpm vitest run src/lib/switches.test.ts src/lib/now/rules.test.ts`: 2 files, 21 passed.
  Before the code existed they failed with "Cannot find module".
- `pnpm vitest run --config vitest.int.config.ts src/lib/data/now.int.test.ts`: 12 passed.
  Before `now.ts` existed it failed with "Cannot find module './now'".
- `pnpm typecheck`: clean. eslint on the touched files: clean.
- `E2E_PORT=3241 pnpm test:e2e e2e/net1-off.spec.ts`: 11 passed, 1 skipped.
- `E2E_NET1=1 E2E_PORT=3241 pnpm test:e2e e2e/net1-api.spec.ts`: 6 passed, 6 skipped (desktop).

## Not done or not verified

- The full e2e suite, a build, `pnpm test:data` and pytest were not run, as the card says.
- I did not look at any screen. The Now list is not shown anywhere yet; that is a later card.
- The fold test of the followed list returns early if the busiest office folds nothing in 180 days.
  I did not check which branch it took. The place-fold test has no such early return.
