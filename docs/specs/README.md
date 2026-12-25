# Specs: one folder per step

A step is a piece of work the owner would name: "pages and feed", "sign-up", "village-level places".
How a step moves from spec to release is in `docs/FACTORY.md` section 0.

```
docs/specs/<step>/
  SPEC.md      what a person can do after it, and why        (orchestrator, from the owner's answers)
  PLAN.md      how: data, routes, files, switch, cards, tests (planner, from the code)
  cards/NN-<name>.md   one page per card                       (orchestrator)
```

## SPEC.md holds

1. **Goal** in two sentences.
2. **Rulings it rests on**: the owner's words or picks, with the date.
3. **What a person can do**: short stories, each from a person's side.
4. **Acceptance checks** `A1…An`: "when …, a person sees / can …". Each one can be tested on a phone.
5. **Words on screen** that matter (Bangla and English), where the wording is part of a rule.
6. **What is out**, and which later step holds it.
7. **Rules**: which written rules it touches, which it changes, and which stay.
8. **Open questions** for the owner, each with the default that is built if no answer comes.

No file names and no code in a spec. A reader who has never seen the repo must be able to follow it.

## PLAN.md holds

1. **What exists and is reused** (file and function names).
2. **Decisions**: each with the choice, the one other option weighed, and why.
3. **Data**: tables, migrations (numbers), what is read from `pub`.
4. **Routes and screens**: new and changed, with the server / client split.
5. **The switch**: its name, where it is read, what is hidden while it is off.
6. **Cards**: order, which may run side by side (different files only), the checks each makes true.
7. **Tests**: for each acceptance check, the test that proves it (unit, integration or e2e spec).
8. **Risks** and what would make the plan wrong.
9. **Measured**: tokens per card, filled in as cards finish.

## Steps

| Step | Folder | State |
|---|---|---|
| Network step 1: pages and feed | `network-1-pages-feed/` | Released 25 December 2026 (`a8cd235`, migration 160 applied); the switch is on in the private preview. To switch off: delete `DESHMAP_NET_PAGES_FEED=on` from the settings file and restart `deshmap-web` |
| Network step 2: sign-up | `network-2-sign-up/` | Built 25 December 2026 on branch `net2-step` (cards C1–C15; migration 161 applied); docs written (C14). Waits for the gates, the walk and the release; the switch `DESHMAP_NET_SIGNUP` stays off until then. Email, texts and Facebook are proved against fakes only; the preview uses the `screen` sender. To switch on or off: docs/SIGNUP.md "Switching sign-up on and off" |
| Network step 3: posts | `network-3-posts/` | Part 1 (cards 1–16: posting, photos, reading on pages, the feed, map sheets, comments, likes) built 26 December 2026 on branch `net3-step`, not merged. Part 2 (cards 17–33: reports, removal and blur asks, the moderator's console, the hold, rules page, Terms and Privacy, leaving) is not begun and waits for the owner. The switch `DESHMAP_NET_POSTS` is off everywhere and stays off until part 2 is there; migration 170 stands in test databases only |
| About here: works at an institution only one list places | `about-here/` | Spec and plan of 25 December 2026 (branch `ah-about-here-spec`); no card started. Gate `agent_site_about` (to be created closed), switch `DESHMAP_ABOUT_HERE` (off) |
| Researched footprints: the sites of the largest contracts, from public documents (card family RF, method 12) | `researched-footprints/` | Spec and plan of 25 December 2026 (branch `rf-spec`); no card started. Six gates to be created closed (`rf_printed_pin`, `rf_two_list_pin`, `rf_rhd_stretch`, `rf_lged_road`, `rf_place`, `rf_about`; migrations 313-319); no switch of its own (`rf_about` also needs `DESHMAP_ABOUT_HERE`) |
