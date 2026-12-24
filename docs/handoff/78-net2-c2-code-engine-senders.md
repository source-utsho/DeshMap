# 78 — Network step 2, card C2: code engine and senders

Card `docs/specs/network-2-sign-up/cards/02-code-engine-senders.md` (PLAN "C2"). Branch
`net2-c2-code-engine-senders`, cut from `net2-step`. Checks made true: B9 (the code's rules, also
under parallel tries) and B12 (the words of the text and the email). Also holds B10's "sending
never reads an account", B11's limits per address and the daily stop, B28's "no code in a log" and
B33's preview sender. Nothing a visitor can reach: no route, page or component (C4 adds the routes).

## What was built

- `src/lib/auth/send/` — the senders and the choice of sender:
  - `index.ts` (server-only): the `Sender` shape, `SENDERS`, `transportOf`, `senderFor`,
    `waysSetUp`, `signupLive`.
  - `file.ts`: one JSON file per message in `DESHMAP_OUTBOX_DIR` (absolute only), mode 600, named
    `<15-digit ms>-<hex>.json`, body `{ way, to, subject?, text, at }` (what `testing/e2e.ts`
    `readOutbox` reads). No `code` field.
  - `screen.ts`: hands the code back as `shown`; set up and sending only while `previewGateOn()`.
  - `postmark.ts`: POST to `https://api.postmarkapp.com/email`, `X-Postmark-Server-Token`, body
    `From, To, Subject, TextBody, TrackOpens:false, TrackLinks:"None"`, 10 s timeout. Proved
    against a fake `fetch` only.
  - `message.ts`: the text, the bn + en email, `codeMessage`, `oneSmsSegment`, `smsHost`.
- `src/lib/auth/code.ts` (server-only): `requestCode`, `checkCode`, `stoppedWays`,
  `pruneLoginCodes`, and the pure rules (`newCode`, `codeHash`, `normaliseCode`, `dailyMax`).
- `src/lib/auth/join-proof.ts` (server-only): the `dm_join` cookie, pure value/read plus the three
  route helpers.
- `src/lib/auth/finish.ts` (server-only): `finishSignIn`.
- `src/lib/security/gate.ts`: `previewGateOn(env)`.
- `src/lib/contrib/limits.ts`: `codeIp` (10 in 3,600 s), `codeCheckIp` (30 in 600 s), `codeMark`
  (3 in 900 s), `codeMarkDay` (8 in 86,400 s).
- `src/lib/legal/facts.ts`: `CookieKey` gains `join`; `JOIN_COOKIE_FACT`; `cookiesListed(signup)`.
  `src/app/privacy/page.tsx` lists `cookiesListed()`; `content.ts` has the `join` row in bn and en.
- `worker/jobs/housekeeping.ts`: deletes codes a day past their end; the report gains `loginCodes`.

Not built (other cards): the routes and their limits per network address (C4), the text sender
`alphasms` (C5), the screens (C6 on), Facebook (C10). No migration: 161 already has every table
this card needed, and none was changed.

## Names later cards import

`src/lib/auth/send/index.ts`
- `type Env`, `type CodeWay` (`'email' | 'mobile'`): the settings shape and the ways a code goes by.
- `type OutMessage` `{ way, to, subject?, text, code }`: one message to a sender.
- `type SendResult`: `{ ok: true, id, shown? } | { ok: false, why: 'refused' | 'failed' }`.
- `type SendDeps` `{ env, now, fetch }` and `interface Sender` `{ transport, ways, setUp(env), send(message, deps) }`.
- `SENDERS`: every sender. **C5 adds its sender here: one file plus one line.**
- `transportOf(way, env)`: the trimmed, lower-cased `DESHMAP_EMAIL_TRANSPORT` / `DESHMAP_SMS_TRANSPORT`.
- `senderFor(way, env)`: the way's sender when the contact key is valid and the sender is set up, else null.
- `waysSetUp(env)`: the ways set up, in the sheet's order `mobile, email, facebook` (for `GET /api/auth/ways`).
- `signupLive(env)`: `netSignup() && waysSetUp().length > 0` (for `page.tsx`, `/me`, `/following`).

`src/lib/auth/send/{file,screen,postmark}.ts`: `fileSender`, `screenSender`, `postmarkSender`, `POSTMARK_URL`.

