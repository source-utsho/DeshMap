# C2 — Office follows

Step: network step 1 ([SPEC](../SPEC.md), [PLAN](../PLAN.md)). Wave 1, runs beside C1.

**Goal.** An office can be followed on the device and on the server. The Following page lists it
with its new tenders and newly signed contracts. Alerts ignore it.

**Checks to make true:** A19 (SPEC §4).

**Read (and only this):** `CLAUDE.md`; `docs/FACTORY.md` §1–5; SPEC §4 (A19), §6, §7; PLAN §2 e;
PLAN §3; PLAN "C2"; ARCHITECTURE "Follow, alerts and offline", "`app` schema and migrations" and
"Development"; the files PLAN "C2" lists under Read.

**Touch:** the files PLAN "C2" lists under Touch. Nothing else without a reason in the handoff.

**Tests first** (PLAN "C2" and §7): office ids in `types.test.ts`; the office branch in
`updates.int.test.ts`; an office op in `store.int.test.ts`; `worker/jobs/alerts.test.ts` (an office
follow is skipped); `e2e/net1-following.spec.ts`.

**Done means:**
- those tests were written first, failed, and now pass; `pnpm typecheck` passes;
- migration `160_follow_office.sql` exists and is applied to the **test** database only;
- a device that follows an office gets no push and causes no error in the alerts job or the digest;
- no screen offers an office Follow button yet (the office page gets it in C4).

**Mind:**
- never apply a migration to the live database, and never edit an applied migration file;
- the test database is shared with other sessions that are running now: use ids of your own and
  clean up only your own rows;
- push for offices, `watch_target`, `follow_event` and `push_log` are out of this step;
- `playwright.config.ts` belongs to C1 in this wave. If `net1-following.spec.ts` needs the
  `E2E_NET1` set-up, write the spec so it runs without it, or say in the handoff what C1 must add;
- do not run the full e2e suite or a build: the orchestrator does that at merge.

**Yours:** branch `net1-c2-office-follows` · worktree `.claude/worktrees/net1-c2` · dev port 3242 ·
scratch `/tmp/claude-1000/-home-deshloop/44a11a3f-a8ce-4774-8088-b87587783b07/scratchpad/c2` ·
handoff `docs/handoff/71-net1-c2-office-follows.md`.
