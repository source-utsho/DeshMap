# Network step 3: posts — plan

Plan for [SPEC.md](SPEC.md) as it stands at `c56e355` of branch `net3-spec` (checks C1 to C74, the
owner's rulings of 24 and 25 December 2026, decisions 1 to 39 of its section 9). Written
25 December 2026 from the code of branch `net2-step` at `7dd17b8` (`main` at `5ccda7d` plus network
step 2, sign-up, still being built). Read for it: `CLAUDE.md`, `docs/FACTORY.md` §0, `docs/specs/README.md`,
the spec whole, the head and cards C1 to C3 of step 2's plan, two research notes written today from
the same code, and the files named below, by `grep` and line ranges. One library fact was checked
in its current documentation (Context7, `/lovell/sharp`, 25 Dec 2026): `extract({ left, top, width,
height })`, `blur(sigma)` and `composite([{ input, left, top }])` exist as this plan uses them
(decision g). When it was written nothing of it was built.

**Part 1 (cards 1 to 16) is built since: 26 December 2026, on branch `net3-step`, not merged.** What it
cost and what part 2 will is in section 9. Part 2 (cards 17 to 33) is not begun: it waits for the
owner, and the switch stays off until it is there.

Checked by the orchestrator on 25 December 2026 against the spec and against the code of
`net2-step` at `8456f2d` (step 2's sheet sweep and docs card were merged by then): each check C1 to
C74 stands in exactly one card and has a named test, and every existing file and function named
below is in that code.

Checked again on 25 December 2026 against `main` at `9b53c63`. Step 2 is whole there (pull request
#34) and switched on in the private preview. The result is the same: every file and function named
below is in that code, and migrations 170 and 171 are free. Three things from step 2's last cards
are taken in: a locked spot is bound to its own photo (decision f, cards 8 and 24), the detail of
the docs goes into a file of its own (card 33, now size M), and the work after the cards has a
figure (section 6, "After the cards").

Words: a **post** is what a member puts on one **page** (a work, a place, an office or a firm). A
**photo** belongs to one post; its **spot** is the phone's position when it was taken, stored
locked. An **ask** is a removal request or a blur request, made by anybody. A **notice** is what a
member is told on "My page". The **console** is `/admin`. Cards are numbered 1, 2, 3 …: the spec's
checks are C1 … C74, so a card is never called C.

## 1. What exists and is reused

| Need | Exists today (file, function) | Use in this step |
|---|---|---|
| A switch read at request time | `src/lib/switches.ts` `netPagesFeed`, `netSignup`; `src/lib/auth/send/index.ts` `signupLive` | `netPosts` beside them, and `postsLive` that also needs the other two (§5) |
| Write guards | `src/lib/http/index.ts` `requireSameOrigin`, `readJson`; `src/lib/contrib/http.ts` `guardWrite`, `limitByIp`, `limitByKey`, `refuse` | every new write address, unchanged |
| Rate limits in Postgres | `src/lib/http/rate-limit.ts` `rateLimit` (returns `retryAfterSec`), `hitsNow`; `src/lib/contrib/limits.ts` `LIMITS` | per member and per address limits; "you can post again at …" from `retryAfterSec` |
| A setting with a default | `src/lib/auth/code.ts` `dailyMax` (`DAILY_SETTING`, `DAILY_DEFAULT`) | the model for `postSettings(env)` (decision o) |
| The member | `src/lib/auth/session.ts` `currentAccount`; `src/lib/auth/viewer.ts` `currentViewer`; `Account.blocked` | the author of every post, comment, like and report |
| Device identity | `src/lib/identity/index.ts` `identityOrRefusal`; `src/lib/identity/token.ts` `newIdentityId` | the device behind an ask (C45); random ids for posts and photos |
| Text rules | `src/lib/contrib/rules.ts` `cleanText`, `letterCount`, `clipLetters` (graphemes, NFC, control and bidi marks out) | 500, 300 and 1,000 letters (C3, C31, C39) |
| Photo pipeline | `src/lib/contrib/image.ts` `processPhoto`, `withDecodeSlot` (sharp `^0.35.6`, WebP 1,600 px q80 and 480 px q72, no metadata, original never written); `src/lib/contrib/storage.ts` `newStoredName`, `writePhotoFiles`, `readPhotoFile`, `deletePhotoFiles`, `uploadsDir` | post photos are made exactly as today (C11); a new table holds them (decision f) |
| Live camera | `src/components/camera/CameraPane.tsx` (`getUserMedia`, phases `start … nocamera`); `src/components/camera/shutter.ts` `grabFrame`, `shotFix`; `src/components/live/sensors.ts` `LiveSensors` (`watchPosition`, a `Fix` with `at`) | the post camera and the camera-first flow (C9 to C11, C15) |
| Locking | `src/lib/auth/contact.ts` `contactKeys`, `lock`, `unlock` (AES-256-GCM, kind in the associated data) | a new lock kind `photo` for spots (C14), bound to the photo's id as well (decision f). `unlock` has no caller yet and its comment asks for the owner's word: rule 3 of spec §7 ("only moderators see the exact spot"), approved on 25 December 2026, is that word, and the console card says so in its pull request |
| Point to place, without logging the point | `src/lib/auth/position.ts` `placeOfPosition` (runs `placeAtPoint` of `src/lib/contrib/places.ts` with parameter logging off); `COUNTRY` of `src/lib/map/nearme` | the union or upazila under a photo (C12) |
| Distance to a drawn site | `src/lib/contrib/confirm.ts` `distanceToSite` (P1 point or P2 line) | "Taken at the work's site" (C13) and the console's distance (C58) |
| "Pin it here" | `CaptureFlow.tsx` pin step; `PIN_HERE_MAX_ACCURACY_METRES` 50; `createContribution` kind `pin` (`src/lib/contrib/store.ts:266`) | C16 sends the same waiting `pin` |
| Pages and their header | `src/components/page/PageHeader.tsx` (`facts` node, record line keys `common.page.record*`); `src/app/w/[recordId]/page.tsx`, `src/app/place/[placeId]/page.tsx` with `src/components/place/PlaceHeader.tsx`, `src/app/office/[officeId]/page.tsx`, `src/app/firm/[firmId]/page.tsx` | the "Posts" section on each page; the header facts pulled out into shared builders for the strip (decision e) |
| Batched page data | `src/lib/data/card.ts` `loadCardsAligned`; `src/lib/follow/watch.ts` `placesNow`, `firmsNow`; `src/lib/follow/updates.ts` `officesNow` | the strip of many posts at once |
| Work to places | `pub.record` (record id → `work_id`), `pub.work` (`office_id`, `firm_id`, `stage`), `pub.work_place` (`union_id`, `upazila_id`, `district_id`); `placeWhere` in `src/lib/data/now.ts:129` | where a work's post is listed and fed (decision c) |
| The feed | `src/lib/data/now.ts` `readList`, `readTarget` (memo `memoLive`), `followingWhere`; `src/lib/now/rules.ts` `foldGroups(groups, max)`; `src/lib/data/cursor-seal.ts` `sealCursor`, `openCursor`, `MAX_FEED_PAGES` 10 (5 for the country); `src/components/now/NowView.tsx`, `NowFirst.tsx`, `ReachRow.tsx`; `src/lib/now/follow-mark.ts` `followMark` | posts enter as a third item type (decision d) |
| Join from any screen | `src/components/join/JoinSheetLazy.tsx`, `JoinSheet.tsx` (`JoinSheetProps`, `router.refresh()` on success); `FacebookButton` keeps path and query | C1, with a lead line and the intent in the address (decision n) |
| Share | `src/components/share/ShareButton.tsx`, `links.ts` `shareUrl`; `shareMetadata`, `cardPath` | a post's own address with its page's share card (C28) |
| My page | `src/app/me/page.tsx` sections; `DeleteAccount`, `DeleteAccountPanel`; `src/lib/auth/delete.ts` `deleteAccount`; `POST /api/auth/account/delete` | posts, comments and notices (C27); the choice at deletion (C64) |
| The console | `src/lib/auth/admin.ts` `startAdminSession`, `currentAdmin`; `src/lib/auth/guard.ts` `requireAdmin`; `src/app/api/admin/login/route.ts`; `src/app/admin/page.tsx` `listQueue`; `QueueItemCard`, `ReasonPicker`, `AdminFrame`; `logAction` and `app.moderation_log`; `setBlocked` | one queue, the moderator's acts, the log (decision k) |
| Alerts to the moderator | `app.admin_push`, `src/lib/push/send.ts` `sendPush`, `src/lib/push/admin.ts` `sendQueueAlert`; worker loop every 60 s (`worker/jobs/index.ts`) | alerts at once through the same push (C61) |
| Terms, Privacy, facts | `src/app/terms/content.ts` `termsContent(lang, signup)`, `src/app/privacy/content.ts` `privacyContent(lang, signup, setup)`; `src/lib/legal/facts.ts` (`KEPT.backupSec`, `ON_DELETE`); hashes of the switch-off pages in `src/app/privacy/content.test.ts` | a third switch argument, as step 2 did (C54) |
| Tests | `src/lib/contrib/testing/e2e.ts` (`e2eDb`, `testIp`, `sameOrigin`, `adminSignIn`, `cleanUp`); `src/lib/auth/testing/e2e.ts` (`e2eAccount`, `cleanSignup`); `src/lib/contrib/testing/images.ts` `makeJpeg`; Chromium's fake camera (`e2e/camera.spec.ts`); `context.setGeolocation`; `playwright.config.ts` `E2E_NET1`, `E2E_NET2` | `E2E_NET3`, `net3-*.spec.ts`, `net3-off.spec.ts` |

Nothing of `app.contribution` is reused for posts: its whole state machine means "waiting until a
moderator approves" (`listForRecords`, `mediaAccess`, `forgetDecidedGps`), and a post is public at
once. The old kinds keep their tables and screens; with the switch on they take nothing new (C66).

## 2. Decisions

**a. The data (decision 1 of the brief).** Posts get their own tables in `app` (§3): `post`,
`post_photo`, `post_comment`, `post_like`, `post_report`, `post_ask` (removal and blur requests in
one table), `post_hold`, `member_notice`, `author_message`, `moderator`, `mod_alert`, `photo_trash`,
`post_tally`. Why each is needed is said in §3. Alternative weighed: new kinds in
`app.contribution`. Not chosen: every public read there filters on `status = 'approved'`, and its
media rows lose their positions hourly (`forgetDecidedGps`).

The **states** of a post and of a comment are one column `state`:
`public` · `waiting` (made under a hold; seen by its author and the moderator) · `hidden` (two
reports; author and moderator) · `removed` (by the moderator, with the rule; moderator only, and the
author sees the line and the rule on "My page") · and "deleted", which is no state: the row is gone
(C7, C64). "Hidden by the clock" is not a state either: it is `clock_due_at <= now()`, a column set
when a removal ask is made (decision i). One SQL fragment, `shownWhere(alias)` in
`src/lib/posts/visible.ts`, says what everybody may see:
`state = 'public' and (clock_due_at is null or clock_due_at > now())`, and a comment also needs its
post shown. Every public read (page lists, the post's address, the feed, the map sheets, counts,
photos) goes through it; a unit test lists the read functions and fails on one that does not.

**Within a minute (C36, C74).** The rule is compared at read time, so a hidden post is gone at the
next request, not at the next job. Caching is cut to fit: the pages are rendered per request as
today; `/api/posts/*` answers `private, no-store` (photos excepted, below); `/api/now` and `/api/now/following` answer
`private, no-store` while the switch is on (today `max-age=60` on `/api/now`), so a member who has
just posted finds the post at the top (decision 38); the district and country memo (`memoLive`)
holds record events only, never posts (decision d); photos answer `private, no-cache` with an
`ETag` of the stored file name, so a browser asks again each time and a blurred or hidden photo is
never served from a cache. Alternative weighed: `max-age=60` everywhere. Not chosen: "within a
minute" would hold only on the edge, and a post that has just been made would be missing from a
cached feed.

**b. Migrations (decision 2).** Two files, one for each part of the build: `170_posts.sql`
(part 1: posts, photos, comments, likes, notices, tally, trash) and `171_posts_safety.sql` (part 2:
reports, asks, holds, moderators, alerts, messages, the log's new actions, the console session's
account). 161 and 162 are step 2's (162 came with the fixes from its whole-step review); `main`
holds nothing from 163 to 199, and 163 to 169 are left for step 2's later fixes.
`scripts/migrate.ts` applies files by name and skips the applied ones, so a step 2 fix numbered
163 that lands after 170 still applies. The numbers are fixed
when the step branch `net3-step` is cut: if a file of 170 or 171 exists by then, the next free pair
is taken and this plan is corrected in the same commit. Alternative weighed: one migration for the
step. Not chosen: part 2 may wait for the owner's word on the cost, and a table nobody uses for
weeks is a table to change in a second file anyway.

**c. Where a work's post is listed (decision 3).** Keys are joined to `pub` at read time: the post
keeps `page_kind` and `page_id` only (for a work, its record id), and a read joins
`pub.record → pub.work → pub.work_place` to find its places, office and firm. `pub` is rebuilt every
night and placements move, so a copy kept on the post would go stale, and `app` refers to records by
`record_id` only (CLAUDE.md). The post does keep, at posting time, what it must show when the record
is gone (C30): the page's title in both languages and, for a work, the stage of that day (decision
e). When the record id no longer resolves (`pub.record` has no row) the post is shown at its own
address and on "My page" with the line "no longer in the data", and on no page or feed (there is no
page). An office whose name changed in the source is a new office id: its old posts are such
posts. Alternative weighed: copy `office_id`, `firm_id` and the place ids onto the post. Not chosen:
they would differ from the page they sit on after the next load. Posts are few next to works
(1.29 million), so each read starts from `app.post` (index on `state, created_at`) and joins
outward.

**d. The feed (decision 4).** A post is a third item type, `NowPostItem` (`type: 'post'`), beside
`event` and `fold` in `src/lib/data/now.ts`. One page of "Now" is built from two streams: the
record's event groups as today (read through the same memo for district and wider reaches) and the
posts of that reach, read fresh on every request. They are merged by day, newest first; within one
day that day's posts come first, newest first, then that day's event groups in today's order
(decision 38). The page takes at most 50 items, never splitting an event group (`foldGroups` with
`max` = what is left after the posts taken). The cursor is `pack(['N', eventKey | null, postKey |
null])` where `postKey` is `[created_at, post_id]`, sealed by `sealCursor` in the same scope as
today, ten pages deep (five for the country). Posts are never folded; `thin` still counts events
only. Reaches: a work's post enters wherever `placeWhere` puts the work; a place page's post enters
the feed of that place and of every place above it (`pub.place.parent_id`, `district_id`,
`division_id` at read time); a post on an office's or a firm's own page enters the whole-country
reach only. "Following" builds a second condition beside `followingWhere`: the post's page is a
followed page, or its work matches the existing work condition, or its place is inside a followed
place. The chip "People's posts" is a `posts: true` field added to the strict bodies of `/api/now`
and `/api/now/following`; with it the event stream is skipped. Alternative weighed: put posts into
the grouped SQL as a fourth event kind. Not chosen: groups have no time of day, are memoised for an
hour, and are folded.

**e. The strip (decision 5).** No function gives a page's line of facts today; each page builds it
inline. Card 3 pulls them out into `src/components/page/facts.tsx`: `WorkFacts` (stage chip and
work type, as the work page's header at `w/[recordId]/page.tsx:162-178`), `PlaceFacts` ("{tier} in
{parent}" and population, out of `PlaceHeader`), `OfficeFacts` (organisation and district),
`FirmFacts` (address). The page headers then use them, so the strip and the header cannot differ.
`src/lib/posts/strip.ts` loads the data of many posts at once: works through `loadCardsAligned`;
places, offices and firms through one batch query each over the header's own columns (`placesNow`,
`officesNow` and `firmsNow` of the follow code do not hold them). A work's post keeps `stage_then` (the `StageKey` of the work card on
the day of posting) and `plan_stale_then`; the strip adds "that day: {stage}" when `stage_then`
differs from today's card stage. Nothing else is kept: there is no stage history in `pub`.
Alternative weighed: `cardModel` of the share cards. Not chosen: its facts differ from the header's,
and C22 asks for the header's.

**f. Photos (decision 6).** Reused as is: `processPhoto` and the storage functions; the files are
WebP at two sizes with nothing else in them. New: the table `app.post_photo` with its own random id
(22 characters, `newIdentityId`), served at `GET /api/posts/photo/[photoId]` (`?size=thumb`), so
nothing of `app.media`, its access rule or its hourly clearing applies. The upload address
(`POST /api/posts/photo`, raw bytes, member only) stores the photo unattached; the post body then
names each photo with its position and time. The position rules, and where each is enforced:

| Rule | Phone | Server |
|---|---|---|
| Position asked before the camera opens; refused, none or rougher than 5 km: no camera, words only (C10) | `PostCamera` asks `watchPosition` first | the post body is refused (`no_position`) for a photo without a position |
| Shutter off while the newest position is older than 60 s or rougher than 5 km (C11) | `LiveSensors` `Fix.at` against the clock | `checkPhotoPosition`: inside `COUNTRY`, accuracy ≤ the setting (5,000 m), the position's time within 60 s of the photo's time, neither in the future |
| Union and upazila when good to 1 km, upazila alone when rougher (C12) | — | `placeOfPosition` at posting time; the place id and a `rough` flag are kept in clear |
| "Taken at the work's site": a drawn work, within 300 m, good to 100 m (C13) | — | `distanceToSite` against the P1 and P2 shapes of `getWork(recordId).places`, at posting time; kept as a boolean |
| "Pin it here" only when good to 50 m (C16) | the tick is off for a rougher fix (today's `pinHere.tooRough`) | refused above 50 m, as today's pin |

What the server cannot prove, and the plan does not pretend to: that the position is true, that
the photo came from the camera and not from a program, and that the two times are the phone's real
clock. It proves only that the photo arrived with a position of the required kind. The spot is
stored with `lock('photo', …)` (a new `LockKind`, so it never opens as a member's area position),
is read only by the console (the first caller of `unlock`), and is deleted with the photo row. The
lock binds the spot to its own photo: the photo's id goes into the associated data beside the
kind, so a locked spot copied into another photo's row does not open. Step 2's whole-step review
asks for this before anything is built that unlocks a value (`docs/SIGNUP.md`, "Before the gate is
lifted", item 6 of the review's list), and the console is the first thing that does. The locked
values of step 2 (contact details, a member's area position) keep their form: nothing in this
step unlocks them. A photo's position never changes the member's area and the area position is
never used for a post (C14). Coordinates never enter an address, a limit key or a log (the rule
of `position.ts`).

**g. Blur (decision 7).** On the phone, before posting: `BlurEditor` draws the photo on a canvas,
the member marks rectangles, and each is pixelated in place (drawn down to a few cells and back up
with smoothing off, then a box blur), so the clear picture is never sent; no dependency, and it
works in every browser that runs the camera (the canvas `filter` property is not used because some
phone browsers lack it). On the server, afterwards and on request: `blurRegions(file, rects)` in
`src/lib/posts/blur.ts`: each rectangle in turn, on the same decoded pixels, is replaced by the
averages of its cells, computed in our own code (sharp's reduction also weighs the pixels around a
cell) and then softened with sharp; encoded as today, the thumb made again from the blurred photo.
How coarse is one rule for the phone and the server, `markBox` in `src/lib/posts/blur-cells.ts`. A
grid of squares lies over the photo, each a fiftieth of its longer side. A mark takes every square it
touches, and its cells are whole squares, at most 5 cells along its longer side (the review of cards 9a
and 9b still saw glasses, a beard and the hairline of a face in 12). So whatever the
marks, no more is left there than the average of each square: many tiny marks beside each other once
left a face readable (card 8a's review), and marks of a few pixels moved on step by step gave up the
strips between them by plain arithmetic (card 8's review). (This plan first said one eighth and one sixteenth of the size: in a large
rectangle that leaves a face 100 pixels wide, which a reader would still know.)
The member's own blur has no limit of size or number (C17, "any part"); afterwards it replaces
both files and destroys the clear ones at once (`photo_trash`). A blur asked by
somebody else writes the blurred files under a new stored name and keeps the clear one in
`clear_name`, served to the moderator alone; confirming destroys the clear files, putting back
swaps them again. Alternative weighed: a blur dependency for the phone. Not chosen: thirty lines of
canvas do it.

**h. Reports (decision 8).** `app.post_report` keeps the reporter's account, the target (post or
comment), the reason and up to 300 letters, and the **round** of the target. The target carries
`report_round` (0 at first). "One member's reports count as one until the moderator has looked" is
a unique key on (target, reporter, round): a second report in the same round is answered "already
reported" and stored nowhere. "Two different members" is
`count(distinct reporter) where round = target.report_round`; at the setting (`DESHMAP_REPORTS_TO_HIDE`,
default 2) the same transaction sets `state = 'hidden'`. When the moderator looks and keeps the post
(puts it back, or keeps a post reported once), `report_round` goes up by one: "the count starts
again at zero", and any two members, the same two included, can hide it again (decision 5). No
other test is made of the reporting accounts (ruling of 25 December: "None"). The moderator's own
report as a member is a report like any other.

**i. Removal requests (decision 9).** The form takes no account and asks for no name, number or
email (C39). It is a device's: `identityOrRefusal` gives it the device id, which is what "5 a day
from one device" counts (`limitByKey(identityId)` with the setting) and what the moderator can block
(`setBlocked`); the network address is limited by today's sending rule, the same bucket as
`LIMITS.contribIp` (30 in an hour, C45). Each ask gets a **request number** of eight letters and
digits chosen at random (no 0, O, 1, I), shown to the person, and a **private link**
`/ask/<token>` where `token` is `newToken()` and only its SHA-256 is stored (`hashToken`): the
number finds nothing, the link reads the answer. The **clock** is a comparison made when a post is
read: an ask sets the target's `clock_due_at` to the earliest `asked_at + 24 h` of its open removal
asks, and `shownWhere` hides it from that second on; a decision recomputes the column. Alternative
weighed: a job each minute that changes the state. Not chosen: it would be up to a minute late on
top of every cache, it is one more thing that can stop, and the column says the same thing exactly.
The console reads the same column for "time left". Each ask starts its own clock, also on a post
kept before (decision 9).

**j. The hold (decision 10).** `app.post_hold` has a reach: `site`, `place` (a place id) or `page`
(kind and id), a reason, who and when it started and was lifted. A new post or comment waits when a
hold that is on covers its page: the whole site; or its exact page; or a place hold on P where the
page is P, **or a place inside P** (its `parent_id`, `district_id` or `division_id` is P), or a work
with a `pub.work_place` row in P. Office and firm pages are covered only by a page hold or the site
hold, because they are in no place. The pages of the places inside a held place are covered:
spec story 8 puts an upazila on hold so that "new posts there wait", and a post on one of its
unions' pages is a post there. This is listed for the owner under §8. A comment waits when the hold
covers its post's page. Posts made before the hold stay up.

**k. The moderator (decision 11).** Today's console is kept: its frame, sign-in page, `requireAdmin`,
the log, the push. With the switch on:
- **One queue** (`src/lib/posts/queue.ts` `postQueue`) in this order: removal asks (time left on
  each clock), blur asks, posts and comments hidden by reports, posts and comments waiting under a
  hold, authors' messages, then today's `listQueue` (oldest first, as today); below it, posts and
  comments reported once. Each group is paged on its own (15 a page, as today).
- **What the server refuses (C59).** `POST /api/admin/posts` refuses any act on a post or comment
  that has nothing open (`not_reported`): no report in its current round, no undecided ask, no
  waiting state and no unanswered author's message. A report the moderator has already looked at
  opens nothing again: to act on that post later, somebody reports or asks again, and the
  moderator's own report as a member counts (ruling 8, "Removal only after reports"). Blocking an
  account is allowed from any item that was ever reported or asked about, because the block is
  about the account. The console shows no act button on an item with nothing open, and there is no
  list of all posts to act from. This reading is listed for the owner under §8.
- **"Each moderator signs in as themselves" (C60).** The smallest honest way: a moderator is a
  member. `app.moderator` holds the account id and the name the log shows; with the switch on, the
  console's sign-in needs both a signed-in member account listed there and today's shared key, and
  the session row keeps the account (`app.admin_session.account_id`). The log's `actor` is the
  moderator's name. The owner adds a moderator with a script (`scripts/moderator.ts add|remove`,
  run by hand on the server), never from a screen. What it costs: the owner needs a member account,
  and a moderator who loses the member sign-in loses the console until it is back. Alternative
  weighed: one key for each moderator. Not chosen: a second set of secrets to hand out and change,
  where member sign-in (passkey, code, Facebook) already proves a person. With the switch off,
  sign-in is today's.
- **Alerts at once (C61).** Each writer (two reports reached, a removal ask, a blur ask) inserts a
  row into `app.mod_alert` in its own transaction; a worker job `post-alerts` sends each new row to
  every `app.admin_push` with `sendPush` (TTL one hour) on its next loop, within 60 seconds. The
  daily `queue-alert` stays. No email, no text. Alternative weighed: send the push inside the
  request. Not chosen: a member's report would wait on a push service.
- **Told and heard once (C62).** Every hide, removal, blur and removal ask writes a
  `member_notice` for the author (which post, why, which rule; never who asked). The author may
  write one `author_message` per notice (unique key), up to 500 letters. After a removal that
  message is the second look; the moderator's answer to it is final (the message row is closed).
- **Kept 30 days (C63).** A removed post keeps its row, photos and spot for 30 days from removal,
  seen by the moderator alone; the worker job `posts` then deletes the row (comments, photos, spot,
  likes go with it by cascade) and moves the photo files to `photo_trash`. Backups are today's
  (`KEPT.backupSec`, 14 days): the Privacy page says so.

**l. Leaving (decision 12).** `deleteAccount(accountId, { posts })` gains a required `posts:
'delete' | 'keep'` while the switch is on; the route's strict body gains the same field, with no
default (C64); with the switch off the body stays `{ confirm: true }`. In the same transaction:
`delete` removes the account's posts (comments of others on them go with them) and its comments,
and moves their photo files to `photo_trash`; `keep` sets `account_id` to null on the account's posts
and comments (shown "A citizen") and sets every `spot` of its photos to null. Either way its likes
are deleted (counts lowered), its notices and messages go by cascade, and its reports stay without
the account (`reporter_account_id` null), so a post two members hid stays hidden until the
moderator looks. Asks belong to devices and are untouched, as correction requests are today.
Approved contributions from before this step move to a fresh identity as today and stay "a citizen"
(C65).

**m. Closing the old forms (decision 13).** With the switch on, `POST /api/contrib` answers 403
`closed` for the kinds `photos`, `report`, `open` and `answer`, and `POST /api/media` answers 403
`closed`: nothing new enters them (C66). `pin` and `confirm` stay open to everybody, waiting, as
today (C67). On a work's page `ContributeEntry` keeps "Have you seen this work yourself?" and shows
"Post" (the post sheet), "Place" and "Site check" (the contribute page's `pin` and `confirm` tabs);
`ContributeForms` drops the `photos` and `report` tabs. "Help find": "Add a photo" opens the post
camera for that work (C15); "I know where this is" leads to the contribute page's "Place" tab
(`PinPicker`, with "use my position"), which takes the pin with no photo (decision 35).
`/corrections` and following are not touched (C68). Lines that say photos and reports can be sent
without an account are switched to new words (`contrib`, `capture` word files).

**n. Join before acting (C1).** `JoinSheet` gains a `lead` prop (the section 5 line) and the tapped
action rides in the address as `?do=post`, `?do=like.<id>`, `?do=comment.<id>` or
`?do=report.<id>` (a short fixed grammar, refused otherwise), because a Facebook sign-in leaves the
page. After `router.refresh()` the screen reads `do`, removes it from the address and goes on with
the action, but only when this tab made it: the tap keeps the same value in `sessionStorage`. An
address alone never acts for a member, or a shared link could make somebody like a post. Alternative weighed: a callback only. Not chosen: it is lost on the Facebook way.

**o. Limits as settings (decision 15).** `src/lib/posts/settings.ts` `postSettings(env)` reads, at
request time, with the default when a setting is missing or not a whole number:
`DESHMAP_POSTS_PER_DAY` 20, `DESHMAP_POSTS_PER_HOUR` 6, `DESHMAP_COMMENTS_PER_DAY` 100,
`DESHMAP_REPORTS_PER_DAY` 20, `DESHMAP_REPORTS_TO_HIDE` 2, `DESHMAP_ASKS_PER_DEVICE_DAY` 5,
`DESHMAP_PHOTO_MAX_ACCURACY_M` 5000, `DESHMAP_PHOTO_MAX_AGE_SEC` 60 (decisions 3 and 34 make the
last two settings too). The owner changes one in `deshmap.env` and restarts: no build. The
per-address limits that the spec does not number are constants beside `LIMITS` (§4). The
moderator's rules page and the Terms read the same function, so the numbers on screen are the ones
enforced.

**p. The switch (decision 16).** §5.

**q. The first-load budget (decision 17).** `/` is at 169.51 KB of 170 KB. Nothing this step adds
reaches `/`'s first JavaScript: the post sheet, the camera, the blur editor, the comment box, the
menu and its forms, the like button and the page chooser are lazy client chunks
(`next/dynamic` inside a client module, the `HomeSheetLazy` and `JoinSheetLazy` pattern, with
`partOr`), loaded on tap and preloaded on pointer-down. The map sheets' latest three posts and the
"My page" link are server HTML. The first posts of a page and the first page of the feed are sent
from the server (`PostList`, `NowFirst`). The words live in new namespaces outside
`CLIENT_NAMESPACES`, sent by each lazy part's own `I18nProvider` or by the server page.

**r. No bulk (decision 18).** Page lists come 20 at a time and comments 50, under `postsReadIp`
(200 in ten minutes per address, as `feed:ip`); every list cursor is sealed and ends ten requests
deep (five for the whole country), so a page lists its newest 200 posts and older ones are read at
their own addresses (decision 39 keeps today's `MAX_FEED_PAGES`). Nothing lists one member's posts
for anybody but that member: no member page, a name is not a link, the post's answer carries no
account id (the colour mark is computed on the server, decision s). `/p/<id>` and `/ask/<token>`
are `robots: { index: false, follow: false }`; the `/api/` reads stay own-pages-only by the proxy
(`isOwnPagesOnlyPath`). No file, feed address or public interface lists posts.

**s. The colour mark (C21).** One of eight colours, from the first byte of SHA-256 of the account
id, computed on the server; the account id itself never leaves the server. Nothing is stored. Two
members of one name share a colour one time in eight: the mark helps a reader, it proves nothing.
A post without a name ("A citizen") has no mark.

**t. Counts for the rules page (C53).** `app.post_tally (day, what, n)` is raised in the same
transaction as the act it counts (`made`, `hidden`, `put_back`, `removed`, `asks`,
`asks_in_day`, `blurs`) through `tally(tx, what)`. Why a table: a deleted post leaves no row, and
the numbers of the last 30 days must not fall when a member deletes. It holds no ids.

**u. Posts on the map and in the record (location honesty).** A post never gives a work a place: a
photo's spot is never drawn, never counted as an answer to "Is this the site?" (`app.site_photo_vote`
gets nothing from posts, decision 36), and only a "Pin it here" offer, which waits for the moderator
as every pin does, can draw a work. The camera-first flow keeps today's question "Is this the
site?" after the photo, for a work with a suggested site near the phone: the answer is the
person's own tap, sent as today's waiting `confirm` beside the post, and it is the only thing of
that flow that reaches the site check.

## 3. Data

Two migrations (decision b). All ids that reach a screen or an address are random 22-character ids
(`newIdentityId`), never sequences. `app` refers to `pub` by record id and place, office and firm
ids only, with no foreign key into `pub`.

**`170_posts.sql` (part 1)**

| Table | Columns (checks) | Why |
|---|---|---|
| `app.post` | `post_id` text pk; `account_id` text → `app.account` on delete set null (null = "A citizen"); `page_kind` (`work, place, office, firm`); `page_id` text (record id, place id, office id, firm id; checked by kind); `title_bn`, `title_en` (1–300); `stage_then` (a `StageKey`, work only), `plan_stale_then` bool; `body` text (0–500 letters, checked again in code by `letterCount`); `state` (`public, waiting, hidden, removed`); `removed_at`, `removed_rule`, `removed_note`; `report_round` int 0; `clock_due_at` timestamptz; `like_count`, `photo_count` int ≥ 0 (comments are counted when read, through the visibility rule: the clock can hide one with no write); `client_key` (22 characters, null; unique with `account_id`: a second try after a lost answer finds the first post, C6); `created_at`. Check: body or at least one photo (enforced in code, since photos are other rows). Indexes `(state, created_at desc, post_id)`, `(page_kind, page_id, created_at desc)`, `(account_id, created_at desc)` | posts are public at once and hidden by reports, unlike `app.contribution` |
| `app.post_photo` | `photo_id` text pk; `account_id` text → account on delete set null (a photo of a post left up must outlive its member; `deleteAccount` deletes the member's unattached uploads itself); `post_id` text → `app.post` on delete cascade, null while unattached; `seq` 1–4; `tag` (`before, during, after`, null); `stored_name` unique; `clear_name` (a clear copy kept for the moderator, decision g); `width`, `height`, `bytes`, `thumb_width`, `thumb_height`, `thumb_bytes`; `taken_at`; `place_id` text (union or upazila), `rough` bool (upazila only); `at_site` bool; `spot` bytea (locked, 30–199 bytes as `member_position.locked`, null after "keep" on leaving); `created_at`. Checks: `(post_id is null) = (seq is null)`; unique `(post_id, seq)` | a photo's spot must outlive the hourly clearing of `app.media` and be locked |
| `app.post_comment` | `comment_id` text pk; `post_id` → post on delete cascade; `account_id` → account on delete set null; `body` (1–300 letters); `client_key` as on the post; `state` (`public, waiting, hidden, removed`); `removed_at`, `removed_rule`; `report_round`; `clock_due_at`; `created_at`. Index `(post_id, created_at, comment_id)` | comments follow posts in everything (decision 7) |
| `app.post_like` | `post_id` → post cascade, `account_id` → account cascade, `created_at`; pk `(post_id, account_id)`. No read of it lists accounts | one like per member, nobody sees who (C32) |
| `app.member_notice` | `notice_id` bigint identity; `account_id` → account cascade; `kind` (`hidden, removed, blurred, removal_asked, put_back, report_decided, let_through, refused`); `post_id`, `comment_id` text (no foreign key: a notice may outlive a removed post's 30 days); `rule` text; `note` text (≤ 500); `created_at`, `seen_at`. Index `(account_id, created_at desc)` | "My page" is where a member is told (decision 26), and its mark is "a notice not seen" |
| `app.post_tally` | `day` date, `what` text, `n` int; pk `(day, what)` | the 30-day numbers (decision t) |
| `app.photo_trash` | `stored_name` text pk, `since` | files of deleted photos are destroyed by the `posts` job within a minute, while access ends at once (the row is gone). A trigger on `app.post_photo` fills it, so no path that deletes a photo can leave its file behind. A new file's name stands here first, due in an hour, until its row is written: a server that stops in between leaves no picture for good (card 8's review) |

**`171_posts_safety.sql` (part 2)**

| Table | Columns | Why |
|---|---|---|
| `app.post_report` | `report_id` bigint identity; `target_kind` (`post, comment`), `target_id`; `reporter_account_id` → account on delete set null; `round` int; `reason` (a rule key of the rules page); `body` (0–300); `created_at`; `outcome` (`kept, removed`), `outcome_at`. Unique `(target_kind, target_id, reporter_account_id, round)` | two different members, counted per round (decision h) |
| `app.post_ask` | `ask_id` bigint identity; `number` text unique (8 letters and digits); `token_hash` text unique; `kind` (`removal, blur`); `target_kind`, `target_id`; `photo_id` (blur only); `who` (`person, organisation, other`), `what` (a short list), `body` (0–1,000), `true_tick` bool must be true; `spots` jsonb (blur: 1–3 rectangles as fractions of the photo, each side ≤ ¼ of the shorter side); `identity_id` → `app.identity`; `asked_at`, `due_at` (asked + 24 h, removal only); `decided_at`, `decision` (`kept, removed, blurred, put_back, confirmed`), `answer` (≤ 500), `decided_by` | removal and blur requests by anybody (C39 to C48) |
| `app.post_hold` | `hold_id` bigint identity; `reach` (`site, place, page`); `place_id`, `page_kind`, `page_id`; `reason` (1–500); `started_at`, `started_by`, `lifted_at`, `lifted_by`. Index on the open holds | the brake for a bad day (C55, C56) |
| `app.author_message` | `message_id` bigint identity; `notice_id` → `member_notice` cascade, unique (once per notice); `body` (1–500); `created_at`; `answer`, `answered_at`, `answered_by` | heard once, and the second look after a removal (C62) |
| `app.moderator` | `account_id` → account cascade, pk; `name` text unique (1–40); `added_at` | each moderator signs in as themselves (C60) |
| `app.mod_alert` | `alert_id` bigint identity; `kind` (`removal, blur, hidden`); `created_at`, `sent_at` | alerts at once, sent by the worker (C61) |
| changed | `app.admin_session` + `account_id` (null for today's sign-in); `app.moderation_log`: the action check is replaced (as 141 did) adding `post_put_back, post_remove, post_blur, blur_confirm, blur_undo, let_through, refuse, hold_on, hold_off, block_account, answer_message`, plus columns `post_id`, `comment_id`, `ask_id` | the log names who did what to which post (C55, C60) |

**What is read from `pub`** (read only, at request time): `pub.record` (record id → `work_id`),
`pub.work` (`office_id`, `firm_id`, stage and card fields through `loadCardsAligned`),
`pub.work_place` (places of a work; P1 and P2 geometry for C13), `pub.place` (`tier`, `parent_id`,
`district_id`, `division_id`, names, `geom` for `placeAtPoint`), `pub.office`, `pub.firm`. Nothing
of a post is written to `pub` or to the warehouse. No election data is read: the strip uses only
the page header's facts (C50).

## 4. Routes and screens

**Addresses** (all answer 404 while the switch is off, §5; every write goes through
`requireSameOrigin` and a per-member and per-address limit; every read under `/api/` is
own-pages-only by the proxy; all answer `private, no-store` except the photo).

| Address | Who | What | Card |
|---|---|---|---|
| `POST /api/posts` | member, not blocked | make a post: `{ page, body, photos: [{ photoId, position, takenAt, tag?, pinHere? }] }`; answers the post's address and state | 2, 8 |
| `DELETE /api/posts/[postId]` | its author | delete at once, with its comments (C7); 403 `not_yours` for somebody else's that everybody can read, else 404 | 2 |
| `GET /api/posts/page?kind&id&cursor` | anybody | 20 posts of a page, newest first, sealed cursor | 4 |
| `GET /api/auth/account` | member | `{ displayName, member }`, for the line "under the name …" of a sheet (no page holds the name) and for telling this member from the next one on the same phone: `member` is a tag of the account's id, given to that member alone (the pages with "Post" hold it too). A post, a photo, a blur, a comment and the answer to "Is this the site?" send it back in `x-deshmap-member`; 409 `another_member` when somebody else is signed in by then; 401 `signed_out`, 404 while posts are off | 7 |
| `POST /api/posts/photo` | member | upload one photo (raw bytes ≤ `MAX_UPLOAD_BYTES`), unattached | 8 |
| `GET /api/posts/photo/[photoId]?size=thumb` | by state (decision f, C74) | the WebP, `private, no-cache`, `ETag` | 8 |
| `POST /api/posts/photo/[photoId]/blur` | its author | blur rectangles of an own photo; clear files destroyed (C17) | 8 |
| `GET, POST /api/posts/[postId]/comments` | read: anybody; write: member | 50 comments oldest first; add one | 14 |
| `DELETE /api/comments/[commentId]` | its author | delete at once | 14 |
| `POST /api/posts/[postId]/like` | member | `{ on: boolean }`; answers the count | 14 |
| `POST /api/posts/report` | member | `{ target, id, reason, body }` | 17 |
| `POST /api/posts/ask` | anybody (device) | removal ask; answers number and link | 19 |
| `POST /api/posts/ask-blur` | anybody (device) | blur ask with 1–3 spots; blurred at once | 21 |
| `POST /api/posts/message` | the author of a notice | the one message (C62) | 27 |
| `POST /api/admin/posts` | moderator | `{ act: put_back \| remove \| blur \| confirm_blur \| undo_blur \| let_through \| refuse \| block_account \| answer, … }` | 25 |
| `POST /api/admin/hold` | moderator | hold on or off | 29 |
| changed `POST /api/admin/login` | moderator | with the switch on, a listed member account and the key (decision k) | 22 |
| changed `POST /api/contrib`, `POST /api/media` | — | with the switch on, `closed` for the old kinds (decision m) | 11 |
| changed `GET /api/now`, `POST /api/now/following` | — | posts merged in, `posts` chip field, `no-store` (decision d) | 12 |
| changed `POST /api/auth/account/delete` | member | `posts: 'delete' \| 'keep'` with the switch on | 32 |

New per-address constants beside `LIMITS` (`src/lib/contrib/limits.ts`): `postsIp` 60 an hour,
`postPhotoIp` 60 an hour (today's `uploadIp`), `commentsIp` 200 an hour, `likesIp` 600 an hour,
`likesAccount` 300 an hour, `reportsIp` 60 an hour, `postsReadIp` 200 in ten minutes. Asks share
today's `contribIp` bucket (C45). The moderator's acts use `adminIp` through `requireAdmin`.

**Pages**

| Page | Server / client | Card |
|---|---|---|
| `/p/[postId]`: the post, its strip, the line under it, its comments; one line for a hidden or removed post; `noindex` | server; like, comment box and menu are lazy client parts | 5, 14 |
| `/ask/[token]`: the request, its number, and the answer when given; `noindex` | server | 20 |
| `/post-rules`: the rules for posts and the 30-day numbers | server | 30 |
| Work, place, office and firm pages: a "Posts" section (`PostsSection`: title, the section 5 line, the first 20 posts from the server, "Older" as a small client part, "Post") | server, with `OlderPosts` and `PostButton` client | 5, 7 |
| Office and firm headers: the new record lines (C19) | server (`PageHeader`) | 5 |
| `/` map sheets: `WorkBody`, `PlaceBody` gain the latest three posts | server HTML only | 16 |
| `/me`: "My posts and comments" with states and notices; the reports I made; the choice at deletion | server; the message box and the deletion choice lazy | 15, 18, 25, 27, 32 |
| "My page" from every screen, with a mark: `MyPageLink` in `PageFrame`'s header, in the home sheets and in the feed pane's header | server HTML; the feed pane receives a `me` flag in its props | 15 |
| `/admin`: one queue; the item with the spot on DeshMap's own map; acts; holds | server; `SpotMap` (MapLibre with the site's own basemap) and the act forms are client | 22 to 29 |
| `/capture`, the home camera pane, "Help find": the live camera ends in a post; no file input | client (existing islands) | 10 |
| Terms and Privacy: the posts parts | server | 31 |

**Components** (new unless marked): `src/components/posts/` `PostCard` (a plain component with no
hooks, so the server copy `NowFirst` and the client `NowView` render the same markup), `PostList`,
`PostsSection`, `OlderPosts`, `RecordStrip`, `PostButton`, `PostSheetLazy`, `PostSheet`,
`PageChooser`, `PostCamera`, `BlurEditor`, `PostMenu`, `LikeButton`, `Comments`, `CommentBox`,
`ReportForm`, `RemovalForm`, `BlurAskForm`, `MyPosts`, `MyPageLink`, `MapSheetPosts`;
`src/components/admin/` `PostQueueItem`, `SpotMap`, `PostActs`, `HoldForm`.

**Words.** Card 1 creates four namespaces with their file pairs, so `messages/index.ts` and
`types.ts` are edited once: `posts` (reading: card, lists, strip, My page, map sheets), `compose`
(the post sheet, the camera, the blur editor, the comment box, the join lead line), `asks` (report,
removal and blur forms, the request page) and `postrules` (the rules page). Console words go into
`admin`, feed words into `now`, the camera-first flow into `capture` and `camera`. None of them is
in `CLIENT_NAMESPACES`.

## 5. The switch

- **Name:** `DESHMAP_NET_POSTS`, read by `netPosts(env)` in `src/lib/switches.ts`, on only for the
  exact word `on`.
- **What screens and routes ask:** `postsLive(env)` in `src/lib/posts/live.ts` =
  `netPosts(env) && netPagesFeed(env) && signupLive(env)`. With step 1 or step 2 off (or no way to
  join set up), step 3 does nothing (C70).
- **Where it is read:** the first line of every new route (`if (!postsLive()) return notFound()`);
  `/p/[postId]`, `/ask/[token]`, `/post-rules` (`notFound()`); the four pages' `PostsSection` and
  the office and firm record lines; `ContributeEntry`, `ContributeForms`, `FindIt`, `/capture`,
  `CameraPane` (the old forms and lines); `POST /api/contrib`, `POST /api/media` (the `closed`
  answer); `/api/now` and `/api/now/following` (posts, chip, cache header); `src/app/page.tsx` (map
  sheets, the feed's `me` flag); `PageFrame` (`MyPageLink`); `/me`; `/admin` and
  `POST /api/admin/login`; the delete route; `termsContent(lang, signup, posts = postsLive())` and
  `privacyContent(…, posts)`; `facts.ts` constants listed only when on; the worker jobs `posts` and
  `post-alerts` (they do nothing while off).
- **What is hidden while it is off:** every address of §4 answers "not found"; no page shows a
  "Posts" section, a "Post" button or a "My page" link it did not show before; the old forms take
  photos, reports, open reports and answers as today, with the gallery buttons; the console signs
  in with the key and a label as today; the Terms and Privacy pages are byte for byte today's
  (their hashes in `src/app/privacy/content.test.ts` do not change).
- **Proof:** `e2e/net3-off.spec.ts` on the pattern of `net2-off.spec.ts` (every new address and
  method answers 404; no "Posts" section on the four pages; the old photo form still offers its
  inputs), run in the normal suite and with `E2E_NET2=1` (steps 1 and 2 on, posts off: what the
  preview shows until the walk); the normal suite itself unchanged. `E2E_NET3=1` selects
  `net3-(?!off)*.spec.ts`, turns the three switches on with `NET2_ENV`, and starts Chromium with the
  fake camera flags of `camera.spec.ts`. `E2E_POSTS=on` runs the specs of steps 1 and 2 with posts
  on, for the gates.
- **Going on:** in the private preview when the step has passed its walk (decision 30); opening to
  the public is the owner's separate word, after the lawyer's reading (ruling 16).

## 6. Cards

| # | Card | Makes true | Runs beside | Size | Tokens |
|---|---|---|---|---|---|
| 1 | Data, switch, settings, words | C69, C70 | — | M | 0.45M |
| 2 | Posting: words, delete, limits | C3, C7, C8, C72 | 3, 4 | M | 0.45M |
| 3 | The strip and the shared page facts | C22, C50 | 2, 4 | M | 0.45M |
| 4 | Reading posts: lists, own address, gone records | C18, C30, C73 | 2, 3 | M | 0.45M |
| 5 | The post card, the four pages, the post's address | C19, C20, C21, C23, C28, C29, C33 | 6, 8 | L | 0.65M |
| 6 | Join before acting | C1 | 5, 8 | S | 0.2M |
| 7 | The post sheet, words only | C4, C5, C6 | 12 | M | 0.45M |
| 8 | Photos on the server: upload, position, spot, serving | C11, C12, C13, C74 | 5, 6 | L | 0.65M |
| 9 | The post camera and the member's own blur | C10, C17 | 13, 14 | L | 0.65M |
| 10 | The camera-first flow ends in a post | C15, C16 | 15 | L | 0.65M |
| 11 | The old forms close, the helpers stay open | C9, C66, C67, C68 | 16 | M | 0.45M |
| 12 | Posts in the feed: the server | C24 | 7 | L | 0.65M |
| 13 | Posts in the feed: the screen, the chip, "Post" in the feed | C2, C25 | 9, 14 | M | 0.45M |
| 14 | Comments and likes | C31, C32 | 9, 13 | M | 0.45M |
| 15 | My page and the way to it | C27 | 10 | M | 0.45M |
| 16 | Latest posts on the map's sheets; the budget | C26, C71 | 11 | S | 0.2M |
| 17 | Part 2 data; reports and the two-report rule | C35, C38 | — | M | 0.45M |
| 18 | Reporting on screen; hidden lines | C34, C36 | 19, 22 | M | 0.45M |
| 19 | Removal asks on the server; the clock | C41, C42, C45 | 18, 22 | M | 0.45M |
| 20 | The removal form and the private link | C39, C40 | 23 | M | 0.45M |
| 21 | Blur asks | C46, C47 | 24, 28 | M | 0.45M |
| 22 | Each moderator signs in as themselves | C60 | 18, 19 | M | 0.45M |
| 23 | One queue on a phone | C57 | 20 | M | 0.45M |
| 24 | The item: the spot on DeshMap's map, the facts | C14, C58 | 21, 28 | M | 0.45M |
| 25 | The moderator's acts on the server | C37, C43, C48, C59 | — | L | 0.65M |
| 26 | The acts on screen; reasons; the named-crime and election rules | C44, C49, C51 | 27 | M | 0.45M |
| 27 | Told and heard once; kept 30 days | C62, C63 | 26 | M | 0.45M |
| 28 | Alerts at once | C61 | 21, 24 | S | 0.2M |
| 29 | The hold | C55, C56 | — | L | 0.65M |
| 30 | The rules for posts and their numbers | C52, C53 | 32 | M | 0.45M |
| 31 | Terms and Privacy | C54 | — | M | 0.45M |
| 32 | Leaving: the member's choice | C64, C65 | 30 | M | 0.45M |
| 33 | Docs for the switch going on | — | — | M | 0.45M |

**Order, in waves** (cards in one wave touch different files and may run side by side; the second
to finish merges the step branch in, as in step 2):

- Part 1: 1 → (2 ∥ 3 ∥ 4) → (5 ∥ 6 ∥ 8) → (7 ∥ 12) → (9 ∥ 13 ∥ 14) → (10 then 11 ∥ 15 ∥ 16).
- Five cards are cut in two parts, because short sessions cost less than long ones. **3a** (the
  shared page facts: `facts.tsx` and the four headers) and **8a** (the photo rules as plain
  functions: the lock, `photo-position.ts`, `at-site.ts`, the blur) need nothing from card 1 and run
  beside it; cards 3 and 8 then build on them. **5a** (the post card and the four pages) runs with 6
  and 8; **5b** (the post's own address, sharing) runs with 7 and 12. **9a** (the member's own blur) and
  **9b** (the post camera) touch different files. **13a** (post items and the chip
  in the feed) and **13b** (the feed's "Post" and the page chooser, which moves there from card 7)
  touch different files. Each check stays with its card. After wave 3 the measured cost said the
  other half of it: two sessions on the same screens read the same code twice. So the parts of 9 and of
  13 have one builder and one reviewer each, one part after the other, and so have 10 and 11.
- **Part 1 ends after cards 11 and 16.** With the switch on in a test run, members can then post
  words and photos on every page, comment, like and delete, and read posts on pages, in the feed
  and on the map; nothing yet hides or removes a post, so the switch is **not** turned on in the
  private preview before part 2 is done. The owner looks at the measured cost (§9) before part 2
  starts.
- Part 2: 17 → (18 ∥ 19 ∥ 22) → (20 ∥ 23) → (21 ∥ 24 ∥ 28) → 25 → (26 ∥ 27) → 29 → (30 ∥ 32) → 31
  → 33, then the sweep, the review of the whole step, the gates and the walk ("After the cards"
  below).

**Tokens.** The rates are S 0.2M, M 0.45M and L 0.65M a card (builder, reviewer and fix rounds
together), set from what step 2's cards took. Part 1 is 16 cards, about **7.7M** tokens (9 M, 5 L,
2 S); part 2 is 17 cards, about **7.8M** (14 M, 2 L, 1 S); the step is 33 cards, about **15.5M**
tokens. How sure: step 2's table (its §9 at `8456f2d`, the sessions' own counts)
has twenty card parts. Sixteen took about 0.34M each; four builder sessions ran to 0.9M, 1.1M,
1.1M and 3M, which makes 0.6M a part over all twenty. At 0.34M a card this step would be about
11M, at 0.6M about 20M. These figures are for the 33 cards alone.

**After the cards.** Step 2 needed three kinds of work after its planned cards, and this step is
planned to need them too: sweep cards that take in the reviewers' small findings (step 2's card
15, in four parts), the fixes from one review of the whole step (its card 16), and the fixes from
the walk (its cards 17 and 18, after two walks). By step 2's finished table (its §9 on `main` at
`9b53c63`, the sessions' own counts), its planned cards took about 9.1M tokens against 4.3M
planned, and this later work about 6.7M more: 2.9M for the sweeps, 0.25M counted for the review's
fixes, 3.55M for the walks' fixes. That is about three quarters on top of the cards. On the same
pattern this step is about **27M** tokens in all (between about 19M and 34M), about 11M of it
after the cards. It is the pattern of one step, not a rule. The reviewers, the whole-step review
and the walks themselves stand in step 2's table only by the size of their last context (about 3M
together), and the orchestrator's own work is not in it, so neither is in these figures.

To keep the later work small: each card's brief takes in what step 2's sweeps, review and walks
found (cards 15 to 17 in its `cards/` folder); a sweep runs at the end of each part, not once at
the end of the step; and part 1 is walked on a test server with the switch on before part 2
starts, so that what the walk finds in posting and reading is fixed before the console is built
on it.

**Every card** obeys C69 to C74, whatever its own checks: words in bn and en in the namespaces of §4;
360 px with no sideways scrolling and 44 px buttons (the card adds its screens to
`e2e/net3-layout.spec.ts`); off is as before (`e2e/net3-off.spec.ts`, written whole by card 1,
and the normal suite pass unchanged); lazy parts for anything a tap opens, nothing new in `/`'s
first JavaScript; every write address is same-origin and limited per member and per address, and
words are rendered as text only, never through `dangerouslySetInnerHTML` (the card adds its
addresses to `e2e/net3-requests.spec.ts`); lists are paged and sealed; photos are read only through
`GET /api/posts/photo/[photoId]`. Tests use invented people, `@example.com`, made-up points and the
test address ranges `203.0.113.0/24` and `198.51.100.0/24`; each spec removes only what it made.
The blocks below follow the order of building (card 32 before card 31).
`docs/ARCHITECTURE.md`, `docs/DESIGN.md` and the step's own docs file are written once, by card
33, so that cards running side by side never meet in them. The rows of `docs/SPEC.md` and the
sentences of `CLAUDE.md` change with their cards (table below), in at most one card of a wave.

**The written rules, and the card that changes each** (the builder writes the approved words of
spec §7 and no others):

| Rule or row | Card |
|---|---|
| `CLAUDE.md` rule 1, what people send (the whole paragraph; its last sentence is the hold) | 29 |
| `CLAUDE.md` rule 2, the added paragraph on what members write | 26 |
| `CLAUDE.md` rule 3, the position | 9 |
| `docs/SPEC.md`: contributing without an account | 11 |
| `docs/SPEC.md`: everything waits until a moderator approves | 29 |
| `docs/SPEC.md`: the display name is seen by its owner and moderators only | 5 |
| `docs/SPEC.md`: photos taken now or chosen from the gallery | 11 |
| `docs/SPEC.md`: a report has a category; open reports | 11 |
| `docs/SPEC.md`: the queue, holds, an account blocked on its own, each moderator signs in | 29 (the last of cards 22, 23, 25, 29 to land; the row is written whole) |
| `docs/SPEC.md`: one alert a day | 28 |
| `docs/SPEC.md`: "not in this build: comments between users" | 14 |

### Card 1 — Data, switch, settings, words
- Goal: the part 1 schema, the switch, the settings, the one visibility rule, the test helpers, and
  the specs every later card adds to.
- Read: migrations 110, 150, 161; `src/lib/switches.ts`; `src/lib/auth/send/index.ts` `signupLive`;
  `src/lib/auth/code.ts` `dailyMax`; `src/lib/i18n/messages/index.ts` and `types.ts`;
  `playwright.config.ts`; `e2e/net2-off.spec.ts`; ARCHITECTURE "`app` schema and migrations".
- Touch: new `db/migrations/170_posts.sql`; `src/lib/switches.ts` (+ test: `netPosts`); new
  `src/lib/posts/live.ts` (+ test: `postsLive` false when any of the three is off); new
  `src/lib/posts/settings.ts` (+ test); new `src/lib/posts/visible.ts` (`shownWhere`,
  `commentShownWhere`, + `visible.int.test.ts`); new `src/lib/posts/tally.ts`; new
  `src/lib/posts/testing.ts` (`seedPost`, `seedComment`, `e2ePost`, `cleanPosts`); new namespaces
  `posts`, `compose`, `asks`, `postrules` (`src/lib/i18n/messages/{bn,en}/*.ts`, `index.ts`,
  `types.ts`); `playwright.config.ts` (`E2E_NET3`, the fake camera flags for the net3 set); `src/lib/contrib/limits.ts`
  (every per-address constant of §4, so no later card edits it); new `e2e/net3-off.spec.ts` (every
  address of §4 at once: one that does not exist yet answers 404 too, so the list is whole from the
  start; the three new pages too); new `e2e/net3-layout.spec.ts` (a list of screens, at 360 px, both
  languages: no sideways scroll, every button 44 px; empty list at first, later cards add); new
  `e2e/net3-requests.spec.ts` (empty list at first); `.env.example` (the setting names, no values
  but the defaults).
- Tests first: `settings.test.ts` — each default; a whole number wins; `0`, `-1`, `abc`, `2.5` fall
  back to the default. `net3-off.spec.ts` — every address and method of §4 answers 404. `visible.int.test.ts` — one post in each state, and one with
  `clock_due_at` in the past: only the public one with no due clock is shown; a public comment of a
  hidden post is not shown. `index.test.ts` passes with the four new namespaces.
- Out of bounds: any route or screen; migration 171.

### Card 2 — Posting: words, delete, limits
- Goal: a member makes a post of words on any page and deletes it; the limits and the guards.
- Read: `src/app/api/contrib/route.ts` as the model; `src/lib/contrib/http.ts`; `src/lib/contrib/rules.ts`
  `cleanText`, `letterCount`; `src/lib/http/rate-limit.ts`; `src/lib/data/places.ts` `getPlace`,
  `src/lib/data/offices.ts` `getOffice`, `src/lib/data/firms.ts` `getFirm`, `getWork`.
- Touch: new `src/lib/posts/text.ts` (+ test: `checkPostText` 500, `checkCommentText` 300,
  `checkAskText` 1,000, plain text, a web address stays text); new `src/lib/posts/member.ts`
  (`requireMember(request)`: same origin, signed in, not blocked); new `src/lib/posts/store.ts`
  (`createPost`, `deletePost`, `tally('made')`; + `store.int.test.ts`); new `src/lib/posts/page.ts`
  (`resolvePage(ref)`: the page check by kind, the title in both languages and the stage of the day,
  read through `loadCardsAligned` as card 3's strip reads it; + `page.int.test.ts`); new
  `src/app/api/posts/route.ts` (POST); new `src/app/api/posts/[postId]/route.ts` (DELETE);
  `e2e/net3-requests.spec.ts` (its addresses: a POST from another origin is refused; over the
  per-address limit answers 429).
- Tests first: `text.test.ts` — 500 letters counted as graphemes (a Bangla conjunct is one), 501
  refused; control and bidi marks removed; `https://example.com` kept as typed. `store.int.test.ts`
  — a post on each kind of page; an unknown page refused; at the setting 20 a day and 6 an hour the
  next is refused with `retryAfterSec`; delete removes the post and its comments at once (comments
  seeded); another member's delete answers 404. `net3-requests.spec.ts` — other origin 403; no
  account 401; a blocked account 403.
- Out of bounds: photos; screens; holds (card 29 adds the waiting state).

### Card 3 — The strip and the shared page facts
- Goal: one line of facts per page kind, used by the page headers and by the strip; the stage of the
  day.
- Read: `src/components/page/PageHeader.tsx`; the four page files' header code; `PlaceHeader.tsx`;
  `src/lib/data/card.ts` `toCard`, `loadCardsAligned`; `src/lib/follow/watch.ts`, `updates.ts`;
  `src/components/ui/StageChip.tsx`; `src/lib/i18n/glossary.ts` `stageLabel`.
- Touch: new `src/components/page/facts.tsx` (`WorkFacts`, `PlaceFacts`, `OfficeFacts`,
  `FirmFacts`); `src/app/w/[recordId]/page.tsx`, `src/app/office/[officeId]/page.tsx`,
  `src/app/firm/[firmId]/page.tsx`, `src/components/place/PlaceHeader.tsx` (use them; the header
  must not change by a byte: `e2e/net1-pages.spec.ts` passes); new `src/lib/posts/strip.ts`
  (`stripsOf(posts)`, batched; + `strip.test.ts`, `strip.int.test.ts`);
  new `src/components/posts/RecordStrip.tsx`; `posts` words (the strip line, "that day").
- Tests first: `strip.int.test.ts` — for a sample work, place, office and firm the strip's facts
  equal the header's; a post whose `stage_then` differs from today's stage says the stage of that
  day, one whose stage is the same says nothing more; twenty posts cost one query per kind.
  `strip.test.ts` — the strip's loaders read no column outside the page header's (a list), and no
  `union_reps`, `mps` or election field (C50).
- Out of bounds: the post card; the feed.

### Card 4 — Reading posts: lists, own address, gone records
- Goal: the read side every screen uses: a page's posts with the works' posts of a place, office
  and firm; one post; the gone-record case; no bulk.
- Read: `src/lib/data/now.ts` `placeWhere`; `src/lib/data/cursor-seal.ts`; `src/app/api/now/route.ts`
  (limits, cache header); `src/lib/http/index.ts` `isOwnPagesOnlyPath`.
- Touch: new `src/lib/posts/read.ts` (`postsOfPage(kind, id, cursor, viewer)`, `getPostView(id,
  viewer)`, `postsCount(kind, id)`; the account's current name and the colour mark;
  `recordGone`; + `read.int.test.ts`); new `src/lib/posts/mark.ts` (+ test); new
  `src/app/api/posts/page/route.ts` (GET); new `e2e/net3-no-bulk.spec.ts`.
- Tests first: `read.int.test.ts` — newest first, 20 a page, the cursor seals and ends after ten
  pages (200 posts), five for a country-wide list; a work's post is listed on its union's,
  upazila's, district's, office's and firm's pages with its work's name (sample work from `pub`);
  a place page's post is not on its office's page; hidden, waiting and removed posts are listed for
  nobody, their author included (C36: the author sees them on "My page"; a waiting or hidden one
  also at its own address); a post whose record id no longer resolves is on no page and is read at
  its address with `recordGone`. `net3-no-bulk.spec.ts` — a cursor from another page or a forged
  one is refused; the eleventh page answers `ended`; the list's answer holds no account id and no
  coordinates; `/api/posts/page` from another site is refused by the proxy.
- Out of bounds: screens; the feed.

### Card 5 — The post card, the four pages, the post's address
- Goal: posts are seen on every page and at their own address.
- Read: the four page files; `PageHeader.tsx` line 47; `ShareButton.tsx`, `links.ts`;
  `src/app/me/page.tsx` (its `robots`); `src/components/feed/WorkList.tsx` (initial list plus
  "Older").
- Touch: new `src/components/posts/PostCard.tsx` (plain, no hooks), `PostList.tsx`,
  `PostsSection.tsx` (title, the section 5 line, the empty line, the first 20 from the server, a
  slot for "Post"), `OlderPosts.tsx` (client), `PostMenu.tsx` (lazy client: "Share", "Delete" for
  the author); new `src/app/p/[postId]/page.tsx` (`noindex`, the line under the strip, the hidden
  and removed lines; `shareMetadata` of the post's page); the four page files (mount
  `PostsSection` while `postsLive()`; JumpNav links); `PageHeader.tsx` (the office and firm record
  lines of section 5 while on); `ShareButton.tsx` and `links.ts` (an explicit `path`); `posts`
  words; `docs/SPEC.md` (the display-name row); new `e2e/net3-pages.spec.ts`, new
  `e2e/net3-post-card.spec.ts`; `src/lib/posts/neutral.test.ts`.
- Tests first: `net3-pages.spec.ts` — each kind of page shows "Posts" with the line; a page with no
  posts says so and shows no sample; the office and firm lines of section 5. `net3-post-card.spec.ts`
  — a seeded post shows name, mark, time, page (away from its page), words, counts, "Share",
  menu; the name is not a link and changes when the member renames; a web address is not a link;
  `/p/<id>` shows the strip and the line under it, is `noindex`, and "Share" gives `/p/<id>` with
  the page's card; a visitor reads posts, comments and counts. `neutral.test.ts` — no words key or
  component prop sums up posts (no score, rank, badge or complaint count).
- Out of bounds: the sheet; likes and comments (card 14 turns the counts into buttons).

### Card 6 — Join before acting
- Goal: a visitor who taps "Post" (later also like, comment, report) gets the Join sheet over the
  same screen, with the lead line, and goes on with the action, signed in.
- Read: `src/components/join/JoinSheet.tsx`, `JoinSheetLazy.tsx`, `JoinButton.tsx`,
  `FacebookButton.tsx` (`returnTo`), `JoinReturn.tsx`. Step 2's sheet sweep, merged at `8456f2d`,
  changed the first two (a retry stand-in, same props): read them as they are then.
- Touch: `JoinSheet.tsx`, `JoinSheetLazy.tsx` (`lead` prop); new `src/lib/posts/intent.ts` (the
  `do` grammar, + test); new `src/components/posts/member-action.ts` (`useMemberAction`: member →
  run; visitor → put `do` in the address and open the sheet; after refresh, run and clear); new
  `src/components/posts/PostButton.tsx` (opens `PostSheetLazy`, a stub until card 7);
  `src/components/contrib/ContributeEntry.tsx` (with the switch on: "Post", "Place", "Site check", so
  that this card has a button to test); `compose` words (the lead line); new
  `e2e/net3-join-action.spec.ts`.
- Tests first: `intent.test.ts` — `post`, `like.<id>`, `comment.<id>`, `report.<id>` parse; anything
  else is dropped. `net3-join-action.spec.ts` — a visitor taps "Post" on a work's page, the sheet
  shows the lead line, joins by email code (step 2's file sender), and is back on the same page,
  signed in, with the post sheet open; the same through the fake Facebook (intent in the address).
- Out of bounds: the post sheet itself.

### Card 7 — The post sheet, words only
- Goal: "Post" on every page and on a work's entry opens the sheet; a post of words goes live.
- Read: card 6's `PostButton`;
  `HomeSheetLazy.tsx` (the lazy pattern); `src/components/ui/lazy-part.tsx`.
- Touch: new `src/components/posts/PostSheetLazy.tsx`, `PostSheet.tsx` (the page, the name, "everybody
  sees it at once", the private-details line, the link to `/post-rules`, words box with the count,
  "Post", "Posted" line, "Try again" on failure; a `photos` slot for card 9; a `page` prop, and
  without it `PageChooser`, which card 13b makes); `PostButton.tsx`; `PostsSection.tsx` (mount
  "Post"); `compose` words; new
  `e2e/net3-post-sheet.spec.ts`; `e2e/net3-layout.spec.ts`.
- Tests first: `net3-post-sheet.spec.ts` — the sheet shows the page, the member's name in the line,
  the private-details line and the rules link before anything is typed; a post of words appears at
  once on the page, in a second browser context without an account, and the member reads "Posted.
  It is live for everyone now."; with the network cut (`route.abort`) the words stay with "Try
  again", and a retry posts once; on a work's page "Post", "Place" and "Site check" stand under the
  question, "Photos" and "Report" do not.
- Out of bounds: photos; the feed's button (card 13).

### Card 8 — Photos on the server: upload, position, spot, serving
- Goal: photos arrive with a position, are stored as today with the spot locked, are described by
  place, and are served by state.
- Read: `src/lib/contrib/media.ts` `storeUpload`, `purgeMedia`; `image.ts`; `storage.ts`;
  `src/app/api/media/route.ts` and `[id]/route.ts` (headers); `src/lib/contrib/rules.ts`
  `mediaAccess`; `src/lib/auth/position.ts`; `src/lib/auth/contact.ts`; `confirm.ts`
  `distanceToSite`; `worker/jobs/index.ts`.
- Touch: `src/lib/auth/contact.ts` (`LockKind` adds `'photo'`; `lock` and `unlock` take the id of
  the row a value belongs to and put it in the associated data: required for `photo`, not given
  for step 2's kinds, whose stored values open as before; + test: a photo lock never opens as
  `position`, nor under another photo's id, nor with no id); new
  `src/lib/posts/photo-position.ts` (`checkPhotoPosition`, + test); new
  `src/lib/posts/photos.ts` (`storePostPhoto`, `attachPhotos` with the place, `rough`, `at_site`,
  the locked spot, `pinHere` → a waiting `pin` through `createContribution`; the `here` page: the
  union or upazila of the first photo; `photoAccess`; + `photo.int.test.ts`); new
  `src/lib/posts/at-site.ts` (+ test); new `src/lib/posts/blur.ts` (`blurRegions`, + test); new
  `src/app/api/posts/photo/route.ts`, `src/app/api/posts/photo/[photoId]/route.ts`,
  `src/app/api/posts/photo/[photoId]/blur/route.ts`; `src/lib/posts/store.ts` and
  `src/app/api/posts/route.ts` (photos in the body);
  `worker/jobs/index.ts` (job `posts`: `photo_trash`, unattached uploads after a day); new
  `e2e/net3-photo-place.spec.ts`; `e2e/net3-requests.spec.ts`.
- Tests first: `photo-position.test.ts` — rougher than the setting, older than 60 s against the photo
  time, in the future, outside the country: refused; edges pass. `at-site.test.ts` — 299 m at 100 m
  accuracy yes; 301 m no; 50 m at 101 m accuracy no; a P2 line measured to the line; a work with
  no drawn site never. `photo.int.test.ts` — the stored file has no metadata and is WebP at two
  sizes; the spot column holds no coordinate as text or bytes, and unlocks to the sent point under
  its own photo's id and under no other; the place
  is the union at 1 km and the upazila above; access: public post anybody, hidden post author and
  moderator, removed post moderator, unattached its uploader; `Cache-Control: private, no-cache`;
  an id is 22 random characters; no photo is blurred by any path but a request (C46 is proved in
  card 21). `net3-photo-place.spec.ts` — no public page or answer holds the spot (numbers searched
  in the HTML and every JSON answer of a post).
- Out of bounds: the camera; the console.

### Card 9 — The post camera and the member's own blur
- Goal: the live camera inside the post sheet, the position first, the shutter rule, the member's
  blur before and after posting; rule 3 of `CLAUDE.md`.
- Read: `CameraPane.tsx` (`getUserMedia`, phases, refusals); `shutter.ts` `grabFrame`;
  `src/components/live/sensors.ts`; `e2e/camera.spec.ts` (fake camera, refusals).
- Touch: new `src/components/posts/PostCamera.tsx` (position asked first with the two section 5
  lines; no position, refused or rougher than the setting: one line, words only; shutter off with
  one line while the fix is old or rough; the "open DeshMap in your phone's browser" line when
  `getUserMedia` is missing; up to four photos; before, during, after for a work); new
  `src/components/posts/BlurEditor.tsx` (+ `blur-canvas.ts` and test); `PostSheet.tsx` (photos;
  an `initialPhoto` prop for card 10); `PostMenu.tsx` ("Blur part of a photo" for the author,
  calling card 8's route); `compose` words; `CLAUDE.md` (rule 3, the approved words); new
  `e2e/net3-photo.spec.ts`, new `e2e/net3-blur-own.spec.ts`; `e2e/net3-layout.spec.ts`.
- Tests first: `net3-photo.spec.ts` — the two lines stand before the camera; position refused (init
  script) → no camera, one line, a words post still goes; an accuracy of 6 km → no camera; a fix
  older than 60 s (clock moved with `page.clock`) → shutter off with its line; a good fix → a photo
  post shows "Taken in {union}, by the phone's position"; no screen of the post path says the
  position stays on the phone. `blur-canvas.test.ts` — the marked rectangle's pixels differ from
  the source and carry no more than 1/16 of its detail. `net3-blur-own.spec.ts` — a spot blurred
  before posting: the uploaded bytes (captured by `page.route`) are already blurred; afterwards:
  the served photo changes and the old stored files are gone after the `posts` job.
- Out of bounds: the camera-first flow; asks by others.

### Card 10 — The camera-first flow ends in a post
- Goal: the home camera, `/capture` and "Help find → Add a photo" end in a post, with "Which work
  is this photo of?" and "Pin it here".
- Read: `CaptureFlow.tsx` whole; `CameraPane.tsx`; `src/app/capture/page.tsx`; `FindIt.tsx`;
  `src/components/capture/near.ts`; `confirm.ts` `nearestSites`.
- Touch: `CameraPane.tsx` (with the switch on: the fix passed with its time when within the
  setting; `camera.start.private` and the other "stays on this phone" lines switched to the
  section 5 lines); `CaptureFlow.tsx` (with the switch on: after "Which work", or "None of these",
  open `PostSheet` with the photo, fix and page, or the `here` page; "Pin it here" ticks
  `pinHere`; the "Is this the site?" question stays as today and sends its waiting `confirm`; no
  file inputs; without a photo prop it opens `PostCamera`);
  `src/app/capture/page.tsx`; `FindIt.tsx` ("Add a photo"); `capture` and `camera` words; new
  `e2e/net3-camera-first.spec.ts`; `e2e/capture.spec.ts` and `camera.spec.ts` untouched (they
  run with the switch off).
- Tests first: `net3-camera-first.spec.ts` — from the home camera (fake device, set geolocation) a
  photo, a near work chosen, a post on that work's page; "None of these" → a post on the union's
  page; started from a page's "Post" the question is not asked; "Pin it here" is off at 60 m with
  its line, on at 20 m with the section 5 line, and after posting one waiting `pin` exists while
  the work is not drawn; near a suggested site the question "Is this the site?" is asked, and a
  "yes" leaves one waiting `confirm` and no row in `app.site_photo_vote`; "Help find → Add a photo"
  opens the live camera.
- Out of bounds: the contribute page; `/api/contrib`.

### Card 11 — The old forms close, the helpers stay open
- Goal: with the switch on nothing new enters the old photo, report and open-report forms; no
  screen offers a file or the gallery; "Help find", "Place", "Site check", corrections, following,
  removal and blur stay open with no account.
- Read: `src/app/api/contrib/route.ts`; `src/app/api/media/route.ts`; `ContributeForms.tsx`;
  `PhotoPicker.tsx`; `FindIt.tsx`; `PinPicker.tsx`; `src/app/contribute/[recordId]`.
- Touch: `src/app/api/contrib/route.ts` and `src/app/api/media/route.ts` (`closed` for the old kinds
  while on); `ContributeForms.tsx` (no `photos`, `report` tabs while on); `FindIt.tsx` ("I know where
  this is" → the contribute page's "Place" tab); the open-report and answer screens (no form while
  on); `contrib` and `capture` words (the lines that say no account is needed for photos and
  reports); `docs/SPEC.md` (three rows, §6 table); new `e2e/net3-old-forms.spec.ts`, new
  `e2e/net3-no-gallery.spec.ts`.
- Tests first: `net3-old-forms.spec.ts` — `photos`, `report`, `open`, `answer` refused with `closed`
  and `/api/media` too; a visitor sends a `pin` by "Place" and by "I know where this is" with no
  photo, and a `confirm`, each waiting and shown to nobody; corrections and following work with no
  account; no screen says photos or reports can be sent without an account. `net3-no-gallery.spec.ts`
  — every screen with a camera or a photo step has no `input[type=file]`; "From the gallery" is
  nowhere.
- Out of bounds: `CaptureFlow.tsx` (card 10).

### Card 12 — Posts in the feed: the server
- Goal: "Now" and "Following" carry posts, merged with record events by day, posts first within a
  day, at most 50 an answer.
- Read: `src/lib/data/now.ts` whole; `src/lib/now/rules.ts`; `cursor-seal.ts`; `memo.ts`; both
  `/api/now` routes.
- Touch: `src/lib/data/now.ts` (`NowPostItem`; `readList` returns group keys so a page can stop
  after any group; the merge; the cursor `['N', …]`; the memo holds event groups only; export
  `placeWhere`; `posts` mode); new `src/lib/data/now-posts.ts` (posts of a reach, of a follow list;
  + `now-posts.int.test.ts`); `src/app/api/now/route.ts`, `src/app/api/now/following/route.ts`
  (`posts` field; `no-store` while on); `src/lib/now/rules.ts` (+ test: the merge order as a pure
  function `mergeDay`).
- Tests first: `rules.test.ts` — posts of a day stand before that day's events; posts newest first;
  an event group is never split; 50 at most. `now-posts.int.test.ts` — a work's post is in its
  union, upazila, district and country reaches and nowhere else; a union page's post is in the
  union and every reach above; an office's own post only in the country; following a firm brings a
  post on one of its works; a hidden post is absent at the next request; the thin count ignores
  posts; with the switch off the answer is byte for byte today's.
- Out of bounds: screens.

### Card 13 — Posts in the feed: the screen, the chip, "Post" in the feed
- Goal: the feed shows post items, the chip, the mark "You follow", and the feed's own "Post" with
  the page chooser.
- Read: `NowView.tsx`, `NowFirst.tsx`, `ReachRow.tsx`, `FeedPane.tsx`; `follow-mark.ts`;
  `e2e/net1-first.spec.ts`.
- Touch: `NowView.tsx` (the `post` item, the chip); `NowFirst.tsx` (the same `PostCard`);
  `ReachRow.tsx` (the chip); `src/lib/now/follow-mark.ts` (+ test: a post item's branch);
  `src/lib/now/client.ts` (`posts` flag); `FeedPane.tsx` ("Post" with the place or work on the map
  offered first); `now` words; new `e2e/net3-feed.spec.ts`, new `e2e/net3-post-entry.spec.ts`.
- Tests first: `net3-feed.spec.ts` — a seeded post stands first among that day's items, likes do not
  move it; the chip shows posts only; the server copy and the client list are equal for a page
  holding a post; "You follow" on a post of a followed firm's work. `net3-post-entry.spec.ts` — "Post"
  on each kind of page and on a work's entry; in the feed the chooser offers the map's place first
  and finds a firm by search; the post lands on the chosen page.
- Out of bounds: the server merge (card 12).

### Card 14 — Comments and likes
- Goal: comments (300 letters, oldest first, 50 a page) and one heart per member.
- Read: card 2's store and routes; `PostCard.tsx`; `/p/[postId]`.
- Touch: new `src/lib/posts/comments.ts` (+ `comments.int.test.ts`), new `src/lib/posts/likes.ts`
  (+ `likes.int.test.ts`); new `src/app/api/posts/[postId]/comments/route.ts`, new
  `src/app/api/comments/[commentId]/route.ts`, new `src/app/api/posts/[postId]/like/route.ts`; new
  `src/components/posts/LikeButton.tsx`, `Comments.tsx`, `CommentBox.tsx` (lazy); `PostCard.tsx`;
  `src/app/p/[postId]/page.tsx`; `posts` words; `docs/SPEC.md` (the comments row);
  `e2e/net3-join-action.spec.ts` (like and comment as a visitor); `e2e/net3-requests.spec.ts`.
- Tests first: `comments.int.test.ts` — 300 letters, oldest first, 50 a page, sealed; 100 a day;
  delete own at once. `likes.int.test.ts` — one per member, the same tap takes it back, count from
  1, no read returns who liked (the answer and every list are searched for account ids).
- Out of bounds: reports on comments (card 17).

### Card 15 — My page and the way to it
- Goal: the member's posts and comments with their state and notices; a "My page" link on every
  screen, with a mark for something new.
- Read: `src/app/me/page.tsx`; `PageFrame.tsx`; `HomeSheet.tsx` `CountryBody`, `PlaceBody`,
  `WorkBody`; `FeedPane.tsx`; `src/app/page.tsx` (`signup`).
- Touch: new `src/lib/posts/notices.ts` (`addNotice`, `unseenCount`, `markSeen`, + int test); new
  `src/components/posts/MyPosts.tsx` (every state, removed with its rule, every notice kind of
  §3, the gone-record line); new `src/components/posts/MyPageLink.tsx`; `src/app/me/page.tsx`;
  `PageFrame.tsx`; `HomeSheet.tsx` (the link in each body); `FeedPane.tsx` and `src/app/page.tsx`
  (a `me` flag); `posts` words; new `e2e/net3-my-page.spec.ts`.
- Tests first: `net3-my-page.spec.ts` — a member's own post, comment, a seeded hidden post with its
  photo, and a removed one with its rule are listed; a notice shows the mark on the map, on a work
  page and in the feed, and the mark goes once `/me` is opened; a visitor sees no link.
- Out of bounds: the message box (card 27); the reports made (card 25).

### Card 16 — Latest posts on the map's sheets; the budget
- Goal: a work's and a place's sheet on the map shows its latest 3 posts, as server HTML.
- Read: `HomeSheet.tsx` `WorkBody`, `PlaceBody`; `src/app/page.tsx`; `e2e/map-budget.spec.ts`.
- Touch: new `src/components/posts/MapSheetPosts.tsx` (server); `HomeSheet.tsx`;
  `src/app/page.tsx`; `posts` words; `e2e/map-budget.spec.ts` (also with the three switches on);
  new `e2e/net3-map-sheet.spec.ts`.
- Tests first: `net3-map-sheet.spec.ts` — three latest posts and a way to the page; no new map layer,
  source or marker (the map's style is compared with the switch off). `map-budget.spec.ts` — `/`
  within 170 KB, switch on and off, member and visitor.
- Out of bounds: the map itself.

### Card 17 — Part 2 data; reports and the two-report rule
- Goal: migration 171; reports; two members hide a post or a comment until the moderator looks.
- Read: migration 141 (how the log's check was replaced); `src/lib/contrib/store.ts` `logAction`,
  `LogAction`; card 2's `requireMember`, `countAct` and `limitReached`, which a report uses.
- Touch: new `db/migrations/171_posts_safety.sql`; new `src/lib/posts/rule-keys.ts` (the reasons, one
  per rule of the rules page); new `src/lib/posts/reports.ts` (`report`, the count per round, the
  hide, `tally('hidden')`, a `mod_alert` row; + `reports.int.test.ts`); new `src/lib/posts/alerts.ts`
  (`queueModAlert`); new `src/app/api/posts/report/route.ts`; `src/lib/contrib/store.ts` (`LogAction`: every
  new action of migration 171 at once); `e2e/net3-requests.spec.ts`.
- Tests first: `reports.int.test.ts` — one report: still shown; a second by the same member: "already
  reported", still shown; a second member: hidden, in the same transaction, with an alert row; the
  setting at 3 needs three; after a put back (round + 1) the same two members hide it again; a new
  account and the author's standing change nothing; a comment the same; the 21st report of a day
  refused; the author cannot report their own post.
- Out of bounds: screens; the moderator's look (card 25 raises the round).

### Card 18 — Reporting on screen; hidden lines
- Goal: "Report this post" in every menu but the author's; the lines of a hidden post and comment;
  the author still sees it.
- Read: `PostMenu.tsx`; `/p/[postId]`; `MyPosts.tsx`; card 6's `useMemberAction`: a visitor comes back to a
  page where the menu is closed, so the part with `report.<id>` is drawn with the post, not in the menu.
- Touch: new `src/components/posts/ReportForm.tsx` (lazy); `PostMenu.tsx`; `PostCard.tsx` and
  `Comments.tsx` (the hidden comment's line); `src/app/p/[postId]/page.tsx` (the hidden line and
  nothing else); `MyPosts.tsx` (marked hidden, photos shown to the author); `asks` words;
  `e2e/net3-join-action.spec.ts` (report as a visitor); new `e2e/net3-report.spec.ts`, new
  `e2e/net3-hidden.spec.ts`.
- Tests first: `net3-report.spec.ts` — the menu item is missing for the author; a member picks a
  reason, adds words, reads the section 5 line with the setting's number. `net3-hidden.spec.ts` —
  after two reports the post is gone from its page, the feed, the map sheet and the office page at
  the next request; its address shows the one line; its photos answer 404 to others and 200 to the
  author; a hidden comment leaves its line; the author's "My page" shows it marked hidden with a
  notice.
- Out of bounds: the console.

### Card 19 — Removal asks on the server; the clock
- Goal: a removal ask by anybody; the number and the private token; the 24-hour clock; the author
  told; the limits.
- Read: `src/lib/identity/index.ts` `identityOrRefusal`; `src/lib/auth/tokens.ts`; card 15's
  `notices.ts`.
- Touch: new `src/lib/posts/asks.ts` (`askRemoval`, `askByToken`, `requestNumber`, the clock
  column, `addNotice('removal_asked')`, `queueModAlert`, `tally('asks')`; + `asks.int.test.ts`);
  new `src/app/api/posts/ask/route.ts`; `e2e/net3-requests.spec.ts`.
- Tests first: `asks.int.test.ts` — the answer has a number of eight characters and a token; the
  stored row holds only the token's hash; the post is shown for 24 hours less a second and hidden
  from the second (clock passed in); a decision before then clears it; two asks: the earlier clock
  rules; a post kept before gets a new clock from a new ask; the author's notice says removal was
  asked and why, with nothing of who asked; the sixth ask of a day from one device and the 31st in
  an hour from one address are refused; no account is needed.
- Out of bounds: the form; the console.

### Card 20 — The removal form and the private link
- Goal: "Ask for removal" in every menu for anybody; the form; the request page.
- Read: card 19's `asks.ts`; `src/app/open-report/[id]/page.tsx` (a `noindex` server page).
- Touch: new `src/components/posts/RemovalForm.tsx` (lazy: who, what, 1,000 letters, the tick, the
  rules link; no name, number or email field); `PostMenu.tsx`; new `src/app/ask/[token]/page.tsx`;
  `asks` words; new `e2e/net3-removal.spec.ts`; `e2e/net3-layout.spec.ts`.
- Tests first: `net3-removal.spec.ts` — a visitor with no account opens the form from a post's and
  a comment's menu, cannot send without the tick, reads the number and the section 5 line; the link
  shows the request and "no answer yet"; after a seeded decision it shows the decision and its
  reason; a wrong token answers 404; the page is `noindex`.
- Out of bounds: blur asks.

### Card 21 — Blur asks
- Goal: anybody marks up to three spots on a photo; they are blurred at once for everybody; the
  clear picture is kept for the moderator alone.
- Read: card 8's `blur.ts`, `photos.ts`; card 9's `BlurEditor.tsx` (marking); `PostCard.tsx`.
- Touch: new `src/lib/posts/blur-asks.ts` (`askBlur`: the size rule, three waiting spots a photo,
  the clear copy in `clear_name`, `addNotice('blurred')`, `queueModAlert`, `tally('blurs')`; +
  `blur-asks.int.test.ts`); new `src/app/api/posts/ask-blur/route.ts`; new
  `src/components/posts/BlurAskForm.tsx` (lazy; reuses the marking of `BlurEditor`); `PostCard.tsx`
  ("Ask for a blur" on every photo); `asks` words; new `e2e/net3-blur-ask.spec.ts`;
  `e2e/net3-requests.spec.ts`.
- Tests first: `blur-asks.int.test.ts` — a spot wider than a quarter of the shorter side refused; a
  fourth spot while three wait refused; after the ask the public file differs from the clear one and
  the clear one is served only to a moderator; the device and address limits of card 19 apply.
  `photo.int.test.ts` gains — no photo is ever blurred by a path other than a request (C46).
  `net3-blur-ask.spec.ts` — a visitor marks a spot, reads the section 5 line, and a second visitor
  sees the blurred photo.
- Out of bounds: confirming or undoing (card 25).

### Card 22 — Each moderator signs in as themselves
- Goal: with the switch on, the console needs a listed member account and the key; the log names the
  moderator.
- Read: `src/app/api/admin/login/route.ts`; `src/lib/auth/admin.ts`; `AdminSignIn.tsx`;
  `src/lib/contrib/testing/e2e.ts` `adminSignIn`.
- Touch: new `src/lib/posts/moderators.ts` (`moderatorOf(accountId)`, + int test); new
  `scripts/moderator.ts` (`add`, `remove`, `list`; prints names only); `src/lib/auth/admin.ts`
  (`startAdminSession` keeps the account; `currentAdmin` gives `{ label, accountId }`);
  `src/app/api/admin/login/route.ts`; `AdminSignIn.tsx` (with the switch on: "sign in as a member
  first"); `src/lib/contrib/testing/e2e.ts` (`moderatorSignIn`); `admin` words; new
  `e2e/net3-moderator-sign-in.spec.ts`.
- Tests first: `net3-moderator-sign-in.spec.ts` — the key alone is refused; a member not listed is
  refused; a listed member with the key signs in, and the log's actor is that moderator's name; a
  typed label is ignored; with the switch off today's sign-in passes (`admin-moderation.spec.ts`
  unchanged).
- Out of bounds: the queue.

### Card 23 — One queue on a phone
- Goal: the console's queue in the order of C57, at 360 px, each group paged.
- Read: `src/app/admin/page.tsx`; `listQueue`, `countQueue`; `QueueItemCard.tsx`; `AdminFrame.tsx`.
- Touch: new `src/lib/posts/queue.ts` (`postQueue`, + int test); `src/app/admin/page.tsx`; new
  `src/components/admin/PostQueueItem.tsx` (the post, its page, strip; a frame card 24 fills);
  `admin` words; new `e2e/net3-console-queue.spec.ts` (its own 360 px check, so it runs beside card
  20, which adds to `net3-layout.spec.ts`).
- Tests first: `queue.int.test.ts` — seeded items of every group come in the order of C57, removal
  asks by time left, today's waiting contributions oldest first after them, posts reported once
  below. `net3-console-queue.spec.ts` — at 360 px no sideways scroll; time left shown on a removal
  ask.
- Out of bounds: acts.

### Card 24 — The item: the spot on DeshMap's map, the facts
- Goal: each item shows the post, page, strip, reports and reasons, the ask, the author's message,
  and for a photo the spot on DeshMap's own map and the distance to a drawn site.
- Read: `QueueItemCard.tsx` (the outside map link at line 26); `MiniMap.tsx` (the basemap);
  `src/lib/auth/contact.ts` `unlock`.
- Touch: new `src/lib/posts/item.ts` (`itemFacts`: unlocks the spot with its photo's id, the first
  caller of `unlock`, with the owner's ruling named in the comment; distance by `distanceToSite`;
  + int test); new
  `src/components/admin/SpotMap.tsx` (lazy client); `PostQueueItem.tsx`; `QueueItemCard.tsx` (with
  the switch on: no outside map link; the position drawn on `SpotMap`); `admin` words; new
  `e2e/net3-console-item.spec.ts`.
- Tests first: `net3-console-item.spec.ts` — the item shows the spot on DeshMap's map and the metres
  to the drawn site; no request from the console goes to another site (the fixtures' `thirdParty`
  list stays empty) and no link points to an outside map; a member's page never shows the spot.
- Out of bounds: acts.

### Card 25 — The moderator's acts on the server
- Goal: put back, remove with a rule, blur, confirm or undo a blur, let through or refuse under a
  hold, block an account (with or without removing all), block a device; only on what was reported
  or asked about; both sides told.
- Read: `src/lib/contrib/store.ts` `moderate`, `setBlocked`; `src/lib/auth/delete.ts`
  (`refuseMarksOf`); card 17, 19, 21's modules; card 2's `createPost`, which holds the account's row: a
  block changes that row first and takes the posts away after it, or a post made at that moment stays.
- Touch: new `src/lib/posts/moderate.ts` (+ `moderate.int.test.ts`: every act, the refusal
  `not_reported`, the round, the notices to the author and to every reporter, the ask's decision
  and answer, `tally`); new `src/lib/posts/block.ts` (`blockAccount`); new
  `src/app/api/admin/posts/route.ts`; `MyPosts.tsx` (the reports I made, with the decision);
  new `e2e/net3-moderate.spec.ts`.
- Tests first: `moderate.int.test.ts` — an act on a post with no report, ask, hold or message is
  refused; so is an act on a post whose only report the moderator has already looked at, until it
  is reported or asked about again; one report is enough; a report from the moderator's own member
  account counts; an account can still be blocked from an item decided earlier; put back raises
  the round; remove stores the rule; confirm destroys the clear files, undo serves them
  again; blocking an account with "remove all" removes every post and comment of it; a blocked
  member cannot post; every act is in the log with the moderator's name. `net3-moderate.spec.ts` —
  the person who asked reads the decision at the link, the author on "My page", each reporter on
  "My page".
- Out of bounds: the screens of the acts.

### Card 26 — The acts on screen; reasons; the named-crime and election rules
- Goal: the console's buttons and reason picker for posts; the named-crime rule beside such a
  request; no reason for being about an election; off the subject as a reason; rule 2 of
  `CLAUDE.md`.
- Read: `ReasonPicker.tsx`, `ModerationActions.tsx`; card 17's `rule-keys.ts`. A member's own blur
  (card 8) also destroys the clear copy kept for somebody else's request: then there is nothing to put
  back, and the button says so.
- Touch: new `src/components/admin/PostActs.tsx`; `PostQueueItem.tsx`; `ReasonPicker.tsx` (the rule
  keys while on); `src/lib/posts/rule-keys.ts` (+ `rule-keys.test.ts`); `admin` words; `CLAUDE.md`
  (rule 2, the approved words); new `e2e/net3-console-acts.spec.ts`.
- Tests first: `rule-keys.test.ts` — no key and no word names elections, campaigns or candidates;
  "off the subject" names everyday life and adverts and says an election post is neither.
  `net3-console-acts.spec.ts` — a removal ask from "the person the post is about", or from
  "somebody speaking for the firm or office it is about", shows the named-crime rule beside it;
  remove asks for a rule; put back needs none; an item with nothing open shows no act button.
- Out of bounds: the server acts.

### Card 27 — Told and heard once; kept 30 days
- Goal: the author writes once about each notice; after a removal it is the second look and the
  answer is final; removed posts are destroyed after 30 days.
- Read: `notices.ts`; `MyPosts.tsx`; `worker/jobs/index.ts`.
- Touch: new `src/lib/posts/messages.ts` (+ `messages.int.test.ts`); new
  `src/app/api/posts/message/route.ts`; `MyPosts.tsx` (the message box, lazy; the answer);
  `worker/jobs/index.ts` (job `posts`: removed posts after 30 days, with photos and spots); new
  `worker/jobs/posts.int.test.ts`; `posts` words; `e2e/net3-requests.spec.ts`.
- Tests first: `messages.int.test.ts` — one message per notice, 500 letters; a second is refused; the
  moderator's answer to a removal's message closes it. `posts.int.test.ts` — a post removed 30 days
  ago less a minute stays, one a minute over is gone with its photo rows, files and spot.
- Out of bounds: alerts.

### Card 28 — Alerts at once
- Goal: the moderator's browser is alerted within a minute of a removal ask, a blur ask, or a post
  hidden by reports.
- Read: `src/lib/push/admin.ts`, `send.ts`; `worker/jobs/alerts.int.test.ts`.
- Touch: new `worker/jobs/post-alerts.ts` (+ `post-alerts.int.test.ts`); `worker/jobs/index.ts`;
  `src/lib/push/admin.ts` (the message words, beside `queueAlertMessage`); `docs/SPEC.md` (the alert
  row).
- Tests first: `post-alerts.int.test.ts` — each unsent row is sent once to every subscription with a
  fake sender; a gone subscription is removed; nothing is sent while the switch is off; no email or
  text sender is called.
- Out of bounds: the daily alert.

### Card 29 — The hold
- Goal: a hold on a page, a place or the site; new posts and comments there wait; the lines; rule 1
  of `CLAUDE.md`.
- Read: `store.ts` and `comments.ts` (create: the state `waiting` is set in the insert itself);
  `PostSheet.tsx`; `CommentBox.tsx`; `queue.ts`.
- Touch: new `src/lib/posts/holds.ts` (`holdOver(page)`, `startHold`, `liftHold`; + `holds.int.test.ts`);
  new `src/app/api/admin/hold/route.ts`; new `src/components/admin/HoldForm.tsx`;
  `src/app/admin/page.tsx` (holds on now); `src/lib/posts/store.ts`, `comments.ts` (`waiting` under a
  hold); `src/lib/posts/moderate.ts` (let through, refuse with a rule); `PostSheet.tsx`,
  `CommentBox.tsx` (the section 5 line before writing); `compose` and `admin` words; `CLAUDE.md`
  (rule 1, the approved words); `docs/SPEC.md` (two rows); new `e2e/net3-hold.spec.ts`.
- Tests first: `holds.int.test.ts` — a site hold covers every page; a place hold on an upazila covers
  its page, its unions' pages and the pages of works placed in it, not an office page; a page hold
  covers that page only; lifting ends it; each is logged. `net3-hold.spec.ts` — the line stands
  before the member writes; a post under a hold is seen by its author and the moderator only; let
  through makes it public; refused shows the rule on "My page"; posts from before stay up; likes,
  reports and asks still work.
- Out of bounds: the rules page.

### Card 30 — The rules for posts and their numbers
- Goal: the page in plain words with the 30-day numbers; the links to it.
- Read: card 1's `tally.ts`; `src/app/about` (a plain server page).
- Touch: new `src/app/post-rules/page.tsx`; new `src/lib/posts/numbers.ts` (+ `numbers.int.test.ts`);
  `postrules` words; `PostMenu.tsx`, `RemovalForm.tsx` (the link); new `e2e/net3-rules.spec.ts`.
- Tests first: `numbers.int.test.ts` — the 30-day sums from seeded tallies; asks answered within a
  day counted; nothing shown while all are zero. `net3-rules.spec.ts` — the eleven rules in both
  languages, the setting's number in rule 10, and the links from the sheet, the menu and the form.
- Out of bounds: the Terms (card 31).

### Card 32 — Leaving: the member's choice
- Goal: "Delete my account" asks what happens to posts and comments, with neither choice marked.
- Read: `src/lib/auth/delete.ts`; `src/app/api/auth/account/delete/route.ts`; `DeleteAccountPanel.tsx`;
  `delete-client.ts`; `src/lib/auth/delete.int.test.ts`. The account's row is locked before its posts
  are touched, as `createPost` does (card 2).
- Touch: `src/lib/auth/delete.ts` (`posts` option; uploads that are in no post yet are deleted with the
  account, either way); the delete route (strict body with `posts` while
  on); `DeleteAccountPanel.tsx`, `delete-client.ts` (the two choices, none marked; the section 5
  "what happens" line while on); `join` words; new `src/lib/auth/delete-posts.int.test.ts`; new
  `e2e/net3-delete.spec.ts`.
- Tests first: `delete-posts.int.test.ts` — "delete": posts, comments, photo rows and spots gone,
  files in `photo_trash`; "keep": posts and comments stay with no account, shown "A citizen", every
  spot null, nothing links them to the person; likes gone either way and counts lowered; reports
  stay without the account; a body without `posts` is refused while on and today's body works while
  off; approved contributions from before stay "a citizen"; an upload in no post is gone. `net3-delete.spec.ts` — neither radio is
  checked; the button stays off until one is.
- Out of bounds: the Privacy words (card 31).

### Card 31 — Terms and Privacy
- Goal: the Terms and Privacy say what is true with posts; with the switch off they are today's.
- Read: `src/app/terms/content.ts`; `src/app/privacy/content.ts`; `src/lib/legal/facts.ts` and its
  test; `src/app/privacy/content.test.ts`.
- Touch: `src/app/terms/content.ts`, `src/app/privacy/content.ts` (a `posts` argument; new parts:
  public at once under the chosen name; what is kept and who sees the spot; blur and removal and
  how fast; leaving; 30 days and the backups; the link to the rules; the line "nothing about
  elections" goes while on); `src/lib/legal/facts.ts` (constants imported from the posts code:
  settings, 30 days, `KEPT.backupSec`, `ON_DELETE` for posts) and `facts.test.ts`;
  `src/app/privacy/content.test.ts`; `e2e/net3-layout.spec.ts`.
- Tests first: `content.test.ts` — with posts off the hashes are unchanged; with posts on each fact of
  C54 is present in both languages and no sentence says what is untrue with posts (negative
  patterns, as step 2's). `facts.test.ts` — the numbers match the enforcing code.
- Out of bounds: the rules page.

### Card 33 — Docs for the switch going on
- Goal: the docs say how things are with posts. No code.
- Touch: `docs/SPEC.md` (§8, the routes, and whatever the cards' rows left); new `docs/POSTS.md`,
  the step's own file as step 2 has `docs/SIGNUP.md` (the posts tables, every address and its
  answers, the settings, the limits with their buckets `posts:…`, the worker's job `posts`, the cache
  rules, the console, switching posts on and off, known and not built); `docs/ARCHITECTURE.md` (the module map's lines, a
  pointer to `POSTS.md`, the "Performance budget" figure, and no more: step 2's docs card had to
  move its detail out of this file, which is 120 KB); `docs/DESIGN.md` (the post card, the sheet,
  the lines of spec §5); `docs/README.md` (the row for `POSTS.md` and the task row);
  `docs/specs/README.md` (the step's state); `.env.example` (notes); this plan's §9.
- Out of bounds: any code; `CLAUDE.md` (cards 9, 26 and 29 change it).

## 7. Tests

Every check is tested on a 360×740 screen in Bangla and English where it has a screen (the e2e
specs run each case in both languages). The tests of this step never touch the live database: e2e
specs run with `E2E_NET3=1` against a scratch database with a copy of `pub` (made as
`scripts/x4-scratch-db.sh` makes one), and integration tests write to a test database of their own.
`net3-off` runs in the normal suite. Migration 170 reaches the live `app` schema only with the
release.

| Check | Card | Test |
|---|---|---|
| C1 | 6 | `e2e/net3-join-action.spec.ts`: a visitor's tap on "Post" (card 6), like and comment (card 14) and report (card 18) opens the Join sheet with the lead line over the same screen, and after joining by code or fake Facebook the action goes on |
| C2 | 13 | `e2e/net3-post-entry.spec.ts`: "Post" on all four kinds of page and on a work's entry (with "Place" and "Site check", without "Photos" and "Report"); in the feed the chooser offers the map's work or place first and finds any page by search; a post belongs to one page |
| C3 | 2 | `src/lib/posts/text.test.ts`: 500 letters as graphemes, plain text, a web address kept as text; `e2e/net3-post-card.spec.ts` asserts it is not a link |
| C4 | 7 | `e2e/net3-post-sheet.spec.ts`: page, name, "everybody sees it at once", the private-details line and the rules link stand before typing; typed words are posted unchanged |
| C5 | 7 | `e2e/net3-post-sheet.spec.ts`: the post is on its page and at its address for a second context with no account at once; the "Posted" line. In the feed at once: `e2e/net3-feed.spec.ts` (card 13) |
| C6 | 7 | `e2e/net3-post-sheet.spec.ts`: with the network cut the words stay with "Try again"; a retry posts once |
| C7 | 2 | `src/lib/posts/store.int.test.ts`: the author deletes a post and its comments go with it; another member cannot; no edit address exists |
| C8 | 2 | `src/lib/posts/store.int.test.ts` and `settings.test.ts`: 20 a day, 6 an hour, 100 comments a day, each from its setting; the refusal carries when to try again, shown in one line |
| C9 | 11 | `e2e/net3-no-gallery.spec.ts`: no screen with a camera or photo step has a file input or "From the gallery"; the in-app-browser line where `getUserMedia` is missing (card 9's case) |
| C10 | 9 | `e2e/net3-photo.spec.ts`: the lines before the camera; refused, missing or 6 km position: no camera, one line, words still post; no "stays on this phone" line on the post path |
| C11 | 8 | `src/lib/posts/photo-position.test.ts`: 60 s and 5 km rules on the server; `src/lib/posts/photo.int.test.ts`: two WebP sizes, no metadata; `e2e/net3-photo.spec.ts` asserts the shutter is off for an old fix |
| C12 | 8 | `e2e/net3-photo-place.spec.ts`: under a photo the union at 1 km, the upazila above; no coordinate in any public page or answer |
| C13 | 8 | `src/lib/posts/at-site.test.ts`: 300 m and 100 m against P1 and P2 shapes; only drawn works |
| C14 | 24 | `e2e/net3-console-item.spec.ts`: the spot drawn on DeshMap's own map in the console, no outside map link or request; `src/lib/posts/photo.int.test.ts`: stored locked, deleted with the post, the member's area untouched |
| C15 | 10 | `e2e/net3-camera-first.spec.ts`: photo first, "Which work", "None of these" to the union's page, no question from a page's "Post", before/during/after for a work |
| C16 | 10 | `e2e/net3-camera-first.spec.ts`: "Pin it here" only at 50 m or better, with its line; a waiting pin and no drawing until approval |
| C17 | 9 | `e2e/net3-blur-own.spec.ts`: blurred before sending (the uploaded bytes are already blurred); blurred afterwards, the clear files gone |
| C18 | 4 | `src/lib/posts/read.int.test.ts`: newest first, 20 a page, "Older"; a work's post on its places', office's and firm's pages with the work's name; `e2e/net3-pages.spec.ts` checks the section's line |
| C19 | 5 | `e2e/net3-pages.spec.ts`: the office and firm lines of section 5 under the header |
| C20 | 5 | `e2e/net3-pages.spec.ts`: an empty page says so in one line and offers "Post"; no sample anywhere |
| C21 | 5 | `e2e/net3-post-card.spec.ts`: name with its colour mark (the same on every post of one member; two seeded members of one name whose marks differ are told apart), time, page away from it, words, photos and place, strip, counts, "Share", menu; the name is not a link and follows a rename |
| C22 | 3 | `src/lib/posts/strip.int.test.ts`: the strip equals the header's facts for each kind and links to the page; the stage of that day when it changed |
| C23 | 5 | `e2e/net3-post-page.spec.ts`: the post's address shows it whole with its comments and the line under the strip |
| C24 | 12 | `src/lib/data/now-posts.int.test.ts` and `src/lib/now/rules.test.ts`: one list, day by day, posts first within a day, likes change nothing, reaches as C24, following, 50 at most, never folded, thin counts events |
| C25 | 13 | `e2e/net3-feed.spec.ts`: the chip shows posts only; the server copy equals the client list for a page with a post |
| C26 | 16 | `e2e/net3-map-sheet.spec.ts`: the latest three posts on a work's and a place's sheet with a way to the page; the map's style gains nothing |
| C27 | 15 | `e2e/net3-my-page.spec.ts`: own posts and comments with every state and the moderator's words; a "My page" link on the map, every page frame and the feed, with a mark for a new notice |
| C28 | 5 | `e2e/net3-post-page.spec.ts`: "Share" gives `/p/<id>` with the page's share card; ids are random (two posts' ids share no pattern) |
| C29 | 5 | `src/lib/posts/neutral.test.ts`: no word or component sums up posts; a count of posts only |
| C30 | 4 | `src/lib/posts/read.int.test.ts`: a post whose record is gone is read at its address and on "My page" with its stored title and the line |
| C31 | 14 | `src/lib/posts/comments.int.test.ts`: 300 letters, public at once, oldest first, 50 a page |
| C32 | 14 | `src/lib/posts/likes.int.test.ts`: one per member, taken back by the same tap, count from 1, nobody can read who liked |
| C33 | 5 | `e2e/net3-post-card.spec.ts`: a visitor reads posts, comments and counts |
| C34 | 18 | `e2e/net3-report.spec.ts`: "Report this post" in every menu but the author's, a reason, 300 letters, the line after; a visitor gets the sheet |
| C35 | 17 | `src/lib/posts/reports.int.test.ts`: two different members hide; one member counts once a round; no exception; put back starts at zero; the setting |
| C36 | 18 | `e2e/net3-hidden.spec.ts`: gone from page, feed, map sheet and office page at the next request; one line at its address; photos 404 for others; comment line; the author sees it marked hidden |
| C37 | 25 | `e2e/net3-moderate.spec.ts`: each reporter reads the decision on "My page" |
| C38 | 17 | `src/lib/posts/reports.int.test.ts`: the 21st report of a day is refused, from the setting |
| C39 | 20 | `e2e/net3-removal.spec.ts`: "Ask for removal" for anybody with no account; who, what, 1,000 letters, the tick; no name, number or email field |
| C40 | 20 | `e2e/net3-removal.spec.ts`: the number, the private link and the line; the answer appears at the link |
| C41 | 19 | `src/lib/posts/asks.int.test.ts`: shown for 24 hours, hidden from the next second until a decision; the alert row written at once |
| C42 | 19 | `src/lib/posts/asks.int.test.ts`: the author's notice names the reason and not who asked; one message allowed (card 27) |
| C43 | 25 | `e2e/net3-moderate.spec.ts`: keep, remove or blur; the decision and reason at the link and on "My page" |
| C44 | 26 | `e2e/net3-console-acts.spec.ts`: the named-crime rule shown beside a request from the person; `src/lib/posts/moderate.int.test.ts` (card 25) keeps a reported such post up on put back |
| C45 | 19 | `src/lib/posts/asks.int.test.ts`: 5 a day from one device (setting), 30 an hour from one address |
| C46 | 21 | `src/lib/posts/photo.int.test.ts`: no path but a request or the author's own blur changes a stored photo |
| C47 | 21 | `e2e/net3-blur-ask.spec.ts` and `src/lib/posts/blur-asks.int.test.ts`: up to three spots, each within a quarter of the shorter side, blurred at once for everybody; a fourth waiting spot refused |
| C48 | 25 | `src/lib/posts/moderate.int.test.ts`: confirm destroys the clear files, undo serves them again; until then only the moderator gets the clear one; the author is told |
| C49 | 26 | `src/lib/posts/rule-keys.test.ts`: no removal reason for being about an election or a campaign |
| C50 | 3 | `src/lib/posts/strip.test.ts`: the strip reads only the header's fields and no election, `union_reps` or `mps` data |
| C51 | 26 | `src/lib/posts/rule-keys.test.ts`: "off the subject" covers everyday life and adverts and excludes election posts |
| C52 | 30 | `e2e/net3-rules.spec.ts`: the page says the eleven rules in both languages and is linked from the sheet, the menu, the removal form and the Terms |
| C53 | 30 | `src/lib/posts/numbers.int.test.ts`: the 30-day numbers from the tally, shown only once there is something to count |
| C54 | 31 | `src/app/privacy/content.test.ts`: each fact of C54 in Terms and Privacy with posts on; off, the pages hash as today |
| C55 | 29 | `src/lib/posts/holds.int.test.ts`: page, place (its page, its places' pages, its works' pages) and site holds, with a reason, lifted, logged |
| C56 | 29 | `e2e/net3-hold.spec.ts`: the line before writing; waiting seen by author and moderator only; let through or refused with a rule; earlier posts, likes, reports and asks unchanged |
| C57 | 23 | `e2e/net3-console-queue.spec.ts` and `src/lib/posts/queue.int.test.ts`: one queue in the order of C57 at 360 px; reported-once posts below |
| C58 | 24 | `e2e/net3-console-item.spec.ts`: post, page, strip, reports, request, message, spot and distance to a drawn site |
| C59 | 25 | `src/lib/posts/moderate.int.test.ts`: acts refused on an item nobody reported or asked about, and on one whose report was already looked at; one report enough, the moderator's own counts; account block with or without removing all; device block |
| C60 | 22 | `e2e/net3-moderator-sign-in.spec.ts`: a listed member with the key signs in; the log names that moderator |
| C61 | 28 | `worker/jobs/post-alerts.int.test.ts`: one push for each removal ask, blur ask and hidden post within the next loop; no email or text |
| C62 | 27 | `src/lib/posts/messages.int.test.ts`: told which post, why and which rule; one message of 500 letters per notice; after a removal the answer is final |
| C63 | 27 | `worker/jobs/posts.int.test.ts`: a removed post kept 30 days for the moderator, then destroyed with photos and spot |
| C64 | 32 | `src/lib/auth/delete-posts.int.test.ts` and `e2e/net3-delete.spec.ts`: the choice with nothing marked; "delete" removes all at once; "keep" shows "A citizen", positions destroyed; likes go, and each post's `like_count` falls with them |
| C65 | 32 | `src/lib/auth/delete-posts.int.test.ts`: approved photos and reports from before the step stay, marked "a citizen" |
| C66 | 11 | `e2e/net3-old-forms.spec.ts`: the old kinds and uploads answer `closed`; no screen says they can be sent without an account |
| C67 | 11 | `e2e/net3-old-forms.spec.ts`: "Help find" with "I know where this is" (pin, no photo), "Place" and "Site check" work with no account and wait |
| C68 | 11 | `e2e/net3-old-forms.spec.ts`: following, corrections, removal and blur asks work with no account |
| C69 | 1 | `e2e/net3-layout.spec.ts` (every new screen, added by each card) and `src/lib/i18n/index.test.ts`: bn and en, no sideways scroll at 360 px, 44 px buttons |
| C70 | 1 | `e2e/net3-off.spec.ts` (every new address answers 404, no new section, the old forms as today; written whole by card 1) and the normal suite unchanged |
| C71 | 16 | `e2e/map-budget.spec.ts` (E2E_PROD, switches on and off): `/` within 170 KB; the first posts of a page and the feed in the server HTML |
| C72 | 2 | `e2e/net3-requests.spec.ts`: every write address (added by each card) refuses another origin and answers 429 over its member and address limits; typed `<script>` and markup shown as text |
| C73 | 4 | `e2e/net3-no-bulk.spec.ts`: 20 and 50 a page, ten pages deep (five for the country), forged cursors refused, no account ids, `noindex` on `/p/` and `/ask/`, no listing of one member's posts |
| C74 | 8 | `src/lib/posts/photo.int.test.ts`: stored form only, 22-character random ids, `no-cache`; hidden post photos only to author and moderator, removed only to the moderator, at the next request |

## 8. Risks

1. **Step 2 landed after this plan was written.** The plan was written at `7dd17b8` of `net2-step`
   and checked at `8456f2d`. Step 2 then passed its gates and its walks and was merged (pull
   request #34), with its last cards: two more sweeps, the fixes from its whole-step review and
   the fixes from two walks. Checked again at `main` `9b53c63`: every file and function named here
   is still there. Of the files this plan touches, those last cards and one fix after the merge
   (pull request #37) changed `JoinSheet.tsx` and `JoinSheetLazy.tsx` (card 6), the Terms and
   Privacy contents and their test (card 31), `src/lib/contrib/limits.ts` (card 1),
   `src/lib/auth/contact.ts` (card 8), `src/lib/follow/store.ts` and the docs (card 33, and the
   cards that change a row of `docs/SPEC.md`). The step branch `net3-step` is cut from `main`;
   each card starts by reading its files as they then are. A step 2 fix after the cut that touches
   a shared file is merged into `net3-step` before the next card starts. A step 2 migration fix
   takes 163 to 169 (decision b).
2. **The lawyer's reading** comes before opening (ruling 16). Read after the build, a change to the
   rules page, the Terms, the Privacy page or the age question is a word change; a change to who may
   ask, what is kept or for how long is a card.
3. **What the server cannot prove about a photo** (decision f): that the position is true, that
   the photo came from the camera, that the phone's clock is right. A program can post a picture
   with an invented position. The line under a photo says "by the phone's position" for that
   reason, and "at the work's site" is never more than that.
4. **Storage.** A photo is about 0.2 to 0.4 MB at full size plus a thumb; at the starting limits
   one member can add 80 photos a day. 1,000 photos a day would be about 0.3 GB a day, 110 GB a
   year, more with clear copies kept for blur asks. The backup status line on the console shows the
   disk; the owner decides on a cap if it grows. Removed posts' files go after 30 days, deleted ones
   within a minute.
5. **The feed query, and a place's list.** Posts are read fresh on every request, outside the memo,
   joined to `pub` for the reach. With few posts this is cheap; at many thousands it slows. Card 4
   measured the lists of a page with 1.29 million works: under 75 ms at 5,000 posts, up to 0.56 s at
   50,000 for a count or a list that does not fill. **Before there are about 20,000 posts, the places,
   the office and the firm of a post's work are to be kept beside the post** and renewed after each
   build. Card 12 measures it with 10,000 seeded posts in `deshmap_test`; if it is
   over 200 ms the fallback is a per-reach index table of posts kept by the posting transaction
   (a second card, said to the owner first). With the switch on, `/api/now` is no longer cached for
   a minute, so every opening of the feed runs both reads; the record's events for a district or
   wider still come from the hourly memo.
6. **The budget.** `/` has about 0.5 KB left. This plan adds no JavaScript to `/`'s first load,
   only server HTML (map sheets, the "My page" link, the post items of `NowFirst`) and a `me` flag;
   if `map-budget.spec.ts` still fails in card 16, the flag goes and the feed pane's link is
   dropped, leaving the map sheet's link.
7. **`CLAUDE.md` rule 1 changes only in card 29**, because the approved paragraph is true only once
   posts are public, two reports hide them and holds exist. Until then, behind the switch, the code
   of cards 2 to 28 already makes posts public at once; reviewers must read that as planned, and the
   switch stays off in the preview until card 29 has landed.
8. **Blur at once by anybody** (C47) can be misused to blur photos for no reason: five a day from a
   device, thirty an hour from an address, and a new device costs a cleared cookie. The moderator
   puts the clear picture back. This is the owner's ruling; the numbers are settings. Over IPv6 a
   new address is as cheap as a new cookie until step 2's open item on limits by address is built
   (`docs/SIGNUP.md`, "Before the gate is lifted", item 2 of the review's list). That item is due
   before the public opening, and it matters more once posts are on.
9. **One moderator.** "Within a day" rests on the owner's daily time (spec §8). The plan builds the
   second moderator's way in (card 22's script) but names nobody.

**Where the spec can be read two ways** (the plan's reading first; each is the owner's to change):

1. C55, a place hold: covers the pages of the places inside the held place too (decision j); the
   other reading is the place's own page and its works' pages only.
2. C35, "until the moderator has looked": an act on the item (put back, keep, remove); merely
   opening the item in the console is not looking.
3. C27, "every screen": every page frame, the three home sheets and the feed pane; not the console,
   the sheets that open over a screen, or the legal pages' print view.
4. C13, "within 300 m": the distance alone, ≤ 300 m, with accuracy ≤ 100 m; not today's
   `shouldAsk` rule of 300 m plus the accuracy.
5. C47, "no wider than a quarter of the photo's shorter side": both the width and the height of a
   spot.
6. C24 and C73: the feed's answer holds up to 50 items, posts among them; "posts come 20 at a time"
   is read as the pages' lists.
7. C61, "at once": within the worker's next loop, at most about a minute.
8. C64, "gone for everybody at once, with their photos": unreadable at once, files destroyed within
   a minute.
9. C63, "kept for 30 days": from the removal, not from the posting.
10. C59, "a device that misuses the forms": the device of a removal or blur ask; members are
    blocked by account.
11. C15, today's camera flow "stays": all of it, with its "Is this the site?" question after the
    photo. Decision 36 of the spec is read as about counting a photo by itself; a person's tap on
    the question is still an answer (decision u).
12. C2, "the work or place on their map": the work open on the map if there is one, else the place
    the map shows.
13. C59, "a post or comment that was reported or asked about": one with an open report, ask or
    message (decision k). The other reading is any post that was ever reported, which would let
    a post be removed long after the moderator decided to keep it, with no new report.
14. C4 and C72, "nothing the member types is blocked or changed" and "shown exactly as typed": no
    letter, digit or sign is removed or replaced. Invisible control and direction marks and stray
    spaces are tidied by `cleanText`, as in every text field of the site today; the joiners Bangla
    needs are kept.

**What in the spec looks wrong or thin:**

- C60 cannot hold for a second moderator until the owner names one (spec §8); the plan's way needs
  that person to be a member.
- C9 says "today's two 'From the gallery' buttons"; the camera buttons beside them are file inputs
  too (`capture="environment"`), so they go as well. The spec's words already say so ("the photo
  forms that hand over to the phone's own camera app"): no change needed.
- C57's "what today's queue holds" is every waiting kind today, not only site suggestions: the
  spec's "and anything sent before this step that still waits" covers it.
- The research notes were right in substance. Small corrections: research A calls `refuseMarksOf`
  exported (it is private to `delete.ts`); research B gives `origin/net2-step` at `90aff67`, it is
  now later (`69d0805`), and the base read here is `7dd17b8`.

## 9. Measured

Filled in as cards finish, from the sessions' own usage records, in millions of tokens. In front: new
tokens (written to the cache, output, plain input), the unit of every figure in this plan. In brackets:
re-reads from the cache, which cost about a tenth each. `a` and `b` are the two parts of a card.

| # | Builder | Reviewer | Fix | Total |
|---|---|---|---|---|
| 1 | 0.84 (15.38) | 0.63 (12.12) | 0.32 (2.43) | 1.79 (29.93) |
| 2 | 0.64 (10.22) | 0.38 (6.81) | by the lead | 1.02 (17.03) |
| 3a | 0.41 (3.87) | 0.06 (0.51) | none | 0.47 (4.38) |
| 3 | 0.62 (11.37) | 0.31 (4.82) | by the lead | 0.93 (16.19) |
| 4 | 0.81 (16.78) | 0.35 (4.08) | by the lead | 1.16 (20.86) |
| 5a | 1.56 (34.98) | 0.42 (9.93) | by the lead | 1.98 (44.91) |
| 5b | 0.35 (5.32) | with 7 | by the lead | 0.35 (5.32) |
| 6 | 1.34 (17.63) | 0.47 (11.69) | by the lead | 1.81 (29.32) |
| 7 | 0.82 (20.33) | 0.58 (13.66), with 5b | by the lead | 1.40 (33.99) |
| 8a | 0.14 (1.16) | 0.11 (0.65) | none | 0.25 (1.81) |
| 8 | 1.10 (13.36) | 0.37 (5.18) | by the lead | 1.47 (18.54) |
| 9a | 1.92 (30.47), with 9b | 0.76 (10.16), with 9b | by the lead | 2.68 (40.63) |
| 9b | with 9a | with 9a | with 9a | with 9a |
| 10 | 2.38 (28.89), with 11 | 0.54 (9.23), with 11 | by the lead | 2.92 (38.12) |
| 11 | with 10 | with 10 | with 10 | with 10 |
| 12 | 0.49 (10.36) | 0.41 (6.14) | by the lead | 0.90 (16.50) |
| 13a | 2.01 (39.11), with 13b | 0.83 (17.68), with 13b and 16 | by the lead | 2.84 (56.79) |
| 13b | with 13a | with 13a | with 13a | with 13a |
| 14 | 1.21 (20.55) | 0.58 (9.38) | by the lead | 1.79 (29.93) |
| 15 | 1.23 (22.44) | 0.46 (6.82) | by the lead | 1.69 (29.26) |
| 16 | 0.42 (9.66) | with 13a | by the lead | 0.42 (9.66) |
| 17 | | | | |
| 18 | | | | |
| 19 | | | | |
| 20 | | | | |
| 21 | | | | |
| 22 | | | | |
| 23 | | | | |
| 24 | | | | |
| 25 | | | | |
| 26 | | | | |
| 27 | | | | |
| 28 | | | | |
| 29 | | | | |
| 30 | | | | |
| 31 | | | | |
| 32 | | | | |
| 33 | | | | |
| Sweep and walk, part 1 | by the lead | | | below |
| Sweep, part 2 | | | | |
| Review of the whole step, and its fixes | | | | |
| Walks, and their fixes | | | | |

**Part 1 as a whole, on 26 December 2026.** Its sixteen cards took 25.9M new tokens (443M re-read)
against 7.7M planned: 1.6M a card, 3.4 times the plan's rate. Builders took 18.3M, reviewers 7.3M,
the one fix round that a builder did 0.3M. The lead took 8.0M more (245M re-read): the briefs,
mending what the reviews found, the sweep, the gates and the walk. **All in: 33.9M new, 690M
re-read.** Three quarters of the new tokens are text that a session reads for the first time, one
quarter is what it writes.

Why the plan was wrong: its rate came from step 2's table, in which the reviewers stand only by the
size of their last context and the lead not at all; and these cards were larger: a builder alone took
1.1M on average, where the plan had 0.45M for a whole card of middle size.

By the measure of part 1, part 2 (17 cards, planned at 7.8M) is about 26M for its cards and 8M for the
lead, with the review of the whole step on top: about **35M** in all, between 30M and 45M.

Before the cards (the harness's count for each session, then in brackets the session's own count
where it gave one). For the spec: research 131k, its re-check 96k, the independent review 129k.
For this plan: research on what people send today 213k (about 110k), research on the network, the
screens and the data 258k, the planner 251k (about 150k). The plan was then read and corrected by
the orchestrator.
