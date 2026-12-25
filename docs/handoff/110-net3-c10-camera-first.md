# 110 — net3 card 10: the camera-first ways end in a member's post

Branch `net3-c10-camera-first` (from `net3-step` at 1a0dce8). No table, no migration, no new package. With posts off nothing changes: `camera`, `capture`, `net3-off` pass
unchanged.

## What was built
- **The camera view** (`CameraPane`, new `PostShutter`): the start card has SPEC §5's three lines in the place of "your position stays on this phone". The view opens for
  everybody without a position, as today. A member's shutter waits for a position that will do, with a line that says for what, and "Try again" after a refusal. A visitor's
  tap opens the Join sheet and takes no photo. Who is signed in is asked each time the camera comes on: a member who was signed out meanwhile is told so, and signs in
  before the photo. Camera, position and compass are off under any sheet.
- **"Which work is this photo of?"** (`WhichWork`, a part of the post sheet): the works within 300 m, nearest first, five until "Show more"; those that name the LGED road;
  the search (works alone); "None of these", which sends `page: { kind: 'here' }`: the server's union or upazila gets the post.
- **The site**: near a known site "Is this the site?", sent after the post as today's waiting `confirm`; where no site is known "Pin it here", from 50 m or better, with
  what a moderator does said before the tick.
- **`/capture`** (`PhotoPost`): a member has the post camera on the page itself, a visitor joins first. "Help find" → "Add a photo" leads there with its work; nobody is
  asked which.
- **Under "Posted"** a line for the pin (waits / not taken) and for the answer (waits / given before / not sent).

## The checks, and where
- C15, C16, C10 and C1 at the camera view: `e2e/net3-camera-first.spec.ts` (25 tests, four journeys in both languages). What the draft sends: `post-draft-first.test.ts`.
  What is asked by which position: `which-work.test.ts`. Seven screens in `net3-layout`. Thirteen breaks made on purpose, each found by its own test.
- This scratch database holds no LGED roads and no cancelled work: "On an LGED road" (`capture`) and three cases of `capture.int.test.ts` fail as before.

## What I decided
1. The question is its own part and not card 13b's chooser: works by the photo's position, "None of these" and the site belong to it alone. It uses that chooser's rows and
   search, so there is one search.
2. Nothing is chosen for the member. "What does the photo show?", the open reports on the road and the small drawing of the dot are not in the new flow: nothing of a post
   keeps them.
3. Works by one office at one place often share a headline (up to six in a row). While posts are on, `/api/near` also gives the source's own title, as the camera's cards
   have it, and the row shows it.
4. "Is this the site?" follows today's rule (300 m, up to 100 m more for a rough position) with the photo's own position. Today's flow also asks when the position is over
   50 m, however far away the site is; here it does not.
5. A pin belongs to one photo, the best at the tick, and goes with it. Another page takes the pin and the answer away. An answer once given stays in sight until it is sent,
   also when the next photo is of another spot.
6. After Facebook the member stands at the start card, with "You are signed in. You can take the photo now." and the focus on its button; the camera does not come on by
   itself.
7. What was begun stays while the camera view or `/capture` is open: "Finish your post" n/4. The tab keeps words only.

## In the merge of net3-step at 59d795c (the review fixes of 9a, 9b, 13a, 13b, 16)
- The pin and `page: here` are part of what is compared letter by letter. The answer about the site is not: it goes after a post. After "An earlier try has made this post"
  it stays beside what is still here.
- When another member comes, that answer goes with the photos. At both cameras the name is known before the photo, and the draft is told (`readBy(member)` without a page).

## Files outside the card's list, and why
`post-draft.ts`, `kept-words.ts`, `types.ts` (pin, answer, `here`); `PostSheet`, `PostSheetLazy`, `PageChooser` (the slot, the first question); `PostCamera`, `photo-fix.ts`
(lines and readings shared with the view); `sensors.ts` (a reading's own time); `Panes.tsx`; `/api/near`, `data/capture.ts` (titles); `made-up-phone.ts` (a refusal has its
standard constants).

## In doubt
- First load of `/`: `Panes` hands the camera view one more prop, the rest comes with that view. Not measured (no build).
- A position withdrawn while the camera is on shows as "more than 60 seconds old", not as a refusal (`sensors.ts`).

For later cards: `PostSheetLazy photoFirst={{ work }}`, `ChosenWork`, `useNow`, `waitLine`, `ComposeWords`, `FinishButton`. Card 24: a pin's position is in
`app.contribution` as ever, the photo's in `app.post_photo.spot`.

## What a reviewer tries first
1. The shutter as a visitor, by Facebook; then a photo, "Show more", "None of these", another page, back.
2. Tick the pin, take a second and better photo, remove the first; post; look at `app.contribution`.
3. Break the connection between the post and the answer about the site.
