# net3 card 16: the latest posts on the map's sheets; the budget

Card `docs/specs/network-3-posts/cards/16-map-sheets.md`, branch `net3-c16-map-sheets` from `net3-step`. Behind `postsLive()`.
No new address, no migration, no new dependency.

## Names the next cards use

| Name | One line |
|---|---|
| `latestPosts(page, { lang, t })` `src/components/posts/MapSheetPosts.tsx` | the newest three a page lists, ready to draw; none while posts are off, for the country (`null`), or when they cannot be read (then a line in the log) |
| `<MapSheetPosts page posts lang t>` same file | the title, three bare `PostCard`s with their words cut after four lines, "All posts on this page" to the page's `#posts` |
| `<FeedSections between>` `src/components/feed` | what stands under a feed's first list of works; that list then grows on "Show more" alone |
| `E2E_BUILT=1` beside `E2E_PROD=1` | tests the build that is there: one build serves every set of switches |

## Checks and what proves them

- **C26** `net3-map-sheet` (7 tests): both sheets in bn and en: title, the three newest in order, a long post cut and the page not widened, the
  link lands on the page's posts, where all are, whole; from the server, with no client part; none on the country's sheet nor for a page without
  posts, not even the title; a hidden post is gone at the next request; no layer, source or marker on the map. `MapSheetPosts.test.ts`: one read,
  for three; none while posts are off; a failed read leaves the sheet. `FeedSections.test.ts`: where they stand.
- **C71** `map-budget`, now with every set of switches, for a visitor and a member (below).
- **C69** `net3-layout`: both sheets, bn and en. **C70** `net3-off`.
- 13 mistakes made on purpose, one at a time: each fails a test. One did not at first (a client part in the sheet); that test is stricter now.

## The budget: `/`, first-load JavaScript, gzip, at most 170 KB

| | visitor | member |
|---|---|---|
| posts off (steps 1 and 2 on, as the private preview is now) | **169.32 KB** | **169.32 KB** |
| posts on | **169.32 KB** | **169.32 KB** |

One production build, at 8b13366 (before card 7 was merged in), 11 files; 0.68 KB are left. With no switch on: 169.32 KB too. To run it:
`E2E_PROD=1 E2E_BUILT=1 E2E_NET2=1` (posts off) or `E2E_NET3=1` (on), `pnpm test:e2e map-budget`; the spec is in both sets now.

## Decided here, not in the plan

- **In a place's sheet the posts stand under its first list of works, not under all of them** as the brief says. I built that first and measured
  it: every list asks for more works as soon as its end is seen, so the foot of the sheet moves away. In Kapasia the posts were not reached after
  220 half-open screens (250 works, 73,000 px), in Bheramara after 43. An upazila has 1,254 works in the middle case, so C26 would have held in
  small unions only; card 5a put the posts before the works on the pages for the same reason. Now they are 3 and 6 half-open screens down (1,038
  and 1,848 px). What the brief is after is kept, and a test holds it: the sheet opens on exactly what it showed before.
  For the brief's place instead: `{posts}` after `<FeedSections feed={feed} />` in `PlaceBody`, one line.
- So that nothing pushes them away, that first list grows on "Show more" alone while posts stand under it. Without posts, and with posts off, all
  lists grow as before. This touches two files the card does not name: `FeedSections.tsx`, `FeedSection.tsx`; in the numbers above.
- Who reads is not asked: the bare card shows nothing of `mine` or `liked`, so the sheet is the same for all, and nothing in it is private.
- The words are cut at four lines, by a class on the list (`own-words` in a paragraph); `PostCard` is untouched. All of it is still read out.
- `map-budget` had to join the sets of `E2E_NET2` and `E2E_NET3`, and one build had to serve them: `playwright.config.ts`, also not on the card.

- The map's whole style with posts on and off, on the one build, in four views (a place, a work, both, the country): the same to the last value,
  92 layers, 9 sources, no marker. A spec has only one site to look at, so it compares the map with what the map's own code draws.

## Not done, or in doubt

- The strip under each post on a work's sheet says three times what stands at the top of the sheet. It is the bare card, as asked.
- The line "Posts are people's own words…" is on the pages, not in the sheet, whose title says that the posts are from people.
- Of the older specs `feed`, `map-journeys`, `place-page` and `home` (phone, posts off) 46 pass. Three fail on what the sample holds (the headline of
  a work of several districts, twice; an upazila's sums). "Try again" (`feed.spec`) timed out once in the full run and passed 6 of 6 by itself.
- Not run: the whole e2e suite. `docs/ARCHITECTURE.md` (budget, `E2E_BUILT`) is left to card 33.

**Reviewer, first:** `/?place=U-166` with a post on it, and a thumb; then "Show more" above the posts.

## Changed after the review, by the lead

- **`data-heartless`** on this section: its copies of a post never get a heart. A visitor's like of an older post in the feed waited for that copy's heart after
  joining by Facebook, for ever and without a word, when the post was also among the three in the sheet that lies under the feed. It now goes to the
  post's own address, as wherever the post is not on the page (`without` in `member-action.tsx`).
