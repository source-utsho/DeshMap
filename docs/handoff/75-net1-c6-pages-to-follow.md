# 75 — Network step 1, card C6: Pages to follow, layout pass

Checks A20–A23 (docs/specs/network-1-pages-feed/SPEC.md); A26 kept for the new address. Branch
`net1-c6-pages-to-follow`. Nothing deployed, no migration, nothing written to live `deshmap`
(read-only queries only), nothing written to `deshmap_test`.

## What changed

- `src/lib/data/suggest.ts` (new, server only): `suggestFor(placeId)`. A union or pourashava is
  answered for its upazila; a place no longer current for its successor (21 current unions sit under
  an upazila made part of a city corporation: answered for the city corporation). Upazila and city
  corporation: `work_place.upazila_id`; district: `district_id`; division: its districts; `BD`:
  everything (office `n_works`, firm `n_contracts`). Places = the upazila and its district (district:
  itself; division and country: none). Offices by works bought there, firms by contracts there, works
  under way by value (`stage='under_way'`, not overdue, end date ≥ today, value > 0, linked by
  `anchor_record_id`). Six of each. `memo` keyed by place and today.
- `src/lib/now/suggest-pick.ts` (new): row order (round robin place, office, firm, work), `pickRow`
  keeps slots (a followed card's slot gets the next unshown one, the others stay), `groupAll` for See
  all, `reasonOf` (count or value only).
- `src/app/api/now/suggest/route.ts` (new): switch off → 404; zod strict `{place}`; `feed:ip`
  200 per 600 s; unknown place 404; `cache-control: private, max-age=300`; own-page only through
  `src/proxy.ts` (403 otherwise). The answer is six of each kind for one place: no list, no paging.
- `src/components/now/Suggestions.tsx` (stub replaced): heading, "See all", a row of six cards that
  scrolls on its own (the pane never scrolls sideways); each card: kind, name (link), reason, Follow
  (44 px). Answer and slots kept in a module cache by place, because the first follow moves the row
  from the top to after item 2 (NowView), which remounts it.
- `src/components/now/SuggestAll.tsx` (new): native `<dialog>`, full screen on a phone, groups
  Places, Offices, Firms, Works under way; close 44 px, Escape works, focus returns.
- `now.ts` bn/en: `suggest.*` (kind labels, group names, reasons per area, See all, close).
- Layout pass (C3 review follow-ups): `NowView.tsx` heading block tighter (`text-title`, smaller
  padding); `NowItemCard.tsx` spacing and icon size; with something followed two items now start
  on the first screen at 360×740 (bn and en). Fallback bug fixed in `NowView.tsx`: after "Older",
  the wider area's items go when the place's older items arrive; with nothing older the "Earlier"
  heading never shows and the wider area stays.
- Outside the card's list: `src/components/now/ReachRow.tsx` (C3) chip `px-3` → `px-2.5`, class
  only, so the four reach chips fit one row at 360 px in English (the second item was 14 px short).

## Tests (written first; seen failing, then passing)

- `src/lib/now/suggest-pick.test.ts`: 8 passed (with `src/lib/i18n/index.test.ts`: 39 passed).
- `src/lib/data/suggest.int.test.ts` (live pub, read only): 7 passed; the moved-union case was
  red first (answered `U-139`), then green.
- `e2e/net1-suggest.spec.ts` (phone): 6 passed — address (keys, private cache, 403/400/400/404),
  row on top with nothing followed (6 cards, reasons in digits), row after item 2 without what is
  followed, one tap replaces in the same slot, See all groups bn/en.
- `e2e/net1-layout.spec.ts` (phone): 16 passed — feed + row + See all, two items on first screen,
  four page headers, the fallback/Older case (mocked `/api/now`), `/following`; bn and en; no
  sideways scroll, every control ≥ 44 px.
- `e2e/net1-feed.spec.ts` (phone, regression after NowView): 8 passed after fixing a double
  heading inside the empty Following box (the row's heading is now hidden there, card names are
  not headings).
- `pnpm typecheck` clean; eslint on changed files clean.

## Query timings (explain analyze, live, read only, 24 Dec 2026)

Busiest upazila U-151 0.68 s cold / 0.09 s warm; CC-dhaka_south 1.27 / 0.18 s; CC-dhaka_north
0.14 s; district D-18 0.80–0.95 s; division DIV-3 0.91–1.17 s; country (works part) 0.45 s.
Memo by build and day, so each place pays once a day per process.

## Screenshots

`/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/c6/shots/`:
`before-*` and `after-*` for feed-followed, header-{work,place,firm,office}, following (bn, en);
`after-feed-nothing-followed-*`, `after-see-all-*`, `after-row-followed(-scrolled)-*`.

## Not done / not verified

- Desktop project not run; rate-limit exhaustion of the new address not tested (same helper and
  bucket as `/api/now`); switch-off 404 not run (server ran with the switch on).
- No full e2e, no `pnpm build`, no `pnpm test:data`.

## For the plan / spec

- The first follow moves the row from the top to after item 2 (NowView's rule): slots are kept but
  the row jumps. Worth a look in review of the step.
- See all is a dialog over the pane rather than inside it.

## Reviewer, try first

1. Nothing followed, Kapasia (`U-166`), phone: tap Follow on card 2 — the next page takes that
   slot, the others stay.
2. See all in bn and en: group order and names, Follow in the list.
3. The fallback case in `e2e/net1-layout.spec.ts` (Older under the wider area).
