# DeshMap sign-up (network step 2): how it is built and run

What a person sees: docs/SPEC.md §8 "Accounts"; the look: docs/DESIGN.md "Components" (Join sheet,
Ways list, Delete account); why each choice was made: `docs/specs/network-2-sign-up/PLAN.md` §2.
This file says where the code is, what each address answers, what is stored and how, and how an
operator switches it on. Read only the section you need.

Everything here is behind `DESHMAP_NET_SIGNUP` ("Switching sign-up on and off" below). With the
switch off every address below answers 404 (POST-only addresses answer a GET with Next's 405),
`/me` and `/following` render as before, `page.tsx` does not read the session, and `/privacy`,
`/terms` and `/admin` are as before.

## Files

`src/lib/auth`, server only unless said:
- `contact.ts` (pure, `node:crypto`): normal forms, masks, the two keys, `markOf`, `lock`, `unlock`,
  `sealDetail` (mark + locked + masked in one call). `ways.ts`: the store of ways (`waysOf`,
  `accountByMark`, `createAccountByWay`, `addWay`, `removeWay`, `isRefusedMark`, `MAX_WAYS` 5,
  `settleProof`, `takeBackWay`). `proved.ts` (pure): what proved a way, and which proofs take one
  back (C16).
- `code.ts`: the code engine (`requestCode`, `checkCode`, `stoppedWays`, `dailyMax`,
  `notKnownToday`, `pruneLoginCodes`). `send/`: the senders and `senderFor`, `waysSetUp`,
  `signupLive` (`index.ts`); `message.ts` the text and the email.
- `join-proof.ts`: the `dm_join` cookie. `finish.ts`: `finishSignIn` (the device identity, the
  session, adopting the device's follows and items). `facebook.ts` (pure): config, dialog address,
  state, return path, the flow cookie, `facebookIdentity`.
- `area.ts`: `setArea`, `areaOf`, `startPlaceOf`, `setHere`, `hereOf`. `position.ts`:
  `receivePosition`, `storePosition`, `positionInfo`, `deletePosition`.
- `delete.ts`: `deleteAccount`. `counts.ts`: the console's numbers and notices.
- `testing/` (tests only): `e2e.ts` (`e2eAccount`, `readOutbox`, `cleanSignup`, `randomDetail`),
  `in-clear.ts` (`columnsHolding`: searches every `app` column for a value).

Elsewhere: `src/lib/switches.ts` `netSignup()`; `src/lib/security/gate.ts` `previewGateOn()`;
`src/lib/contrib/rules.ts` `checkPublicName` (refuses DeshMap, moderator, admin and look-alikes;
not offices or officials); `src/lib/contrib/limits.ts` (the limits); `src/lib/follow/store.ts`
(`applyFollowOps`'s `byHand`); `src/lib/legal/facts.ts` (what Privacy says, tied to the code by
`facts.test.ts`); `worker/jobs/housekeeping.ts` (deletes codes a day past their end); the screens in
`src/components/join` ("Screens" below) and `src/components/admin/SignupCounts.tsx`.

## Addresses

The guards differ by address; each route's first line is the switch (404 when off):
- **The code, join, area, position, here (POST), delete addresses:** the switch → same origin + the
  per-address limit (`guardWrite`, 403 `forbidden`, 429) → own page (`isOwnPageRequest`, 403
  `not_own_page`) → strict zod body (400 `bad_request`, 413) → the work.
- **`POST /api/auth/way/add` and `DELETE /api/auth/way/<id>`:** the switch → `guardWrite` → (add:
  the body) → signed in → the per-account limit `way:acct`. No own-page check: they never answer
  `not_own_page` (same origin still holds).
- **`POST /api/auth/facebook/start`:** the switch, then 404 also when Facebook is not set up, before
  `guardWrite`; then own page, then the body.
- **`GET /api/auth/ways`, `GET /api/auth/here`:** the switch only; like every read of `/api/`, only
  DeshMap's own pages may read them (`src/proxy.ts`).

Refusals are problem JSON whose `type` the screens map to words (`lineFor` in
`src/components/join/join-client.ts`); a 429 carries `retryAfter` and a `retry-after` header. Where
a route makes the device identity (`identityOrRefusal`: `code/check`, `join/finish`, `area`,
`position` POST), too many new identities from one network address answers 429 too.

| Address | Body | Answers | Limit |
|---|---|---|---|
| `GET /api/auth/ways` | — | `{ ways, stopped, signedIn, joining }`: ways set up in the sheet's order (mobile, email, facebook), code ways at today's stop, and whether this browser holds a valid join proof (the sheet opens the name step on `#join=name` only then) | own pages only |
| `POST /api/auth/code/send` | `{ way: email\|mobile, to }` | 200 `{ ok }` (`shown` = the code, `screen` sender only); 422 `invalid`, 400 `not_set_up`, 429 `wait` (60 s) / `limited` (per address), 503 `stopped` `{ open }`, 502 `failed`. The same answer whether an account exists or not: it never reads one | `code:ip` |
| `POST /api/auth/code/check` | `{ way, to, code }` | 200 `{ next: signed_in }` + `dm_session`, or `{ next: name }` + `dm_join`; 400 `wrong_code` `{ triesLeft }`, 410 `code_gone`, 422 `invalid`, 400 `not_set_up`, 403 `refused` (a refused mark, told only after the right code), 429 (identity) | `code:check:ip` |
| `POST /api/auth/join/finish` | `{ name }` + `dm_join` | 201 `{ created: true, displayName }` + `dm_session`; 200 `created: false` (the proof's account exists: signed in to it); 401 `no_proof`, 422 `name_empty\|name_too_short\|name_too_long\|name_reserved`, 403 `refused`, 409 `try_again`, 429 (identity) | `auth:ip` |
| `POST /api/auth/area` | `{ placeId \| null }` | 200 `{ area, followed }` (`followed: false` at the 200 cap); 422 `not_a_place`, 401 `signed_out`, 403 `blocked`, 429 (identity) | `auth:ip` |
| `POST /api/auth/position` | `{ lat, lng, accuracy, at, use: area\|here }` | `area`: 200 `{ area, followed, union }`; `here`: 200 `{ here, followed }`; 422 `outside\|too_coarse\|stale`, 400 `invalid`, 409 `here_off`, 401, 403 `blocked`, 429 (identity, or `pos:acct`). Never answers the point | `pos:ip`, `pos:acct` |
| `DELETE /api/auth/position` | — | 200 `{ ok, deleted }` (also turns "keep" off; allowed when blocked); 401 | `pos:ip` |
| `GET /api/auth/here` | — | 200 `{ on }` (`no-store`; `{ on: false }` for a blocked member); 401 `signed_out`. Asked by the sender just before every send (below) | own pages only |
| `POST /api/auth/here` | `{ on }` | 200 `{ on: true }` or `{ on: false, deleted }`; 401, 403 `blocked` (on only) | `pos:ip` |
| `POST /api/auth/way/add` | `{ way: email\|mobile, to, code }` (the code is asked with `code/send`) | 201 `{ way }` (masked); 422 `wrong_code` `{ triesLeft }`, 410 `code_gone`, 422 `invalid`, 409 `not_set_up\|way_taken\|already_added\|too_many_ways`, 401, 403 `blocked`, 429 (`way:acct`). A refused mark answers `way_taken` | `code:check:ip`, `way:acct` |
| `DELETE /api/auth/way/<id>` | — | 204; 404 `not_found`, 409 `last_way`, 401, 403 `blocked`, 429 (`way:acct`) | `auth:ip`, `way:acct` |
| `POST /api/auth/account/delete` | exactly `{ confirm: true }` | 200 `{ ok }`, session and `dm_id` cleared; 401, 400 | `auth:ip` |
| `POST /api/auth/facebook/start` | `{ purpose: join\|add, returnTo }` | 200 `{ url }` (the browser goes there with `location.assign`); 404 when Facebook is not set up, 400 `bad_return`, 401 `signed_out` (add) | `auth:ip` |
| `GET /auth/facebook/callback` | Facebook's `state`, `code` | 303 to `returnTo` with `#join=name\|done\|no\|retry\|refused\|taken\|too_many\|limited`; no readable flow cookie → its own 400 page in bn and en, linking `/?pane=stories#join=retry` | `auth:ip`, `facebook:state` |

`wrong_code` is 400 on `code/check` but 422 on `way/add`, and `not_set_up` 400 on `code/send` but
409 on `way/add`: two cards chose them apart; the screens read both.

Changed with the switch on: `PATCH /api/auth/account` uses `checkPublicName` (422 `name_reserved`);
`DELETE /api/auth/passkeys/<id>` answers 409 `last_passkey` only when no other passkey and no way is
left, and 403 `blocked` for a blocked account.

**Facebook.** The callback is outside `/api/` because the proxy refuses every cross-site read of
`/api/` and a return from Facebook is one. Both Facebook addresses build the return address from
`siteOrigin(request)` (`DESHMAP_ORIGIN`, else the request's host), so **`DESHMAP_ORIGIN` must be set**
to the public address: Facebook accepts only the exact address listed in its settings. The callback
checks the state before it clears `dm_join` (a forged return leaves the person's own sign-in
working), trades the code for a token, then asks Facebook's `debug_token` (Facebook's own check of a
token: which app it was made for, whether it is valid, whose it is) for our app id, `is_valid`,
`type: USER` and `user_id` as a string; it keeps only the app-scoped id (Facebook gives each app its
own number for a person) and never logs. Graph v27.0, scope `public_profile`, `redirect: 'manual'`,
bodies cut at 64 KB. The test addresses `DESHMAP_FB_DIALOG_URL` / `DESHMAP_FB_GRAPH_URL` are read
only outside a production build or with `DESHMAP_E2E=1`, and then only on a loopback host.

## Data: migration 161

`161_signup.sql`, applied to `deshmap` and `deshmap_test` 24 Dec 2026. `app.account` gains `made_by`
(`passkey` default, `email`, `mobile`, `facebook`), `area_place_id`, `here_on`, `here_place_id`,
`here_set_at`; `app.follow` gains `auto` (the follow "Keep my area" made). New tables:
- `app.account_way`: one way of an account: `way`, `mark` (unique per way), `locked`, `masked`
  (null for Facebook), `created_at`, `last_used_at`; cascade with the account.
- `app.member_position`: one row per member, replaced on every send: `locked` (JSON of lat, lng,
  accuracy, at) and `sent_at` in clear; cascade with the account. No history.
- `app.login_code`: one pending code per `(way, mark)`: `code_hash`, `tries`, `expires_at`. No
  address, locked or clear.
- `app.refused_mark`: `way`, `mark`, `key_version`, `reason` (the fixed word `blocked`): written when
  a blocked account is deleted; it outlives the account and refuses that way at join and add.
- `app.send_count`: codes sent per `(day in Dhaka, way, transport)`: the daily stop and the console.

`162_way_proved_by.sql` (C16, review M1) adds `app.account_way.proved_by`: what proved the way, the
sender that carried the checked code (`screen`, `file`, `postmark`, `alphasms`) or `facebook`; null for
a way made before it. The rules are in `src/lib/auth/proved.ts`: only `postmark` and `alphasms`
carry a code to whoever holds the address, so an email or number proved by `screen`, `file` or
nothing recorded is only *claimed* (Facebook ways never are: Facebook proved them, null or not).
- The first right code a real sender carried for a claimed address takes the way back
  (`takeBackWay`, `ways.ts`), in one transaction under the account's locks: the way row goes, every
  session of that account ends, and if the account is left with no way and no passkey its stored
  position and "keep" go too (`setHere` off). The account, its name and its contributions stay. The
  person who proved the address goes on as a new person (`code/check` answers `next: 'name'`, as for
  an address nobody holds); one line goes to the server log (`[auth] way taken back: …`: the kind of
  way, the senders, the account id, what ended; never the address or the mark).
- In `way/add` it is the same for another account's claimed way; the member's own claimed way is
  upgraded in place to the real sender instead of being refused as already added. A second code by
  `screen` changes nothing: `proved_by` stays as it is.
- `join/finish` takes back a claimed way first when its proof is real. A proof that was only a claim
  never signs in to a way that was really proved (`maySignInByProof`): `join/finish` answers 409
  `try_again`, and `code/check` answers as for a code that is gone (`410 code_gone`).
- `way/add` takes nothing from anyone for a member who could not add the address (blocked, or at the
  cap of ways).

**`auto` follows.** They are not counted in a page's follower number (`followerCount`) and send no
push and no digest (`worker/jobs/alerts.ts` `followers()`): both would show where the member is now
(C16, review M4). An account's other follows go only to the devices signed in to it at that moment
(a live `app.session` on the device), never to a device that once was. A device's own follows (no
account) go to that device, as before. Only a follow still marked `auto` is deleted when "Keep my area" moves on or is
turned off. A member's own follow tap of that place (`POST /api/follow`, `applyFollowOps(…, { byHand:
true })`) clears `auto`, so a place the member followed is never removed. Not by hand: the whole list
sent again by the alerts card (`POST /api/push`) and the adds a device re-sends when it starts to
sync (`startSync` marks them `resend: true` on the follow op). `setArea` also un-marks the area's
follow.

## Marks and locked values

`contact.ts`. One secret, `DESHMAP_CONTACT_KEY` (64 hex), and two keys made from it with HKDF-SHA256
(a standard way to make several independent keys from one secret; salt `deshmap-contact`, info
`mark:v1` and `lock:v1`):
- **Keyed hashes** (cannot be turned back): the mark, `HMAC-SHA256(mark key, way + ':' + normal
  form)`, base64url, 43 letters, in `account_way.mark`, `login_code.mark` and `refused_mark.mark`;
  the stored code, `HMAC(mark key, mark + ':' + transport + ':' + code)`, in `login_code.code_hash`:
  bound to the sender that carried it (C16), so a code `screen` showed does not check out once the
  server runs a real sender, and `checkCode` answers with the transport that sent the code. Codes
  alive when a release with this change starts (at most ten minutes' worth) answer as wrong.
- **Encrypted** (AES-256-GCM under the lock key): the email, the number and the Facebook id in
  `account_way.locked`, the position in `member_position.locked`. One `bytea`: the key-version byte
  (`KEY_VERSION`, 1 now), a fresh 12-byte nonce, the ciphertext, the 16-byte tag. The kind is bound
  in as associated data (extra bytes the tag covers without being stored: `deshmap-lock:v1:<kind>`),
  so a locked email never opens as a position. `unlock()` exists and is tested, and nothing outside
  tests calls it: no screen, file or message reads a stored detail or position.
- **In clear**: only the masked form (`r•••@example.com`, `01•••••••89`) the member sees on `/me`,
  `made_by`, the area and "here" place ids, and times.
- Normal forms: an email trimmed, lower-cased, NFC (dots and plus-tags kept); a number as
  `+8801XXXXXXXXX` from `01…`, `8801…`, `+8801…`, Bangla or Latin digits; Facebook's app-scoped id as
  given (digits, no leading zero).
- The version byte is what lets the secret change later: a second secret would be version 2 and a
  script would re-make each row under it (not built). Until then **changing the key locks every
  member out of their email, number and Facebook ways** (no mark matches) and makes every locked
  value unreadable.

## Codes and the join proof

`code.ts`: six digits, ten minutes, five tries, a new one after 60 seconds. A new code replaces the
row. `requestCode` runs: sender set up → address valid → one transaction (the 60 seconds, the limits
per address `code:mark` and `code:mark:day`, then the day's count `… where sent < max returning`) →
the send, outside the transaction. A failed or refused send puts the previous code back and gives
back the counts; a send whose outcome is not known (a timeout after the request left) keeps the code
and its counts, answers `{ ok: true }`, and is counted in `code:not_known`. `requestCode` never reads
`app.account`, `account_way` or `refused_mark`. `checkCode` is one `update … tries = tries + 1 …
where tries < 5 returning`, a constant-time compare, then `delete … returning`, so five tries hold
under parallel guesses and a right code works once.

A right code (or Facebook's yes) for an unknown mark sets `dm_join` (httpOnly, SameSite Lax, 900 s,
signed with `DESHMAP_SESSION_KEY` under `join:v1`): way, mark, masked form, the locked detail and
`t`, what proved it (the code's transport, or `facebook`), never the detail in clear. A proof signed
before `t` existed is read as proved by `screen`, never as real. `join/finish` makes the account and its way in one transaction (no account
without a name), then signs in. The Facebook flow rides in the same cookie under its own purpose
(`join:facebook:v1`, 600 s: state, purpose, return path, the account for "add"). `/privacy` lists
`dm_join` only while the switch is on.

## Limits and daily stops

In `src/lib/contrib/limits.ts`:
- `code:ip` 10/h (asking for a code) and `code:check:ip` 30/10 min (checking one, and `way/add`), per
  network address.
- `code:mark` 3/15 min and `code:mark:day` 8/day: codes to one address. Defined in `limits.ts`,
  applied in `code.ts` `requestCode`, keyed by `<way>:<mark>`.
- `facebook:state` 1/day, keyed by the state: one return per Facebook sign-in.
- `pos:acct` 90/h (key = the account id, never a coordinate) and `pos:ip` 600/h (loose because of
  carrier NAT): `/api/auth/position` and `POST /api/auth/here`.
- `way:acct` 20/h, one bucket for adding and removing ways. `way/add` takes the hit before the code
  and gives it back (`giveBackHit`) for a blocked member, a way not set up and every code refusal, so
  wrong codes never stop a member removing a way.
- `auth:ip` (the existing 40/10 min): join, area, delete, Facebook, removing a way.
- `code:not_known` (in `code.ts`, a count, never a limit): sends whose outcome was not known, by way
  and sender, one window per Dhaka day.

**Daily stops.** `DESHMAP_SMS_DAILY_MAX` (5,000 when not set) and `DESHMAP_EMAIL_DAILY_MAX`
(20,000); `0` stops the way, a value that is not a number falls back to the default. The count is
kept per transport, so `file` and `screen` sends never count against a real sender, and moving a
way to another sender starts a new count that day. `GET /api/auth/ways` lists a stopped way under
`stopped`; the sheet shuts it and offers the others.

## Senders

`send/`: one file each plus one line in `SENDERS`; chosen by `DESHMAP_EMAIL_TRANSPORT` and
`DESHMAP_SMS_TRANSPORT`. A way is set up only when the contact key is valid and its sender's own
settings hold. A mobile sender that reaches a phone also needs a valid `DESHMAP_ORIGIN`: the text
ends with the line `@<host> #<code>` for WebOTP (the browser feature that lets Chrome on Android offer
the code from the text by itself; the sheet waits for it while on the code step and stops when a
digit is typed). Facebook is set up when `facebookConfig()` accepts `DESHMAP_FB_APP_ID` (digits) and
`DESHMAP_FB_APP_SECRET`.
- `file`: one JSON file per message in `DESHMAP_OUTBOX_DIR` (absolute; mode 600, the folder 0700;
  refused when group or others can read it). Only when `NODE_ENV` is not `production` or
  `DESHMAP_E2E=1`: never on the live site.
