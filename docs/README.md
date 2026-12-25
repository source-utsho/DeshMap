# DeshMap docs: what to read for a task

**Do not read whole docs.** Together they are over 700 KB, and every step of a session reads its
whole context again. Find the sections your task touches and read only those:

```
grep -n '^#' docs/DATA.md                  # the section list, with line numbers
sed -n '<from>,<to>p' docs/DATA.md         # one section
grep -n 'site_kind' docs/*.md              # where a term is explained
```

`CLAUDE.md` (always loaded) holds the hard rules. `docs/FACTORY.md` holds the rules for how sessions work.
A step being built has its spec, plan and cards in `docs/specs/<step>/` (`docs/specs/README.md`); read only the
parts your card names.

## The docs

| Doc | Size | What it holds | Read it when |
|---|---|---|---|
| `SPEC.md` | 38 KB | What the product does: routes, features and what "done" means | You add or change a feature (read that feature's part) |
| `DESIGN.md` | 93 KB | Look and behaviour: tokens, map, the round-2 phone app (live map, camera, stories, capture), components, words | You change anything people see (the part for that screen) |
| `DATA.md` | 142 KB | Where data comes from, what may be shown (§2 allow-list), the `pub` tables, build rules (ids, linking, stage, location, work type), checks, R1 sources | You touch `etl/`, `pub` or show a new field (§2 always, plus the rule you change) |
| `SOURCE.md` | 60 KB | The `src` copy of the warehouse: running it, each source table, joins, traps | You change what is copied from the warehouse |
| `LOCATE.md` | 196 KB | The location engine: rules, methods 0–8, `gz` gazetteer, tiers, gates, agent-session sheet, licences, open owner decisions | You work on where a work is shown (rules plus your method only) |
| `ARCHITECTURE.md` | 120 KB | Module map, request flow, data layer, search, no data giveaway, map route, i18n, contributions, migrations, backups, ports, performance budget (sign-up: a pointer to `SIGNUP.md`) | You need to find where code lives (module map first) |
| `SIGNUP.md` | 36 KB | Network step 2, sign-up: files, every `/api/auth` address and its answers, migration 161, marks and locked values (the contact key), codes, limits, senders, screens, tests, switching it on (operator), known and not built | You touch accounts, ways, positions, sign-up screens, or switch sign-up on |
| `AI.md` | 39 KB | Plain titles and explanations: session path, API path, the prompt | You work on AI text |
| `handoff/NN-*.md` | 830 KB in all | What each past session built, measured and left open | You continue that session's work (read only that one, its last section first) |
| `history/` | | Records moved out of the docs (review rounds) | Rarely: to learn why a rule exists |

## Task → sections

| Task | Read |
|---|---|
| A data or location rule | DATA §2, DATA's section for the rule, LOCATE "Rules the engine keeps" plus your method, `etl/build/test_rules.sql` cases nearby |
| A new record source | DATA §2 and "Other sources (round 2, R1)", SOURCE's table section and "Traps" |
| A screen or component | DESIGN's part for it plus "Words", ARCHITECTURE "Module map" and "i18n" |
| The map | DESIGN "The map", ARCHITECTURE "The map route" and "Performance budget" |
| The Feed, Now, page headers, Pages to follow, office follows (network step 1, behind `DESHMAP_NET_PAGES_FEED`) | SPEC §2, §5, §9; DESIGN "The three panes", "Components", "Words"; ARCHITECTURE "Lists and `/api/feed`", "Follow, alerts and offline"; `docs/specs/network-1-pages-feed/` |
| Contributions, accounts, moderation | SPEC's feature part, ARCHITECTURE "Contributions, accounts and moderation" |
| Sign-up, `/me`, a member's area and position, deleting an account (network step 2, behind `DESHMAP_NET_SIGNUP`) | SPEC §8 "Accounts"; DESIGN "Components" (Join sheet, Ways list, Delete account) and "Words"; `SIGNUP.md` (the section you need; "Switching sign-up on and off" to switch it on), ARCHITECTURE "Backups and restore" for the contact key; `docs/specs/network-2-sign-up/` |
| Warehouse work (another repo) | That repo's own docs and the memory notes; never DeshMap's docs |

## Keeping the docs small

- A doc says how things are **now**. When a rule changes, rewrite its paragraph; do not append "Fix round N" sections.
- What a session did, measured and left open goes in its `handoff/NN-*.md`. Older records go to `history/`.
- A doc that grows past about 100 KB gets split or trimmed by the next session that touches it.
