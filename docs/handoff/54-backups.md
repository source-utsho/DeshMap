# 54 — Card 8b: backups of app data, proved by a restore drill

Branch `card-8b-backups`, from `main` db41b98. No migration, no data change, no gate opened, nothing
written to the live `deshmap` database, its upload folder, its backup folder or the warehouse; no
deploy. The installed systemd units are unchanged (the unit files in `deploy/units` did not need a
change). Every test backup went to a scratch folder and every restore to a new scratch database
(`deshmap_drill_<time>`) that the drill dropped; none is left (`pg_database` checked).

## What was built

- **`deploy/backup.sh`**, rewritten (still run nightly at 05:50 by `deshmap-backup.timer`):
  - covers the whole `app` schema (`pg_dump -n app`, read-only) and every photo file in
    `$DESHMAP_DATA_DIR/uploads`; `pub`, `gz` and `etl` are rebuilt, not backed up;
  - checks, each fatal: the dump is not empty, **every live `app` table has its data in the dump**,
    `schema_migration` has rows, decrypt + full readback, the photo archive decrypts and lists and
    holds files when the folder has any; the encrypted files are not empty;
  - counts rows per table from the dump itself (COPY lines), so the counts are those of the dump's
    snapshot, and writes them with the photo count and sizes to `manifest.json`;
  - builds in `.partial-<day>` and renames to `<day>` only after every check, so a dated folder is
    always a good backup; a failure logs `FAILED: …`, removes the partial folder and exits 1 (the unit
    shows failed); a lock stops two runs at once; a second run on a day already done exits 0;
  - keeps 14 days by the folder's date (`KEEP_DAYS=14`), only after a good run.
- **`deploy/restore-drill.sh [night]`**: checks `SHA256SUMS`, restores into a new database and a new
  folder under `$TMPDIR`, prints rows per table (recorded / restored / live, live counted read-only)
  and photo files, checks every photo still shown or waiting has both files, fails when a restore
  differs from `manifest.json`, then drops both (`KEEP=1` keeps them). Refuses any other database
  name and the live upload folder.
- **`src/lib/backup/status.ts`** (+ test): `lastGoodBackup` (newest dated folder with a valid
  `manifest.json`; a folder from before manifests by its `SHA256SUMS` time), `backupHealth` (stale
  after `BACKUP_STALE_HOURS` = 26), `backupLogLine`.
- **`/admin`**: `BackupStatus` under the queue: "Last good backup: <date, time> (<ago>)" with the
  rows and photo files it holds; a warning box (`role=alert`, `st-overdue`) when it is over 26 hours
  old or there is none. bn and en, dates and numbers through `src/lib/format`.
- **Worker**: the hourly housekeeping line ends with `backup ok, N h old (<day>)`,
  `BACKUP STALE: …` or `BACKUP MISSING: …` (journal of `deshmap-worker`).
- **Docs**: ARCHITECTURE "Backups and restore" (new: what, when, checks, retention, how it is seen,
  the drill, **the exact restore commands**), a module-map row; SPEC §8 `/admin` line; `.env.example`
  lists the backup settings.
- **e2e** `e2e/admin-backup.spec.ts`: signed out nothing is shown; signed in, the card's state and
  text match what `lastGoodBackup` reads from the same folder; no sideways scroll on the phone.

## Decisions not in the brief

- **Retention stays 14 days, by the folder's date, not "the newest 14"**: the privacy page promises
  14 days (`KEPT.backupSec`), and keeping the newest 14 would keep a photo longer than promised after
  missed nights. `src/lib/legal/facts.test.ts` now checks `KEEP_DAYS=14` instead of `-mtime +14`.
