# Card 12 — Posts in the feed: the server

Read [00-build](00-build.md) first. Size L: keep to the server. Beside cards 5b and 7; stands on cards 3, 4
and 5a.

**Goal.** "Now" and "Following" carry people's posts among the record's events, in one order.

**Checks:** C24.

**Read:** PLAN §2 a and d, §6 "Card 12"; SPEC C24, C25 and C30; the handoffs of cards 4 and 5a;
`src/lib/data/now.ts` whole; `src/lib/now/rules.ts` from line 93; `src/lib/data/cursor-seal.ts`;
`src/lib/data/memo.ts` from line 38; both `/api/now` routes; where `src/app/page.tsx` asks for the first page
(lines 140 to 160).

**Touch:** `src/lib/data/now.ts`; new `src/lib/data/now-posts.ts` with integration tests; `src/lib/now/rules.ts`
and its test; both routes; `src/app/page.tsx` (hand the option on, nothing drawn yet).

**What to make**
- `NowPostItem`: `type: 'post'`, `key`, `date` (the day in Dhaka), the post as card 5a's item, and `officeId`,
  `firmId`, `placeIds` for the mark "You follow" (a place's page: the place and those above it).
- **`mergeDays(groups, posts, max)`** in `rules.ts`, a pure function: newest day first; in a day its posts,
  newest first, then its groups in today's order; at most 50 items; a group that does not fit ends the
  page, it is never split. It says how many of each it used.
- `postsOfReach` and `postsOfFollows` in `now-posts.ts`.
- `getNowPage` and `getNowFollowing` take an option `posts` (`viewer`, `lang`, `t`, `only`). The routes and the
  map's page give it while `postsLive()`. `only` is the chip "People's posts": no events are read.

**Mind**
- `postViews(ids, viewer)` of card 4 gives posts in the order asked, without those that are not shown: find the
  ids here, then ask it once. As card 4 did, hold the join from posts to works (`offset 0`): left free,
  Postgres began with the works of a whole division and took seconds.
- **Without the option nothing changes:** the same SQL, cursor and answer. Before the first edit save the
  answers of several places, reaches, "older" and second pages; compare them at the end.
- **Which posts are in which reach.** A work's post: wherever `placeWhere` puts the work, and always the
  country. A place page's post: that place and every place above it, not those inside it. An office's or a
  firm's own page: the country only. A gone record: nowhere. "Following": the page itself is followed, or
  its work matches `followingWhere`, or its place lies in a followed place.
- **The cursor** is `['N', last group used or null, last post used or null]`, sealed in today's scope, so the
  country still ends after five pages. The post's part keeps microseconds, as card 4's does. A page that
  used nothing of one stream hands that part on unchanged.
- Posts keep to the days the events keep to: the last 30, then "older".
- **The memo holds groups only.** Posts are read fresh each time, or a hidden post would stay. An answer
  from the memo is shared by everybody: never write into it.
- "Thin" counts events only, as today, and the wider area is fetched only when the page has no item at all.
- While posts are on, both routes answer `private, no-store`: a member must find what they just posted.
- **Speed.** Measure on the full copy of the map data, not on the sample (your launch message says where): with
  5,000 posts seeded, each reach stays within 100 ms of what it takes without posts, warm. Write the numbers
  in the handoff, cold and warm.

**Tests first:** those of the PLAN block, and: `mergeDays` with a day of 60 posts, a day with none, a group of
three that does not fit, one stream used up; three pages in a row show every post and every group once; a
post made between two pages; both with "older"; `only`.

**Done means:** unit and integration tests under `src/lib/now`, `src/lib/data/now*` and `src/lib/posts` pass;
the saved answers are equal; `net1-api`, `net1-feed` and `net1-first` pass (`E2E_NET1=1`); `net3-off` passes;
`pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c12-feed-server` · worktree `.claude/worktrees/net3-c12` · port 3262 · handoff
`docs/handoff/112-net3-c12-feed-server.md`.
