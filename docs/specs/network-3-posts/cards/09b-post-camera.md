# Card 9b — The post camera

Read [00-build](00-build.md) first. Size M. Beside cards 9a, 13a, 13b and 14; stands on cards 7 and 8.

**Goal.** The post sheet takes up to four photos with the live camera, each with the phone's position.

**Checks:** C10.

**Read:** PLAN §2 f and §6 "Card 9"; SPEC C9 to C12, C15 (the last sentence) and §5 (the lines before the
camera, the camera, under a photo), §7 rule 3; the handoffs of cards 7 and 8; `CameraPane.tsx` lines 130 to
260 (opening, refusals, stopping); `shutter.ts` `grabFrame`; `src/components/live/sensors.ts`;
`src/components/contrib/upload.ts` or wherever `uploadPhoto` lives; `e2e/camera.spec.ts` (the fake camera).

**Touch:** new `src/components/posts/PostCamera.tsx` with its lazy wrapper; `PostSheet.tsx` (photos;
`initialPhoto`, which card 10 uses; the editor of card 9a, by the props in its brief, once it is merged);
`src/components/live/sensors.ts` only if a fix's own time cannot be had otherwise; `compose` words under your
marker; `CLAUDE.md` (rule 3, the approved sentences of SPEC §7, no others); new `e2e/net3-photo.spec.ts`;
your screens in `e2e/net3-layout.spec.ts`.

**What to make**
- "Add a photo" in the sheet: first the two lines of §5 and "Live camera only"; a tap asks for the position;
  only when there is one of 5 km or better does the camera open.
- The camera: the picture, the shutter, what the shutter is waiting for in one line, "Done". Up to four
  photos; each can be taken away, blurred, and, on a work's page, marked before, during or after.
- "Post" sends the photos one by one, then the post. A photo that has arrived is not sent again on "Try
  again".

**Mind**
- **Nothing leaves the phone before "Post"**: not the picture, not the position. The server keeps 8 unsent
  photos of a member (then 429 `too_many_unsent`) and takes 30 uploads an hour: both have their line.
- **How old a position is, by one clock.** Ask with `maximumAge: 0`. A browser may still hand out an old
  one first, and `timestamp` may be satellite time, minutes away from the phone's clock. So: a position
  whose `timestamp` is further from the phone's time than the limit counts for nothing until the next one
  comes; when the next stands equally far off, the difference is the clock's, not an age. `at` and `takenAt`
  are both sent in the phone's time. A pure function with its own test.
- The shutter is off while the newest position is older than 60 seconds or rougher than the setting, and
  works again by itself when a better one comes.
- Each photo keeps the position and the time of its own moment, not those of the last one.
- Every way to have no photo has its own line and leaves the words box: refused; no position; too rough;
  camera refused; no camera; a browser inside another app without a camera ("open DeshMap in your phone's
  own browser", C9).
- No screen on this way says that the position stays on the phone. That line is no longer true here.
- The camera and the position stop on "Done", on close, when the tab is hidden, and on sign-out in another
  tab. The camera's light must not stay on.
- Look at the `Permissions-Policy` in `next.config.ts`: camera and position must be allowed on the four pages.
- The two limits come from the server's settings through props, not from a constant in the phone.
- A refused position or photo from the server names its reason: say it in words, keep the rest. For `clock`
  and for `old`, the words also name the phone's date and time: a clock that is a day slow gives `old`.

**Tests first:** those of the PLAN block about the camera, and: a photo taken 61 seconds after its position; a
position that becomes good while waiting; four photos and no fifth; the network lost at the second photo;
the tab hidden and shown; the uploaded request holds the position of that photo.

**Done means:** your spec passes with `E2E_NET3=1` in both languages at 360×740, and so does card 7's; `camera`
and `capture` specs pass unchanged (posts off); `net3-off` passes; `pnpm typecheck`, `pnpm lint` and
`pnpm test` pass; look at your own screenshots of each step and say in the handoff what you saw.

**Yours:** branch `net3-c9b-post-camera` · worktree `.claude/worktrees/net3-c9b` · port 3267 · handoff
`docs/handoff/109b-net3-c9b-post-camera.md`.
