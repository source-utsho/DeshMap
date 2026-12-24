# 84 — net2 C8 part a: a member's position, stored and received

Branch `net2-c8a-position-store` (from `net2-step`, merged with it again before the last push). Card
`docs/specs/network-2-sign-up/cards/08-position-where-i-am.md`, part a only (B30 request half, B32).
No screen: part b (`WhereIAm.tsx` in AreaStep) is another session.

## What was built

- `src/lib/auth/position.ts`: `checkPosition` (strict zod body `{lat, lng, accuracy, at, use}`;
  inside `COUNTRY`; accuracy ≤ 2,000 m; `at` within 10 min of the server clock), `areaTargetOf`
  (upazila, else district), `placeOfPosition` (server-side lookup, see logging), `storePosition`
  (one row, `lock('position', JSON)`, upsert, `sent_at = now()`), `positionInfo` (`{sentAt}`),
  `deletePosition` (row deleted + `here_on = false` in one statement), `receivePosition`
  (check → place → `setArea` → store → union via `areaPlace`). Refused: nothing stored, nothing changed.
- `src/app/api/auth/position/route.ts`: `POST` and `DELETE`, 404 with `DESHMAP_NET_SIGNUP` off,
  own page only, signed-in only; logs nothing; answers places, never the point.
- `src/lib/contrib/limits.ts`: `posAccount` (`pos:acct`, 90/h, key = account id) and `posIp`
  (`pos:ip`, 600/h). Keys are HMAC'd by `rate-limit.ts` anyway.
- `src/lib/map/nearme.ts`: `COUNTRY` exported, nothing else.
- `CLAUDE.md`: the owner's sentence, word for word (checked equal to SPEC §7 joined), as three
  continuation lines under the GPS rule; the rule's own line is unchanged.
- `docs/SPEC.md` §1 (Near me: the member exception) and §8 (sign-in line, behind the switch).
- `/privacy`: one line per language in the `position` section, only while sign-up is on
  (`privacyContent(lang, signup = netSignup())`). It does not promise a /me delete button (C11c).

## Checks (all pass)

- `position.test.ts` 7, `position.int.test.ts` 9, `src/app/privacy` 9, `src/lib/contrib` with the
  others 158 total; `pnpm typecheck`, `pnpm lint` clean.
- `E2E_NET2=1 … e2e/net2-position-request.spec.ts`: 10 passed (5 × phone/desktop).
- `e2e/net2-off.spec.ts` (switch off, already asks 404 for POST/DELETE): 12 passed.

## Database logging (read only, nothing changed)

`log_statement=none`, `log_min_duration_statement=-1`, `log_duration=off`,
`log_min_error_statement=error`, `log_parameter_max_length_on_error=0`, `log_min_messages=warning`,
stderr, no collector, no `shared_preload_libraries` (no auto_explain); role/db settings only set
`search_path`. So today no parameter value reaches the log; a failing statement is logged with
`$1, $2` only. Guard for later: `placeOfPosition` runs `placeAtPoint` in its own transaction after
`set local log_parameter_max_length = 0` and `set local log_parameter_max_length_on_error = 0`
(transaction-local, not a server setting). The app role is a superuser today, so the first SET is
allowed; if it ever is not, the lookup fails closed (500, nothing stored) and needs
`GRANT SET ON PARAMETER log_parameter_max_length TO <role>`. The insert carries only the locked bytes
and the account id. postgres.js errors carry the parameters, so the lookup rethrows a plain error.

## For part b (WhereIAm.tsx)

`POST /api/auth/position`, same-origin `fetch`, body
`{ lat, lng, accuracy, at: position.timestamp, use: 'area' }` (`coords.latitude/longitude/accuracy`).
200 → `{ ok: true, area: LastPlace, followed: boolean, union: LastPlace | null }`; the area is
already set and followed; offer `union`, which is set by the ordinary `POST /api/auth/area`.
422 `type`: `outside` (abroad, sea, no place), `too_coarse`, `stale` → one plain line, nothing
changed. 400 `bad_request` (malformed), 401 `signed_out`, 403 `blocked` / `not_own_page`, 429
`rate_limited`. Problem bodies carry `type`.

## For C9

Add `'here'` to `POSITION_USES` (position.ts) and branch at the marked line in `receivePosition`
(refuse unless `here_on`). `deletePosition` only deletes the row and turns `here_on` off: C9's "off"
must also clear the here-now place and its automatic follow. `positionInfo` is there for /me (B34).

## Done differently from the plan, and why

- Privacy words are in `src/app/privacy/content.ts` (the brief named `src/lib/privacy/content.ts`,
  which does not exist).
- `placeAtPoint` (`src/lib/contrib/places.ts`, not on the Touch list) got an optional `db` third
  parameter so the lookup can run inside the transaction that turns parameter logging off.
- New test helper `src/lib/auth/testing/in-clear.ts` (`columnsHolding`: searches every column of every
  `app` table, as text and as bytes) used by the int test and the e2e spec (read only there).
- `pos:ip` is 600/h (not given in the plan): loose because of carrier NAT; `pos:acct` does the work.
- The checks live in `receivePosition` (and the route), so a refused position never reaches setArea.
- DELETE is allowed for a blocked member (deleting what is kept of you is never refused).
- Not touched: `docs/ARCHITECTURE.md` limits list (it does not list the net2 buckets yet either).
- No schema change needed; migration 161 used as is.

## Reviewer: try first

1. Body with an extra field, `use:'here'`, an hour-old `at`, accuracy 2,500, a sea point → nothing in
   `app.member_position`, area unchanged.
2. `columnsHolding` after a POST on the live schema for six-decimal needles (the e2e does this).
3. `placeOfPosition` with the SETs: confirm `set local` reverts after the transaction.
