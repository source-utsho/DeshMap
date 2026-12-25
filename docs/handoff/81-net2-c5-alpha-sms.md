# 81 — Network step 2, card C5: the Alpha SMS text sender

Card `docs/specs/network-2-sign-up/cards/05-alpha-sms.md` (PLAN "C5"). Branch `net2-c5-alpha-sms`,
cut from `net2-step`. Makes true nothing a visitor sees yet: B4 holds on the live server only once
the owner has the account and sets `DESHMAP_SMS_TRANSPORT=alphasms` and the key. Proved against a
fake `fetch` only; the real service was never called.

## What was built

- `src/lib/auth/send/alphasms.ts`:
  - `alphasmsSender` (`transport: 'alphasms'`, `ways: ['mobile']`), set up when
    `DESHMAP_ALPHASMS_KEY` is not empty. `send` is one `POST https://api.sms.net.bd/sendsms` with a
    form body `api_key`, `msg`, `to` (`8801…`, from contact.ts's `+8801…`), and `sender_id` only
    when `DESHMAP_ALPHASMS_SENDER` is set. The address has no query; no header holds the key.
  - The answers:
    - `error: 0` with `data.request_id` is `{ ok: true, id }`;
    - 416 and 420 are `refused` (as the plan says);
    - 400, 405, 413, 415, 417, any other code, a non-2xx HTTP status, an answer it cannot read, no
      network, and no answer within 8 s are `failed`.
  - Every failed or refused result also carries `reason` (type `AlphaSendResult`, assignable to
    `SendResult`).
  - `alphaBalance({ env, fetch })` gives `{ ok: true, balance }` in taka or `{ ok: false, reason }`.
  - `alphaReason(code)`, `alphaNumber(to)`, and the constants `ALPHASMS_SEND_URL`,
    `ALPHASMS_BALANCE_URL`, `ALPHASMS_TIMEOUT_MS` (8,000).
- `src/lib/auth/send/index.ts`: `alphasmsSender` in `SENDERS`. That is the array line plus its
  import, so two lines.
- `.env.example` already had `DESHMAP_SMS_TRANSPORT` (`alphasms`), `DESHMAP_ALPHASMS_KEY` and
  `# DESHMAP_ALPHASMS_SENDER` (from C1), so it was not changed.

## The reason words

| Word | Cause |
|---|---|
| `bad_request` | 400 |
| `not_authorised` | 405: the key was refused |
| `bad_sender` | 413 |
| `too_long` | 415 |
| `bad_number` | 416, or the number is not in the `+8801…` form, in which case nothing is sent |
| `low_balance` | 417: **the text sender is out of money** |
| `blocked` | 420 |
| `provider_error` | another error code, or a non-2xx status |
| `bad_answer` | an answer that is not JSON, has no `error` field, or has no `request_id` / `balance` |
| `timeout` | no answer within 8 s |
| `unreachable` | no network |
| `not_set_up` | no key, or a way other than mobile |

A failure writes one line, `console.warn('[alphasms] send <failed|refused>: <word> (error N)')` or
`(http N)`, or the word alone. The line never holds the number sent to, the message, the code, the
key or the provider's `msg`. Success logs nothing.

## Decisions taken

1. **416 and 420 are `refused`**, as PLAN "C5" says. The brief said to map every failure to
   `failed`. It makes no difference downstream: `code.ts` treats both the same (handoff 78,
   decision 2) and answers the route `failed`.
2. **The reason is on the result and in the log line, not in `SendResult`.** `index.ts` was to change
   by one line, so the shared type was not widened. A later card (the console, C13) can read the
   journal line, call `alphaBalance()`, or widen `SendResult` with `reason?`.
3. **The timeout is my own `AbortController` plus `setTimeout`** rather than `AbortSignal.timeout`.
   Vitest's fake timers can then prove the 8 s exactly: still pending at 7,999 ms, failed at 8,000 ms.
4. **The balance is asked by POST with a form body.** The documentation shows
   `GET /user/balance/?api_key=…`, which puts the key in an address. It is unverified that the
   endpoint takes POST. If it does not, `alphaBalance` answers a failure (it never throws), and the
   console shows nothing worse than "unknown". **Check this first once the account exists.**
5. **An error code sent as a string** (`"417"`) is read the same as a number. The documentation shows
   no failure body, so the test allows for both.
6. **The test of `waysSetUp`/`senderFor` for `alphasms`** is in `alphasms.test.ts`, not in
   `index.test.ts`, so no other file was touched.

## Checks, and how known

- `pnpm vitest run src/lib/auth/send`: 5 files, 48 tests passed, 21 of them new in
  `alphasms.test.ts`. They were written first and failed (the module did not exist). They cover:
  - every documented code;
  - the key in the body and in no address or header;
  - `sender_id` only when set;
  - unreadable answers, no network, and the 8 s timeout;
  - that nothing is sent without the key or for a bad number;
  - the balance answers;
  - that every console line during the failure cases holds no key, number, code or message text,
    and is exactly the reason line with the error number.
- `pnpm typecheck` and `pnpm lint` are clean. No settings file was needed.

## Not done

- No delivery reports and no second provider (out of bounds).
- No console line: that is C13's.
- Not walked on a real phone, because there is no account yet.
- Token use was not written into PLAN §9 (not in Touch); it is below.

## For the reviewer: try first

1. `post()` in `alphasms.ts`: does any path put `form` or `message` into a log line or an error?
2. The `it.each` over the error codes, and `expectNothingPrivateLogged`.
3. The timeout test with fake timers.

## Tokens

About 45k.
