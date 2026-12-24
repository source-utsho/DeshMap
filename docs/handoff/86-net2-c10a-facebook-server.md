# 86 — net2 C10 part a: sign-in with Facebook, the server side

Branch `net2-c10a-facebook-server` (from `net2-step`, merged with it again before the last push). Card
`docs/specs/network-2-sign-up/cards/10-facebook.md`, part a only (B5, B20, B22, B26; PLAN §2 j).
No screen: part b (the button in `WaysStep.tsx`, the `#join=` fragment handling, the `join` words,
the screen tests) is another session.

## What was built

- `src/lib/auth/facebook.ts` (pure: no database, no cookies, no `server-only`, so e2e can import it):
  `facebookConfig(env)` (null unless `DESHMAP_FB_APP_ID` is digits and `DESHMAP_FB_APP_SECRET` is
  set; the dialog and Graph bases default to `https://www.facebook.com` / `https://graph.facebook.com`
  and an override is taken only as a bare https origin or loopback http), `dialogUrl` (exactly
  `client_id, redirect_uri, state, response_type=code, scope=public_profile`), `newState` (32 bytes),
  `stateMatches` (constant time), `safeReturnTo` (one of DeshMap's own paths: no scheme, `//`, `\`,
  `%2F`/`%5C`, spaces, control characters, `#`, `/api/…`, `/auth/…`; ≤ 512), `flowValue`/`readFlow`
  (the flow cookie, HMAC under `sessionKey()` with its own purpose `join:facebook:v1`, 600 s),
  `facebookIdentity(code, {config, redirectUri, fetch?, timeoutMs?})` (code → token → `debug_token`
  with `appId|secret`; requires our `app_id`, `is_valid === true`, `type === 'USER'`, a `user_id`
  that `normaliseFacebookId` accepts; never throws, never logs, Facebook's error words dropped).
- `POST /api/auth/facebook/start` (`src/app/api/auth/facebook/start/route.ts`).
- `GET /auth/facebook/callback` (`src/app/auth/facebook/callback/route.ts`; outside `/api/` because
  the gate refuses cross-site reads of `/api/`).
- `src/lib/contrib/limits.ts`: one rule, `facebookState` (`facebook:state`, 1 per day, key = the state).
- Words for the no-cookie page: `contrib.facebook.retry.{title,body,link}`, bn and en.
- `e2e/fake-facebook.mjs`: the dialog (a page with `data-testid="fake-facebook-yes"` / `-no` links),
  `oauth/access_token` (checks secret, redirect_uri, single-use code; errors in Facebook's shape with
  markup in the words), `debug_token` (checks the app token), `/fake/code?code=` (how often a code was
  offered), `/health`. 127.0.0.1 only, in memory. Steered by extra dialog parameters: `fake_user`,
  `fake_app`, `fake_invalid=1`, `fake_type`, `fake_exchange=fail`.
- `playwright.config.ts`: with `E2E_NET2=1` only, a third web server (the fake, never reused) on
  **port `E2E_FB_PORT`, default `E2E_PORT + 500` (3746 for 3246)**, and a random app id (`9` + 14
  digits) and secret per run, passed to the server as the four `DESHMAP_FB_*` settings.
- `e2e/net2-facebook-request.spec.ts`: 14 request-level tests (desktop project only; the phone
  project skips them, nothing here is a screen).

## Settings

`DESHMAP_FB_APP_ID`, `DESHMAP_FB_APP_SECRET` (both needed; `waysSetUp` already counts Facebook as set
up only with both), `DESHMAP_FB_DIALOG_URL`, `DESHMAP_FB_GRAPH_URL` (tests only). All four were
already named in `.env.example`; nothing changed there. Meta's app settings must list
`<DESHMAP_ORIGIN>/auth/facebook/callback` as the one valid OAuth redirect URI.

## What part b calls, and what each answer means

1. `POST /api/auth/facebook/start`, JSON `{ "purpose": "join" | "add", "returnTo": "<path+query>" }`
   (`purpose` defaults to `join`, `returnTo` to `/`; no other keys). The page sends the screen it is
   on, e.g. `location.pathname + location.search` (without the hash).
   - `200 { url }` → `location.assign(url)` (a full-page navigation; no SDK, no popup).
   - `404` → the way is not on (switch off or Facebook not set up): hide the button.
   - `403 not_own_page`, `400 bad_return` (a `returnTo` that is not one of DeshMap's paths) /
     `400` for a bad body → a programming error; show the general "try again" line.
   - `401 signed_out` (`add` only) → the account page is signed out; reload.
   - `429` (with `retry-after`) → "too many tries, wait a while".
2. Facebook comes back to the callback, which answers **303 to `returnTo` with a fragment**. Part b
   reads `location.hash` once on load, shows the line, and removes the fragment
   (`history.replaceState`):
   - `#join=name` — a new person: the join proof (`dm_join`, way `facebook`) is set. Open the sheet
     on the name step; `POST /api/auth/join/finish` (C4) makes the account from the proof.
   - `#join=done` — signed in (join) or Facebook added (add). Close the sheet / refresh the ways list.
   - `#join=no` — said no on Facebook's screen. Back on the ways step with one plain line (B5).
   - `#join=retry` — anything else (state wrong/missing/used, Facebook failed, token for another app
     or not valid, another account signed in by the end of an add). "That did not work, try again."
   - `#join=refused` — this Facebook account may not be used here (B20; told only after the yes).
   - `#join=taken` — add only: it belongs to another DeshMap account.
   - `#join=too_many` — add only: the account already has all the ways it may have.
   - `#join=limited` — too many tries from this network or device; wait.
   With no readable flow cookie (another browser, Facebook's in-app browser, or after 10 minutes) the
   callback has no screen to return to and answers its own page instead (400, bn then en, a 44 px
   link to `/#join=retry`); part b treats `retry` on the map as "open the sheet on the ways step".

## Checks (all pass)

- `pnpm vitest run src/lib/auth/facebook.test.ts src/lib/auth/join-proof.test.ts`: 23 passed (17 + 6).
- `pnpm typecheck`, `pnpm lint`: clean (after the merge with `net2-step`).
- `set -a; . ~/services/deshmap/deshmap.env; set +a; E2E_NET2=1 E2E_PORT=3246 pnpm test:e2e
  e2e/net2-facebook-request.spec.ts`: 14 passed (desktop), 14 skipped (phone).
- `E2E_PORT=3246 pnpm test:e2e e2e/net2-off.spec.ts` (switch off): 12 passed; both Facebook addresses 404.
- The B22 search: after a member signs in, every text, varchar, json, jsonb, bytea and array column
  of every `app` base table is searched for the clear id, the fake's name, the token prefix, the
  secret, the code prefix and the fake app's name: none found. The new person's proof holds only
  `w: facebook`, the mark, the locked id and `k: null`.

## Decisions and differences from the plan

- **More fragments than PLAN §2 j** (`refused`, `too_many`, `limited` besides name/done/no/retry/taken):
  B20 and the add rules need their own lines, and an identity limit is not a "retry".
- **No cookie → a page, not a redirect**: without the flow there is no trusted `returnTo`, and in an
  in-app browser a redirect to the map would loop silently. The page echoes nothing from the request
  and has no script. An unreadable cookie is left in place (it may be a code sign-in's proof, and the
  callback can be opened from any site).
- **`dm_join` carries the flow** (its own payload `p: 'facebook'` and HMAC purpose, so neither it nor a
  join proof can be read as the other): no new cookie, the cookie list on /privacy is unchanged. A
  Facebook start replaces a pending code proof; the callback clears the flow (single use) before
  anything else.
- **The state is single use through `app.rate_limit`** (`facebookState`, keyed by the state, hashed
  like every key). A window edge (fixed windows of a day) could let the same state through twice in
  principle; the cookie lasts 10 minutes and Facebook's codes work once, so a replay still fails at
  the exchange (tested: the code is offered to Facebook once, the replay never).
- **Order in the callback** follows `/api/auth/code/check` (C4): a refused mark first, then a member
  (a blocked member's account → `refused`), then a new person.
- **Referrer policy**: the site's own `strict-origin-when-cross-origin` (next.config) wins over a
  route header, so the route does not set one; the no-cookie page adds `<meta name="referrer"
  content="no-referrer">`.
- **Add** (C11's screen) keeps the starting account id in the flow; the callback requires the same
  account to be signed in at the end (`retry` otherwise, tested), so a session switched mid-flow
  cannot receive someone else's Facebook.
- **Test addresses**: 198.51.100.140–159. The sign-in limit (`auth:ip`, 40 per 10 minutes) holds one
  run per window; a third run within ten minutes got 429s here. Run again after the window.
- **Not done**: docs/ARCHITECTURE.md's bucket list does not yet name `facebook:state`; the
  spec was not seen failing as a file before the routes existed (the unit tests were).

## What the reviewer should try first

1. The open-redirect checks in `safeReturnTo` (`src/lib/auth/facebook.test.ts` has the list) and
   that `readFlow` re-checks `returnTo` from the cookie.
2. A replayed callback: run the spec's "state used once" test and read `/fake/code` tries.
3. `grep -n "console\|log" src/lib/auth/facebook.ts src/app/auth/facebook src/app/api/auth/facebook`
   (nothing) and that the secret is only ever in the two Graph calls.
