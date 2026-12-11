## Stage 1 integration: X1 (live map) merged into main, tested, deployed to the preview

Main now holds L1, R1 and X1 together. The preview at https://deshmap.deshloop.com runs commit
`7d11f3c`, deployed 11 Dec 2026 at 11:39 Dhaka time. This file was committed after that and changes
only docs.

### What was merged

| Commit | What |
|---|---|
| `3b7490a` | `git merge --no-ff x1-live-map`. The branch was at `8feabaf`: X1 `f71fb4a` plus its fixes after the check. There were no textual conflicts. |
| `f2d22cd` | Integration fixes 1-4 below |
| `7d11f3c` | Integration fixes 5-6 below. This is the deployed code. |

The X1 worktree `.claude/worktrees/wf_fc663603-163-7` was clean and fully merged, so I removed it.
- Its branches `x1-live-map` and `worktree-wf_fc663603-163-7` still exist and are merged. Either can be deleted.
- `r1-fixes` (worktree `wf_fc663603-163-3`) is **not** merged. It is another session's work and has not been checked.

### Integration fixes (each with its test or measurement)

1. **"Find it" now leaves out purchases.** X1 counted every work with no pin or line, because L1's
   `work.site_kind` did not exist yet (X1 handoff, "Left"). The union tile's `nx` drives both the chip
   ("খুঁজে দিন · N") and the notice ("the exact site of N works … is not known").
   - `nx` now counts only works that have a site still to find: `best_precision > 2` and not
     `site_kind = 'purchase'`.
   - `Counts.exact` / `StageRows.exact` are renamed `settled` (`src/lib/map/counting.ts`). It means
     drawn, or a purchase.
   - The SQL is in `src/lib/map/server/data.ts`. `map.int.test.ts` checks it against SQL.
   - Measured on pub: works placed in a union with no pin or line fell from 56,205 to 53,938 when
     purchases are left out. That covers all stages, with no filter.
   - Docs updated: DESIGN "Live map / As built", ARCHITECTURE "Union numbers on the place tiles", the
     `tile-schema.ts` comment.
2. **Lint failed on main only:** 3,772 errors, all from other agents' worktrees under `.claude/worktrees/*/.next`.
   - Fix: `.claude/**` added to `eslint.config.mjs` ignores. Those worktrees are git-ignored checkouts, not repo content.
3. **`pnpm test` failed when the settings file was loaded:** 4 tests, the R1 check's minor "Handoff Run block makes pnpm test fail".
   - Cause: the tests passed `undefined` to mean "nothing configured", and the default parameter then
     read `DESHMAP_ORIGIN` / `DESHMAP_PREVIEW_KEY` from the shell.
   - They now pass `''`. The cors test uses `vi.stubEnv`.
   - 955/955 pass both with and without the settings.
4. **`pnpm test:int` failed on main before the merge:** `source.int.test.ts` still expected only
   e-GP works among OCDS works. That is R1's own finding.
   - I took the test as `r1-fixes` has it (byte-identical), so a later merge of `r1-fixes` will not conflict there.
5. **The map route went over its JS budget:** **174,357 B = 170.3 KB**, against 174,080 (`map-budget` failed).
   - Cause: X1 had left 6 bytes, and R1's record-id table reached the first load through the shared
     `src/lib/ids` module. No first-load code parses a record id. Turbopack keeps a module's exports
     that any route uses.
   - Fix: `parseRecordId`, `formatRecordId`, `isRecordId` and the prefix/key tables moved to the new
     `src/lib/ids/record.ts`. 13 importers were updated. `NUMERIC_KEY` is exported from `ids/index.ts`.
   - Result: **173,880 B = 169.8 KB in 11 files** on `/` and on `/?place=U-153`, leaving **200 bytes**.
     Measured on `next start` with node zlib gzip -9 over every non-nomodule `<script src>`.
   - Recorded in ARCHITECTURE (the budget section and the `src/lib/ids` entry) and in DATA "Ids".
6. **R1 e2e "a World Bank contract with no e-GP record" failed on the live pub.**
   - pub was rebuilt at 03:16 UTC on 11 Dec by **`r1-fixes` code**: `etl.rules_md5()` and the R1-fix
     functions `etl.names_person(t, method)`, `etl.html_text` etc. are in the DB. Those rules join
     `WC-1889718` to e-GP contract `C-15015`.
   - The test now uses `WC-1880828` (US$ 25,48,503.35), the same id `r1-fixes` chose. It stands alone
     on either build.

