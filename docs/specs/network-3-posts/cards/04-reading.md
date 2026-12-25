# Card 4 — Reading posts

Read [00-build](00-build.md) first. Size M. Beside cards 2 and 3; stands on card 1.

**Goal.** The read side every screen uses: a page's posts, with the works' posts of a place, an office and
a firm; one post at its own address; what is said when a post cannot be shown; nothing in bulk.

**Checks:** C18, C30, C73.

**Read:** PLAN §2 a, c, r, s and §6 "Card 4"; handoff `101-net3-c1`; `src/lib/data/now.ts` `placeWhere`,
`pack`, `unpack`; `src/lib/data/cursor-seal.ts`; `src/app/api/now/route.ts` (the model of a read);
`src/lib/posts/visible.ts`; in the four page files, only how each page names itself.

**Touch:** new `src/lib/posts/read.ts` and `mark.ts` with their tests; new `src/app/api/posts/page/route.ts`;
new `e2e/net3-no-bulk.spec.ts`; `src/lib/data/now.ts` (export `placeWhere`, nothing else: the rule of which
works are in a place is written once); under your marker: `PostView` in `src/lib/posts/types.ts`, and your
address in `e2e/net3-requests.spec.ts`.

**What to make**
- `PostView`, which cards 5 and 12 to 16 all use: `id`; `state`; `name` (the member's name now, null for "A
  citizen"); `mark` (0 to 7, null without a member); `mine`; `at`; `page` (`kind`, `id`, `title` in both
  languages, `gone`); `body`; `photos` (`id`, both sizes in pixels, `tag`, `takenAt`, the place's name in both
  languages, `rough`, `atSite`, and `v`: a few letters from a hash of the stored name, which go into the
  photo's address so that a blurred photo has a new one); `likes`, `liked`, `comments`. Card 5a adds the
  strip.
- `postsOfPage(ref, { cursor, viewer })`: 20 posts, newest first, with `next` and `ended`.
- `postsCount(ref)`: how many the page lists, by the same condition as the list.
- `getPost(id, viewer)`: the post; or `hidden`; or `removed`; or nothing.
- `GET /api/posts/page?kind&id&cursor`: `postsReadIp`, no-store; a cursor that is forged or of another page
  is refused with 400.

**Mind**
- **Which posts a page lists.** A work: its own, whichever of its record ids the post holds (join through
  `pub.record`, never compare record ids). A place: posts on its page, on the page of a place it has
  replaced, and of every work in it (`placeWhere`). An office, a firm: posts on its page and of its works.
  A union's own posts are not listed on its upazila's page: that is the feed's job.
- **The list is the same for everybody.** Hidden, waiting and removed posts are in no list, their author's
  view included (C36: the author sees them on "My page"). At the post's own address the author still
  sees a waiting or a hidden post whole; others get `hidden`, and nothing at all for one that waits. A
  removed post is `removed` for everybody.
- A post whose record, office or firm is gone is in no list, and is read at its address with `gone` and
  the title it kept. Otherwise the title is the one the page has now.
- Start from `app.post` and join outward: posts are few, works are 1.29 million.
- The cursor holds the time in microseconds, as text. A JavaScript date drops them, and two posts of one
  millisecond would then be shown twice or never.
- `sealCursor` ends a list after ten pages, and after five when the scope starts with `place:BD:`. Name the
  scope so that the country's page gets five.
- **What must not be in an answer:** an account id, a coordinate, a reporter. A unit test reads the SQL of
  `read.ts` and fails on the `spot` column.

**Tests first:** those of the PLAN block, with the author's case as above; two posts in one millisecond; a
replaced place; the count equals the list; a name that changes; the mark is the same for one member and
spread over eight; comments that are hidden or whose clock has run out are not counted.

**Done means:** the unit and integration tests under `src/lib/posts` pass; `net3-no-bulk` and your part of
`net3-requests` pass (`E2E_NET3=1`); `net3-off` passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c4-reading` · worktree `.claude/worktrees/net3-c4` · port 3254 · handoff
`docs/handoff/104-net3-c4-reading.md`.
