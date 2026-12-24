# 76 — Network step 1, card C7: docs

Docs only (docs/specs/network-1-pages-feed/PLAN.md card C7). Branch `net1-c7`, cut from `net1-step`
at `90e6920` (C1–C6). No code, tests, server or database touched. The docs now describe the site with
`DESHMAP_NET_PAGES_FEED=on` and say where it matters that off is the site as before.

## What changed

- `SPEC.md`: "Routes" (`/` first pane is the Feed, `/following` has offices, three `/api/now*` rows,
  a paragraph on the switch); §2 Feed (Feed pane, Now, reach, window, folds, thin, Following, the
  server's first page); §5 one page header, office Follow; §9 office follows, follower count,
  Following chip, Pages to follow; §12 caps and limits for Now and Pages to follow.
- `DESIGN.md`: "The three panes" (an As-built bullet for the Feed, its rail word, the wide-screen
  Feed pill, the server's first page and its known jump); "Stories" (= All works); "Components"
  (list line, Offices group, Page header, Now item and fold, Pages to follow); "Words".
- `ARCHITECTURE.md`: "Module map" (two rows); the three panes paragraph (FeedPane, NowFirst);
  "Lists and `/api/feed`" (Now rules in SQL, memoLive, the four routes); "Server helpers"
  (`src/lib/switches.ts`, `feed:ip` and `now:following:ip`); "Follow, alerts and offline" (office
  id and news, follower count, alerts skip offices); `app` migrations (160, not yet on `deshmap`);
  "Development" (`E2E_NET1`, `x-real-ip`); "Performance budget" (169.1 KB at `c31a02c`, 0.9 KB left).
- `README.md`: a task row for this work; sizes of the three docs changed.

## Already wrong, left as it was

- `ARCHITECTURE.md` (113 KB) and `LOCATE.md` (198 KB) are past README's 100 KB "split or trim" line;
  a split is not a docs card's change to make inside a step.
- README's sizes for `DATA.md` (now 145 KB) and `LOCATE.md` are stale; only the three docs changed here
  were updated.
- `PLAN.md` gives the country Now query as 0.36 s; the code and C1 measured 0.86 s. The docs use 0.86.
- `s-bn.png` and `s-en.png` at the repo root (commit `c31a02c`) look like stray screenshots.

## Not verified

- The 169.1 KB numbers are from C6's build at `c31a02c`, not rebuilt here.
- Migration 160 on `deshmap_test` only is taken from hand-off 71.
