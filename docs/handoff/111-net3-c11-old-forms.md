# 111 — net3 card 11: the old forms close, the helpers stay open

Branch `net3-c10-camera-first`, after card 10 (handoff 110). No table, no migration, no new package. All of it stands
behind `postsLive()`; with posts off every address, screen and word is as before.

## What was built
- **`POST /api/contrib`** answers 403 `closed` for `photos`, `report`, `open` and `answer`; **`POST /api/media`** 403 `closed` before
  a byte is read. `pin` and `confirm` go on, with no account, and wait. The rule is one line: `takenWithPosts(kind)` in
  `src/lib/contrib/rules.ts`; a kind that is added later is closed until it is named there.
- **The contribute page** has "Place" and "Site check"; "Place" alone where no site is known, then with nothing to choose
  from. At `?add=photos` and `?add=report` a line says that photos and words about a work are posts now, with "Post" for
  this work (a visitor joins first). The address stays until something is chosen, so a reload says it again.
- **"I know where this is"** goes to "Place", with no photo.
- **A form left open from before** says in words that nothing was sent and where to post: the report and photo forms, the
  photo flow of `/capture`, the answer to an open report. What was written stays in it.
- **Open reports** and their approved answers are there to be read. Nobody is asked "Do you know which work this is?", and
  "Which work is this?" stands only where somebody has said it.
- **Words** that were no longer true, new while posts are on: the line of "Place" when its map does not open ("… or send
  photos or a report"), and the last line of "Your privacy" on the About page.
- **`docs/SPEC.md` §8**: the three rows of PLAN §6, in the words of SPEC §7.

## The checks, and where
- C66, C67, C68, C65: `e2e/net3-old-forms.spec.ts` (22 tests, both languages where there is a screen).
- C9: `e2e/net3-no-gallery.spec.ts` (18 tests, both languages): no `input[type=file]`, hidden ones too, no "From the gallery", and
  no file asked for by any press. Screens looked through: the camera's first card, the camera view, its Join sheet, "Which
  work is it", the post sheet with a photo, the blur; `/capture` and `/capture?work=` for a visitor and for a member, before
  the camera, with it on and after; the pages of a work, a place, an office and a firm, each with its post sheet and its
  camera; a post's own page; the feed and "Which page is this post for?"; the contribute page at five addresses; an open
  report; corrections; My page; Following; a union's page; "Help find".
- The words for `closed` in the photo flow and in the answer to an open report: `e2e/closed-forms.spec.ts`, which runs with
  posts off, where those forms are, and gives the refusal itself.
- Three screens in `net3-layout`. Fourteen deliberate breaks, one or more in each part of the card, each found by a test of
  its own.
- With posts off, unchanged and passing: `contrib-screens`, `contrib-journeys`, `contrib-api` (desktop), `camera`, `net3-off`,
  `capture` but for its LGED road. `open-report`, `photo-shows` and `report-answer` passed once this scratch database was lent
  what it lacks: LGED road 152703068 and, for the last, a union that has works in place of the spec’s own (UN-848).

## What I decided
1. "I know where this is" keeps its address `/capture?work=…&know=1`, and that page sends the reader on. So the button on the map
   needs no switch in the browser, and an address from before works too. One step back is the map.
2. The page of an old address shows its line above, and "Place" and "Site check" under it, not instead of them.
3. A blocked device sees today's line alone, also at an old address.
4. "A question that nobody can answer is not asked": on an open report without an answer the section is left out.
5. The About page is on no card's list; its line was false with posts on, so I changed it here.
6. `CaptureFlow.tsx` is out of bounds in PLAN; it got one line, the word for `closed`.

## In doubt
- Privacy and Terms still speak of photos and reports sent without an account: card 31. The deletion text: card 32.
- `docs/SPEC.md` now says that a blur and a removal can be asked for without an account, as SPEC §7 words it. The forms
  come with cards 20 and 21.

## For later cards
`takenWithPosts(kind)`; `seedBefore({ kind, status, … })` in `src/lib/contrib/testing/e2e.ts` makes what was sent before posts, with
its photo; `contrib.error.closed`.

## What a reviewer tries first
1. `/contribute/<work>?add=photos` as a visitor, then as a member; choose "Site check"; reload.
2. "Help find", "I know where this is", one step back, forward, "Use my location", send; look at `app.contribution`.
3. With posts off: open the report form, answer `/api/contrib` with 403 `closed`, and read what it says.
