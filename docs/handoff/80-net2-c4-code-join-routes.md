# 80 — Network step 2, card C4: code and join addresses

Card `docs/specs/network-2-sign-up/cards/04-code-join-routes.md` (PLAN "C4"). Branch
`net2-c4-code-join-routes`, cut from `net2-step`. Checks made true: B10 (no enumeration), B11
(limits), B28 (other sites refused, per-IP limits, wrong codes counted on the server, no code logged).

## What was built

- `src/app/api/auth/ways/route.ts` — GET.
- `src/app/api/auth/code/send/route.ts`, `code/check/route.ts`, `join/finish/route.ts`,
  `area/route.ts` — POST. All five: switch `DESHMAP_NET_SIGNUP` off → 404 (POST-only addresses answer
  a GET with Next's 405 either way; `net2-off` checks POST).
- `docs/SPEC.md` §8: only the sign-in sentence (ruling 17: code by email or mobile, Facebook, or
  passkey; any one is enough; passkey stays as an extra; email/number/Facebook shown to nobody, kept
  locked).
- `e2e/net2-codes.spec.ts` — request-level, 13 tests (desktop project only; see Decisions).

Every POST runs in this order: switch → same origin + per-IP limit (`guardWrite`) → own page
(`isOwnPageRequest`) → body (`readJson`, zod `.strict()`) → the work. Every refusal is problem JSON
`{ type, title, status, detail?, ...extra }`, `content-type: application/problem+json`, `no-store`.

## The addresses, for the join sheet (C6)

Answers common to all POSTs (the screen shows one plain "try again later / reload" line for these):

| Answer | When | Screen |
|---|---|---|
| 404 `not_found` | switch off | hide sign-up (should not happen: page gets the switch) |
| 403 `forbidden` | other origin / not same-site | nothing to show; bug or attack |
| 403 `not_own_page` | `sec-fetch-site` not same-origin | as above |
| 429 `rate_limited` `{retryAfter}` + `retry-after` header | per-IP limit (see each) | "too many tries from this network, wait N min" |
| 400 `bad_request` `{issues}` / 413 `payload_too_large` | body not JSON / wrong shape / too big | bug: show generic error |

### GET `/api/auth/ways`

No body. Own pages only (proxy: other callers 403 `forbidden`).
- 200 `{ ways: ('mobile'|'email'|'facebook')[], stopped: ('mobile'|'email')[], signedIn: boolean }`.
  `ways` = set up on this server, in sheet order. `stopped` = code ways at today's daily stop
  (subset of `ways`). Screen: offer `ways`, grey out `stopped` ones with "not available today, try
  another way"; if `signedIn`, do not show the sheet.

### POST `/api/auth/code/send` — per-IP `code:ip` 10/hour

Body `{ "way": "email" | "mobile", "to": string (≤320) }`. Mobile accepts Bangla or Latin digits,
`+88`/`88`/`0` forms; email any case and spaces around.
- 200 `{ ok: true }` — sent (email). 200 `{ ok: true, shown: "123456" }` — only with the preview
  `screen` SMS sender: the screen shows the code in the sheet ("preview: your code is …"). Screen in
  both: go to the code step "we sent a code to …". **Same answer whether or not the address has an
  account, or is refused** — the screen must never say "welcome back" here.
- 422 `invalid` — not an email / not a Bangladesh mobile. Screen: "check the address/number".
- 400 `not_set_up` — this way is not set up here. Screen: hide the way (re-read `ways`).
- 429 `wait` `{retryAfter}` + header — a code was sent to this address under a minute ago. Screen:
  "a code was just sent; send again in N s" (disable resend for N s; stay on the code step).
- 429 `limited` `{retryAfter}` + header — this address has had its codes (3 per 15 min, 8 a day).
  Screen: "too many codes for this address, try again in N min / tomorrow".
- 503 `stopped` `{open: way[]}` — this way is at today's stop. Screen: "not available today", offer
  the ways in `open` (may be empty: "try tomorrow").
- 502 `failed` — the sender failed. Screen: "could not send, try again".
No cookies set.

### POST `/api/auth/code/check` — per-IP `code:check:ip` 30 / 10 min

Body `{ "way": "email" | "mobile", "to": string, "code": string (≤40) }`. `to` as typed in send
(normalised the same way); code in Bangla or Latin digits.
Cookies: `dm_id` (device identity, httpOnly) is set on every call that passes the guards, for
everyone alike.
- 400 `wrong_code` `{triesLeft: 4..0}` — same for every address. Screen: "wrong code, N tries left";
  at 0: "no tries left, send a new code".
- 410 `code_gone` — no live code (never sent, expired after 10 min, used, or five wrong tries; the
  sixth try fails even with the right code). Screen: "this code no longer works, send a new one".
- 422 `invalid` — address or code not well formed. 400 `not_set_up` — as in send.
- 200 `{ ok: true, next: "signed_in" }` + `dm_session` (httpOnly) — a member: signed in, dm_join
  cleared. Screen: close the sheet, refresh (`router.refresh()`), "signed in".
- 200 `{ ok: true, next: "name" }` + `dm_join` (httpOnly, Lax, 15 min) — a new address. Screen: the
  name step, then POST `join/finish`.
- 403 `refused` — the address belongs to a refused mark (blocked/deleted, B20), told only now,
  after the proof. No cookie but `dm_id`. Screen: "this address cannot be used on DeshMap" (no
  reason).
- 429 `rate_limited` — also when this network address made too many new device identities.

### POST `/api/auth/join/finish` — per-IP `auth:ip` 40 / 10 min

Body `{ "name": string (≤400) }`; the proof comes from the `dm_join` cookie.
- 201 `{ ok: true, created: true, displayName }` + `dm_session`, `dm_join` cleared. Screen: welcome,
  then the area step (POST `area`), then close.
- 200 `{ ok: true, created: false, displayName }` + `dm_session` — the account of this proof exists
  already (second tab, retry after a failure); signed in to it, `displayName` is the stored name, not
  the one sent. Screen: "signed in as <displayName>", close (area step optional).
- 401 `no_proof` — no or expired `dm_join`. Screen: back to the first step ("start again").
- 422 `name_empty` | `name_too_short` | `name_too_long` | `name_reserved` — from `checkPublicName`.
  Screen: the matching line under the name field; stay on the name step.
- 403 `refused` — the mark was refused between check and finish; `dm_join` cleared. Screen as in check.
- 409 `try_again` — the way was taken by another account that cannot be found (should not happen).
  Screen: "try again".

### POST `/api/auth/area` — per-IP `auth:ip`

Body `{ "placeId": string (≤64) | null }`. Signed-in members only.
- 200 `{ ok: true, area: { placeId, tier, … } | null, followed: boolean }` — set (and followed, unless
  already followed or at the 200 cap: `followed: false`) or cleared (`null`, follow kept). Screen:
  show the area as chosen; with `followed`, "you now follow <place>".
- 422 `not_a_place` — a division, the country, unknown or junk. Screen: "choose a district, upazila
  or union".
- 401 `signed_out` — no session (or the account is gone). Screen: open the sheet.
- 403 `blocked` — the account is blocked. Screen: "this account cannot do this".
No cookies (but `dm_id` if the device had none).

## Decisions

- **The device identity before the code is used** (`code/check`, `join/finish`): `identityOrRefusal`
  runs before `checkCode` / `createAccountByWay`, so the new-identity limit can never refuse after a
  code was spent or an account made, and every caller of check gets `dm_id` alike (no cookie
  difference between known and unknown).
- **`finishSignIn` is not in the account's transaction** (PLAN says "account + way + session in one
  transaction" — deviation). The account and its way are made in one transaction
  (`createAccountByWay`), so no nameless or half-made account exists; signing in opens its own. If it
  fails after the account is made, `dm_join` is still valid and `join/finish` again answers 200
  `created: false` and signs in (tested); a fresh code also signs in. Nobody is locked out and the
  address is never blocked.
- **Refused is told only after the right code** (B20): send never reads accounts or refused marks
  (C2 tested); check looks up `isRefusedMark` then `accountByMark` only on a right code.
- **A blocked account whose mark is not refused** signs in on the right code, as a passkey sign-in
  does (`accountByMark` gives `blocked`; the writing addresses refuse it). If blocking should stop
  sign-in, it belongs in C1's refused marks, not here.
- **Invalid detail or code → 422 `invalid`** in both send and check (not 400), so the screen can tell
  "check what you typed" from a bug.
- **Tests run on the desktop project only**: they are requests and share one made-up network
  address (203.0.113.144).
- **A send whose outcome is not known** (fix round): the senders answer `{ ok: false, why:
  'not_known' }` (`SendResult` in `send/index.ts`; Alpha SMS adds `reason: 'timeout'`) when their
  time ran out after the request left, also when a 200's body did not come in time; a refused
  connection or an error answer stays `failed`. `requestCode` keeps that code and its counts and
  answers `{ ok: true }`, since the message may still arrive; whoever gets nothing asks again after
  the 60 seconds.
- **Timing class**: same code path for known/unknown/refused in send (no account read); the e2e test
  checks body, status, content type, cache header and cookie names, not timing.

## Checks, and how known

- `E2E_NET2=1 E2E_PORT=3244 pnpm test:e2e e2e/net2-codes.spec.ts`: 13 passed, 13 skipped (phone).
  Seen failing first with the routes moved aside (HTML 404 instead of JSON). Fix round (port 3243,
  `--project=desktop`): 14 passed (daily-stop test removed; parallel finishes and a proof whose
  address was taken after the check added).
- Fix round: `pnpm vitest run src/lib/auth src/app/api/auth` 123 passed; `code.int.test.ts` 33
  passed (not known kept and checked out, by Postmark and Alpha SMS; failed undone; undo never
  touches a newer code, seen failing with the `code_hash` condition removed).
- `E2E_PORT=3244 pnpm test:e2e e2e/net2-off.spec.ts` (switch off): 12 passed — every new address 404.
- `pnpm typecheck`, `pnpm lint`: clean.
- After the runs: no `e2e joiner` accounts, no `e2e refused` marks, no `login_code` rows left.

## Not done / to know

- **Live `app.send_count`**: no test writes it any more (fix round; rule in `cards/00-waves.md`).
  Its rows of 25 December hold test counts only (one early run had set the `mobile/screen` row by
  hand; it was left as it is). The stop is proved in `code.int.test.ts` (test database) and the
  answers in `src/app/api/auth/code/send/route.test.ts` and `ways/route.test.ts`, engine mocked.
- No migration, no schema change needed.
- No screen (C6). No Facebook addresses (C10a).
- **For the next cards (accepted):** (a) a signed-in member who checks a code for a new address and
  finishes makes a second account and is switched to it: allowed, as the join sheet is not offered
  to a signed-in member (`ways.signedIn`). (b) `wrong_code` against `code_gone` tells whether a code
  was recently asked for an address, not whether an account exists.

## Reviewer, try first

1. Send to a known, an unknown and a refused address by `file` and `screen`: compare whole answers.
2. Five wrong codes then the right one → 410; and `wait`/`limited` per address.
3. `join/finish` twice with the same `dm_join` → 201 then 200 `created: false`, one account.
4. Any POST without `sec-fetch-site: same-origin` or with another origin → 403, nothing written.

Tokens used: about 140k.