- **A photo that vanishes during the archive is not a failure** (`--ignore-failed-read`; the
  archive's own count goes in the manifest): e2e runs take their photos away at any hour. A photo
  file of 0 bytes is a log note, not a failure (one broken upload must not stop every backup).
- **Stale = over 26 hours** (nightly 05:50 plus two hours for a slow run or a late catch-up).
- **Both** `/admin` and the worker line, since the owner sees `/admin` and the journal is where a
  server person looks. No push or e-mail alert: there is no alert channel for the owner beyond the
  moderators' daily queue push, and adding backup state to it was not asked.
- The scripts honour `$DESHMAP_ENV` (the settings file path CLAUDE.md names), which also made it
  possible to test with a scratch upload folder.
- The e2e spec cannot plant a backup folder for a server it did not start, so it expects whatever
  state the folder is in; the unit tests cover every state, and the stale state was also run
  end to end once (`DESHMAP_BACKUP_DIR` = a scratch folder with a 3-day-old manifest: warning shown).

## What was measured (20 Dec 2026, read-only on live)

- New backup of live: 1.1 s, 1.3 MB; 30 `app` tables, 5,791 rows (6,252 an hour earlier: the
  hourly `rate_limit` prune), 0 photo files. Drill on it: restore 0.3 s, **every table equal to
  the manifest and to live**, DRILL OK.
- Drill on the **latest nightly** (`~/backups/deshmap/2026-12-20`, 05:50, made by the old script, no
  manifest): restored into a scratch DB in 0.4 s; 12 photo files restored; the 6 photos shown or
  waiting in that backup all had both files; `schema_migration` 13 rows against 17 live and no
  `admin_push` table (migrations 143–145 and 151 were applied after 05:50 by the ship step: the
  restore commands run `pnpm db:migrate` for this). DRILL OK.
- Fault tests in scratch: missing key → `FAILED`, exit 1, no dated folder; an unreadable photo
  folder mid-run → `FAILED`, exit 1, partial folder removed; a folder with a 0-byte photo → note,
  backup good, drill restores 3 of 3; retention with folders 20, 15, 14, 13 and 1 days old removed
  the 20- and 15-day ones.

## Off-site copy: plan and cost (the owner's decision; nothing added)

Today every backup, the database and the age key that opens the backups sit on one disk: a lost
disk loses all three. `backup.sh` already copies and checks with `rclone` (`--immutable`, then
`rclone check`) when `DESHMAP_BACKUP_REMOTE` is set; nothing else needs code.

1. Choose an object store; an rclone remote such as Backblaze B2 or Cloudflare R2 (both S3-style).
2. Make a bucket with **object lock or a "keep for 30 days" rule**, and a key that can write but not
   delete (B2: an application key without `deleteFiles`), so a broken or taken-over server cannot
   wipe the copies. A lifecycle rule deletes copies after 30 days (the privacy page then has to say
   30 days for the off-site copy, or the rule says 14).
3. `rclone config` on the server, `DESHMAP_BACKUP_REMOTE=<remote>:<bucket>/deshmap` in the settings
   file; the next 05:50 run copies and checks. `deploy.sh` stops warning.
4. Keep the age key (`~/services/deshmap/backup-key.txt`) **somewhere else again** (the owner's
   password manager), never in the bucket. Without it no backup can be opened.
5. Once a quarter: download one night from the bucket and run `deploy/restore-drill.sh` on it.

Cost: a night is 1.3 MB today, so 14–30 nights are well inside the free tiers (both give about
10 GB free; my last-known list prices beyond that are about USD 6–7 per TB-month on B2 and
USD 15 per TB-month on R2, with no fee to download from R2; check them before deciding). Each night
archives **all** photos again: at ~0.3 MB a photo (both sizes), 10,000 approved photos are ~3 GB a
night, ~90 GB for 30 nights, about USD 1 a month. When photos pass a few GB, switch the photos to an
incremental `rclone copy` of the folder (through an `rclone crypt` remote) and keep only the
database dump nightly.

## Left open

- **No off-site copy** (above).
- **The e2e tests write into the live `app` schema and the live upload folder** (and clean up after
  themselves), so nightly backups hold test data: the 20 Dec 05:50 backup's 8 contributions and 12
  photo files were all e2e. Live now has 2 `app.media` rows from 9 Dec tests with no files (their
  contribution was removed) and 1,935 empty shard folders in `uploads` from test churn. Harmless
  for backups; worth moving the e2e runs onto a test database and folder before launch.
- SPEC §8 still says photos are "taken now or from the gallery"; the owner's ruling is live camera
  only. Not this card's: whoever owns the capture flow should check the code and rewrite the line.
- The `/admin` card and the worker line read the backup folder of the machine they run on; that is
  the same server today.
- After the deploy the 2026-12-20 nightly (old script) is read by its `SHA256SUMS` time; the first
  `manifest.json` is written by the 21 Dec 05:50 run. Nothing to do for the ship step: no migration,
  no unit change.
