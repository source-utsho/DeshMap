# DeshMap — working rules

DeshMap shows people in Bangladesh the government work planned, tendered, under way and finished near
them, with the full details of each.

**Before reading any doc, read `docs/README.md`.** It says which sections to read for your task. The docs
are over 450 KB together, so never read them whole. **How sessions work** (cards, builder and
reviewer, which tests, pushing, cost) is in `docs/FACTORY.md`.

The docs are SPEC (what it does), DESIGN (look and behaviour), DATA (data and the allow-list), SOURCE (the
warehouse copy), LOCATE (the location engine), ARCHITECTURE (where the code is) and AI (AI text).

## Hard rules

- **This repository is public.** Never commit secrets, passwords, tokens, data extracts, database dumps,
  uploaded files, or anything copied from another private codebase. Settings live outside the repo
  (`$DESHMAP_ENV`, default `~/services/deshmap/deshmap.env`, mode 600).
- **The source warehouse is read-only.** DeshMap copies from it; it never writes to it, never changes a
  grant, never changes what is collected. Every warehouse query goes through the read-only command in
  `docs/DATA.md`, one at a time, with a statement timeout. All joins and heavy work happen in DeshMap's
  own database.
- **Never export or show:** beneficial owners, anything election-related, `union_reps`, `mps`, the
  closed citizen-report / RTI / ACC columns of `gov_projects`, national ID numbers. See the allow-list
  in `docs/DATA.md`. When unsure whether a column may be shown, leave it out and say so in your report.
- **Location honesty.** A record is drawn as a pin or a line only when its precision is P1 or P2.
  Everything else belongs to a shaded place and carries a precision badge. Never jitter, never
  invent coordinates, never put a pin on a centroid. One exception (owner, 25 December 2026): a
  work whose institution two independent readers agreed on, where only one list gives that
  institution's position, may also show an "about here" marker (প্রায় এখানে) at that list's own
  point, never moved. It looks unlike a pin, says "about here, not exact", keeps the work's shaded
  place and badge, is not counted as drawn, and shows only while its gate `agent_site_about` is open
  on a passing measured read. Never from another work's pin or LGED's school survey, never on a
  place centre.
- **Indicators are not accusations.** Wording is neutral and factual, the source record is always linked.
- **A visitor's GPS position stays on their device** unless they deliberately attach it to a report or a
  post. A photo in a member's post always carries the position of the phone at the moment it is taken
  (owner, 25 December 2026); without a position a member can post words only. Everybody sees the name of
  the union or upazila it was taken in; only moderators see the exact spot.
  One exception (owner, 25 December 2026): a signed-in member who presses "Where I am now" or turns on
  "Keep my area where I am" sends their exact position. DeshMap keeps only the latest one, locked, shows
  it to nobody, and deletes it when the member turns that off or deletes the account.
- User-submitted content is invisible to everyone but its author and moderators until approved.

## Stack

Next.js 16 (App Router, `src/app`, request gate in `src/proxy.ts`) · React 19 · TypeScript strict ·
Tailwind 4 (tokens in `src/app/globals.css`) · MapLibre GL JS 6 + PMTiles basemap · Postgres 16 + PostGIS
(`postgres` client, `src/lib/db`) · zod · vitest · Playwright. Package manager: pnpm 10.

Check current library documentation (Context7) before using an API you are not certain of — several of
these libraries had major releases in 2026.

## Layout

```
src/app/            routes (pages, /api)
src/components/     UI components
src/lib/            server and shared logic (db, i18n, format, geo, auth, …)
worker/             background jobs (alerts, images, AI text)
db/migrations/      NNN_name.sql, applied in order by `pnpm db:migrate`; never edit an applied file
etl/                copy from the warehouse, build DeshMap's tables, reconciliation checks
scripts/            one-off and maintenance scripts
deploy/             systemd unit templates, install/deploy scripts
e2e/                Playwright tests
docs/               README (start here), FACTORY, SPEC, DESIGN, DATA, SOURCE, LOCATE, ARCHITECTURE, AI;
                    handoff/ (per session), history/ (moved-out records)
```

Two schemas: `pub` is rebuilt from the warehouse and may be dropped at any time; `app` holds what
people create and is never rebuilt. `app` tables refer to records by `record_id` (stable, derived from
the source), never by a `pub` surrogate key.

## Commands

```
set -a; . ~/services/deshmap/deshmap.env; set +a     # settings for local work
pnpm exec next dev --hostname 127.0.0.1 --port <your dev port>   # never `pnpm dev` (3220 is the preview)
pnpm typecheck && pnpm lint && pnpm test
pnpm test:int       # integration tests: live pub (read) and deshmap_test (write)
pnpm db:migrate
pnpm worker         # background jobs (alerts, housekeeping, contributions); --once, --force <job>
pnpm test:data      # DeshMap's numbers against the warehouse
pnpm test:e2e       # E2E_PORT=<your dev port> to run beside other sessions; E2E_PROD=1 against next start
```

Database shell: `docker exec -it deshmap-pg psql -U deshmap -d deshmap`. Tests that write use the
database `deshmap_test` in the same container.

## Conventions

- Bangla is the default language; every user-facing string exists in `bn` and `en` in `src/lib/i18n`
  (one file pair per namespace in `src/lib/i18n/messages`; docs/ARCHITECTURE.md "i18n").
  No string literals for people in components. Numbers, taka and dates go through `src/lib/format`.
- Plain words. A farmer and a journalist both use this. No procurement jargon without an explanation.
- Server components by default; client components only where there is interaction. The map is one
  client island.
- SQL is written by hand with the tagged-template client; every query that takes user input is
  parameterised. No ORM.
- Every exported function that encodes a rule (stage, precision, indicator, formatter, matcher) has a
  unit test beside it (`*.test.ts`).
- Comments say why, not what.
- Phones first: design and test at 360×740 on a slow connection before anything wider.
- Do not add a dependency for something 30 lines would do. If you add one, say why in your report.