- `screen`: sends nothing and hands the code back (`shown`); the sheet prints it under "Preview: no
  message was sent" and keeps it in memory for that address for the code's ten minutes, so a "wait"
  answer still shows it. Set up, and sending, only while `previewGateOn()` (`DESHMAP_PREVIEW_KEY` not
  empty), whatever the transport setting says.
- `postmark`: `POST https://api.postmarkapp.com/email` with `DESHMAP_POSTMARK_TOKEN` (header) and
  `DESHMAP_EMAIL_FROM`, plain text, no tracking, 10 s. 422 with 300 or 406 = refused.
- `alphasms`: `POST https://api.sms.net.bd/sendsms`, form body with `DESHMAP_ALPHASMS_KEY` (never in
  an address or a header), `DESHMAP_ALPHASMS_SENDER` when set, 8 s. 416 and 420 = refused; a 200
  without `request_id` = not known. A failure logs one line with a reason word (`low_balance`,
  `not_authorised`, …), never the number or the code.
- `alphaBalance()` feeds the console: asked at most once a minute per process, 2 s for both asks
  together, `cache: 'no-store'`. It asks by POST (form body) first; only when that is answered with
  neither a balance nor "not authorised" it asks once by the documented `GET …/user/balance/?api_key=…`
  (which puts the key in an address). Low under 200 taka (`LOW_BALANCE_TAKA` in `counts.ts`). Which
  of the two the real service takes is not yet known.