### Checks on the final tree (`7d11f3c`)

- `pnpm install --frozen-lockfile`: done. `pnpm db:migrate`: up to date (300 is the last migration).
- `pnpm typecheck`: clean. `pnpm lint`: clean.
- `pnpm test`: **955/955**, with and without the settings file loaded.
- `pnpm test:int`: **123/123**.
- `pnpm build`: passes.
- **e2e, dev server on 3251:** full suite, **415 passed, 0 failed**, 67 skipped (25.1 min).
- **e2e, `E2E_PROD=1` on 3251:** full suite, **418 passed, 0 failed**, 64 skipped (12.9 min). `JS on /: 169.8 KB`.
- **Run e2e with `DESHMAP_ORIGIN` unset**, as handoffs 21 and 22 say. Otherwise the dev server takes
  127.0.0.1 as cross-origin and refuses every POST: admin and passkey tests fail. I hit this on the first run.
  `set -a; . ~/services/deshmap/deshmap.env; set +a; unset DESHMAP_ORIGIN; E2E_PORT=3251 pnpm test:e2e`
- **Flaky under full load:** `live-map.spec.ts` "standing still with a compass, the map is not drawn
  again" failed once in the second dev run and once in the first prod run.
  - Both failures were a 15 s poll timeout in `settled`/`mapIdle` on the phone project.
  - It passed in the final dev and prod runs, and in a two-spec rerun (41 passed).
  - It is the same load sensitivity X1 reported for its battery test. Worth a longer poll or one retry
    if it keeps happening.
- All servers I started (dev and `next start` on 3251) are stopped. Port 3251 is free.

### Deploy

`deploy/deploy.sh`, ref `7d11f3c`, release `~/services/deshmap/releases/20261211-113859-7d11f3c1b6`.
The previous release was `20261210-151729-9a271d8324`, which was pre-L1. Last lines of
`~/services/deshmap/deploy.log`:

```
database is up to date
active
active
active
active
active
active

DEPLOY OK 2026-12-11T11:39:21+06:00
```

After the deploy:
- Without the key, https://deshmap.deshloop.com answers **404** on `/`, `/w/C-15015` and
  `/api/v1/works/WC-1880828`, with `x-robots-tag: noindex, nofollow`.
- `/api/health` is exempt from the gate as designed. It answers `{"ok":true,"db":true}`.
- With the key (Playwright, 360×740, bn, a faked position near Keraniganj):
  - The page answered 200, and the key was removed from the address.
  - The map loaded. Pressing the arrow button put it in **`following`** state.
  - The sheet said "আপনি এখন কলাতিয়া ইউনিয়নে আছেন।". The chip showed "খুঁজে দিন · ১".
  - There were 0 console errors.
  - I looked at the screenshot. It was not committed.

### Left, and what to watch

- **pub vs deployed code.** The live pub was built by `r1-fixes` code. The deployed release has main's
  (pre-fix) R1 rules.
  - The **07:10 nightly refresh** rebuilds pub from the deployed release. That puts back what the R1
    check found: works joined only by `r1-fixes`, and consultant names in titles.
  - The hourly tender job checks `pub.build_info.rules_md5` against `etl.rules_md5()` (both are r1-fixes now).
  - Merge `r1-fixes` (after its check) and deploy before 07:10 on 12 Dec. Otherwise the R1 fixes leave pub for a day.
- **Open findings from the stage 1 checks still stand:** L1 (far-from-union typed pins, shared
  coordinates, purchase badge, road-name check) and R1 (duplicates across sources, persons named in
  World Bank titles, BPPA office names).
  - The R1 personal-data major is in the deployed code's rules. Only pub currently has the fix.
  - The preview is behind the key. It is not public.
- **Still open from X1:**
  - Keyboard panning does not release following.
  - The coarse fix waits for the 20 s precise timeout.
  - A stale coarse callback is not checked against the start it belongs to.
  - Not yet tried on a real phone (stage 5 walk).
- **JS budget:** 200 bytes left. X3's shell must load on demand.
- `.claude/worktrees/integration` (8b3d13c, round 1) is still there. It is not mine to remove.
