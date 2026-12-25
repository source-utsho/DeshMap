# Card 8a — The photo rules as plain functions

Read [00-build](00-build.md) first. Size M. Runs beside card 1: it needs nothing from it, no database,
no server and no browser.

**Goal.** What a post's photo must pass, as functions with tests: the position check, "taken at the
work's site", the blur, and the lock on the exact spot. No table, no route, no screen: card 8 connects
them, and card 9 uses the blur rule on the phone.

**Checks:** none of its own. It carries C11, C13, C14 and C17.

**Read:** PLAN §2 f and g, §6 "Card 8"; SPEC C10 to C14 and C17; `src/lib/auth/contact.ts` from "marks
and locks" on, with its test; `src/lib/auth/position.ts` lines 1 to 70; `src/lib/contrib/confirm.ts`
lines 125 to 178; `src/lib/contrib/image.ts`; `WorkPlace` in `src/lib/data/works.ts`; what `role` means
in `docs/LOCATE.md` (grep); sharp's current documentation on `extract`, `resize` and `composite`.

**Touch:** `src/lib/auth/contact.ts` and its test; `src/lib/contrib/image.ts` (exports only); new in
`src/lib/posts/`: `photo-position.ts`, `at-site.ts`, `blur-cells.ts`, `blur.ts`, each with its
`*.test.ts`. Nothing else.

**What to make**
1. **The lock.** Beside step 2's kinds, `lock` and `unlock` take `{ kind: 'photo', id }`. The photo's id
   becomes part of the associated data, so the type itself asks for it on a photo and refuses it on the
   others. An id that is not 22 characters of base64url is refused. Step 2's kinds keep their exact
   bytes: before you change anything, lock a value of each kind with a test key and keep the results in
   the test as constants; they open afterwards.
2. **`checkPhotoPosition(input, { maxAccuracyM, maxAgeSec, now })`** for
   `{ lat, lng, accuracy, at, takenAt }`: strict shape; inside `COUNTRY`; accuracy at most
   `maxAccuracyM`; `at` within `maxAgeSec` of `takenAt`, before or after; neither more than
   `MAX_SKEW_MS` ahead of `now` (step 2's ten minutes: phones' clocks differ); `takenAt` at most a day
   old (an unattached upload lives a day). It answers the checked values or one reason: `invalid`,
   `outside`, `too_coarse`, `stale`, `clock`, `old`. The two limits come from the caller: no defaults.
3. **`takenAtSite(position, places)`**: true when the position is good to 100 m or better and lies at most
   300 m (`PHOTO_YES_METRES`) from a P1 or P2 shape of the work that is its site, not an office. It takes
   `WorkPlace[]` as `getWork` gives them. A work with nothing drawn: false.
4. **`blurCells(width, height, photoLongSide)`** in `blur-cells.ts`, safe in the browser: how many cells a
   marked rectangle is reduced to. At most 12 along its longer side, no cell smaller than one fiftieth
   of the photo's longer side, never fewer than one. A fixed share of the size would not do: one
   eighth of a rectangle 800 pixels wide still shows a face.
5. **`blurRegions(photo, rects)`** on the server: `photo` is a stored picture, `rects` are fractions of it
   (0 to 1). It answers the full picture and the thumb, encoded as `image.ts` does it, inside a decode
   slot, with no metadata. Rectangles are clipped to the photo; one with no area is refused; any number
   and any size is allowed (the limits for strangers' requests are the caller's).

**Mind**
- No coordinate reaches a log or an error text. These functions log nothing.
- What is left inside a rectangle comes only from the averages of its cells, so nothing can sharpen it
  back.

**Tests first**
- `contact.test.ts` — a photo's lock opens under its own id and not under another id, as `position`, or
  with one byte changed; the constants still open; `@ts-expect-error` lines for a photo without an id and
  an email with one.
- `photo-position.test.ts` — every rule just inside and just outside its edge.
- `at-site.test.ts` — 299 m at 100 m accuracy yes; 301 m no; 50 m at 101 m accuracy no; a P2 line is
  measured to the line, not to its ends; P3 to P6, an office row and a row with no shape never.
- `blur-cells.test.ts`, `blur.test.ts` — a picture of one-pixel black and white lines: inside, the lines
  are gone, in the full picture and the thumb; outside, nothing changes beyond the encoder's error; a
  rectangle over the whole photo leaves at most 12 cells; one of 3 pixels; one across the edge; none
  with no area; 20 rectangles on 1,600 × 1,200 in under 3 seconds; no EXIF, XMP or ICC in the result.

**Done means:** the tests above pass; `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.

**Yours:** branch `net3-c8a-photo-rules` (from `net3-step`) · worktree `.claude/worktrees/net3-c8a` ·
handoff `docs/handoff/108a-net3-c8a-photo-rules.md`.
