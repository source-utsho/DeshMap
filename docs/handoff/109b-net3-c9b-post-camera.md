# net3 card 9b: the post camera

Card `docs/specs/network-3-posts/cards/09b-post-camera.md`, branch `net3-c9-blur-camera`, after card 9a in the same session. In the post
sheet stands "Add a photo": first the three lines of SPEC §5, then the phone's position, then the live camera. Up to four photos, each with
the position and time of its own moment; each can be blurred, taken away and, on a work's page, marked before, during or after. "Post" sends
the photos one by one, then the post. Rule 3 in `CLAUDE.md` has the approved sentences of SPEC §7. No route, no migration, no new dependency.

## Names the next cards use

| Name | One line |
|---|---|
| `limits={photoLimits()}` on `PostButton` and `PostSheetLazy`, required (`lib/posts/settings.ts`) | how old and how rough a position may be: from the server's settings, by props; in the feed as `signup.posts.limits` |
| `initialPhoto: TakenPhoto` on `PostSheetLazy` | **10:** `{ picture, position: { lat, lng, accuracy, at }, takenAt, tag? }`, a photo taken before the sheet opened |
| `PostCam` `components/posts/post-cam.ts`; `inPhoneTime`, `waitsFor` `photo-fix.ts` | **10:** position and camera without a screen: what it waits for, what went wrong, when it stops; how old a position is by the phone's clock |
| `insideAnotherApp()` `post-cam.ts` | Facebook's or Messenger's own browser, which has no camera |
| `<PhotoDialog>` + `useFrame()`, `partCode()` + `<LazyPart>` | the frame of the camera and the blur editor, one history entry each; and code that comes late or not at all |
| `onHereStop(stop)` `components/join/here-stop.ts` | signed out in any tab: whatever uses the position stops |
| `madeUpPhone(page)` `e2e/made-up-phone.ts` | **10:** positions, refusals and a camera from the test, and whether the camera's light is on |

**10:** `PostDraft.send` sends neither `pinHere` nor `page: { kind: 'here' }` yet.

## Checks and what proves them

- **C10, C11:** `net3-photo`, 20 tests on the phone, the main way with Chromium's own position and test camera. A post with a photo is there for
  a visitor with "Taken within this union"; the spot and the time are in no page and no answer; nothing leaves the phone before "Post"; each photo
  goes with its own position; four and no fifth; the network lost at the second photo; the shutter waits on a rough and on an old position and
  works again by itself; eight ways to have no camera, each with its line, and the words can go; hidden tab, signed out in another tab, "Done", X,
  Escape, Back: the camera's light is off; another page chosen in the feed; closed on its way.
- **C17, before sending:** `net3-photo` "blurred before it is posted": the bytes that were sent are the blurred ones.
- Units: `photo-fix.test.ts` (18, also against the server's own rule), `post-cam.test.ts` (28), `post-draft-photos.test.ts` (40).
- 37 mistakes made on purpose, 31 in the units and 6 on the screen: each failed a test.
- C69: three screens of mine in `net3-layout`. C70: `net3-off`, `camera` and `capture` with posts off. In `capture`, "On an LGED road" fails on every
  scratch database of this step, which has no road of Patgram; with that road put in it passes.
- `Permissions-Policy` in `next.config.ts` was looked at: camera and position are allowed on every page of our own; nothing changed.

## Decided here, not in the plan

- The three lines and "Open the camera" stand on a card in the sheet, each time before the camera: the words stay in reach when there is none.
- The phone looks for a position for up to 60 s, then says so and offers "Try again". Outside Bangladesh its shutter waits too, as the server refuses.
- A photo the server refuses has a frame and its reason; "Post" waits until it is taken away.
- An upload fails after 30 s without a byte, not after a fixed time: a slow line gets its photo through. The button says which photo and how far.
- Photos are in memory only. Leaving the page to sign in with Facebook loses them; the sheet says so before.
- **Where the lead's kept words meet photos** (`kept-words.ts`, `post-draft.ts`): the words wait in the tab from before the first upload; the key
  joins them when the post itself goes, beside the post *of its words alone*. The same words sent again after a reload are then no second post
  if the first is there. `keepWords` writes only the words and key of a try, whatever it is given: no photo, id, place or time gets there.
- **Another page:** photos stay, also without words. "Before, during, after" has no default, goes with a second tap, and where the page is no work.
- **Another name in the sheet than before: the photos go,** the words stay. With a photo goes where somebody else stood.
- Turning off "keep my area" sends the same word as signing out, so the camera closes there too.

## Not done, or in doubt

- **Never tried on a real phone:** the browser's own questions, a phone with satellite time, an iPhone. That is the walk's.
- A photo sent by a first try and blurred afterwards: the clear one stays at the server, in no post and served to its member alone, for up to a
  day. The editor then says that instead of "does not leave your phone".
- `docs/SPEC.md` still describes the old camera: not in this card's list. Not run: a production build, the whole e2e suite.

**What I saw** (360 px, both languages): the card with its lines; the camera with one line under the picture, the count, shutter and "Done"; the
photos in the sheet with their buttons; a refusal with the phone's date and time. Nothing cut off, nothing over another thing.

**Reviewer, first:** `post-cam.ts` `#look` and the hidden tab; then `PostDraft.send` with a photo that the server has already.

## Changed after the review, by the lead

- **Whose photo and whose words** (`WRITTEN_BY` in `types.ts`, `memberTag` in `mark.ts`): `GET /api/auth/account` also gives `member`, a tag of the account
  that only its member gets. An upload, a post, a blur and a comment send it back in the header `x-deshmap-member`; when somebody else is signed in by
  then, the server refuses with 409 `another_member` (`requireMember(request)`) before it looks at anything. The photos go, a line says why
  (`photosGone`), the words stay, and the name is asked for again. So neither a second window nor a sign-in while photos are on their way puts one
  member's pictures and exact spots under another's name. A request without the header is taken at the cookie's word, as before.
- **One key until the post is known to be there** (`#tried` in `post-draft.ts`): what is changed after a lost answer goes under the same key. When the
  server answers with the first post, the sheet says so, with a link to it ("An earlier try had been posted after all…"), and only a new tap makes a
  second post, with photos sent anew. Before, one change after a lost answer made two posts without a word.
- **Blurred after a lost answer:** the public picture is blurred too, before the editor closes (109a, `blurSent`). Before, everybody went on seeing the clear one.
- **Photos never vanish without a word:** after a reload or a link, "The photos did not stay when the page was left"; after another sign-in, why. The words
  kept in the tab say only *that* there were photos.
- **The position:** a rough one from abroad no longer ends the search ("rough" is looked at before "outside Bangladesh"). The one question for a fresh
  position is a watch that ends with its first answer, so it stops with "Done" and with the sheet. What a try had sent is remembered without its positions.
- **The camera taken away by a call** (`mute`): the shutter waits, and after 10 seconds a line says that the camera has gone, with "Try again".
- Two rules that no test held have one now: after "Done" a late answer about the position is not used, and the tab is not listened to any more.
- **Whoever leaves the camera takes the photo along that is being made** (`making` of `PhotoDialog.tsx`, found by the last gates on a busy computer): a
  slow phone needs a second or two for a picture. Whoever tapped the shutter and "Done" at once was out of the camera before the photo was in the post: on
  /capture the sheet did not open, and in the sheet "Post" could be tapped without the photo. "Done", X, Escape, the backdrop and Android's Back now
  close the camera once that photo is in the post. A step back in the browser closes at once; the photo then comes a moment later.
