# C10 — Facebook

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Runs alone.

**Goal.** The manual server flow, the callback outside `/api/`, the button in the sheet, and a fake Facebook for tests.

**Checks to make true:** B5, B22 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN §2 j; Risks 13; the facts file `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/facebook-facts.md`; PLAN "C10" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C10" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C10" and PLAN §7 name for B5, B22: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- yes signs in or goes on to the name; no returns to the sheet with one line; a wrong or missing `state` signs nobody in; a token for another app is refused;
- after sign-in the account's rows hold the mark and the locked id and nothing else from Facebook (the fake's name and token are searched for in every `app` table);
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- never reach the real Facebook from a test; there is no app yet, so with no settings the button is absent;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c10-facebook` (from `net2-step`) · worktree `.claude/worktrees/net2-c10` · dev and e2e port 3245 · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c10` · handoff `docs/handoff/86-net2-c10-facebook.md`.

## From the review of part a (25 December 2026)

Part a was reviewed with no blocker and no major. Part b does these first, tests first:

1. `src/lib/auth/facebook.ts` (`baseOf`): `DESHMAP_FB_GRAPH_URL` and `DESHMAP_FB_DIALOG_URL` are for tests,
   yet any `https://` host is accepted on the live site, so a wrong setting would send the app secret
   there. Honour both only when `NODE_ENV !== 'production'` or `DESHMAP_E2E=1` (the guard the file
   sender has in `send/file.ts`); otherwise Facebook's own hosts, always.
2. `facebookSetUp` in `src/lib/auth/send/index.ts` checks only that the two settings are non-empty, while
   `facebookConfig` also checks their form: a badly formed app id lists Facebook in
   `GET /api/auth/ways` while start and callback answer 404 (a dead button). One source of truth.
3. `getJson` in `facebook.ts` follows redirects: use `redirect: 'manual'`, treat any 3xx as a failure,
   and cap the size of the body read.
4. The callback clears the flow cookie before it checks the state, so a forged link makes a person
   start again. Check the state first; clear only when it matches or the flow has ended.
5. `user_id` arriving as a JSON number is refused (only a string of digits is taken).

Accepted as they are (say so in the handoff): the `dm_join` cookie has no `__Host-` prefix (it must
work on plain http in tests); a state used in the last minutes before 00:00 UTC could pass the
single-use check twice, and Facebook's own single-use code still stops the replay.
