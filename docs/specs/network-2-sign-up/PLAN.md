# Network step 2: sign-up — plan

Plan for [SPEC.md](SPEC.md) as it stands after the owner's answers of 25 December 2026 (`010a77b`:
contact details are kept locked, members' exact positions are received and kept, higher daily
stops, a preview sender, outside accounts later). Written 25 December 2026 from the code on branch
`net2-step`, cut from `main` at `9acdb6a`; `main` was merged into the step branch at `5ccda7d` before card C1. Facts about the outside services were read the same day: Facebook Login
(Graph v27.0, manual flow), Alpha SMS (`api.sms.net.bd`), Postmark (`POST /email`), WebOTP (MDN),
Next.js 16 docs for `cookies()`, route handlers and lazy loading. Nothing here is built yet.

Words: a **way** is one of email, mobile, Facebook, passkey. A **detail** is an email address, a
number or a Facebook identity. Its **mark** is a keyed hash of it (to find the account); its
**locked** form is the detail itself, encrypted. A member's **position** is locked the same way.
The **sheet** is the Join DeshMap sheet.

## 1. What exists and is reused

| Need | Reused as it is | Where |
|---|---|---|
| The switch pattern | `netPagesFeed(env)`; a second function `netSignup(env)` is added beside it | `src/lib/switches.ts` |
| Accounts and passkeys | `createAccount`, `addPasskey`, `listPasskeys`, `removePasskey` (`'removed' \| 'last' \| 'not_found'`, rows locked `for update`), `renameAccount`, `adoptDeviceContributions`, `webauthnUserIdOf` | `src/lib/auth/accounts.ts`, migration 100 |
| A passkey handle for every account | `newWebauthnUserId()`: `app.account.webauthn_user_id` stays NOT NULL (decision b) | `src/lib/auth/webauthn.ts` |
| Sessions | `startSession(accountId, identityId)`, `endSession()` (also forgets the device identity), `createSessionRow`, `currentAccount`, cookie `dm_session` | `src/lib/auth/session.ts` |
| Who is looking | `currentViewer()`, `authorOf()` | `src/lib/auth/viewer.ts` |
| What a sign-in does today | both passkey verify routes: `identityOrRefusal()` → `startSession` → `adoptDeviceContributions` → `linkIdentityFollows` | `src/app/api/auth/login/verify/route.ts`, `register/verify/route.ts` |
| Passkey ceremonies | all six routes, unchanged; a signed-in call to `register/options` already means "add a passkey" | `src/app/api/auth/**` |
| Signed short-lived cookies | `signedValue`, `verifySigned`, `sessionKey`; the model is the passkey challenge cookie | `src/lib/identity/token.ts`, `src/lib/auth/challenge.ts` |
| Write guards | `guardWrite(request, LIMITS.x)` (same-origin + per network address), `limitByKey`, `refuse(status, code)`, `readJson` | `src/lib/contrib/http.ts`, `src/lib/http/index.ts` |
| Counters | `rateLimit()` on `app.rate_limit` (fixed windows, keys stored as keyed hashes), `pruneRateLimits` | `src/lib/http/rate-limit.ts` |
| The site's own address | `siteOrigin(request)` (the setting `DESHMAP_ORIGIN` when set), `secureCookies()` | `src/lib/http/index.ts`, `src/lib/auth/rp.ts` |
| Whether the preview gate is on | `decideGate`: the gate is on exactly when `DESHMAP_PREVIEW_KEY` is not empty; `src/proxy.ts` reads the setting the same way | `src/lib/security/gate.ts` |
| The name rule | `checkDisplayName` (2–40 letters); the "claims to be DeshMap" rule is added beside it | `src/lib/contrib/rules.ts` |
| Follows | `applyFollowOps(db, owner, ops)` (its lock, the cap of 200), `linkIdentityFollows`, `followOwner`; on the device `followItem`, `serverFollows`, `reconcile` (the server's list wins) | `src/lib/follow/store.ts`, `owner.ts`, `client.ts`, `state.ts` |
| Place ids and names | `isPlaceId`; `getPlaceSummary(placeId)` | `src/lib/ids/index.ts`, `src/lib/data/places.ts` |
| Place search | `GET /api/search?q=` → `places: PlaceResult[]` (own pages only, 600 per 10 min per address) | `src/app/api/search/route.ts`, `src/lib/search/server.ts` |
| Which place a point is in, on the server | `placeAtPoint(lng, lat)` → union (or pourashava), upazila (or city corporation), district: `st_intersects` on `pub.place.geom`, an index lookup, used today by the moderators' queue | `src/lib/contrib/places.ts` |
| Bangladesh's bounds | the box `COUNTRY` (with a margin for islands and border rivers); exported for the server's check | `src/lib/map/nearme.ts` |
| Reading the position | once, on a tap: `navigator.geolocation.getCurrentPosition` as in `PinPicker.tsx`; by itself only where `navigator.permissions.query` says "granted", never a prompt on opening, as `live/follow.ts` does; `Fix { lngLat, accuracy, at }` and the watch of `LiveSensors` when the live map is following; `metresBetween` | `src/components/contrib/PinPicker.tsx`, `src/components/live/follow.ts`, `sensors.ts`, `geo-math.ts` |
| "Near me" and the live map | not touched and not used by this step: they keep finding the place on the phone (`NearMeLookup`, `AreaFinder`) and send nothing (B35) | `src/lib/map/nearme.ts`, `src/components/live/` |
| Where the map starts | `readLastPlace`, `shouldRestore` (false when the address names a place or a work), `takeRestore` (once per visit), the restore effect in `HomeShell` | `src/lib/map/last-place.ts`, `src/components/shell/HomeShell.tsx` |
| Lazy code from a client module | `dynamic(partOr(() => import(…)))`; `Panes` and `FeedPane` already load after the first screen; `FeedPane` brings its own words with its own `I18nProvider` | `src/components/shell/HomeShell.tsx`, `HomeSheetLazy.tsx`, `src/components/now/FeedPane.tsx`, `src/components/ui/lazy-part.tsx` |
| The account page | `/me` (server) and `AccountPanel` (client: passkey sign-in, create, add, remove, rename, sign out) | `src/app/me/page.tsx`, `src/components/contrib/AccountPanel.tsx` |
| Taking back what waits | the statement of `withdrawOwn` | `src/lib/contrib/store.ts` |
| Blocking | `setBlocked` (identity, the accounts it contributed under, waiting items rejected), `logAction` | `src/lib/contrib/store.ts`, `/api/admin/block` |
| The console | `/admin` page, `BackupStatus` as the model of a small server block under the queue | `src/app/admin/page.tsx`, `src/components/admin/` |
| Legal pages | `privacyContent(lang)`, `termsContent(lang)`, `LegalDoc` (every section has an `id`, so `/privacy#<id>` links to it), `COOKIES` and its test, which fails when the code sets a cookie the page does not list | `src/app/privacy/`, `src/app/terms/`, `src/lib/legal/facts.ts` |
| Housekeeping | `runHousekeeping` | `worker/jobs/housekeeping.ts` |
| e2e | `E2E_NET1` in `playwright.config.ts`; `fixtures.ts` (`problems`, `thirdParty`, one address per test); `e2eDb`, `cleanUp`, `testIp`, `sameOrigin`, `adminSignIn`; passkey tests on `http://localhost:<port>` with Chrome's virtual authenticator; a granted, made-up position as in `nearme-journey.spec.ts` | `e2e/`, `src/lib/contrib/testing/e2e.ts`, `e2e/auth-passkey.spec.ts` |
| Integration tests | `testSql()` on `deshmap_test` | `src/test/db.ts`, `src/test/int-setup.ts` |

Not reused: `src/components/ui/Sheet.tsx` is the map's dragging panel. The Join sheet is a modal;
the builder of C6 reads `Sheet.tsx` first and uses a native `<dialog>` drawn as a bottom sheet if
it does not serve a modal.

## 2. Decisions

**a. Marks and locked values (B21, B32).** One secret, `DESHMAP_CONTACT_KEY` (64 hex), and two
keys derived from it with HKDF-SHA256 (`node:crypto`, no dependency): one for marks, one for
locking. Mark: `HMAC-SHA256(mark key, way + ':' + normalised detail)`, base64url, unique per way;
it finds the account at sign-in. Locked: AES-256-GCM under the lock key, a fresh random 96-bit
nonce for every value, the kind (`email`, `mobile`, `facebook`, `position`) as associated data;
stored as one `bytea`: key-version byte, nonce, ciphertext, tag. The version byte (1 now) is what
lets the secret be changed later: a second secret is a second setting, and a script unlocks each
row with the old one and writes mark and locked form under the new one (the script is not built in
this step). Normalised before both: email is trimmed, NFC, lower-cased, dots and plus-tags kept;
number becomes `+8801XXXXXXXXX` (accepted as `01XXXXXXXXX`, `8801…`, `+8801…`, Bangla or Latin
digits, operator digit 3–9); Facebook is the app-scoped id as given. Masked form beside them:
`r•••@gmail.com`, `01•••••••89`, nothing for Facebook. `unlock()` exists and is tested, and
nothing calls it in this step: no screen, no file, no message reads a stored detail or position.
Alternative weighed: two separate secrets in the settings. Not chosen: two things to back up and
lose, for no gain while both live in the same file. (Also weighed: reuse `hmacSecret()`, the
rate-limit key. That key may be changed freely today; this one may not.)

**b. An account without a passkey.** `webauthn_user_id` stays NOT NULL: every account made by a
code or by Facebook gets `newWebauthnUserId()` at birth. "Add a passkey" then works through the
existing `register/options` (signed in → `add_passkey`) without a change, for new accounts (B8) and
old ones (B29).
Alternative weighed: make the column nullable and fill it at the first passkey. Not chosen: a
migration on a live column and a new branch in two routes, to save 43 bytes a row.

**c. One code engine for email and mobile.** The pending code is a row keyed by `(way, mark)`. It
does not hold the address, locked or clear: the browser sends the address again with the code and
the server works the mark out again, so the row needs none. The code is stored as
`HMAC(mark key, mark + ':' + code)`, so a copy of the table cannot be searched for the million
codes. Checking is one statement (`update … set tries = tries + 1 where … expires_at > now() and
tries < 5 returning code_hash`), then a constant-time compare, then `delete … returning`: five
tries hold under parallel guesses and a right code works once. A new code replaces the row.
Alternative weighed: a signed cookie that ties the code to the browser that asked. Not chosen: it
stops nobody who asks for the code himself, and it breaks "ask on the laptop, read on the phone".

**d. The account is made at the name step, and the area comes after.** A right code (or
Facebook's yes) for an unknown mark sets a signed, httpOnly cookie `dm_join` (15 minutes; holds
way, mark, masked form and the locked detail, so the clear detail is never in a cookie).
`POST /api/auth/join/finish` with the name makes the account, the way row and the session in one
transaction. No account ever exists without a name. The area step follows, signed in: that is
what lets "Where I am now" send a position only for a member (B35).
Alternative weighed: make the account at once with an empty name and ask afterwards. Not chosen:
abandoned sign-ups would leave nameless accounts, with stored details, that nobody owns.

**e. No enumeration (B10).** `POST /api/auth/code/send` never looks an account up. Known or not,
it runs the same steps (limits, daily stop, write the code row, send) and answers the same body
and status, so the timing is alike too. The account is looked up only after a right code. A refused
(blocked) mark gets a code like any other and is refused after the right code, with a plain line.
Alternative weighed: skip the send for refused marks to save a text. Not chosen: the answer would
differ in time, and the person would wait for a code that never comes.

**f. Limits and daily stops (B11, B28).** Per mark: `rateLimit` buckets `code:mark` 3 in 15 min and
`code:mark:day` 8 in a day, plus "60 seconds" read from the code row's `created_at`. Per network
address: `code:ip` 10 an hour for sending, `code:check:ip` 30 in 10 min for checking, `auth:ip`
(as today) for account changes. Site-wide: a new table `app.send_count (day, way, transport)`,
raised by one before each send with `… on conflict do update set sent = sent + 1 where sent < max
returning sent`; no row back means the stop is reached. The stops come from `DESHMAP_SMS_DAILY_MAX`
(5,000 when not set) and `DESHMAP_EMAIL_DAILY_MAX` (20,000). The `transport` column keeps test and
preview sends (`file`, `screen`) out of the real count. The console (B23) reads this table.
Alternative weighed: count in `app.rate_limit`. Not chosen: its keys are hashes and are pruned
after a day; the console needs a number per day and per way that stays.

**g. Senders are adapters chosen by settings.** `send(to, message) → { ok: true, id, shown? } |
{ ok: false, why: 'refused' | 'failed' }`. Email: `file`, `screen`, `postmark` (one `fetch`, `POST
https://api.postmarkapp.com/email`, header `X-Postmark-Server-Token`, body `From`, `To`, `Subject`,
`TextBody`, `TrackOpens: false`, `TrackLinks: "None"`). Text: `file`, `screen`, `alphasms` (card
C5). `file` writes the message to `DESHMAP_OUTBOX_DIR` (outside the repo) and is honoured only when
that folder is set: it exists for development and tests, and the live settings never name it. A
way is "set up" when the contact key exists and its transport's own conditions hold
(`waysSetUp()`); a way that is not set up is not in the sheet (B1). The step is released before
the owner has the Postmark, Alpha SMS and Facebook accounts: their adapters are built and proved
against fakes, and light up when their settings arrive. No new dependency: each adapter is under
40 lines of `fetch`.
Alternative weighed: Postmark's and a provider's npm packages. Not chosen: CLAUDE.md, "30 lines".

**h. The preview sender (B33).** The transport `screen` sends nothing: it hands the code back, the
send answer carries it (`shown`), and the sheet prints it under "Preview: no message was sent". It
counts as set up only while the preview gate is on, read by a new `previewGateOn()` beside
`decideGate` (the same test: `DESHMAP_PREVIEW_KEY` not empty). With the gate off the way is "not
set up" whatever the setting says, and a send asked for anyway is refused before a code is made.
The answer is the same for a known and an unknown address, so B10 holds. Limits and counts apply
as for any sender (counted under `screen`).
Alternative weighed: let the owner read the code from the `file` folder on the server. Not chosen:
the owner tries sign-up on a phone, not in a shell; and that folder holds addresses in clear.

**i. The text message gains one line.** Chrome on Android reads a code only from a message whose
last line is `@<host> #<code>` (host of `DESHMAP_ORIGIN`, no scheme, port or path), and only when
the page has called `navigator.credentials.get({ otp: { transport: ['sms'] } })` before the text
arrives; `autocomplete="one-time-code"` alone serves iOS and keyboards, not Chrome. So the message
is the spec's sentence, an empty line, then `@deshmap.deshloop.com #123456` (118 letters with the
present host: one message), and the code field does both. See Risks 1 for what "by itself" means.