## Screens

`src/components/join`. Words in the `join` namespace, which is not a client namespace: it travels in
the chunks that need it.
- `JoinButton` sits in three places, each only when `signupLive()` and nobody is signed in: the
  Feed (`feed-join` in `src/components/now/FeedPane.tsx`, words `now.join.*`), `/following`
  (`following-join`) and `/me` (in place of the passkey form). A tap imports `JoinSheetLazy` →
  `JoinSheet`, **one lazy chunk** with every step (`WaysStep`, `AddressStep`, `CodeStep`, `NameStep`,
  `AreaStep`, `AreaChooser`, `PasskeyOffer`, `FacebookButton`), the `join` words in both languages
  and `@simplewebauthn/browser`. `JoinSheetLazy` tries the chunk twice, then shows its own small
  dialog (`join-failed`, "Try again" / "Close", one history entry); that dialog is in the lazy feed,
  `/following` and `/me` chunks, not the map's first load.
- The sheet asks `GET /api/auth/ways` when it opens. `#join=` in the address opens it on that
  outcome; `#join=name` opens the name step only when the answer says `joining`. The lines under the
  title and the promise name only the ways set up (`waysWords`). A cancelled passkey prompt gets one
  neutral line naming the code ways; an unknown passkey its own line. On sign-in the sheet brings the
  device's follow list up to date from the account (`pullFollows`: sends what is waiting, else asks
  `GET /api/follow`). A 401 on the area step closes with the signed-out line, no passkey offer.
