# net3 card 8: photos on the server

Card `docs/specs/network-3-posts/cards/08-photos-server.md`, branch `net3-c8-photos-server`. Everything stands behind
`postsLive()`, but for the worker's job. No screen, no migration, no new dependency.

## What the next cards use

| Address | Answers |
|---|---|
| `POST /api/posts/photo`, the raw picture | 201 `{ photoId, width, height }` · the refusals of `/api/media` · 429 `too_many_unsent` (8 in no post) |
| `POST /api/posts` with `photos` (0 to 4) `{ photoId, position: { lat, lng, accuracy, at }, takenAt, tag?, pinHere? }` | 201, with `pinOffered` when a pin was ticked · 409 `photos_not_found` · 422 with the `photoId`: `no_position`, `invalid`, `outside`, `too_coarse`, `stale`, `clock`, `old` |
| the same with `page: { kind: 'here' }` | the page of the union, else the upazila, of its first photo |
| `GET /api/posts/photo/<id>?v=<v>`, small: `&size=thumb` | WebP, asked about again each time (304) · 404 for whoever may not have it |
| `POST /api/posts/photo/<id>/blur` `{ spots: [{ x, y, w, h }] }`, 1 to 50 | 200 `{ id, v }`, the new `v` · 404 not theirs |

Types: `NewPhoto`, `PhotoRefusal` (`photos.ts`), `BlurRect`, `MarkBox`, `markBox`, `drawCells`, `MAX_MARKS` (`blur-cells.ts`, safe in the browser).
**Cards 9b, 10:** 8 unsent photos a member, and 30 uploads an hour: upload with the post, not at each press of the shutter.
**Card 9a:** draw a mark with `markBox` and `drawCells`, as the server does: null means no part of the photo. **Card 26:** a member's own blur destroys the clear
copy kept for somebody else's request too, so "put back" can find nothing. **Card 5b:** add `/p/<id>` to `ofThePlace` in
`net3-photo-place`. **Card 33:** the job `posts` and the limits `posts:photo:*` are in no document yet.
Tests: `seedPost({ photos: [{ picture }] })` writes files too. `cleanPosts({ accounts })` does not find a post without an account: give its id.

## Checks and what proves them

- **C11** `photo.int`, `photo-routes.int`: each reason, by the photo's id, and no post is left; the camera's own data is in no file.
- **C12** the same: the union at exactly 1 km, the upazila alone beyond it, the nearest one 300 m outside the outline.
  `net3-photo-place`: the spot's numbers are in none of over 40 pages and answers, each of which has to answer as it should.
- **C13** `photo.int`: at the site, away from it, and no known site. **C14** the spot opens under this photo's id alone.
- **C74** `photo-routes.int`, `net3-photo-place`: six states, four readers; gone at the next request, also for a browser that has it.
- **C16, C17, C7** pin offered and not; no clear file after a blur, two blurs at once, a blur that loses to a deletion; the job.
- The database server's log of four hours of these tests holds none of the points they use (a refusal without `quietly` does show there).
- 30 mistakes made on purpose, one at a time: 29 fail a test. The 30th took away one of two locks on the owner of a blur; without both, a test fails.

## Decided here, not in the plan

- **At most 50 marks in one blur**; more go in another request. Measured: 0.7 s at the size of a face, 4 s over the whole photo each.
- **One pin a post**, from the best position ticked. Not offered (limits, known site, a purchase, rough): the post is made and says so.
- `rough` means "the upazila alone": also for a good position where no union has an outline. A tag is kept on a work's post only.
- Where the outlines know the district alone, the place stays empty, for the column takes no district. Today no point of the country is so.
- A blocked member cannot blur, as they cannot post. They can delete.
- Within a kilometre outside the border, or the phone's own accuracy, a point counts for the nearest upazila: the card's rule holds there too.

## Changed after the review, by the lead

- **The squares of a blur lie on one grid over the whole photo** (each 1/50 of its longer side), and every mark is widened to whole squares.
  Before, each mark had squares of its own, and somebody with many small marks and the clear edges could work part of the picture out.
- **A new file is announced in `app.photo_trash` before it is written**, due an hour later; the photo's row takes the line out. So a server
  that stops in between leaves no picture behind. The sweep takes only lines whose time has come, by the database's clock.
- The time a photo was taken is never later than now, whatever the phone's clock says. A test holds that the lookup of a place logs no position.
- Known and left: 12 uploads at the same instant can pass the limit of 8; of 8 blurs of one photo at the same instant some answer "not found".

## Files outside the card's list

`auth/position.ts` and `contrib/places.ts` (the nearest place has to be looked up inside `placeOfPosition`; step 2 asks for none and is
unchanged), `contrib/http.ts` with both `/api/media` routes (one source for the refusals and headers of a picture), `contrib/limits.ts`.

## Not run, and doubtful

- As told: no production build, no whole e2e suite. Of the specs that use `/api/media`, only `contrib-api`.
- A database connection that drops exactly while a blur is written can leave a row whose files are gone: that photo is then 404.

**Reviewer, first:** `attachPhotos` and `offerPin` in the post's transaction, `photoAccess`, then `blurOwnPhoto` against a deletion.
