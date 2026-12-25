# Card 2 — Posting: words, delete, limits

Read [00-build](00-build.md) first. Size M. Beside cards 3 and 4; stands on card 1.

**Goal.** A member makes a post of words on any page and deletes it. The server side only, no screen.

**Checks:** C3, C7, C8, C72.

**Read:** PLAN §2 c, o, t and §6 "Card 2"; handoff `101-net3-c1`; `src/app/api/contrib/route.ts` (the model
of a write); `src/lib/contrib/http.ts`; `src/lib/http/rate-limit.ts`; `src/lib/contrib/rules.ts` lines 56 to
150; `src/lib/auth/code.ts` 262 to 275 (a day in Dhaka from a UTC window); in the four page files, only how
each page names itself in its heading.

**Touch:** new in `src/lib/posts/`: `text.ts`, `member.ts`, `page.ts`, `store.ts`, with their tests; new
`src/app/api/posts/route.ts` and `src/app/api/posts/[postId]/route.ts`; `e2e/net3-requests.spec.ts` under
your marker.

**What to make**
- `checkPostText` (500 letters), `checkCommentText` (300), `checkAskText` (1,000), on `cleanText` and
  `letterCount`.
- `requireMember()`: the signed-in account, or the refusal: 401 `signed_out`; 403 `blocked` for the account
  or this device, as `/api/contrib` does.
- `resolvePage(ref)`: what a post keeps of its page, or null when there is none. The page's own id (a
  work's own record id, where any of its record ids leads; the successor of a place that was
  replaced); its name in Bangla and English as the page's heading gives it, cut at 300 letters (the
  table refuses more, and one work in ten has a longer title in the record: take the headline); for a
  work, today's stage and stale plan, read through `loadCardsAligned`. Card 3's strip reads the same
  function, so the two cannot disagree.
- `createPost(…)` and `deletePost(…)`, each taking the database and `now`.
- `POST /api/posts`, strict body `{ key, page: { kind, id }, body }`, answers 201 `{ id, path, state }`;
  `DELETE /api/posts/[postId]`.

**Mind**
- **The order of refusals:** switch off 404; another site 403; too many from this address 429 (`postsIp`);
  the body 400 or 413; signed out 401; blocked 403; no such page 404 `no_such_page`; words 422 `empty_post`
  or `post_too_long`; the member's own limits 429.
- **A second try posts once.** The answer can be lost after the server has saved, so the sheet sends the
  same `key` (22 characters, `client_key`) with every try. A key this member has used answers 200 with
  that first post, before any limit is counted. Two requests with one key at the same moment make one
  post.
- **The limits** come from `postSettings()`: an hour, and a day in Dhaka. They are counted with
  `rateLimit` inside the post's own transaction, so a post that fails uses nothing up and two posts at one
  moment cannot both be the last. The 429 names the limit (`posts_per_hour`, `posts_per_day`) and gives
  `retryAfter`: the screen says when the member can post again. Locks are taken in one order: the
  limits, the post, the tally last.
- Deleting gives nothing back to the limits and does not lower the tally. A member can delete their own
  post in every state (C7: "at any time"). Somebody else's post, an unknown id and a malformed one get
  the same 404.
- `cleanText` is all that may change in the words. The joiner inside a Bangla word (`র‍্যাব`, U+200D)
  stays, and so does a web address as typed.
- Not here: holds (card 29), photos (card 8), reading (card 4).

**Tests first:** those of the PLAN block, and: the key, tried again and twice at once; a replaced place; a
work named by another of its record ids; each limit at its edge with a fixed `now`, and across midnight in
Dhaka; a failed insert uses nothing up; the tally after a post and after a delete.

**Done means:** the unit and integration tests under `src/lib/posts` pass; `net3-requests` passes for your
two addresses (`E2E_NET3=1`); `net3-off` passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c2-posting` · worktree `.claude/worktrees/net3-c2` · port 3252 · handoff
`docs/handoff/102-net3-c2-posting.md`.
