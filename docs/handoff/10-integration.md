## Integration: all eight feature branches merged into main and wired together

Main ends with the commit that adds this file; its parent `8f8822c` is the code as tested. On top
of `5ab72ae`: 8 merge commits (in the order asked), then 7 integration commits (fixes, wiring, tests,
docs).
Every feature's behaviour is kept. Checks on the final tree: `pnpm typecheck`, `pnpm lint` clean;
`pnpm test` 675 passed; `pnpm test:int` 115 passed; `pnpm build` passes; e2e results below.

### What was merged (first-parent history of main)

| Merge | Branch @ tip | Conflicts and how they were resolved |
|---|---|---|
| map data layers, near-me, feed on the map | `worktree-wf_5165a795-a86-3` @ b417d1b | none |
| work page, indicators, corrections, share cards | `…-4` @ 72b4003 | ARCHITECTURE rate-limit sentence: rewritten as a list of buckets so every later branch adds its own line |
| place, firm, office pages | `…-5` @ fda4749 | ARCHITECTURE: both sides added sections (Charts table under "Shared UI", "The map route") and budget paragraphs: kept all |
| search | `…-6` @ 3568b65 | ARCHITECTURE module-map rows and buckets: kept both |
| open data | `…-7` @ fb5125f | ARCHITECTURE module map: open data's row and `/about` owner, work's rows for share/indicators/corrections; both sections kept |
| contributions, accounts, moderation | `…-8` @ aebf19d | ARCHITECTURE slot rows (share **done** + contrib **filled**), buckets, migration rows (100/101/110 + 140). **docs/DATA.md**: the branch appended "Citizen places as built"; that file is being edited uncommitted by the data session in main's working tree, so it was kept as on main and the section's facts were moved into ARCHITECTURE "Contributions" (the paragraph says it can move back) |
| follow, alerts, offline | `…-9` @ 53683e7 | **Two ReadAloud components** (`work/ReadAloud` from the work session, `offline/ReadAloud` from this one) both on `/w`: kept the follow/offline one (SPEC §11 is theirs; it splits long text so Chrome does not stop after ~15 s, stops on leaving the page, reads the precision, has bn/en/no-voice e2e tests); removed `work/ReadAloud.tsx` and its two `work.readAloud.*` keys; the work spec's read-aloud test now checks all spoken pieces. DESIGN/ARCHITECTURE: kept both sides |
| AI text | `…-10` @ 7d0f8aa | `package.json` scripts: kept `export:ocds` and the three `ai:*`; ARCHITECTURE rows kept |

Before these merges, an earlier run had made the same merges on a branch `integration`
(`.claude/worktrees/integration`, 8b3d13c, merges only, nothing running). I redid them on my own
branch and compared: the resolved trees differ only in ARCHITECTURE wording, an import order, and
the read-aloud test. That branch is left as it was (not mine to delete); it can be removed.

### Integration bugs found and fixed

1. **Typecheck failed after the merges**: the contribution pin picker (`contrib/PinPicker.tsx`) was
   written against the foundation's stub map engine; the map branch made `dataVersion` required
   and now adds DeshMap's data layers to every engine map. New `EngineOptions` form
   `{ dataLayers: false }` (no `dataVersion`): basemap plus the page's own layers. The pin picker
   uses it, so other works' pins and place shading are not mistaken for the work being pinned.
2. **Search → place on the map did nothing** (found by walking the journey): the overlay called
   `onPlaceSelect` (the map starts a navigation to `?place=`) and then `history.back()` to drop its
   own history entry, which cancelled that navigation; the place was never selected and Back then
   left the site. Now the overlay pops its entry first and hands the place over in its `popstate`
   handler. Checked in the browser (bn and en queries) and by `e2e/integration.spec.ts`.
3. **Icons vanished from buttons with long labels** (home "কাছের কাজ দেখুন" / "এলাকা বেছে নিন" at
   360 px; seen in screenshots): `Button` now has `[&>svg]:shrink-0`.