- `JoinReturn` (Feed and `/following`, signed in): removes any `#join=`; only `done` says "You are
  signed in."
- The position screens: `WhereIAm.tsx` ("Where I am now": one `getCurrentPosition` on the press,
  high accuracy, 20 s, `maximumAge` 30 s, posted once with `use: 'area'`; `PlacedArea` offers the
  union or pourashava one tap away), `HereToggle.tsx` ("Keep my area where I am", `role="switch"`; on
  and off only from the server's word, `hereOf` on the page or `turnHere`'s answer; imports
  `here-now.ts` on the first press), shared helpers in `position-client.ts`. The labels are
  `contrib.position.*` keys (Privacy names them), so inside the sheet `PositionWords.tsx` loads the
  `contrib` words in a chunk of their own. `AreaChooser.tsx` is the chooser (offered place, search,
  results, a slot for WhereIAm) that the sheet's `AreaStep` and `/me` both draw.
- On `/me`, signed in: `WaysPanel` (loaded with `next/dynamic`, server-rendered; `WayAdd` is its own
  chunk, fetched on the tap; "Add Facebook" is `FacebookButton purpose="add"`), the sections `me-area`
  (`AreaRow`: the area, Choose / Change loading `AreaChooser` on the press, `HereToggle`) and
  `me-position` (`PositionRow`: "stored, last sent …" or none, and "Delete it" →
  `DELETE /api/auth/position`), read with `areaOf`, `hereOf` and `positionInfo` (the time only, never
  the point), and `DeleteAccount` (first load; `DeleteAccountPanel` with its words is its own chunk).
