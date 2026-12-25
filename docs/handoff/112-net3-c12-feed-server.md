# net3 card 12: posts in the feed, the server

Card `docs/specs/network-3-posts/cards/12-feed-server.md`, branch `net3-c12-feed-server` from `net3-step`. "Now" and
"Following" carry people's posts among the record's events, behind `postsLive()`. Nothing drawn, no migration, no new dependency.

## Names the next cards use

| Name | One line |
|---|---|
| `NowPostItem` `src/lib/data/now.ts` | `type: 'post'`, `key`, `date`, `post` (card 5a's `PostItem`), `officeId`, `firmId`, `placeIds` |
| `GET /api/now?…&posts=1`, `POST /api/now/following` `{ posts: true }` | the chip "People's posts": posts alone. Without it: both, in one order |
| `getNowPage(place, { posts })`, `getNowFollowing(list, { posts })` | with `posts: await nowPosts(only?)` of `now-posts.ts`: undefined while posts are off |
| `followMark(item, follows)` | marks posts too (its test says how) |
| `mergeDays(groups, posts, max)` `src/lib/now/rules.ts` | the order of a page, a pure function |
| `placeWhere`, `followingWhere` `src/lib/data/now-scope.ts` | moved there from `now.ts` |

**13a:** take out the filter on `'post'` in `NowView` (`list`) and `NowFirst`: until then both pass over posts. The first answer in the
page's HTML holds them already. **13b:** "People's posts" says nothing of `thin`, `wider` or `fallback`, as no event is read.

## Checks and what proves them

- **C24** `rules.test.ts` (order, a day of 60, a group that does not fit, 50 at most); `now-posts.int.test.ts` (which post is in which reach
  and in what is followed, gone records, Dhaka's days, likes change nothing); `now-with-posts.int.test.ts` (the real record with made-up posts, page
  after page: each once, a post or an event that came between two pages, "older", thin, the remembered areas).
- **C25** the last file and `net3-now-api` (the addresses). **C36** both `int` files, and `net3-now-api` for a district and the country.
- **C70** 329 answers on the full copy and 318 on the sample, saved before the first edit: the same, byte for byte. `net3-off` passes.
- `net1-api`, `net1-feed`, `net1-first` pass. 25 mistakes made on purpose, one at a time: each fails a test (two did not at first; a test is stricter now).

## Decided here, not in the plan

- **What would stand above the last item shown waits for a new look**, a post or an event that came between two pages. Handing an unused `null`
  on alone would put today's new post in the middle of page 2.
- **The country's list ends after five pages only with posts on.** Without them it goes to ten today, not five: `maxFeedPages` knows
  only lists named `place:BD:`. That stays. A followed country ends after five too.
- **`followingWhere` gives a second condition, `covers`**: the same works, asked of one work. With the first, 200 followed pages took over 100 s,
  because Postgres gathered all their works again for each post. A test holds the two to the same works.
- Who follows the country gets its whole feed, the posts on offices' and firms' own pages too.
- `placeWhere` moved because `now.ts` reads posts and `posts/read.ts` read `now.ts`: a circle. `read.ts` also exports the form of a post's key.
- An opened fold is `no-store` too while posts are on. A cursor from before the switch was turned gives an empty page.

## Speed: the full copy, 5,000 posts in the last 30 days (ms; cold: first in a new process; warm: median of 7)

| | without: cold, warm | with posts: cold, warm | posts alone, warm |
|---|---|---|---|
| union, the busiest | 40, 5 | 73, 68 | 66 |
| upazila, the busiest · Kapasia | 142, 43 · 33, 13 | 74, 67 · 71, 64 | 62 · 66 |
| city corporation, the busiest | 195, 97 | 105, 100 | 69 |
| district, the busiest · the smallest | 599, 0 · 53, 0 | 490, 15 · 79, 61 | 13 · 67 |
| division, the busiest · the country | 1670, 1 · 879, 0 | 1508, 14 · 942, 7 | 8 · 6 |
| following 200 pages · one firm | 1633, 1363 · 36, 32 | 1373, 1311 · 61, 59 | 9 · 58 |

At most 63 ms more: a small area looks at every post of the 30 days, 13 µs each, so what card 4 says of 20,000 posts holds here. "Without" was
asked first: its cold numbers carry some reading from disk. The seeded posts are out again; `app.post` has 0 rows.

## Changed after the review, by the lead

- **A wide area's works are gone through once a load**, for the first 501 groups of its list (`cutGroups`): each new post moves the edges of the
  pages below it, and "Show more" went through them again for each. Full copy, pages 2 to 4 after a new post: 2 to 6 ms in the country, the
  busiest division and the busiest district (before: 370 to 1,250). The first page, once a load: 0.4 to 1.3 s, as without posts.
- **The chip's list has a scope of its own** (`…:posts`): its cursors hold any day, and opened the mixed list from there. A cursor as deep as the
  country's list goes opens nothing there, though a followed division's list goes on.
- A post on a replaced place's page carries that page's old id too, for the mark "You follow".
- `now-with-posts.int.test.ts` takes the busiest district where it took the country: on the full data the country's whole list is one weekday, and
  the test failed there. So yesterday's posts are never in the country's mixed list, only under the chip; 13a's end line leads to it.

## Not done, or in doubt

- Seen, not mine: with `E2E_POSTS=on`, `net1-first` "takes over in place" fails with this card and without it. The list moves 87 px down, it
  seems by sign-up's "Join" line above it, for which `NowFirst` keeps no room.
- Not run: a production build, the whole e2e suite.
- **Reviewer, first:** `readMerged` in `now.ts` (the days each side may still show), then `newestOf` in `now-posts.ts` and `covers`.