**j. Facebook: manual server flow outside `/api/`.** `POST /api/auth/facebook/start` (same-origin,
limited) puts a random `state`, the purpose (join or add) and the screen to return to in the signed
cookie `dm_join` (SameSite=Lax, httpOnly, 10 minutes) and answers the dialog address; the browser
goes there with a full-page `location.assign`. Facebook returns to `GET /auth/facebook/callback`,
a route handler outside `/api/`, because `src/proxy.ts` refuses every cross-site read of `/api/`
(card ND1) and a return from Facebook is one. The preview cookie is SameSite=Lax, so it arrives.
The callback checks `state` against the cookie, exchanges the code, asks `debug_token` (our app id,
`is_valid`, `user_id`), makes the mark and the locked id, drops the token, and answers 303 to the
return screen with a fragment the sheet reads: `#join=name` (new: go on to the name), `#join=done`,
`#join=no` (the person said no: one plain line, B5), `#join=retry` (state missing or Facebook
failed), `#join=taken` (add: belongs to another account). The return address is exact
(`siteOrigin + '/auth/facebook/callback'`), with nothing added. From Facebook only the id for this
app is kept (B22): no name, no picture, no email, no token. The dialog and Graph addresses come
from two optional settings so that tests reach a fake.
Alternative weighed: Facebook's JavaScript SDK with a pop-up. Not chosen: a third-party script on
every screen (the site loads none), and in-app browsers suppress pop-ups.

