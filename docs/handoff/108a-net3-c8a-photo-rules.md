# net3 C8a: the photo rules as plain functions

Card: `docs/specs/network-3-posts/cards/08a-photo-rules.md`. Branch `net3-c8a-photo-rules`, from
`net3-step`. No table, route, screen, migration or dependency.

## Built, and the test that proves it

| What | Test |
|---|---|
| The lock binds a photo's exact spot to its photo's id (C14); step 2's kinds keep their bytes | `src/lib/auth/contact.test.ts`: other id, `position`, any byte changed, bad ids, `@ts-expect-error` lines; four constants locked by the code before the change still open |
| `checkPhotoPosition` (C11, server part) | `src/lib/posts/photo-position.test.ts`: each rule at its edge and just past it |
| `takenAtSite` (C13) | `src/lib/posts/at-site.test.ts` |
| `blurCells`, `blurRegions` (C17, server part) | `src/lib/posts/blur-cells.test.ts`, `src/lib/posts/blur.test.ts` |

## Names for the next cards

- `lock({ kind: 'photo', id }, value)`, `unlock({ kind: 'photo', id }, locked)`; types `PhotoLock`,
  `LockFor` (`src/lib/auth/contact.ts`).
- `checkPhotoPosition(input, { maxAccuracyM, maxAgeSec, now })` → `{ ok: true, value }` or
  `{ ok: false, reason }`; `now` in ms (`src/lib/posts/photo-position.ts`).
- `takenAtSite({ lat, lng, accuracy }, work.places)` (`src/lib/posts/at-site.ts`).
- `blurCells(width, height, photoLongSide)` → `{ cols, rows }`; type `BlurRect` `{ x, y, w, h }`,
  fractions (`src/lib/posts/blur-cells.ts`, safe in the browser).
- `blurRegions(photo, rects)` → `{ full, thumb }` (`src/lib/posts/blur.ts`, server). It throws
  `RangeError` for a bad rectangle and `PhotoError` (`busy`, `unreadable`, `not_an_image`).
- `decode` and `encode` are now exported from `src/lib/contrib/image.ts`; nothing else changed there.

## Decisions the plan did not make

1. The averages are computed in our code, not by sharp's `resize`: its reduction also weighs pixels
   of the neighbouring cells. The result is copied into the decoded pixels, so `composite` is not used.
2. Marks are applied one after the other on the same pixels. Read from the clear photo, a small mark
   inside a larger one would have brought detail back. **Card 9's canvas must do the same.**
3. A mark is rounded outwards to whole pixels. An empty list is refused, so that a caller never
   destroys a clear photo for a blur that did nothing. Only WebP is taken: that is what is stored.
4. A place with the role `delivery` is not the work's site. A row with no role is (older rows and
   approved citizen pins have none).
5. When several reasons hold, the order is `invalid`, `outside`, `too_coarse`, `clock`, `stale`, `old`.
6. A bare `'photo'`, or an id on another kind, is also refused when run, not only by the types.

## Limits to know

- Each small mark is one cell, so many tiny marks side by side leave a mosaic as fine as the marks.
  The card allows any size; card 9 can set a smallest mark on the phone.
- A blurred photo is encoded a second time as WebP, so the rest of it loses a little too.

## Not done

Nothing of the card is left out. No e2e, build or integration test was run (none is asked for).

## Try first

`blur.test.ts`, "does not bring detail back" and "keeps only the averages of the cells".
