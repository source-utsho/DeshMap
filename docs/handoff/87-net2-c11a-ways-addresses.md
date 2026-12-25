# 87 — Network step 2, card C11 part a: the ways addresses

Card `docs/specs/network-2-sign-up/cards/11-account-page.md`, part **a** (`cards/00-waves.md`):
everything of C11 with no screen. Branch `net2-c11a-ways-addresses`, cut from `net2-step`, with
`net2-step` merged in before the last push. Server half of B17, B18, B29 and B13 (rename); B34 is
C8a's address and C11c's row, nothing of it is here.

## What was built

- `POST /api/auth/way/add` (new, `src/app/api/auth/way/add/route.ts`): a signed-in member adds an
  email or a mobile number with a code.
- `DELETE /api/auth/way/[id]` (new, `src/app/api/auth/way/[id]/route.ts`): removes one way; never
  the last way in.
- `removePasskey` (`src/lib/auth/accounts.ts`): "the last way" (PLAN §2 o). It now locks the
  `app.account` row first (as `removeWay` does), then counts passkeys + ways; a passkey goes only
  while that is ≥ 2. Accounts with no way rows are answered as before (one passkey stays, two can
  lose one). This settles the C1 review note: removing a passkey and removing a way at the same
  moment can never take an account to zero.
- `DELETE /api/auth/passkeys/[id]`: answer unchanged (`last_passkey`), now only when no other passkey
  and no way is left; comment updated.
- `PATCH /api/auth/account`: `checkPublicName` while `DESHMAP_NET_SIGNUP=on` (refusal
  `name_reserved`); `checkDisplayName` as before with the switch off.
- Tests: `src/lib/auth/last-way.int.test.ts` (new, 10 tests) and `e2e/net2-ways-request.spec.ts`
  (new, 11 tests × 2 projects).

## The addresses, for parts b and c

All answers are JSON; refusals are problem details `{ type, title, status, … }`, switch on `type`.
Every one is 404 with the switch off (before anything else, so `net2-off` stays green). Requests
need the page's own origin (`guardWrite`); a cross-site request is 403 `forbidden`; too many from
one network address is 429 `rate_limited` with `retryAfter` (seconds).

### `POST /api/auth/way/add`

Request: `{ way: 'email' | 'mobile', to: string, code: string }` (strict: no other key; `to` as
typed, `01…` or `+8801…` or an email; `code` as typed, Bangla digits and spaces are fine). The code
is asked for first with C4's `POST /api/auth/code/send` `{ way, to }`, exactly as at sign-up. Do
**not** use `code/check` for adding: for a known address it signs the browser in to that account.
Limit: `code:check:ip` (30 in 10 min), shared with `code/check`.

| Status | Body | Screen should |
|---|---|---|
| 201 | `{ ok: true, way: { wayId, way, masked, createdAt, lastUsedAt } }` | add the row (masked) to the list, close the add form |
| 400 `bad_request` | body not JSON / wrong shape / `way: 'facebook'` | a bug of the screen: generic "try again" |
| 401 `signed_out` | — | open the sheet to sign in |
| 403 `blocked` | — | "Your account cannot change this now" (blocked: changes nothing; the code is not used up) |
| 403 `forbidden` | — | generic error |
| 409 `not_set_up` | that way has no sender now | hide that way; say it is not available now |
| 422 `invalid` | the address or the code is not in a right shape (not a try) | the field's own line ("check the number / the 6 digits") |
| 422 `wrong_code` | `{ …, triesLeft }` | "Wrong code", with tries left; at 0 offer "send a new code" |
| 410 `code_gone` | no code, ended (10 min), out of tries, or already used | "This code no longer works", offer "send a new code" |
| 409 `way_taken` | the address belongs to another account, **or** it is refused (B20) | SPEC §5 "Way already used": "এটি দিয়ে আগে থেকেই একটি অ্যাকাউন্ট আছে। সেটি দিয়ে ঢুকুন।" / "An account already uses this. Sign in with it instead." |
| 409 `already_added` | the address is already one of this account's ways | "This is already one of your ways" (the code is used up) |
| 409 `too_many_ways` | the account has `MAX_WAYS` (5) ways | "At most 5"; better: hide "Add" at 5 (the screen has the list) |
| 429 `rate_limited` | `{ retryAfter }` | "Too many tries, wait {n}" |

Facebook is not added here: C10's `facebook/start` with the purpose "add" and its callback
(`#join=taken`) do that.

### `DELETE /api/auth/way/<wayId>`

`wayId` from `waysOf` / the 201 above. No body. Limit `auth:ip`.