**k. The sheet is one lazy chunk with its own words (B27).** A small client `JoinButton` sits in
the three entry screens and imports `JoinSheet` only when tapped (or when the address carries
`#join=`). The sheet's chunk holds the steps, the `join` words in both languages (own
`I18nProvider`, as `FeedPane`), and `@simplewebauthn/browser` for the passkey button. The sheet
asks `GET /api/auth/ways` when it opens (which ways are set up, which are stopped today). Where
each piece lands is in §4; `e2e/map-budget.spec.ts` runs unchanged with the switch on.
Alternative weighed: send the ways and the words with the page. Not chosen: 0.9 KB is left on `/`.

**l. The area chosen by hand (B15, B16).** Stored as `app.account.area_place_id` (a place id as
`isPlaceId` accepts; tiers district, upazila, union, city corporation, municipality). `setArea`
writes it and follows the place in one transaction; unfollowing later does not clear the area, and
clearing the area does not unfollow. Opening on the area reuses the map's "last place" door:
`src/app/page.tsx`, only with the switch on, a `dm_session` cookie and no place or work in the
address, reads the account's start place (the "here now" place when that is on and set, else the
area) and hands it to `HomeShell`; the restore effect uses it ahead of the device's last place and
ahead of the live-position start, once per visit (`takeRestore`), so "Whole country" (the bare
address) stays one tap away and is not bounced back.
Alternative weighed: a server redirect to `/?place=…`. Not chosen: a second round trip on every
open, and "Whole country" would need a marker in the address not to be redirected again.