`src/lib/auth/send/message.ts`
- `codeText(code, host)`: the text message.
- `codeEmail(code)`: `{ subject, text }`, bn then en.
- `codeMessage(way, to, code, env)`: the `OutMessage` for a way.
- `oneSmsSegment(text)`: GSM basic letters and at most 160 (for C5's test).
- `smsHost(origin)`: the host on the text's last line.

`src/lib/auth/code.ts`
- `CODE_DIGITS`, `CODE_TTL_SEC` (600), `CODE_MAX_TRIES` (5), `CODE_RESEND_SEC` (60).
- `type CodeContext` `{ db?, now?, env?, keys?, fetch? }`: every argument has a default; tests pass the clock.
- `requestCode(way, to, ctx)`: returns `RequestResult`, which is one of:
  - `{ ok: true, shown? }`;
  - `not_set_up` / `invalid` / `failed`;
  - `wait` / `limited` with `retryAfterSec`;
  - `stopped` with `open` (the set-up ways still open, Facebook included).
- `checkCode(way, to, code, ctx)`: returns `CheckResult`, which is one of:
  - `{ ok: true, sealed }` (the `SealedDetail`, for `accountByMark` or the join proof);
  - `not_set_up` / `invalid` / `code_gone`;
  - `wrong_code` with `triesLeft`.
- `stoppedWays(ctx)`: the code ways stopped today, in Dhaka (for `GET /api/auth/ways` `stopped`).
- `pruneLoginCodes(db, now)`: housekeeping.
- `newCode()`, `codeHash(mark, code, keys)`, `normaliseCode(typed)`, `dailyMax(way, env)`: the pure rules.

`src/lib/auth/join-proof.ts`
- `JOIN_COOKIE` (`dm_join`), `JOIN_SECONDS` (900).
- `type JoinProof` `{ way, mark, masked, locked }`: pass a `SealedDetail` as it is.
- `joinProofValue(proof, { key, now })`, `readJoinProof(value, { key, now })`: pure.
- `setJoinProof(proof, now?)`, `readJoinCookie(now?)`, `clearJoinProof()`: route handlers.

`src/lib/auth/finish.ts`
- `finishSignIn(accountId, { wayId?, db? })`: null when signed in, else the identity refusal's
  `Response` to return as it is.

Also:
- `src/lib/security/gate.ts` `previewGateOn(env)`;
- `src/lib/contrib/limits.ts` `LIMITS.codeIp`, `LIMITS.codeCheckIp`, `LIMITS.codeMark`, `LIMITS.codeMarkDay`;
- `src/lib/legal/facts.ts` `cookiesListed`, `JOIN_COOKIE_FACT`.

## Decisions taken

1. **The order inside `requestCode`.** It runs in this order:
   - sender set up (else `not_set_up`, before any code is made);
   - address valid;
   - then one transaction, which rolls back on any refusal so a refused ask changes nothing and the
     code already sent keeps working:
     - the 60 seconds, as a conditional upsert of `login_code` (`where created_at <= now - 60 s`),
       with `retryAfterSec` read from the row;
     - the per-mark limits, on the same transaction;
     - the daily count, an upsert `where sent < max returning`;
   - then the send, outside the transaction (no transaction held open across a network call).

   A wait is not counted against the limits, because the wait check comes first.
2. **A failed or refused send** deletes the code it made (matched by its hash) and answers `failed`.
   Postmark's "will not send to this address" also answers `failed` to the route; nothing more is
   told. The daily count and the per-mark limits keep that try: a provider failing does not reopen
   the stop.
3. **The daily stop counts per (day in Dhaka, way, transport)**, as the table's key is. Moving a way
   to another sender starts a new count that day. `DESHMAP_*_DAILY_MAX=0` stops the way;
   nonsense falls back to the default (5,000 / 20,000).
4. **`checkCode`.** A code in the wrong shape (not six digits once Bangla digits, spaces and dashes are
   read) is `invalid` and not a try. A right code also uses a try (the one statement counts every
   check), so a right code on the fifth try works and on the sixth does not. A right code is used up
   by `delete … where code_hash = … returning`, so of parallel right codes exactly one wins.
5. **`codeHash`** is HMAC-SHA256 with the mark key, base64url (43 characters, inside the column's
   32–128 check).
6. **`requestCode` never reads `app.account`, `account_way` or `refused_mark`.** The int test watches
   every statement through the client's `debug` hook.
7. **`waysSetUp` and Facebook.** Facebook counts as set up when `DESHMAP_FB_APP_ID` and
   `DESHMAP_FB_APP_SECRET` are set and the contact key is valid. C10 can tighten this.
8. **`screen` refuses in `send()` as well as in `setUp()`**, so a sender kept from before the gate went
   off still refuses.
9. **The email** has the subject `DeshMap কোড <code> · DeshMap code <code>`, then a bn block and an en
   block. It has no link and no HTML.
10. **The text** has the code in its first line and `@<host> #<code>` after an empty line. It is
    about 117 characters with a 19-character host.
11. **The `dm_join` cookie:**
    - httpOnly, SameSite Lax (Facebook's return, C10), `path: '/'`, Secure per `secureCookies()`, 900 s;
    - signed with `DESHMAP_SESSION_KEY` under the purpose `join:v1`;
    - the expiry is inside the signed value too.
12. **`/privacy` lists `dm_join` only while `DESHMAP_NET_SIGNUP` is on.** It comes right after
    `dm_webauthn`. The words say "email or number"; C10 may add Facebook to them.

## Done differently from the plan, and why

- **join-proof signs on its own** (HMAC, `timingSafeEqual`, a cap of 2,048) rather than with
  `identity/token` `verifySigned`. That function refuses values over 512 characters, and a locked
  email alone can be 320 bytes (about 1,000 characters once encoded).
- **`finishSignIn` is not in the account's transaction.** `linkIdentityFollows` opens its own
  (`db.begin`), as in the passkey routes. join/finish (C4) makes the account first, then calls it.
- **`code.ts` loads `../db` and `../http/rate-limit` when first used, not at the top.** Both need
  `DATABASE_URL` at load, and the pure rules are unit-tested without it.
- **The limits per network address** (`codeIp`, `codeCheckIp`) are defined here but applied by C4's
  routes through `guardWrite`, as PLAN §2 f says.
- **Files touched outside PLAN "C2" Touch, with the reason:**
  - `src/lib/security/gate.test.ts`: the `previewGateOn` test. Touch implies it ("+ test").
  - `src/lib/legal/facts.test.ts`: it lists every `.set(X_COOKIE` in the code, so `JOIN_COOKIE` had to
    be added. It also gained a test of `cookiesListed`.
  - `src/app/privacy/content.test.ts`: the rows must now match `cookiesListed(true)`.
- **Not changed:**
  - `worker/jobs/index.ts` (not in Touch), so its journal line does not print `loginCodes`.
  - The bucket-name list in `docs/ARCHITECTURE.md` (not in Touch). C7 or the docs card should add
    `code:ip`, `code:check:ip`, `code:mark` and `code:mark:day`.
- **No unit test of `finishSignIn`.** It is four calls that need a request's cookies, so C4's e2e
  proves it.
- **Commit trailer.** The commits carry `Co-Authored-By: Claude Opus 5.5`, the model that did the
  work, as the session's attribution line asked. The brief's line was `Claude Fable 5.2`.

## Checks, and how known

- `pnpm vitest run src/lib/auth src/lib/legal src/app/privacy src/lib/security src/lib/contrib worker/jobs`
  with the settings loaded: 24 files, 214 tests passed.
  - New: `send/` 5 files (with `gate.test.ts`), 44 tests; `code.test.ts` and `join-proof.test.ts`,
    12 tests.
  - Without the settings, `facts.test.ts` and `privacy/content.test.ts` cannot load (`DATABASE_URL`).
    That was already so before this card: `facts.ts` imports `auth/admin` and `auth/challenge`.
- `pnpm vitest run --config vitest.int.config.ts src/lib/auth/code.int.test.ts`: 24 tests passed,
  against `deshmap_test`. Its own client with 12 connections runs:
  - 12 wrong guesses at once: exactly 5 `wrong_code` and 7 `code_gone`;
  - 6 right codes at once: exactly 1 `ok`.

  The clock is passed in, and every test uses a made-up day between 2001 and 2020. It cleans up
  only its own `login_code` marks and `send_count` days. Its `rate_limit` rows are in windows that
  ended long ago, so `pruneRateLimits` deletes them.
- `pnpm typecheck` and `pnpm lint` are clean.
- No e2e: this card has no screen or route. `e2e/legal-pages.spec.ts` was not run. With the switch
  off, `/privacy` lists exactly what it listed before.

## For the reviewer: try first

1. The parallel cases in `code.int.test.ts`, and the single `update … tries < 5 returning` in
   `checkCode`.
2. In `requestCode`: does a refusal (`wait`, `limited`, `stopped`) leave the previous code working,
   and does it count nothing? See the "a wait leaves the code" and "a limited ask ends no code" tests.
3. `screen` with `DESHMAP_PREVIEW_KEY` empty: `senderFor` is null and `requestCode` gives `not_set_up`
   before any row is written.
4. `readJoinProof`: tampering, another key, expiry and length.

## Tokens

About 190k in all (two context windows).