| Status | Body | Screen should |
|---|---|---|
| 204 | none | remove the row |
| 401 `signed_out` | — | open the sheet |
| 403 `blocked` | — | as above |
| 404 `not_found` | not a way of this account (another's, gone, or not a positive integer) | refresh the list |
| 409 `last_way` | passkeys + ways would fall below 1 | "This is your only way to sign in; add another first". Better: no remove button when passkeys + ways = 1 |

### `DELETE /api/auth/passkeys/<credentialId>` (changed rule, same answers)

204 removed; 401; 404; 409 `last_passkey` only when it is the last way in (no other passkey, no
contact way). `AccountPanel` maps `last_passkey` to `contrib.me.passkey.last` ("This is your only
passkey; add another before removing it."): **part b should change those words** (bn + en) to the
"last way" sense, e.g. "This is your only way to sign in; add another before removing it.", since an
added number or email now also counts.

### `PATCH /api/auth/account` (changed)

Request `{ displayName }`. 200 `{ ok: true, displayName }`; 422 `name_empty` / `name_too_short` /
`name_too_long` as before; new 422 `name_reserved` (switch on only): SPEC B13's plain line, e.g.
"This name cannot be used: it looks like DeshMap's own." (bn + en, part b's words).

## Decisions

1. **`way/add` takes `{ way, to, code }` and checks the code itself** (PLAN §4 decides this, so the
   brief's `dm_join` route did not apply). It is also the only safe shape: C4's `code/check` signs a
   known address in, so a member proving another account's address there would be switched to that
   account instead of hearing "sign in with it instead". No change to C2's join proof was needed.
2. **A refused mark answers `way_taken`, like a taken one.** The person has proved the address with
   the right code, so B10 is not at stake; but "refused" would tell a member that a moderator's
   block on a deleted account holds this address. "Sign in with it instead" then leads to
   `join/finish`, which refuses a refused mark with its own plain line (PLAN §2 e, p).
3. **Before the right code, every answer is about the code alone.** A wrong code for another
   account's address and for an address nobody has give equal bodies (tested).
4. **Checked before the code is used:** signed in, not blocked, the way set up. A blocked member's
   try leaves the code working (tested). `too_many` and `already_added` are found after the code
   (inside `addWay`, under the account lock); the screen should hide "Add" at 5.
5. **`removePasskey` does not refuse a blocked account**, as before. PLAN §2 o's "a blocked account
   can neither add nor remove a way" is held for contact ways (`removeWay`, `addWay`, the routes);
   passkeys are unchanged to keep today's behaviour exact. Say if passkeys should follow.
6. **Lock order** is the same in `removeWay` and `removePasskey` (account row, then the counts), so
   the two cannot deadlock. `removePasskey` no longer takes `for update` on the passkey rows: the
   account lock covers them.
7. **Statuses** are mine (C4 was not pushed when I built): 422 `wrong_code` with `triesLeft`,
   410 `code_gone`, 422 `invalid`, 409 `not_set_up`. If C4's `code/check` chose others, the
   orchestrator should align the two (one screen component reads both).

## Checks, and how known

- `pnpm vitest run --config vitest.int.config.ts src/lib/auth`: 6 files, 68 passed (after the
  merge: `last-way` + `auth` 15 passed). `last-way.int.test.ts`: one/two passkeys with no way as
  before; passkey + way either order; another account's passkey not found; **in parallel** (an
  8-connection client): passkey and the only way removed at once, 12 rounds, exactly one goes each
  time; two passkeys at once; two ways at once; adding a number with a code to an account made by
  passkey, then dropping the passkey (B29); another account's address is `way_taken` only after the
  right code, the code then used up. With the account lock taken out of `removePasskey` (tried by
  hand, put back), the two parallel passkey tests fail: they test the lock.
- `E2E_NET2=1 E2E_PORT=3247 pnpm test:e2e e2e/net2-ways-request.spec.ts`: 22 passed (phone and
  desktop), before and after the merge. Every row of the tables above except 429 and `not_set_up`.
- `E2E_PORT=3247 pnpm test:e2e e2e/net2-off.spec.ts e2e/auth-passkey.spec.ts` (switch off): 17
  passed, 1 skipped (as before).
- `pnpm vitest run src/lib/auth src/lib/contrib/rules.test.ts`: 141 passed. `pnpm typecheck` clean,
  eslint on the touched files clean.
- Live `app` rows: the spec makes its own `e2e…` accounts, `@example.com` addresses and random
  numbers, `e2e-ways-…` passkeys, network addresses 198.51.100.140–195, and removes them
  (`cleanSignup`); checked after the run: no `e2e-ways-` passkey or `e2e refused` mark left. The two
  owner accounts were not touched. Their case (passkeys, no ways) is the "as before" case above.

## Not done

- No screen (`WaysPanel`, `/me`, `AccountPanel`, area row, position row): parts b and c.
- `docs/SPEC.md` §8 not changed (C4 and C8a are editing it). The sentence at the end of the
  "Contributions" paragraph, "The last passkey of an account cannot be removed.", should become:
  "The last way in of an account cannot be removed: its passkeys and its email addresses, mobile
  numbers and Facebook identity are counted together. A way is added only after a code sent to it
  (or Facebook's screen), and one that belongs to another account is refused with 'sign in with it
  instead', said only after that proof." Part b adds it.
- `docs/ARCHITECTURE.md` route list: the two new addresses (C14's docs card).
- No 429 or `not_set_up` test at request level (the limit is `guardWrite`'s, tested elsewhere; the
  e2e server has both code ways set up).
- PLAN §9 token row not filled (PLAN is not in my Touch list).

## For the reviewer: try first

1. The parallel tests in `last-way.int.test.ts`, and the `for update` on `app.account` in
   `removePasskey` (take it out: they fail).
2. `way/add` with another account's address: wrong code vs an unknown address's wrong code (same
   body), then the right code (409 `way_taken`), then a refused mark (same body as taken).
3. An account with two passkeys and no ways (the owner's case): remove one (204), the other (409
   `last_passkey`).

## Tokens

About 120k (builder, one context window).