- The map's start: `src/app/page.tsx`, only with the switch on, a session, an unblocked member and no
  place or work in the address, hands `startPlaceOf()` (the "here" place when on and set, else the
  area) to `HomeShell` as `signup.start`; it opens once per visit, so "Whole country" stays.

**The area from a position** (`position.ts`, `placeAtPoint`): the server, never the phone, finds the
place. The area is the upazila that holds the point, else the city corporation, else the upazila of
its union, else the district; the union (or pourashava) is answered to be offered one tap away. A
point outside the country, coarser than 2,000 m or more than ten minutes off the server's clock is
refused and nothing is stored. The lookup runs with parameter logging off for its transaction.

**"Here now" sender** (`here-now.ts`, its own chunk, about 1.4 KB): imported by `Panes` only when the
page's `signup.here` is set. It sends one low-power fix per opening, then only after 250 m and a
minute, only while the tab is visible and only where the position is already allowed (never a
prompt on opening). Stopping in every tab: turning "keep" off, deleting the position, signing out and
deleting the account first post the bare word `stop` on the `BroadcastChannel` `dm-here-stop`
(`here-stop.ts`; no position, no account id) and every tab of that browser stops at once. A
message reaches only one browser, so **just before every send, in every tab on every device, the
sender asks `GET /api/auth/here`** (no position in it); anything but `{ on: true }` (off, signed
out, 404, no answer) stops it and nothing is sent. It also asks before it reads a fix where
`BroadcastChannel` is missing, after the tab was hidden, or when three minutes passed since the last
read (`STALE_MS`, a phone asleep). A unit test fails if a new place in `src/components` ends the
session or the position without the stop.

