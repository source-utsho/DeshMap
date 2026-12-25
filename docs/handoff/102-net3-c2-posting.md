# net3 card 2: posting words, deleting, limits

Card `docs/specs/network-3-posts/cards/02-posting.md`, branch `net3-c2-posting` from `net3-step` at c699406.
The server only, all behind `postsLive()`. No screen, no migration, no new dependency.

## Names the next cards use

| Name | One line |
|---|---|
| `POST /api/posts` | `{ key, page: { kind, id }, body }` → 201 `{ id, path, state }`; a key used before → 200 with that first post |
| `DELETE /api/posts/[postId]` | 204; somebody else's that everybody can read → 403 `not_yours` (since card 5a's review); a hidden one, an unknown and a malformed id → the same 404 |
| `checkPostText`, `checkCommentText`, `checkAskText`, `MAX_…_LETTERS` `src/lib/posts/text.ts` | safe in the browser; the cleaned words, or `empty` / `too_long` |
| `requireMember()`, `limitReached(name, seconds)` `member.ts` | the account or the refusal; the 429 of a member's own limit |
| `resolvePage(ref, now?)` `page.ts` | the page's own id, both titles, `stage`, `planStale`; null when there is no such page |
| `createPost`, `deletePost`, `countAct` `store.ts` | `countAct(tx, account, limits, now)` counts one act by hour and by Dhaka day: for cards 14 and 17 |

**Card 7, the refusals:** 401 `signed_out` · 403 `blocked` · 404 `no_such_page` · 413 `payload_too_large` (over 16 KB) ·
422 `empty_post`, `post_too_long` · 429 `posts_per_hour`, `posts_per_day` with `retryAfter` in seconds · 429 `rate_limited`
(the network address). A 200 has the words of the **first** try: when the words changed since, send a new key.

## Checks and what proves them

- **C3** `text.test.ts`; `store.int.test.ts` "keeps its words as they were typed".
- **C7** `store.int.test.ts` "deleting a post" (every state); `routes.int.test.ts` (no address edits one).
- **C8** `store.int.test.ts` "the limits of one member" (the edges, midnight in Dhaka, two at one moment, a failed insert).
- **C72** `net3-requests`, both addresses, over the member's and the address's limit. Words are kept as typed; that they are
  *shown* only as text is for the screens (card 5).
- 23 mistakes made on purpose in the code (no lock, a UTC day, limits outside the transaction …): each fails a test.

## Decided here, not in the plan

- **A blocked member can still delete** their own post (C7 "at any time"; §4 says "its author"). `net3-requests` has a new
  field `blockedToo` and one condition for it, outside my marker.
- **Deleting has a limit per member, 60 an hour**, because §4 and C72 want one for every write; the number is mine. Its own bucket,
  so the limit of posting stops nobody from deleting. One line in `src/lib/contrib/limits.ts`, outside my list.
- **The account's row is locked first** (`for share`), then limits, post, tally: no post slips past a block or an account
  being deleted (two tests). **Cards 25 and 32:** change or lock the account's row *before* you delete its posts, or a post
  made at that moment stays up.
- "An hour" is an hour of the clock, as in every limit here: six posts at 10:59 and six at 11:00 are allowed.
- When both limits are reached, the answer names the one with the longer wait.
- The key is looked up before the page and the words: a second try finds its post even when the page is gone. Its `state` is today's.
- Words with nothing to see (spaces, lone joiners) are `empty`; more than four code points a letter on average is `too_long`,
  because the table stops at 2,000.
- `GET` and `POST` on `[postId]` answer 404: that address also catches its neighbours that are not built yet
  (`net3-off`). Other methods answer Next's 405, as on every route here.
- One line in `MAY_READ`: the look for a member's own post by its key.

## Not done, and for later

- Not run, as told: a production build, the whole e2e suite.
- **Card 8:** allow the reason `empty` when there are photos; save them between the post and the tally, in the same
  transaction. **Card 29:** set the waiting state in the insert; the answer already carries the row's state.
- **Card 33:** buckets `posts:acct`, `posts:acct:day`, `posts:acct:delete`.

**Reviewer, first:** the transaction in `createPost`, then "at the same moment" in `store.int.test.ts`: it holds the lock the two
requests need, so they really meet.
