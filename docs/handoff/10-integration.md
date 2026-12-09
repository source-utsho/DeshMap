## Integration: all eight feature branches merged into main and wired together

Main is at `__SHA__`: 8 merge commits (in the order asked), then 3 integration commits and the docs.
Every feature's behaviour is kept. Checks on the final tree: __CHECKS__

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

__RESULTS__

### Measured

__MEASURED__

### Docs updated

ARCHITECTURE (bucket list, module map, slot table, sections of every feature, the engine option,
the search fix, follows on accounts, worker jobs, `/admin/corrections`, migration 141, route stubs
all replaced), SPEC §7 and §9, DESIGN (frame footer, ways off the map).

### Known issues and what is left

__LEFT__