## Deleting an account

`deleteAccount`, one transaction, after the follow lock: the account row goes, and with it (cascade)
its ways, position, passkeys, sessions and challenges; its follows (the `auto` one too) and the codes
on their way to its marks are deleted; its waiting items are withdrawn; its other items, their media
and the moderation log rows about them move to one new identity that no cookie holds (made only when
there is something to move); a blocked account's marks are first copied to `app.refused_mark`.
Correction requests, push subscriptions and the device's own block stay with the device. The screen
then clears the device's follow list and reloads `/me#account-deleted`.

## Console

`/admin`, switch on: `SignupCounts` (accounts by way today and in all, codes per way against its
stop, codes per sender, the preview notice, stopped ways, sender trouble: low balance, key refused,
balance not known, sends not known today). Numbers only; no address, number, mark or coordinate.

## Tests

`pnpm test:e2e` runs `e2e/net2-off.spec.ts` with `DESHMAP_NET_SIGNUP=off` (every address 404, no Join
button) and skips the other `net2-*`. `E2E_NET2=1` turns both network switches on and runs only
`e2e/net2-*.spec.ts` but `net2-off`, against a server with: a contact key made at random per run,
email by `file` (outbox `test-results/net2-outbox`, `DESHMAP_E2E=1` so it works under `E2E_PROD=1`),
mobile by `screen` (the e2e server always has a preview key), and a fake Facebook
(`e2e/fake-facebook.mjs`, 127.0.0.1, port `E2E_FB_PORT`, default `E2E_PORT + 500`, random app id and
secret) behind `DESHMAP_FB_DIALOG_URL` / `DESHMAP_FB_GRAPH_URL`.