4. **The map route went over its JS budget**: 175.1 KB gzip merged (each feature's few KB landed in
   first-load chunks). `src/components/shell/HomeSheetLazy.tsx` loads the place sheet's follow and
   share buttons as their own chunk (still server-rendered) and the bell client-only; `HomeShell`
   loads the search overlay after the page starts; `HomeShell` fetches the buttons at idle
   (`preloadPlaceActions`, the Next docs' "preloading before interaction"), so a tapped place
   never waits for them. Now **168.8 KB** (budget 170). A dynamic import in the server component
   did not split anything with Turbopack; one in a client module does.
5. **e2e expectations that the merge changed on purpose**: picking a place in the search overlay
   on the map now selects it on the map (`/?place=`), as the map and search sessions both
   intended (the search tests had expected `/place/…`, because the foundation's map passed no
   `onPlaceSelect`). Updated, and the place name is matched in both encodings of য়.
6. **Tests that broke when run together or repeatedly**: the corrections form allows 10 requests
   an hour per address, and `work-corrections` (and my spec) sent from 127.0.0.1, so the third
   suite run in an hour was refused — each test now sends its own `x-real-ip`, as the
   contributions specs do. `map-journeys` "a tap on a place selects it" read Kapasia's chip in one
   frame and failed about 1 in 10 (the same with the shell as it was before my changes); it now
   waits for the chip (16 of 16 after).

### Wiring added (each was asked for in a handoff, or nothing led to the feature)

- **Open Graph images on place, firm and office pages**: `generateMetadata` uses `shareMetadata()`
  (card image, `summary_large_image`); the firm keeps `og:type=profile`. e2e asserts `og:image`.
- **Way to `/following` from the map** (asked by follow): the bell (`FollowingLink`) in a place's
  sheet header and, on the country view, in a row under the two big buttons (in the header it broke
  the one-line title). **Ways to `/about`, `/data`, `/corrections`** (asked by open data): that row
  has "দেশম্যাপ সম্পর্কে" and "খোলা তথ্য"; every framed page has a hairline footer with all three.
  `/me` links to `/following` (SPEC's `/me` lists alerts, which live there).
- **Follows on accounts** (asked by follow; SPEC §9 "in the account for signed-in users"):
  `accountIdOf()` returns the passkey session's account; sign-in and sign-up call
  `linkIdentityFollows()` beside `adoptDeviceContributions()`. Tested end to end (sign up with a
  virtual passkey, follow, the row belongs to the account).
- **Worker housekeeping for contributions** (asked by contributions): a `contributions` job (hourly:
  `purgeMedia`, `pruneSessions`); `pnpm worker` now loads `worker/ai/node-hooks.mjs` so jobs can
  import `server-only` modules. Ran `pnpm worker --once --force contributions` against `deshmap`.
- **Correction requests reach the moderators** (asked by the work session): `/admin/corrections`
  (new console section with a count badge), `POST /api/admin/corrections`, `src/app/corrections/review.ts`,
  migration **141_correction_review.sql** (adds the log action `correction`; applied to `deshmap`;
  the int tests apply it to `deshmap_test`). The sender sees the status on `/corrections`; the
  note is moderators-only. Integration test + e2e.
- eslint ignores `test-results/` and `playwright-report/` (asked by two sessions).

Not wired, on purpose: the **AI API worker is not a worker job** — it has never called the real
API, and paid calls on a schedule are the owner's decision once `ANTHROPIC_API_KEY` and
`DESHMAP_AI_CAP_USD` are set (`pnpm ai:worker`, docs/AI.md). `getWork` is not wrapped in React
`cache()` (asked by AI; ~3 ms per work page, and the AI scripts import it under plain Node).

### Journeys walked at 360×740 in Bangla (dev server, screenshots looked at)

Home → near me (geolocation 24.10 N 90.57 E: Kapasia upazila, card offers Kapasia union) → the
feed → a work card → work page → story timeline → place page (Gazipur, via the trail) → its top
firm → firm page. Search "কাপাসিয়া" and "kapasia" on the map → Kapasia selected, map flown there,
Back → map. Follow Kapasia → bell (১) in the header → `/following`. Work page → "ছবি" → photo
uploaded and sent → moderator signs in at `/admin`, approves → a stranger sees the photo in
"নাগরিকদের দেওয়া তথ্য". No console errors on any of them. The journey script cleaned up its rows
and files.

### Test results

| Run | Result |
|---|---|
| `pnpm test` | 675 passed (72 files) |
| `pnpm test:int` | 115 passed (live `pub` + `deshmap_test`) |
| e2e, dev on 3220, first full run (before the fixes above) | 298 passed, 7 failed, 49 skipped: 6 were the search tests above, 1 a phone navigation timeout in `feed.spec` screenshots that passed on rerun |
| e2e, `E2E_PROD=1`, first run | 310 passed, 2 failed (the JS budget; my integration spec's cleanup racing a parallel worker — both fixed) |
| e2e, `E2E_PROD=1`, second run | 312 passed, 0 failed, 48 skipped (offline, push with throwaway VAPID keys, budget 168.8 KB) |
| e2e, dev on 3220, second run | 308 passed, 1 failed (`map-journeys` chip read in one frame — fixed, see 6), 51 skipped |
| e2e, `E2E_PROD=1`, third run (after the idle preload) | 307 passed, 6 failed: 4 the corrections rate limit (fixed, see 6), `push-worker`'s second notification and a phone click in `feed.spec` timing out at load ~30; all 6 then passed against the same build (18 passed in that rerun) |
| **e2e, dev on 3220, final** (code as tested) | **308 passed, 1 failed, 51 skipped** (18.2 min). The failure: `push-worker` (desktop), the next-to-last test of the run; it passed in the first two dev runs and two production runs and passes 3 of 3 alone (2 s each). `public/sw.js` and `/following` were not changed at integration |
| **e2e, `E2E_PROD=1`, final** | the third run above is on the final application code (only e2e files changed after it); its 6 failures passed against the same build. JS on `/` 168.9 KB |

Skips are by design (one-device tests; production-only tests in dev; the push worker spec needs
full Chromium on desktop). Push specs ran with throwaway VAPID keys made in the shell and never
written anywhere, and `DESHMAP_PUSH_TEST_HOSTS` / `E2E_PUSH_HOSTS` = 127.0.0.1:3258,3259.

### Measured

Production build (`next start`), JS = every `<script src>` but `noModule`, gzip -9:

| Page | JS | HTML |
|---|---|---|
| `/` (country) | 168.8 KB in 9 files (budget 170; 1.2 KB to spare) | 28.4 KB |
| `/?place=U-166` | 168.8 KB in 9 files (+ the buttons' chunk as it renders) | 26.6 KB |
| `/w/C-520801` | 154.8 KB in 8 files | 40.2 KB |
| `/place/gazipur-kapasia` | 163.0 KB in 9 files | 54.5 KB |

Warm responses under `next start` (best of 4 by curl, machine load average 20–30 from other
projects): `/` 25 ms, `/?place=U-166` 21 ms, `/w/C-520801` 25 ms, `/place/gazipur-kapasia` 28 ms,
`/place/BD` 31 ms, firm 17 ms, office 17 ms, `/search?q=kapasia road` 26 ms, `/api/search`
(instant, Bangla) 14 ms, `/following` `/about` `/corrections` 7 ms, `/data` 15 ms,
`/api/v1/works?place=U-166` 7 ms; a zoom-8 place tile over Gazipur 35 ms cut, then 4–6 ms from
memory (52.7 KB uncompressed).

### Docs updated

ARCHITECTURE (bucket list, module map, slot table, sections of every feature, the engine option,
the search fix and the lazily loaded overlay, follows on accounts, worker jobs,
`/admin/corrections`, migration 141, route stubs all replaced, the merged app's performance
budget and page weights), SPEC §7 and §9, DESIGN (frame footer, ways off the map).

### Known issues and what is left

- **Budget margin is 1.2 KB** on the map route. Anything new there must load on demand.
- **Owner decisions still open** (from the open-data handoff): the OCDS ocid prefix
  `ocds-deshmap-` (unregistered), the provisional CC BY 4.0 data licence, `/about`'s "not a
  government website", the Election Commission ADP project in the JSON API; and (map) whether the
  3.2 MB of simplified boundaries in `public/geo` may be committed.
- **Production settings not set**: `DESHMAP_ORIGIN` (passkeys, the same-origin check, absolute
  `og:image`), VAPID keys (push is off and says so), `ANTHROPIC_API_KEY` + `DESHMAP_AI_CAP_USD`.
- **Nothing scheduled yet**: no deploy units for the web app or the worker (`pnpm worker`), the
  nightly `pnpm export:ocds` after `etl/build/swap.sh`, the AI worker (`pnpm ai:worker`, a cost
  decision). Tiles go out uncompressed: the front proxy should gzip
  `application/vnd.mapbox-vector-tile`.
- **Citizen pins** reach the work page only; tiles and feeds do not read `app.citizen_place`.
- **Follows on an account** reach the server when `/following` is opened (the follow client syncs
  there); a device that never opens it keeps its list on the device.
- **Requests for the data session** (unchanged from the feature handoffs): `work_type`,
  `fiscal_year`, `value_taka` on `work_place`; place×firm / place×office rollups; precision counts
  in `place_summary`; `work.search` from NFC text without joiners plus Bangla stems; an index on
  `lower(record.package_no)`; T-1387615 placed in the wrong Kishoreganj. "Citizen places as built"
  can move from ARCHITECTURE back into docs/DATA.md.
- **Map sheet**: on the country view, what comes after the national feed (stage key, settings,
  theme switch) is never reached because the feed loads forever; language is in the header and
  `/me` has the theme. Worth a design decision.
- **Small things**: the admin console's five tabs scroll sideways on a phone; Next answers 500 for
  a malformed `%` escape on any path; `getFirmStats` / `getOfficeStats` and the data layer's basic
  `search()` are unused by pages; the styleguide still demos `map.nearMe.found` / `map.layers.soon`.
- **Flaky under load** (seen once each, passed on rerun): `feed.spec` screenshots and "a firm's
  and an office's works page" (phone), `push-worker` (desktop, production); the feature sessions
  reported `sheet.spec` "less motion" and a firm-page phone test. A full dev run takes ~18–21 min
  on 3 workers, a production run ~8–11 min plus the build.
- **Leftover branch**: `integration` (`.claude/worktrees/integration`, 8b3d13c) from an earlier run
  of this step; clean, not merged, not mine; delete it when convenient.
- e2e browsing of work pages without AI text adds rows to `app.ai_request`; I deleted the ones my
  runs made, and the identities my runs left. The two identities from 07:11 UTC predate me.
