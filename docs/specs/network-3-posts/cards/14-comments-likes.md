# Card 14 — Comments and likes

Read [00-build](00-build.md) first. Size M. Beside cards 9 and 13; stands on cards 2, 4, 5b and 6.

**Goal.** A member comments on a post and can like it. Everybody reads the comments and the count; nobody
sees who liked.

**Checks:** C31, C32.

**Read:** PLAN §2 a, o and t, §6 "Card 14"; SPEC C1, C7, C8, C31 to C33; the handoffs of cards 2, 4, 5a, 5b and
6; `src/lib/posts/store.ts` (the model of a write: key, limits, locks).

**Touch:** new `src/lib/posts/comments.ts` and `likes.ts` with integration tests; new
`src/app/api/posts/[postId]/comments/route.ts`, `src/app/api/comments/[commentId]/route.ts`,
`src/app/api/posts/[postId]/like/route.ts`; new `LikeButton.tsx`, `Comments.tsx`, `CommentBox.tsx`;
`LivePost.tsx`; `src/app/p/[postId]/page.tsx`; `posts` and `compose` words under your marker; `docs/SPEC.md` (the
row on comments, in the words of SPEC §7); new `e2e/net3-comments-likes.spec.ts`; your cases in
`net3-join-action`, `net3-requests` and `net3-layout`.

**What to make**
- Comments on the post's address: oldest first, 50 from the server, then "More comments"; sealed, ten pages
  deep. The box under them: 300 letters, live at once; "Delete" on one's own, with a second step.
- The heart in `LivePost`, on every screen that draws posts: pressed or not, the count from 1.
- A visitor who taps either joins first (`do=comment.<id>`, `do=like.<id>`) and goes on.

**Mind**
- `memberMark(accountId)` of card 4 is the colour mark beside a comment's name too; name and words in `own-words`.
- On `/p/<id>` the comments are the `children` of `<OpenPost>` (card 5b). There `LivePost` is drawn `whole`, without its
  `actions`: the heart is needed in both cases. `PostList` and `PagePosts` know `member`, for the hearts.
- Writing follows card 2 (`src/lib/posts/store.ts`): the order of refusals, the `key`, the limit from
  `postSettings()`, and the locks in one order: the account's row, its limits (`countAct`), the post's row,
  the comment or like. `requireMember` says who asks, `limitReached` answers 429. As with posts, a blocked
  member may still delete their own comment.
- Only a post that is shown can be commented on or liked: otherwise "not found".
- **A like is counted by what changed.** `{ on: true }` twice adds one; `{ on: false }` without a like takes
  nothing. The row and `like_count` change in one transaction under the post's lock.
- No answer, list or page holds an account id, or says who liked, to anybody, the author included.
- After joining, card 6 calls `run` by itself: it gives a like and never takes one back.
- `liked` comes with the post, as `mine` does. A page that Back brings again is the old copy: a like given or taken
  meanwhile, and its count, are remembered in the tab, beside `keepDeleted` in `components/posts/list.ts`, so every
  screen of the visit says the same.
- The heart answers at once and goes back if the server refuses, with a line. It has a name that says what a
  tap does, and `aria-pressed`. Colour is not the only sign.
- A comment that is not shown is left out and not counted (card 18 puts a line in a hidden one's place).
- The count in a list and on the address is the same number.
- After "Delete" the focus goes to the next comment or the heading, and the count goes down.

**Tests first:** those of the PLAN block, and: two likes at one moment from two members and from one; a like on
a hidden post; a comment tried again; 300 and 301 letters; a comment on a post deleted meanwhile; a visitor
who joins from the heart gives exactly one like; a shared link with `do=like` gives none; and with two
actions on one page: Join sheet by "Post", Back, Forward, a tap on the heart: the address of the sheet says
`do=like…` (`JoinSheet.tsx`, `replaceState(…, own)`: no test holds that line yet).

**Done means:** the integration tests under `src/lib/posts` pass; your specs pass with `E2E_NET3=1` in both
languages at 360×740, and so do cards 5a's, 5b's and 6's; `net3-off` passes; `pnpm typecheck`, `pnpm lint` and
`pnpm test` pass.

**Yours:** branch `net3-c14-comments-likes` · worktree `.claude/worktrees/net3-c14` · port 3259 · handoff
`docs/handoff/114-net3-c14-comments-likes.md`.