Specs share the live `app` schema: each sends its own `x-real-ip` and `x-forwarded-for` from
203.0.113.0/24 or 198.51.100.0/24, makes `e2e…` accounts with `@example.com` addresses and random
numbers, and removes only its own rows (`cleanSignup`). **No test writes, resets or deletes a row of
`app.send_count`, and none asserts a total from it**: a send through the e2e server adds one under
`file` or `screen`, as a real send would. The daily stop is proved in
`src/lib/auth/code.int.test.ts` on `deshmap_test`. A server already on the port is reused with
whatever settings it had: stop it between normal and `E2E_NET2=1` runs.

`e2e/net2-me-budget.spec.ts` (production build only, desktop, under `E2E_NET2=1`) measures `/me`'s
first-load JS as `e2e/map-budget.spec.ts` measures `/`: signed out at most `ME_SIGNED_OUT_KB` (168),
a member at most `ME_MEMBER_KB` (175). Both numbers are placeholders until the gate's build sets them.

## Switching sign-up on and off (operator)

Before turning it on:
1. `DESHMAP_CONTACT_KEY` is set (64 hex: `openssl rand -hex 32`) and **a copy is kept off the
   server, apart from the database backups**. The nightly backup holds the `app` schema and the
   photos, not the settings file. A dump without the key shows nobody's email, number, Facebook id
   or position and cannot sign anyone in by those ways; a dump with the key can be read. Never store
   them together, and never change the key once members exist ("Marks and locked values").
2. Migration 161 is applied (it is, on `deshmap`).
3. `DESHMAP_ORIGIN` is the site's public address (texts and Facebook need it).
4. At least one way is set up, else the switch shows nothing (`signupLive()` is false) and `/me`
   keeps the passkey form. Until the owner's accounts exist, the private preview uses the `screen`
   sender for both ways (`DESHMAP_EMAIL_TRANSPORT=screen`, `DESHMAP_SMS_TRANSPORT=screen`). It works
   only while `DESHMAP_PREVIEW_KEY` is set: when the gate comes off, a way left on `screen` is simply
   not set up. Never `file` on the live site (it refuses in a production build anyway).
5. The build has the position screens ("Where I am now", "Keep my area where I am"): Privacy names
   those buttons, so the switch must never go on in a build without them.

On: add `DESHMAP_NET_SIGNUP=on` to the settings file and restart `deshmap-web` (the switch is read
per request; no build). Off: delete the line and restart. Off hides every address and screen;
accounts, ways and positions already stored stay in `app`, and members who also have a passkey can
still sign in with it.

What the owner supplies later, and where it goes (the settings file, then a restart; each way lights
up by itself):

| Value | Setting | Notes |
|---|---|---|
| Postmark server token, sender address on the DeshMap domain | `DESHMAP_POSTMARK_TOKEN`, `DESHMAP_EMAIL_FROM`, `DESHMAP_EMAIL_TRANSPORT=postmark` | the sender address must be confirmed in Postmark |
| Alpha SMS key (sms.net.bd), sender id if one is granted | `DESHMAP_ALPHASMS_KEY`, `DESHMAP_ALPHASMS_SENDER`, `DESHMAP_SMS_TRANSPORT=alphasms` | needs `DESHMAP_ORIGIN`; check the balance call and delivery to all four operators first |
| Facebook app id and secret | `DESHMAP_FB_APP_ID`, `DESHMAP_FB_APP_SECRET` | needs `DESHMAP_ORIGIN` set to the public address. In Facebook's app settings: the one valid OAuth redirect URI `<DESHMAP_ORIGIN>/auth/facebook/callback`, exactly; a Privacy address (`/privacy`), a Terms address (`/terms`) and a data-deletion instructions address (`/privacy#delete-account`), all of which anyone must be able to open, so outside the preview gate (the owner's word) before the app goes live |
| Daily stops, if not the defaults | `DESHMAP_SMS_DAILY_MAX`, `DESHMAP_EMAIL_DAILY_MAX` | |

**Proved against fakes only.** Postmark and Alpha SMS were tested with a fake `fetch` and Facebook
with the fake server; none of the three real services has been called. Each way must be tried once
on a real phone and account before it is trusted.

## Before the gate is lifted (operator and later cards)

**Ways proved only by a claim (C16 A1).** Before `DESHMAP_PREVIEW_KEY` is removed, count the email
and number ways that were never proved by their holder, and the accounts that hang on them. Read
only (Facebook rows are left out: Facebook proved them, whatever the column says):

```
docker exec deshmap-pg psql -U deshmap -d deshmap -c "set default_transaction_read_only = on" -c "
  select way, coalesce(proved_by, 'nothing recorded') as proved_by, count(*) as ways, count(distinct account_id) as accounts
    from app.account_way where way <> 'facebook' and (proved_by is null or proved_by in ('screen', 'file'))
   group by 1, 2 order by 1, 2" -c "
  select count(distinct account_id) as accounts_in_all
    from app.account_way where way <> 'facebook' and (proved_by is null or proved_by in ('screen', 'file'))"
```

