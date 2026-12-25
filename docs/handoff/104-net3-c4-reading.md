# net3 card 4: reading posts

Card `docs/specs/network-3-posts/cards/04-reading.md`, branch `net3-c4-reading` from `net3-step`. The read side
only: one new address, behind `postsLive()`. No screen, no migration, no new dependency.

## Names the next cards use

| Name | One line |
|---|---|
| `PostView`, `PostList` `src/lib/posts/types.ts` | a post as a reader gets it; one request of a list: `posts`, `next`, `ended` |
| `postsOfPage(ref, { cursor, viewer, limit })` `read.ts` | the newest 20, or the latest few (`limit: 3` for card 16); null: not a cursor of this list |
| `postsCount(ref)` | how many the page lists. **Card 5a:** a first request without `next` is the whole list: count its posts instead |
| `getPost(id, viewer)` | card 5b: the view, `'hidden'`, `'removed'`, or null (none, or one that waits) |
| `postViews(ids, viewer)` | card 12: views in the order asked, without those that are not shown |
| `photoVersion(storedName)` | cards 8 and 9a: the `v` of a photo's address |
| `memberMark(accountId)` `mark.ts` | 0 to 7; card 14 for comments |
| `GET /api/posts/page?kind&id&cursor` | 200 `PostList` · 400 a bad query or cursor · 429 |

`viewer` is what `currentAccount()` gives. Every function takes the database last, for tests.
**Cards 5a, 12, 13:** `stripsOf(views, …)` takes the views as they are.

## Checks and what proves them

- **C18** `read.int.test.ts`: 15 pages of a small country made for the test, each with the posts it lists, in order; the count
  is the same number; a work by any of its records; a replaced place; 20 at a time; one moment, one microsecond apart.
  `net3-no-bulk`: a post of a real work is on its five pages, with the work's name.
- **C30** the same file: a page that is gone lists nothing; its posts are read at their address with the title they kept.
- **C36** (the read part) hidden, waiting, removed and clocked-out posts, for a visitor, another member and the author.
- **C73** `net3-no-bulk`: 200 posts and `ended`, the country 100; a cursor of another page, or changed; no way to ask for a
  member's posts or for more; the exact fields of an answer. `net3-requests`: my address, with its limit.
- **C12, C14** `read.test.ts` fails when `read.ts` names `spot`.
- 25 mistakes made on purpose in the code, one at a time: each fails a test (one did not at first; its test is stricter now).

## Decided here, not in the plan

- **`stageThen` and `planStaleThen`** instead of `then`: these are the names of card 3's `StripPost`, so nothing has to be renamed on the way.
- **`page.id` is the page's own id today** (a work's main record, the place that took over). Card 3 words an old plan ("no
  tender seen" or "no later news") by the record a post names. The two differ only when a work's main record has changed
  from an `L-`, `E-`, `R-` or `DL-` one to another kind since the post: 2 works of the 35,300 in the sample could.
- **The join goes from posts to works, and is held there** (`offset 0` in `listedOn`). Left free, Postgres started from the works:
  2.3 s for a division with 1.29 million works and 5,000 posts.
- No line in `MAY_READ`: for the author's own post the condition `account_id = me` stands in the rule's place in the same query, a form
  `visible.test.ts` lets through; a line there would fail as not needed. Only `getPost` asks for it.
- Its author reads a post whose clock has run out as `hidden`. A hidden post shows 0 comments to its author too: they are hidden with it.
- A page that is not in the data answers an empty list, not 404. A photo's place that is gone is null.

## Speed, and where it ends

| 1.29 million made-up works, rolled back; a busy machine | 5,060 posts | 50,090 posts |
|---|---|---|
| a list with 20 or more posts | 1 to 21 ms | 1 to 28 ms |
| a list with fewer (not a work's own) | 55 ms | 520 to 560 ms |
| a count (not a work's own) | 36 to 73 ms | 200 to 530 ms |

A count, and a list that does not fill, look at every post on a work. That is fine for thousands of posts. Before there are some 20,000,
the places, the office and the firm of a post's work should be kept beside the post and renewed after each build.

Not run, as told: a production build, the whole e2e suite.

**Reviewer, first:** `listedOn` (who stands on which page), then `getPost` for each state and each reader.
