# C14 — Docs for the switch going on

Step: network step 2 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Last card. No code.

**Goal.** `docs/SPEC.md`, ARCHITECTURE, DESIGN, `docs/specs/README.md`, `.env.example` notes, PLAN §9.

**Checks to make true:** — (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (those checks), §5, §6, §7; PLAN "C14"; the handoffs 77–89; PLAN "C14" and the files it lists under Read; ARCHITECTURE "Development"; the handoffs of the cards before yours for the names they export.

**Touch:** the files PLAN "C14" lists under Touch. Nothing else without a reason in the handoff.

**Tests first:** the tests PLAN "C14" and PLAN §7 name for —: written first, seen to fail, then made to pass.

**Done means:**
- those tests pass; `pnpm typecheck` and `pnpm lint` pass;
- a new session can find accounts, the `app` tables, the settings, the contact key and its backup rule, and the switch from the docs alone;
- the docs say what is built and proved against fakes only (Postmark, Alpha SMS, Facebook);
- the handoff says what was built, what was not, every decision you took, and the tokens you used.

**Mind:**
- write what the code does, checked against the code, not what the plan said;
- never apply a migration to the live database and never edit `~/services/deshmap/deshmap.env`: the orchestrator does both. Never edit an applied migration file;
- the test database and the live `app` schema are shared with sessions running now: use ids, names (`e2e…`) and addresses (`@example.com`, numbers made at random) of your own, and clean up only your own rows;
- no real address, number or position in code, tests, fixtures or the handoff; never print or commit a secret; the contact key in tests is made at random;
- words in `bn` and `en`; 360 px wide, buttons 44 px; no new dependency;
- do not run the full e2e suite or a build: the orchestrator does that at merge. Run your own spec files and the unit and integration tests you touched;
- push after every commit; before pushing, grep your diff for private persons' names.

**Yours:** branch `net2-c14-docs` (from `net2-step`) · worktree `.claude/worktrees/net2-c14` · scratch `/tmp/claude-1000/-home-deshloop/913c916b-7660-4e06-9825-7dcb95400d72/scratchpad/net2/c14` · handoff `docs/handoff/90-net2-c14-docs.md`.

## Second pass, from the review of the first (25 December 2026)

Done after the last code cards (C15 parts b and c) are merged, by one builder, checked against the
code.

1. Major. ARCHITECTURE "Sign-up", the Addresses intro: "Every POST runs: switch → same origin +
   limit → own page → strict body" is not true of `way/add`, `way/<id>` (no `isOwnPageRequest`,
   never `not_own_page`) and `facebook/start` (the 404 comes before `guardWrite`). Say what each
   group really does.
2. Major (size). `docs/ARCHITECTURE.md` is about 138 KB against the 100 KB mark in
   `docs/README.md`. Move the sign-up detail into a new `docs/SIGNUP.md` (files, the address table,
   data and keys, codes, senders, the tests, the operator steps, "Known, not built"), leave in
   ARCHITECTURE a short section that points to it, and add it to the map in `docs/README.md` and
   `CLAUDE.md`'s docs line only if that line lists every doc (it does: add SIGNUP there in the same
   words style; no other change to `CLAUDE.md`). Correct the sizes in `docs/README.md`.
3. The table: `code/check` also answers 400 `not_set_up`; `position` also answers 400 `invalid`;
   `code/check`, `join/finish`, `area`, `position`, `way/add` can answer the 429 of a refused new
   device identity (`identityOrRefusal`).
4. The buckets sentence "in `limits.ts` but the last" → say which are keyed by mark in `code.ts`.
5. Facebook row and `.env.example`: the redirect address is built from `siteOrigin(request)`;
   say that `DESHMAP_ORIGIN` must be set.
6. `docs/SPEC.md` §1: the owner's paragraph keeps its lines untouched; the "Keep my area" sentence
   goes on its own new line after it. Upazila "or city corporation" worded the same everywhere,
   as `position.ts` really answers.
7. "Known, not built" also says: `/me` has its own budget test since C15 part c (or none, if that
   item was not built); what remains of the stale-tab point after C15 part c.
8. Everything handoffs `91b` and `91c` (and `91d` if there is one) changed: the Alpha SMS balance
   ask, the join sheet fixes, the cross-tab stop, the new line in SPEC §5, the `/me` budget.
9. A short plain explanation at first use of each term a new session may not know (HKDF, WebOTP,
   `debug_token`, associated data).