These ways keep working until the real holder of the address proves it with a real code; then
they fall away one at a time, as described above. Nothing has to be deleted by hand. **But the real
preview members (the owner, the testers) joined by `screen` too, so their own ways are such
claims.** Tell the owner the count together with this step:

1. Right after a real sender is switched on for a way (`DESHMAP_SMS_TRANSPORT=alphasms` or
   `DESHMAP_EMAIL_TRANSPORT=postmark`, then a restart), every preview member who wants to keep their
   account must, **while still signed in**, open "My page" and add the same address or number again.
   The real code then upgrades their way in place (`addWay`), and the account is kept.
2. Anyone who does not, and later signs in by a real code while signed out, gets a **new, empty
   account**: their way is taken back from the old one. A passkey on the old account does not save
   it, because the address now belongs to the new account. The old account's name, area, follows and
   contributions stay on an account that nobody can sign in to (or that only its passkey reaches,
   without that address).
3. **Never switch a way back to `screen` or `file` once a real sender has carried codes for it.** A
   code that only claims never signs in to a way that was really proved: `code/check` answers it as a
   code that is gone. So members whose ways were really proved could not sign in by that way until
   the real sender is back.

**Found by the whole-step review (25 Dec 2026), built in a later card before the public opening or
before a real sender is switched on:**
1. (M2) An outsider can lock a person out of code sign-in: spend their per-address limit, and spoil
   each code with wrong guesses. Bind a code to the browser that asked for it (a random cookie, its
   hash on the code row; a check from another browser answers like a wrong code and touches nothing),
   and key most of the send allowance by address plus browser.
2. (M3) Per-network-address limits are cheap to pass with IPv6 (they are per /64). Also limit per
   /56 and /48, cap wrong tries per address per day across codes, and put a challenge on
   `code/send` before a real sender is switched on.
3. (M1, the rest) "Sign out everywhere" on `/me`; removing a way ends the sessions made by it: a
   way taken back ends its account's sessions, but a member has no button for it.
4. (m1) The join proof is a 15-minute bearer sign-in that works again if copied: make it one-use and
   tie it to the device identity.
5. (m2) `__Host-` cookie names for the session, the join proof and the Facebook flow, so a sibling
   subdomain cannot set them (signs every member out once).
6. (m3) The lock binds a value to its row (the mark, or the account id), not only to its kind, before
   anything is built that unlocks one: today a row's locked value could be swapped with another's.
7. (m4) A mobile number the operator hands on to a new person brings them into the old account: say
   so in Privacy, and offer item 3.
8. A blocked member can sign in by a code but not by Facebook: make them agree (PLAN §2 p says a
   blocked account still signs in and reads).
9. Cloudflare's cache rules were not checked by the review: check that nothing under `/me`, `/` for
   a member, or `/api/auth/` is ever cached at the edge.
10. (Accepted for now, C16 review) A blocked member whose way was only claimed in the preview gets a
    fresh, unblocked account when the address is really proved: the way is taken back from the
    blocked account like any other. Only blocks made during the preview are affected, and the
    moderator can block the new account again.

The deploy refuses settings that carry `DESHMAP_E2E` (it would turn on the file sender and the
loopback Facebook test hosts on the live site).

## Known, not built

- With sign-up on, `/me` offers a new person the Join sheet only: making an account by a name plus a
  passkey is no longer offered (signing in with an existing passkey is the sheet's last option, and
  a member can add a passkey).
- The Terms and `checkPublicName` reserve DeshMap, moderator and admin, not the names of offices or
  officials.
- A signed-in member can make a second account through the join addresses (the sheet is not offered
  to a signed-in member, but the addresses do not refuse); the browser is then switched to that
  account.
- A blocked account whose marks are not refused still signs in by a code (`code/check`), as by a
  passkey; Facebook's callback refuses it. Only deleting it refuses its ways.
- Alpha SMS reasons are not stored by day; the console shows only the balance and the sends not
  known.
- Another device of the same member is not told at once that "keep" was turned off elsewhere: its
  sender learns it from `GET /api/auth/here` at its next due send (at most a minute later) and stops
  without sending. Until then it may read a fix on the phone; nothing leaves the phone.
- `/me` has its own budget test (`net2-me-budget.spec.ts`), with placeholder limits until the gate.
- Settled since the first docs: a sign-in in the sheet on `/following` now shows the account's list
  at once (`pullFollows`).
