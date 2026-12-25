# Card 8 — Photos on the server

Read [00-build](00-build.md) first. Size M. Beside cards 5a and 6; stands on cards 1, 2, 4 and 8a.

**Goal.** A post carries photos: uploaded, checked with their position, described by place, the exact spot
locked, and served by the state of their post.

**Checks:** C11, C12, C13, C74.

**Read:** PLAN §2 a ("Within a minute"), f, g and §6 "Card 8"; SPEC C11 to C17 and C74; the handoffs of cards
1, 2, 4 and 8a; `src/lib/contrib/media.ts`; `src/app/api/media/route.ts` and `[id]/route.ts` (the models);
`src/lib/auth/position.ts` `placeOfPosition`; `src/lib/contrib/places.ts` `placeAtPoint`;
`src/lib/contrib/store.ts` `createContribution` for a pin; `worker/jobs/index.ts`.

**Touch:** new `src/lib/posts/photos.ts` with integration tests; `store.ts` and `src/app/api/posts/route.ts`
(photos in the body); new `src/app/api/posts/photo/route.ts`, `photo/[photoId]/route.ts` and
`photo/[photoId]/blur/route.ts`; `worker/jobs/index.ts` (job `posts`); new `e2e/net3-photo-place.spec.ts`;
your addresses in `e2e/net3-requests.spec.ts`.

**What to make**
- **Upload** (`POST /api/posts/photo`): a member's raw picture, stored unattached with `processPhoto`; the
  refusals of `/api/media`, the count of unsent photos kept for the member.
- **Attach**: the post's body gains `photos` (1 to 4): `{ photoId, position, takenAt, tag?, pinHere? }`. A post
  is words, or photos, or both. Each photo is this member's own and unattached, or the post is refused
  (`photos_not_found`). `checkPhotoPosition` with the two settings; refused positions name their reason.
- **Where it was taken**: at 1 km or better the union, rougher the upazila alone (`rough`); `at_site` through
  `takenAtSite` for a post on a work; the spot locked under the photo's own id.
- **`page: { kind: 'here' }`**: the post goes on the page of the union, else the upazila, of its first photo
  (card 10 uses it).
- **"Pin it here"**: for a work with no known site and a position good to 50 m, a waiting pin through
  `createContribution`, as today's pin, with today's limits. The answer says whether it was offered.
- **Serving** (`GET /api/posts/photo/[photoId]`): everybody while the post is shown; author and moderator
  while it is hidden or waits; the moderator alone once it is removed; its uploader while unattached.
- **The member's own blur** (`…/blur`): their own photo, any part; the clear files are destroyed at once.
- **The job `posts`**, every minute: files in `photo_trash`, and uploads unattached for a day.

**First, one gap in card 8a's blur.** A mark smaller than a fiftieth of the photo's longer side becomes one cell
of its own size, so it hides almost nothing, and many tiny marks side by side leave a face readable. Put
`markBox(rect, width, height)` in `blur-cells.ts` (pure, for the browser too): whole pixels, rounded outwards,
kept inside the photo, and grown around its middle to at least a fiftieth of the longer side both ways.
`blur.ts` uses it. Test it with a mark of 4 pixels, one of 1e-16, one at each edge, and a face-sized part
covered by tiny marks: no cell is finer than the rule.

**Mind**
- **A blur can lose to a deletion.** When the update of the photo's row changes nothing, no row names the new
  files, so the trash will not get them: delete them there. Both names change in one update, or in two that
  stand in one transaction.
- **The point travels in clear only inside `placeOfPosition`** (its transaction keeps it out of the logs). No
  address, limit key, error or log line carries it. Look places up before the post's transaction, not in it.
- **Just outside an outline.** Embankments, ghats and chars lie at the edge of the outlines we have, and
  phones are off by metres. When no place holds the point, take the nearest upazila (else district) within
  1 km or the position's own accuracy, whichever is more, and mark it `rough`. None there: refused as
  `outside`.
- The access rule is `visible.ts`; compare at read time, so a hidden post's photo is gone at the next request.
  `private, no-cache` with an `ETag` made from the stored name (a hash, not the name). The 304 comes after
  the access check. The address may carry `v` (card 4): it changes with the picture and is otherwise ignored.
- A new file is written before the row that names it, and removed again when the row fails.
- The trash is emptied also while posts are switched off: a deleted photo's file must go. Look first
  whether the table is there: the worker may run before the migration.
- The post, its photos and the pin offer are written together or not at all, inside `createPost` of card 2:
  its transaction locks the account, counts the limits, writes the post; the photos come next, the tally
  stays last. `checkPostText` answers `empty` for no words: that is allowed when there are photos.

**Tests first:** those of the PLAN block that 8a has not covered, and: a photo of another member, one used
twice, five photos; a refused position leaves no post; a point 300 m outside the coast's outline; `here`; the
pin offered and not offered; the member's blur leaves no clear file; the job.

**Done means:** unit and integration tests under `src/lib/posts` pass; `net3-photo-place` and your part of
`net3-requests` pass (`E2E_NET3=1`); `net3-off` passes; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c8-photos-server` · worktree `.claude/worktrees/net3-c8` · port 3258 · handoff
`docs/handoff/108-net3-c8-photos-server.md`.