**m. A member's position is received, used and kept locked (B30, B32).** One address,
`POST /api/auth/position`, signed in only, strict body `{ lat, lng, accuracy, at, use }` with
`use` = `area` ("Where I am now") or `here` ("Keep my area", refused unless that is on). The
server checks the point is inside `COUNTRY`, the accuracy is a number up to 2,000 m, and the time
is within ten minutes of its own clock. It then finds the place itself with `placeAtPoint` (the
phone's own lookup is not trusted and not used) and stores the position: one row per member in a
new table `app.member_position`, the locked JSON of the four values and, in clear, only when it
was sent. A new position replaces the row; there is no history. `use: 'area'` sets the area to the
upazila found (district where no upazila holds the point) and answers the upazila and the union,
so the screen can offer the union one tap away (an ordinary `POST /api/auth/area`). Abroad or
coarser than 2,000 m: nothing is stored, nothing changes, one plain line. Coordinates travel in
the request body only, never in an address; the route logs nothing; limit keys are the account id
(`pos:acct`, 90 an hour) and the network address (`pos:ip`), never a coordinate.
Alternative weighed: a PostGIS point column, so positions could be searched by place. Not chosen:
B32 says locked, and nothing in this step reads them. (Also weighed: columns on the account row.
A table of its own keeps a write a minute off the account row and makes "delete it" one row.)

**n. "Keep my area where I am" (B31, B34, B35).** On the account: `here_on` (off until the member
turns it on), `here_place_id`, `here_set_at`. Turning it on is a tap under the spec's lines, so
the phone may ask for the position then. After that, on each opening of the home screen and only
where the browser says the position is already allowed (never a prompt on opening), `here-now.ts`
sends one fix; while the page stays open and visible it sends again only after the phone has moved
250 m from the last point sent and at most once a minute. Fixes come from the live map's watch
when that is already following, else from a low-power `getCurrentPosition` once a minute (no
high-accuracy watch is started for this). `setHere` swaps the place and its follow in one
transaction: the follow it makes is marked `auto` on `app.follow`, and when the member moves on,
only a follow still marked `auto` is deleted, so a place followed by hand (or the hand-chosen
area, whose follow `setArea` un-marks) is never removed. At the cap of 200 follows the place is
kept and not followed. Turning it off (`POST /api/auth/here { on: false }`) stops the sending,
deletes the stored position, clears the place and deletes the `auto` follow. The account page
shows "position stored, last sent <when>" with one delete button; that button also turns "keep"
off, else the next minute would store a new one. `here-now.ts` (about 80 lines) is imported from
`Panes`, which already loads after the first screen, and only when the page's `signup` data says
it is on: nothing is added to the first load beyond that flag. A visitor, and a member who turned
nothing on, load none of it and send nothing.
Alternative weighed: remember on the account whether the "here now" follow was made by DeshMap.
Not chosen: a member who unfollows that place and follows it again by hand would lose it on moving
on; a mark on the follow row is right in that case too, and `applyFollowOps` is not touched.

**o. "The last way" (B18).** One rule over passkeys and contact ways: a way or a passkey is removed
only if passkeys + ways ≥ 2, counted inside the transaction with the account row locked.
`removePasskey` gains the count of ways; with no way rows its answer is as today. A blocked account
can neither add nor remove a way (a blocked author "changes nothing", as today).
Alternative weighed: keep two rules (last passkey, last contact way). Not chosen: an account made
by email with one passkey added could then never drop either.

**p. Delete and block (B19, B20, B34).** `deleteAccount(accountId)` in one transaction:

| Table | What deletion does |
|---|---|
| `app.account` | row deleted (name, both areas, block fields go with it) |
| `app.account_way` (marks, masked forms, locked email, number, Facebook id), `app.member_position` (the locked position), `app.passkey`, `app.session`, `app.auth_challenge` | deleted by their foreign keys (cascade) |
| `app.follow` | rows with this `account_id` deleted by hand (the column has no foreign key), the `auto` one included |
| `app.contribution`, waiting | set to `withdrawn` with the statement of `withdrawOwn` (an open report's position goes too) |
| `app.contribution`, all rows of the account | `account_id` emptied (the foreign key does it) and `identity_id` moved to one new identity row that no cookie holds |
| `app.media` of those contributions | `identity_id` moved to the same new identity; files of withdrawn items go after 30 days (`filesToPurge`, as today) |
| `app.moderation_log` rows naming the account | `account_id` emptied, `identity_id` moved; the moderators' record of their own actions stays |
| `app.refused_mark` | if the account was blocked, its marks (never the locked details) are copied here first (B20) |
| `app.correction_request`, `app.push_subscription`, `app.push_log` | not touched: they belong to a device, never to an account (Risks 7) |

Then `endSession()` on this browser, and the browser clears its follow list. A refused mark stops
`join/finish` and "add a way". An account that is blocked and not deleted still signs in and
reads, as today.
Alternative weighed: leave `identity_id` on approved items as it is (a random device id). Not
chosen: the person's other devices would still list the items as theirs, and the spec says no link.

**q. With the switch on and no way set up, nothing changes.** `signupLive() = netSignup() &&
waysSetUp().length > 0`. Only then do the Join button and the new account page parts show; else
`/me` keeps today's passkey form. Without this, a server with the switch on and no settings would
lose the only way to make an account. See Risks 10.

## 3. Data

Migration **`161_signup.sql`** (the whole step's schema; additive, so it is safe to apply while
the code on `main` does not know it, and with the switch off no route reads it):

| Change | Columns | Why |
|---|---|---|
| `app.account` + `made_by` | `text not null default 'passkey'`, one of passkey, email, mobile, facebook | B23 counts; today's `createAccount` keeps working through the default |
| `app.account` + `area_place_id` | `text` null | B15, B16 |
| `app.account` + `here_on`, `here_place_id`, `here_set_at` | `boolean not null default false`, `text` null, `timestamptz` null | B31: one current place and when |
| `app.follow` + `auto` | `boolean not null default false` | B31: which follow "here now" made |
| `app.account_way` | `way_id` identity, `account_id` → account (cascade), `way` (email, mobile, facebook), `mark` (43 chars), `locked` (`bytea`, 30 to 320 bytes), `masked` (≤ 80, null for Facebook), `created_at`, `last_used_at`; unique `(way, mark)`; index on `account_id` | B17, B18, B21 |
| `app.member_position` | `account_id` primary key → account (cascade), `locked` (`bytea`, under 200 bytes), `sent_at` | B32, B34: the latest position only; one row per member, replaced, never added to |
| `app.login_code` | `way`, `mark` (primary key together), `code_hash`, `tries` smallint default 0, `created_at`, `expires_at` | B9; no address in it |
| `app.refused_mark` | `way`, `mark` (primary key), `key_version` smallint, `reason`, `created_at` | B20: outlives the account; no locked detail |
| `app.send_count` | `day` date (Dhaka), `way` (email, mobile), `transport`, `sent` int; primary key on the three | B11 stop, B23 |

Rules for the migration: numbers 161–199 are the network's (160 is used); an applied file is never
edited, so a later fix is `162_…`; it is rehearsed on a scratch copy and applied to the live `app`
schema **before any card runs e2e**, because the e2e server reads the live database (as
`auth-passkey.spec.ts` does today). Old rows: the two live accounts get `made_by = 'passkey'` by
the default, no area, "here now" off; every follow row gets `auto = false`.

Read from `pub`: place names and tiers through `getPlaceSummary` (area on the account page, the
start place handed to the map, the check of a place id sent to `area`); `search()` (the area
search); and `pub.place.geom` through `placeAtPoint` (the place of a member's position). No table
of `pub` is joined to `app`.

New settings (names only in `.env.example`; values live in the settings file):
`DESHMAP_NET_SIGNUP`, `DESHMAP_CONTACT_KEY`, `DESHMAP_EMAIL_TRANSPORT` (`file` \| `screen` \|
`postmark`), `DESHMAP_POSTMARK_TOKEN`, `DESHMAP_EMAIL_FROM`, `DESHMAP_SMS_TRANSPORT` (`file` \|
`screen` \| `alphasms`), `DESHMAP_ALPHASMS_KEY`, `DESHMAP_ALPHASMS_SENDER` (optional),
`DESHMAP_OUTBOX_DIR`, `DESHMAP_SMS_DAILY_MAX`, `DESHMAP_EMAIL_DAILY_MAX`, `DESHMAP_FB_APP_ID`,
`DESHMAP_FB_APP_SECRET`, `DESHMAP_FB_DIALOG_URL` and `DESHMAP_FB_GRAPH_URL` (optional; tests
only). Each exists because the thing it names is a secret, an outside account, or a number the
owner sets.

**The contact key and backups.** `DESHMAP_CONTACT_KEY` is in the settings file, which the nightly
backup does not hold (that holds the `app` schema and the photos). The backup of the settings file
must hold it. Lost: every email, number and Facebook way stops working for good, the stored
details and positions can never be read, and only passkeys still sign in. And it must not travel
with the database copies: a database backup together with this key opens every stored email,
number and position.

## 4. Routes and screens

New addresses. Every one answers 404 while the switch is off (B26); every POST and DELETE goes
through `guardWrite` (B28).

| Address | Does | Card |
|---|---|---|
| `GET /api/auth/ways` | `{ ways, stopped, signedIn }` for the sheet; no account data | C4 |
| `POST /api/auth/code/send` | `{ way, to }` → `{ ok: true }` when a code went or would have gone (with `shown`, the code, only under the `screen` sender); else `wait` (60 s), `limited`, `stopped` (with the ways still open), `failed`. Same for known and unknown (decision e) | C4 |
| `POST /api/auth/code/check` | `{ way, to, code }` → right and known: signed in (`finishSignIn`); right and new: sets `dm_join`, answers `{ next: 'name' }`; wrong: `wrong_code`; spent: `code_gone` | C4 |
| `POST /api/auth/join/finish` | `{ name }` with `dm_join` → account + way + session; refuses a reserved name, a refused mark | C4 |
| `POST /api/auth/area` | signed in: `{ placeId }` or `{ placeId: null }`, set or clear the area (`setArea`) | C4 |
| `POST /api/auth/position` | signed in: decision m. Answers the place found, or `outside`, `too_coarse` | C8 |
| `DELETE /api/auth/position` | signed in: deletes the stored position and turns "keep" off | C8 |
| `POST /api/auth/here` | signed in: `{ on: true }` or `{ on: false }` (decision n) | C9 |
| `POST /api/auth/facebook/start` | sets the state in `dm_join`, answers `{ url }` | C10 |
| `GET /auth/facebook/callback` | decision j | C10 |
| `POST /api/auth/way/add` | signed in, `{ way, to, code }` → adds the way; `way_taken` (409) only after the right code | C11 |
| `DELETE /api/auth/way/[id]` | removes a way; `last_way` (409) | C11 |
| `POST /api/auth/account/delete` | `deleteAccount`, then `endSession` | C12 |

Changed: `PATCH /api/auth/account` refuses reserved names when the switch is on (C11);
`DELETE /api/auth/passkeys/[id]` answers `last_passkey` only when no other way is left (C11).

Screens and where their script lands:

| Piece | Kind | Chunk | Card |
|---|---|---|---|
| `JoinButton` (button, reads `#join=`, loads the sheet) | client, about 40 lines, one label passed in | the chunk of its host: `FeedPane` (already loaded on demand), the `/following` page, the `/me` page. Never the first load of `/` | C6 |
| `JoinSheet` + steps (`WaysStep`, `CodeStep` with the preview line, `NameStep`, `AreaStep`, `PasskeyOffer`), `join` words bn + en, passkey sign-in | client | its own chunk, fetched on open through `JoinSheetLazy` (a client module, as `HomeSheetLazy`) | C6, C7, C10 |
| "Where I am now" in `AreaStep`: the spec's lines under the button (shown before any tap), the position read, the send | client | the sheet's chunk | C8 |
| `signup` prop (`{ join: boolean, start: LastPlace \| null, here?: true }`) from `page.tsx` through `HomeShell` and `Panes` to `FeedPane` | data, one prop | first load of `/`: a few dozen bytes; the restore effect gains one branch | C3, C9 |
| `here-now.ts` (fixes, the "250 m and a minute" rule, the send, moving the map if the member has not moved it) | client module, `import()` from `Panes` when `signup.here` is set | its own chunk, after the first screen, only for members who turned it on | C9 |
| `HereToggle` ("Keep my area where I am", with the spec's lines) | client | the sheet's chunk (area step) and `/me` | C9 |
| `/me`: `WaysPanel` (ways masked, add, remove), area row with the same chooser and toggle, "position stored, last sent …" with its delete button, `DeleteAccount` | client, in `/me`'s chunk; words by `ClientMessages namespaces={['join']}` from the server page | `/me` only | C11, C12 |
| `/following`: the Join line above the list for a signed-out person | `JoinButton` in `FollowingView` | `/following` only | C6 |
| `/admin`: `SignupCounts` under `BackupStatus` | server component, no script | none | C13 |
| `/privacy`, `/terms`: new parts, shown when the switch is on | server-only content | none | C2, C8, C13 |

The `join` namespace is not added to `CLIENT_NAMESPACES`. The budget proof is in §7 (B27).

## 5. The switch

`DESHMAP_NET_SIGNUP=on`, read by `netSignup()` in `src/lib/switches.ts` (server only). Screens ask
`signupLive()` (decision q).

| While off | How |
|---|---|
| Every new address | the route's first line returns `notFound()`; the callback too |
| `/me`, `AccountPanel` | rendered with today's props; the new panels are not rendered |
| The feed and `/following` | `signup` is `undefined`; no Join button |
| The map's start, positions | `page.tsx` does not read the session cookie, the area or the flag; `Panes` imports nothing new; no position can be sent (the address is 404) |
| `/privacy`, `/terms`, the cookie list | today's parts and today's seven cookies (`e2e/legal-pages.spec.ts` passes unchanged) |
| `/admin` | no counts block |
| Not hidden | migration 161 (nothing reads it; `app.follow.auto` is false everywhere); the `join` words (in a chunk nobody asks for); `removePasskey`'s wider count (same answer while no way rows exist); the changed sentence in `CLAUDE.md` and `docs/SPEC.md` (true of the code from C8 on, whatever the switch) |

`e2e/net2-off.spec.ts` (run in the normal suite, switch forced off) asks every address in §4 and
expects 404, and checks `/me`, the feed and `/following` show no Join button. `E2E_NET2=1` turns
both network switches on, selects `e2e/net2-(?!off)*.spec.ts` only, and sets: email by `file`
(codes read from an outbox folder under the test output), mobile by `screen` (the e2e server
always has a preview key, so B33 is tested as the owner will use it), a contact key made at random
at start (so no test mark can equal a real person's), and the fake Facebook addresses.

## 6. Cards

| # | Card | Makes true | Runs beside | Size |
|---|---|---|---|---|
| C1 | Data, marks and locks, switch | B21, B26 | — | M |
| C2 | Code engine and senders | B9, B12 | C3 | L |
| C3 | The area and opening on it | B16 | C2 | M |
| C4 | Code and join addresses | B10, B11, B28 | C5 | M |
| C5 | Text provider adapter: Alpha SMS | (B4 on the live server, when the owner has the account) | C4 | S |
| C6 | The sheet: ways, code, name, preview line | B1, B2, B3, B4, B6, B13, B14, B25, B27, B33 | — | L |
| C7 | Area step, passkey offer, second device | B7, B8, B15 | — | M |
| C8 | A member's position; "Where I am now"; the rule change | B30, B32 | — | M |
| C9 | "Keep my area where I am" | B31, B35 | — | M |
| C10 | Facebook | B5, B22 | — | M |
| C11 | Account page: ways, area, stored position | B17, B18, B29, B34 | C13 | M |
| C12 | Delete and block | B19, B20 | C13 | M |
| C13 | Console counts, Privacy and Terms | B23, B24 | C11, C12 | M |
| C14 | Docs for the switch going on | — | — | S |

Order as planned: C1 → (C2 ∥ C3) → (C4 ∥ C5) → C6 → C7 → C8 → C9 → C10 → (C11 ∥ C13) → C12 → C14.
Order as built: six waves, on the owner's word of 25 December 2026 to build in parallel; see
[cards/00-waves.md](cards/00-waves.md). Cards
side by side touch different files (lists below). C6–C12 all write the `join` word files, so they
run one after another. Fourteen cards, about 4.3M tokens at step 1's measured sizes (S 0.15M,
M 0.3M, L 0.5M).

Every card: words in bn and en; 360 px, 44 px; `net2-off` and the normal suite still pass; the
private-name grep before pushing; no real address, number or position anywhere (tests use
`@example.com`, numbers made at random and made-up points).

**C1 — Data, marks and locks, switch.**
- Goal: the schema, the switch, the rule functions and the stores every later card calls.
- Read: migrations 100, 150; `src/lib/switches.ts`; `src/lib/auth/accounts.ts`; `src/lib/identity/token.ts`; `playwright.config.ts`; `e2e/net1-off.spec.ts`; ARCHITECTURE "`app` schema and migrations".
- Touch: `db/migrations/161_signup.sql`; `src/lib/switches.ts` (+ test); new `src/lib/auth/contact.ts` (+ test: `normaliseEmail`, `normaliseMobile`, `maskEmail`, `maskMobile`, `contactKeys`, `markOf`, `lock`, `unlock`); new `src/lib/auth/ways.ts` (+ `ways.int.test.ts`: `waysOf`, `accountByMark`, `createAccountByWay`, `addWay`, `removeWay`, `isRefusedMark`, `MAX_WAYS = 5`); `src/lib/contrib/rules.ts` (+ test: `checkPublicName`, the reserved forms folded for case, spaces, Bangla and Latin look-alikes); new `src/lib/auth/testing/e2e.ts` (`e2eAccount`, `readOutbox`, `cleanSignup`); `playwright.config.ts` (`E2E_NET2`); `e2e/net2-off.spec.ts`; `.env.example` (names).
- Tests first: `contact.test.ts` — lock then unlock gives the value back; two locks of one value differ (nonce); a changed byte, another kind or another key fails; the first byte is the key version; mark and lock keys differ. `ways.int.test.ts` "no column holds a detail in clear" (writes known details through the stores, then searches every text and `bytea` column of the new tables for them, as text and as bytes) and "the locked column unlocks to the detail". `net2-off.spec.ts`.
- Out of bounds: any route, any screen, `removePasskey`.

**C2 — Code engine and senders.**
- Goal: `requestCode`, `checkCode`, the `file` and `screen` senders, Postmark, the messages, the join cookie, `finishSignIn`.
- Read: `src/lib/auth/challenge.ts`; `src/lib/http/rate-limit.ts`; `src/lib/contrib/limits.ts`; `src/lib/security/gate.ts`; both passkey verify routes; `src/lib/legal/facts.ts` and its test; `worker/jobs/housekeeping.ts`.
- Touch: new `src/lib/auth/code.ts` (+ unit and `code.int.test.ts`); new `src/lib/auth/send/index.ts` (`waysSetUp`, `signupLive`, sender choice), `send/file.ts`, `send/screen.ts`, `send/postmark.ts`, `send/message.ts` (+ tests); `src/lib/security/gate.ts` (`previewGateOn`, + test); new `src/lib/auth/join-proof.ts` (+ test); new `src/lib/auth/finish.ts` (`finishSignIn`: the four calls of the passkey routes, for the new ways); `src/lib/contrib/limits.ts` (the new rules); `src/lib/legal/facts.ts`, `src/app/privacy/content.ts`, `src/app/privacy/page.tsx` (the `dm_join` cookie row, listed only when the switch is on); `worker/jobs/housekeeping.ts` (codes a day past their end are deleted).
- Tests first: `code.int.test.ts` — six digits; once; dead after 10 minutes (clock passed in); dead after 5 wrong tries, also when sent in parallel; a new code ends the old; 60 seconds; 3 in 15 min and 8 a day per mark; the daily stop at a small max, and 5,000 and 20,000 when no setting is given. `send/index.test.ts` — "`screen` with the gate off is not set up, whatever the setting says", "`screen` with the gate on is", "`file` without a folder is not", "no contact key: nothing is". `send/message.test.ts` — the text is one segment of plain letters, names DeshMap, says "never asks", ends with `@host #code`, holds no `http`; the email says the same in both languages with no link; a spy on `console` and the logger sees no code.
- Out of bounds: routes; the two passkey verify routes stay as they are.

**C3 — The area and opening on it.**
- Goal: `areaOf`, `setArea`, `startPlaceOf`; the `signup` prop; the map and feed start on the area.
- Read: `src/app/page.tsx`; `HomeShell.tsx` (the restore effect); `src/lib/map/last-place.ts`, `home-url.ts`; `Panes.tsx`; `FeedPane.tsx`; `src/lib/follow/store.ts`; DESIGN "Performance budget".
- Touch: new `src/lib/auth/area.ts` (+ `area.int.test.ts`); `src/lib/map/last-place.ts` (+ test: `startPlace(given, last)`); `src/app/page.tsx`; `HomeShell.tsx`; `Panes.tsx`; `FeedPane.tsx` (the prop only); new `e2e/net2-area-open.spec.ts`.
- Tests first: e2e with an account seeded by `e2eAccount` — bare address opens on the area, map and feed; `/?place=…` is obeyed; "Whole country" shows the country and stays; signed out is as today; `map-budget.spec.ts` passes with the switch on.
- Out of bounds: the sheet; `/me`; positions (C9 fills `signup.here`).

**C4 — Code and join addresses.**
- Goal: the five addresses of §4 marked C4. Sign-in by code works from here on, so the sign-in sentence of `docs/SPEC.md` §8 ("passkey … no phone, no e-mail") changes in this card.
- Read: `src/lib/contrib/http.ts`; `src/app/api/auth/account/route.ts` as the model; C1 and C2's modules.
- Touch: new `src/app/api/auth/ways/route.ts`, `code/send/route.ts`, `code/check/route.ts`, `join/finish/route.ts`, `area/route.ts`; `docs/SPEC.md` §8; new `e2e/net2-codes.spec.ts` (request level; email codes from the outbox, mobile codes from the answer).
- Tests first: same body and status for a known and an unknown address, and for a refused one, under `file` and under `screen`; a POST without the site's origin is refused; the per-address limits answer 429; `stopped` names the open ways; a wrong code is counted by the server (the sixth try fails with the right code).
- Out of bounds: screens.

**C5 — Text provider adapter: Alpha SMS.**
- Goal: `send/alphasms.ts`: `POST https://api.sms.net.bd/sendsms`, form body `api_key`, `msg`, `to` (`8801…`), `sender_id` when set, so the key is never in an address or a log line. `error: 0` → ok with `data.request_id`; 416 (no valid number), 420 (content blocked) → refused; 405, 413, 417 (balance), anything else, a time-out of 8 s → failed. A `balance()` call (`/user/balance/`) for the console's line "credit is low".
- Touch: new `src/lib/auth/send/alphasms.ts` (+ test with a fake `fetch`); `src/lib/auth/send/index.ts` (one line in the choice).
- Tests first: each answer shape; the key is in the body and never in the address; nothing is logged on failure but the error number.
- Out of bounds: everything else. Not built: a second provider; delivery reports. Not walked until the owner has the account.

**C6 — The sheet: ways, code, name, preview line.**
- Goal: `JoinButton`, `JoinSheetLazy`, `JoinSheet` with the ways in order (mobile, email; Facebook's button arrives in C10), the code step (number keyboard, `autocomplete="one-time-code"`, the WebOTP call, the line "Preview: no message was sent. Your code is …" when the answer carries `shown`), passkey sign-in, the name step; the three entry points; return to the same screen signed in.
- Read: `AccountPanel.tsx`; `FeedPane.tsx`; `FollowingView.tsx`; `HomeSheetLazy.tsx`; ARCHITECTURE "i18n"; SPEC §5 for the words.
- Touch: new `src/components/join/*`; new `src/lib/i18n/messages/bn/join.ts`, `en/join.ts`, `messages/index.ts`, `types.ts`; `FeedPane.tsx`; `FollowingView.tsx` and `src/app/following/page.tsx`; `AccountPanel.tsx` (signed-out part) and `src/app/me/page.tsx`; new `e2e/net2-join.spec.ts`.
- Tests first: bn and en, phone project — join by email (outbox) and by number (the code on screen under the preview line) from each of the three screens and land back on it signed in; a way not set up is absent (`/api/auth/ways` routed); a stopped way says so and names the others; the name refuses "DeshMap", "দেশম্যাপ", "moderator"; the sheet's chunk is asked for only after the tap (request log); a stubbed `navigator.credentials.get` fills and sends the code; no sideways scroll, buttons ≥ 44 px.
- Out of bounds: area step, Facebook, signed-in `/me`.

**C7 — Area step, passkey offer, second device.**
- Touch: `src/components/join/AreaStep.tsx`, `PasskeyOffer.tsx`, `JoinSheet.tsx`; `join` words; new `e2e/net2-area-passkey.spec.ts` (on `http://localhost:<port>` for the passkey).
- Tests first: the map's place is offered first (from the feed: the view's place; elsewhere: `readLastPlace()`); search finds a union and a municipality; skip works; the chosen area is on `/following` and can be unfollowed; the passkey offer shows once and can be skipped; a second browser context signing in by code finds name, area and follows, and a follow made there before signing in is now the account's.
- Out of bounds: opening on the area (C3); anything that reads a position (C8).

**C8 — A member's position; "Where I am now"; the rule change.**
- Goal: the position store and its address; the button in the area step; and, in the same pull request, the changed hard rule. The owner said yes to the exact new sentence for `CLAUDE.md` on 25 December 2026 ("yes to the sentence, go ahead"; SPEC §7 gives it): the builder writes those words and no others.
- Read: decision m; `src/lib/contrib/places.ts`; `src/lib/map/nearme.ts` (`COUNTRY`); `PinPicker.tsx` (the position read); `e2e/nearme-journey.spec.ts`; SPEC §5 and §7.
- Touch: new `src/lib/auth/position.ts` (`checkPosition`, `storePosition`, `positionInfo`, `deletePosition`) (+ unit and `position.int.test.ts`); `src/lib/map/nearme.ts` (export `COUNTRY`, nothing else); new `src/app/api/auth/position/route.ts`; `src/lib/contrib/limits.ts` (`pos:acct`, `pos:ip`); `src/components/join/AreaStep.tsx` (new `WhereIAm.tsx`); `join` words; `CLAUDE.md` (the hard rule sentence); `docs/SPEC.md` (§1 "Near me", §8); `src/app/privacy/content.ts` (the position part, shown when the switch is on) (+ its test); new `e2e/net2-position.spec.ts`.
- Tests first: `position.test.ts` — inside and outside the box, accuracy over 2,000 m, a time an hour old, extra fields refused. `position.int.test.ts` — a stored position unlocks to what was sent; a second one replaces it (one row); "no column holds the coordinates in clear" (a made-up point with unmistakable digits is stored, then every column of every `app` table, `app.rate_limit` and `app.moderation_log` included, is searched for them as text and bytes); outside or too coarse stores nothing. e2e — the spec's lines are on screen before any tap; with a granted made-up position the tap sets the area to that upazila, offers the union, and the area is followed; refused: one line and the search still works; the coordinates are in one POST body and in no address.
- Out of bounds: "keep" (C9); `/me`.

**C9 — "Keep my area where I am".**
- Goal: `setHere`, the address, `here-now.ts`, `HereToggle` in the area step; the start place and the flag in `signup`.
- Read: decision n; `src/lib/follow/store.ts` (the lock and the cap); `src/components/live/follow.ts` (the "granted only" rule and where its fixes can be listened to), `sensors.ts`; `Panes.tsx`; `home-context.tsx`.
- Touch: `src/lib/auth/area.ts` (`setHere`, `hereOf`; `setArea` un-marks an `auto` follow) (+ `area.int.test.ts`); `src/lib/auth/position.ts` (`use: 'here'`); new `src/app/api/auth/here/route.ts`; new `src/components/join/here-now.ts` (+ unit test of `shouldSend(last, fix, now)`: first fix, under 250 m, under a minute, both passed), `HereToggle.tsx`; `AreaStep.tsx`; `Panes.tsx`; `src/app/page.tsx`; if the live map offers no listener for its fixes, one in `src/components/live/follow.ts` and nothing else there; `join` words; new `e2e/net2-here.spec.ts`.
- Tests first: `area.int.test.ts` — on: the place is stored with its time and followed `auto`; a new place replaces it and the old `auto` follow is gone; an old place followed by hand stays; the hand-chosen area stays followed when it was also "here"; off clears the place, the `auto` follow and the stored position. e2e — off until turned on; with it on and a granted position, opening the bare address sends one position and shows that upazila on map, feed and `/following`; moving the made-up position 100 m sends nothing, 300 m a minute later sends one (clock driven by the test); a far point replaces the place; with the permission not granted nothing is asked and nothing is sent. "Nobody else sends" (B35): a visitor, and a member with it off, open the home screen with a granted position, press "Near me" and start the live map; the request log holds no call to `/api/auth/position`, no body and no address with the position's digits, and no request for `here-now`.
- Out of bounds: the live map's behaviour; `applyFollowOps`.

**C10 — Facebook.**
- Touch: new `src/lib/auth/facebook.ts` (+ test with a fake `fetch`); new `src/app/api/auth/facebook/start/route.ts`, `src/app/auth/facebook/callback/route.ts`; `src/components/join/WaysStep.tsx`, `JoinButton.tsx` (the fragment); `join` words; new `e2e/fake-facebook.mjs` (Node's `http`, about 60 lines: a dialog page with yes and no, the token exchange, `debug_token`) started as a second `webServer` in `playwright.config.ts`; new `e2e/net2-facebook.spec.ts`.
- Tests first: yes → back on the same screen, name step, then signed in; yes for a known mark → signed in; no → the sheet with one line; a wrong or missing `state` → "try again", no session; a token for another app → refused; after sign-in the account's rows hold the mark and the locked id and nothing else from Facebook (no name, no token; the fake's name and token strings are searched for in every `app` table). The spec allows requests to the fake's own address and to nothing else (it empties `thirdParty` of those after asserting them).
- Out of bounds: the real Facebook, ever, in a test.

**C11 — Account page: ways, area, stored position.**
- Touch: new `src/components/join/WaysPanel.tsx`, `PositionRow.tsx`; `src/app/me/page.tsx` (ways; the area row with `AreaStep`'s chooser and `HereToggle`; the position row); `AccountPanel.tsx` (signed-in part: name with the reserved rule); new `src/app/api/auth/way/add/route.ts`, `way/[id]/route.ts`; `src/app/api/auth/account/route.ts`; `src/lib/auth/accounts.ts` (`removePasskey`) and `src/app/api/auth/passkeys/[id]/route.ts`; `docs/SPEC.md` §8 (the sentence "the last passkey cannot be removed" becomes "the last way"); new `e2e/net2-account.spec.ts`.
- Tests first: ways shown masked, and the page source holds no full address and no coordinate; add an email with a code; remove it; the last way cannot be removed (also when it is a passkey beside no way); adding an address of another account says "sign in with it instead" only after the right code; the area can be changed here; "position stored, last sent …" shows after a send and "no position stored" before; the delete button removes the row and turns "keep" off; turning "keep" off removes it too; an account made by passkey before the step signs in from the sheet and adds a number (`localhost`).
- Out of bounds: delete account.

**C12 — Delete and block.**
- Touch: new `src/lib/auth/delete.ts` (+ `delete.int.test.ts`); new `src/app/api/auth/account/delete/route.ts`; new `src/components/join/DeleteAccount.tsx`; `src/app/me/page.tsx`; `join` words; new `e2e/net2-delete.spec.ts`.
- Tests first: the table of decision p, row by row (an approved photo set stays and no row of any `app` table holds the account id, an identity the account used, or its marks; the locked details and the stored position are gone; a waiting report is withdrawn); delete while blocked, then join again with the same email, number and Facebook id: each refused after the proof, and `app.refused_mark` holds marks only; a blocked account cannot add or remove a way.
- Out of bounds: `setBlocked` itself.

**C13 — Console counts, Privacy and Terms.**
- Touch: new `src/lib/auth/counts.ts` (+ int test); new `src/components/admin/SignupCounts.tsx`; `src/app/admin/page.tsx`; `admin` words; `src/app/privacy/content.ts`, `src/app/terms/content.ts`, `src/lib/legal/facts.ts` (+ tests); new `e2e/net2-console-legal.spec.ts`.
- Tests first: the console shows, today and in total, accounts by way and codes sent against each stop (preview and test sends apart), and its HTML holds no `@`, no number of 11 digits, no mark, no locked value and no coordinate; `/privacy#delete-account` exists in both languages; Privacy says what is asked, that it is kept locked and why, that nobody is shown it, that the sending services see the address or number for the one message, and what C8 wrote about positions is still there.
- Out of bounds: the gate (Privacy and Terms stay behind it until the owner says).

**C14 — Docs for the switch going on.** `docs/SPEC.md` (§8, §9, Routes), ARCHITECTURE (accounts,
the `app` tables, settings, the contact key and backups, "Performance budget" figure), DESIGN (the
sheet), `docs/specs/README.md` (state), `.env.example` notes, this plan's §9. No code.

## 7. Tests

| Check | Proved by |
|---|---|
| B1 | `e2e/net2-join.spec.ts` "ways in order, unset ways absent, passkey under them" |
| B2 | `net2-join` "opens over feed, Following, account page and returns there signed in" |
| B3 | `net2-join` "email: code from the outbox signs in, or starts an account" |
| B4 | `contact.test.ts` (numbers accepted and refused) + `net2-join` "number: the field takes the code from WebOTP" + `send/message.test.ts` (last line) + `send/file.test.ts` (the text as written out) |
| B5 | `e2e/net2-facebook.spec.ts` "yes signs in; no returns to the sheet with one line" + `facebook.test.ts` (the dialog address asks for no extra permission) |
| B6 | `net2-join` "name cannot be skipped" + `e2e/net2-area-passkey.spec.ts` "area can be skipped" |
| B7 | `net2-area-passkey` "second device: same name, area, follows; device follows adopted" |
| B8 | `net2-area-passkey` "passkey offered once; skip; add later on the account page" |
| B9 | `src/lib/auth/code.int.test.ts` (the cases named in C2) |
| B10 | `e2e/net2-codes.spec.ts` "known, unknown and refused: same answer, by file and by screen" + `code.int.test.ts` "send never reads app.account_way" (query log) |
| B11 | `code.int.test.ts` (limits, stop, the two defaults) + `net2-codes` "429 per address" + `net2-join` "a stopped way names the others" |
| B12 | `src/lib/auth/send/message.test.ts` |
| B13 | `src/lib/contrib/rules.test.ts` `checkPublicName` + `net2-join` "reserved name refused with a line" + `e2e/net2-account.spec.ts` "rename" |
| B14 | `net2-join` "the helper line is shown" + `net2-account` "no public page shows the name" (the work page of an approved item still says "a citizen") |
| B15 | `net2-area-passkey` "map's place first; search; follows it; can be unfollowed" + `area.int.test.ts` |
| B16 | `e2e/net2-area-open.spec.ts` (the four cases named in C3) |
| B17 | `net2-account` "ways masked; full value nowhere in the page" + `contact.test.ts` (masks) |
| B18 | `net2-account` "add, remove, last way, already used" + `ways.int.test.ts` (the count under a lock) |
| B19 | `src/lib/auth/delete.int.test.ts` + `e2e/net2-delete.spec.ts` "confirmation text, then signed out" |
| B20 | `delete.int.test.ts` "blocked, deleted, refused again by each way" |
| B21 | `contact.test.ts` (lock and unlock, nonce, tamper, key version) + `ways.int.test.ts` "no column holds a detail in clear" and "the locked column unlocks to the detail" (the first re-run in C4, C10, C11 over all `app` tables after a full journey) |
| B22 | `net2-facebook` "only the id for this app is kept" + `facebook.test.ts` "the token is not returned from the module" |
| B23 | `e2e/net2-console-legal.spec.ts` "counts; no contact data, no coordinate" + `counts.int.test.ts` + `net2-account` "full value nowhere in the page" |
| B24 | `net2-console-legal` "privacy and terms parts; `/privacy#delete-account`" + `src/app/privacy/content.test.ts` (same parts in both languages) |
| B25 | every `net2-*` spec runs in bn and en on the phone project with a no-sideways-scroll and a 44 px check; `net2-join` "code field: `inputmode=numeric`" |
| B26 | `e2e/net2-off.spec.ts` + the whole existing suite, unchanged, with the switch off |
| B27 | `e2e/map-budget.spec.ts` unchanged with `E2E_NET2=1 E2E_PROD=1` + `net2-join` "the sheet's chunk is requested only after the tap" + `net2-here` "nothing of here-now is requested while it is off" |
| B28 | `net2-codes` "no origin: refused; limits per address; sixth try fails" + `message.test.ts` "nothing logs a code" |
| B29 | `e2e/auth-passkey.spec.ts` unchanged (switch off) + `net2-account` "old passkey account adds a number" |
| B30 | `e2e/net2-position.spec.ts` "the lines show before the tap; the tap sets the upazila and offers the union; refused: one line, search stays" |
| B31 | `e2e/net2-here.spec.ts` "off until on; opens on the place; 250 m and a minute; moves on" + `here-now.test.ts` `shouldSend` + `area.int.test.ts` (the `setHere` cases named in C9) |
| B32 | `src/lib/auth/position.int.test.ts` "replaced, one row", "no column holds the coordinates in clear", "unlocks to what was sent" + `position.test.ts` (bounds, accuracy, time) |
| B33 | `src/lib/auth/send/index.test.ts` "`screen` with the gate off is not set up, whatever the setting says" + `net2-join` "the code is shown under the preview line" |
| B34 | `net2-account` "position stored, last sent; delete; off deletes" + `area.int.test.ts` "off clears the stored position" + `delete.int.test.ts` "the stored position is gone" |
| B35 | `net2-here` "nobody else sends" (visitor, and member with it off: Near me and the live map, no position request) + the existing `nearme-journey.spec.ts`, unchanged |

Not provable by a machine, so on the owner's walk list. Now, in the preview, with the preview
sender: joining by email and by number on a phone, "Where I am now" and "Keep my area" on a real
phone outdoors, on Android and on an iPhone. Later, when the outside accounts exist: a real text on
each of the four operators, the code filling in on an Android phone, a real email landing in the
inbox, the real Facebook screen.

## 8. Risks

| # | Risk | What is done |
|---|---|---|
| 1 | **B4 as written is not quite true.** Chrome on Android fills the code only after the person taps "Allow" on Chrome's own prompt, only on https, and only if the message's last line is exact. On other browsers the keyboard offers it. | Built as decision i. The spec should read "is offered with one tap". The spec's text message gains the last line. |
| 2 | **A hard rule is reversed for members.** `CLAUDE.md` says a visitor's position stays on the device; C8 sends and keeps a member's. This plan takes the ruling as SPEC §2 records it. | The owner said yes to the exact new sentence on 25 December 2026 (SPEC §7); the rule, `docs/SPEC.md` and Privacy change in C8's pull request; B35 is tested (nobody else sends). The lawyer's review (SPEC §9, 13) comes before the public. |
| 3 | **Coordinates in a log.** The place lookup passes the coordinates to Postgres as parameters; a server that logs slow statements with their parameters would write them to its log. Next's own request log holds addresses, not bodies. | C8 checks the database's logging settings through the read-only command and reports; if parameters are logged, the lookup runs with `log_parameter_max_length = 0` for its transaction (the owner's word needed if that is a server setting). |
| 4 | **B16 against today's start.** A device that allowed live position opens on the live map today; B16 makes the chosen area win for a signed-in person. On a cold open the first HTML is the country (map and feed) until the script moves it, as with "last place" today. | Built as B16 says; said to the owner. If the first paint must already be the area, that is a server render per signed-in open and a new card. |
| 5 | **The budget has 0.9 KB left.** C3 adds one prop and one branch to the first load; C9 adds a flag to that prop. | `map-budget.spec.ts` in C3 and C9. If it fails, the data moves into a `<script type="application/json">` the effect reads, with no prop through `Panes`. |
| 6 | **The preview sender signs anybody in as anybody, inside the preview.** With `screen` on, whoever holds the preview key and types a member's email or number gets that member's code. | It works only behind the preview key (unit-tested), is one setting to turn off, and must be off before the gate is lifted; the console shows it is on. Said to the owner. |
| 7 | **"No link to the person" has an edge.** Correction requests and push subscriptions belong to a device and have no account column; deletion leaves them. A person who deletes and joins again can confirm the same site twice. | Said in Privacy. If the owner wants them gone too, deletion must also clear the device the person is on: one more statement in C12. |
| 8 | **The contact key.** Lost: every way but passkeys is dead and the stored details and positions are gone. Stolen together with a database copy: every email, number and position is readable. The lock protects against a database copy alone, not against someone who has the server. | §3. The owner keeps it in the settings backup, apart from the database backups. Changing it is possible (version byte) and needs a script, not built here. Refused marks cannot be re-made under a new key: the old key stays for them. |
| 9 | **B31 depends on the browser and on the page being open.** It sends by itself only where the browser reports the position as already allowed. Chrome on Android does; an iPhone often allows "this time only", and then nothing is sent until the member taps "Where I am now". It runs on the home screen while that is open and visible; a web page sends nothing when closed. A coarse fix near a border can name the neighbouring upazila. | Built so; DeshMap never asks for the position on opening. Fixes coarser than 2,000 m change nothing. The low-power read once a minute costs little battery; the walk on a real phone checks it. |
| 10 | **Spec gap: making an account with a passkey alone.** The sheet offers passkey sign-in, not passkey sign-up. | Decision q keeps today's form while no way is set up. Once a way is set up, new accounts start with a code or Facebook and add a passkey after. Say if passkey-only sign-up must stay. |
| 11 | **Spec, B30: "upazila and union become the area".** An account has one area. | "Where I am now" sets the upazila (what "Near me" selects, and where most works are placed) and offers the union one tap away. Say if the union should be the area. |
| 12 | **Blocking reaches an account only through its contributions** (`setBlocked`, as today). An account that has sent nothing cannot be blocked from the console in this step, and nothing in the console lifts a refused mark. | Enough until step 3 (posts), which needs "block this account" of its own. |
| 13 | **Facebook cannot be walked yet.** The owner gives the app later; development mode allows `http://localhost` only; the preview needs its https callback listed, and only the owner and named testers can sign in until the app is live. Live needs Privacy and Terms outside the gate. | SPEC §8. The Facebook card is proved against the fake; the real screen is on the later walk. |
| 14 | **The e2e server writes to the live `app` schema.** Test accounts, code rows and made-up positions land beside real ones. | A random contact key per run, `file` and `screen` sends counted apart, `cleanSignup` after each spec, names starting `e2e`. Migration 161 must be live before C2's e2e. |
| 15 | **Guessing.** 5 tries a code, 8 codes a day: 40 guesses in a million per victim per day, while the victim gets 8 texts. | Accepted at the spec's numbers; `code:check:ip` slows one address. The console's count shows a flood. |
| 16 | **Texts cost money and the provider is unproved** (delivery to Teletalk, speed, BTRC listing). At the new stop a flood costs up to about ৳2,000 a day. Many phones share one network address on mobile data, so the per-address limits can refuse honest people at a busy hour. | The daily stop; the balance line on the console; the owner tests four operators before the way is switched on; the per-address numbers are constants in one file. |
| 17 | **The sending services keep what they are sent.** Postmark and Alpha SMS see the address or number and the message, for their own time. | Privacy says so (C13). Open and link tracking off. |
| 18 | **Email providers that ignore dots** (Gmail) let one person hold several accounts. | Accepted: the spec's normal form keeps dots; names are not unique anyway. |

The plan is wrong if: the proxy's rule for `/api/` reads changes (the callback's place); the
`thirdParty` fixture is tightened (the fake Facebook); Turbopack stops splitting a dynamic import
made in a client module (the sheet's and here-now's chunks); `Panes` stops being loaded after the
first screen (here-now would then weigh on it); `pub.place.geom` loses the union and upazila
outlines `placeAtPoint` reads.

## 9. Measured

Two numbers per session: the session's own count, then the harness count of its last context
(`own / harness`). A dash means the session gave no count of its own.

| Card | Builder tokens | Reviewer tokens | Fix tokens | Notes |
|---|---|---|---|---|
| C1 | 210k / 89k | – / 77k | 45k / 98k | |
| C2 | 190k / 147k | – / 76k | 75k / 106k | |
| C3 | 250k / 97k | – / 78k | | minors went into C6 |
| C4 | 145k / 80k | – / 116k | 95k / 133k | fix round reviewed again: – / 73k |
| C5 | 45k / 89k | – / 61k | | |
| C6 | 210k / 129k | – / 121k | | eight minors went into C15 part b |
| C7 | 280k / 154k | – / 100k | | two majors went into C11 part c, six minors into C15 |
| C8 | a: 170k / 108k; b with C9b and C11c: 1.1M / 267k | a: – / 83k; b: – / 110k | | six minors of part b went into C15 part c, two of them done first |
| C9 | a: 3M / 83k | a: – / 74k | | the builder's own count is far above the others; one major went into part b |
| C10 | a: 400k / 143k; b: 190k / 157k | a: – / 78k; b: – / 105k | | four minors of part b went into C15 part c |
| C11 | a: 120k / 164k; b: 1.1M / 166k | a: – / 69k; b: – / 110k | | seven minors of part b went into C15 part c |
| C12 | a: 120k / 167k; b: 190k / 204k | a: – / 91k; b: – / 85k | b: 75k / 107k | part b: two majors, one fix round (not reviewed again; the walk looks at it) |
| C13 | 230k / 73k | – / 105k | 450k / 154k | four wording majors |
| C14 | 280k / 248k | – / 95k | 150k / – | started before the last cards landed; two majors (one wrong sentence, the file size) fixed in a second pass after them: sign-up detail moved to `docs/SIGNUP.md` |
| C15 | a: 150k / 144k; b: 0.9M / 224k; c: 1.0M / 287k; d: 0.5M / 294k | a: – / 76k; b: – / 109k; c: – / 114k (one major: a second device could still send; fix round); d: – / 105k | c: 350k / – | part b found a browser test already failing on the step branch (a new Facebook member now meets the area step) and fixed it |
| C16 | – / 246k | – / 121k | 250k / – | fixes from the whole-step review (the review itself: – / 204k); migration 162; one docs major and five minors in a fix round |
| C17 | 2.5M / 178k; stale specs 150k / 114k; second-walk fixes (C18) 0.9M / 285k | second walk: – / 287k | | fixes from the walk (the walk itself: – / 324k); found four request specs gone stale after C12b, C15c, C15d and C16 |

Before the cards: two research sessions (about 111k and 126k) and the planner (about 99k).

Planned: about 4.3M tokens for the step. Planner: one session.
