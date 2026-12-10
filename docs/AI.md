# DeshMap — AI text (plain titles and explanations)

docs/SPEC.md §13. For each work, a plain Bangla title and three short lines — **what is being done
and where · who is paying and how much · who is doing it and by when** — in Bangla and English,
written by a model from the published facts only, checked by code, and shown on the work page
labelled as machine-written with the official wording beside it.

This file is also the **instruction sheet for agent sessions** that fill the queue by hand on the
Claude subscription, at no API cost ("Session path" below). Follow it exactly.

## How it works

```
getWork(recordId) ──► buildFactSheet() ──► fact sheet (JSON, both languages) ──► source_hash
                                                    │
                     ┌──────────────────────────────┴──────────────────────────┐
          session path (agent session, no API cost)                 API path (worker/ai, paid)
          pnpm ai:export → queue/*.jsonl                             pnpm ai:worker
          agent writes answers/*.jsonl                               Claude API, one call or a batch
          pnpm ai:import                                             every call logged in app.ai_spend
                     └──────────────────────────────┬──────────────────────────┘
                                validateAnswer() — every rule below
                                                    │
                               app.ai_text (record_id, source_hash) ──► AiExplanation on /w/…
```

- **Fact sheet** (`src/lib/ai/facts.ts`): what (the published title, description when it says
  more, the record's own location words, work type, nature), where (the most precise places with
  their precision, the larger places, or only the buying office's district when not placed), the
  buyer (organisation with its official Bangla name where `src/lib/ai/organizations.ts` knows it,
  office, funding in plain words, development partner, project), money (estimate, contract value,
  allocation — each "about" and "exact", in both languages), dates in Dhaka (tender expected,
  published, closes with time, contract signed, planned start and completion, finished,
  cancelled), the firm, the number of contracts, the fiscal year. Only facts: nothing that changes
  by itself (no sync time, no "days left"), no person's name.
- **source_hash** = the first 32 hex digits of SHA-256 of the sheet as canonical JSON. A text is
  stored under (record id, hash) and **shown only while the work's current sheet has the same
  hash**: when a tender closes, a contract is signed or a date moves, the old text disappears until
  a new one is written. `FACT_SHEET_VERSION` is part of the sheet: changing what the sheet holds
  hides every stored text — bump it only on purpose.
- **Display** (`src/components/ai/AiExplanation.tsx`, the work page's slot): title, the three
  lines (with a map pin, banknote and calendar icon; screen readers hear "what and where:", …), a
  "machine-written" chip, the official title beside it (below it on phones), and "How this was
  written" (the model, the date, a link to the records). No text → nothing is shown, and the page
  view puts the work in the queue (`AiRequestBeacon` → server action → `app.ai_request`, rate
  limit `ai:ip` 120 per 10 minutes, only from a browser that runs the page's script).
- **Queue** (`src/lib/ai/queue.ts`): open tenders without a text for their current facts, newest
  first (a text for a tender published today is shown for weeks; one closing tomorrow, for a day);
  then works visitors opened, in the order first opened. Facts whose paid answers were refused twice
  are skipped.

## Tables (`db/migrations/200_ai_text.sql`)

| Table | What |
|---|---|
| `app.ai_text` | `record_id`, `source_hash` (primary key together), `title_bn`, `title_en`, `summary_bn`, `summary_en` (three lines joined by a newline), `model`, `origin` (`session` / `api`), `prompt_version`, `created_at` |
| `app.ai_spend` | every API request: `at`, `model`, `record_id`, `source_hash`, `batch_id`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_tokens`, `cost_usd`, `outcome` (`accepted` / `rejected` / `refusal` / `error` / `max_tokens` / `stale`), `detail` |
| `app.ai_request` | a work opened while it had no text: `record_id`, `first_at`, `last_at`, `views` |
| `app.ai_batch` | Message Batches sent and not yet collected, with each request's record, hash and fact sheet and the batch's worst-case cost (`est_max_usd`), which counts against the cap until collected |

## Session path — instructions for an agent session

You are an agent session asked to "fill the AI queue" or "answer the AI queue files". You write the
answers yourself, following the prompt below. No API key is used.

1. **Settings and a queue.** `set -a; . ~/services/deshmap/deshmap.env; set +a`. Look in
   `$DESHMAP_EXPORT_DIR/ai/queue/` for `ai-queue-*.jsonl` files that have no answer file of the
   same name in `$DESHMAP_EXPORT_DIR/ai/answers/`. If there are none, make some:
   `pnpm ai:export --limit 100 --per-file 20` (open tenders first, then works visitors opened; a
   work already waiting in a queue file younger than 7 days is not exported twice).
2. **Read one queue file.** Each line is `{"facts": {…}, "reason": "tender_open" | "request",
   "record_id": "T-…", "source_hash": "…"}`. The `facts` object is the fact sheet.
3. **Write the answers**, one line per queue line, to `$DESHMAP_EXPORT_DIR/ai/answers/` under the
   **same file name** as the queue file. Each line is one JSON object:

   ```json
   {"record_id": "T-1389645", "source_hash": "5db96df4329c7129d94432ddbcd094be", "title_bn": "…", "title_en": "…", "summary_bn": ["…", "…", "…"], "summary_en": ["…", "…", "…"], "model": "claude-opus-5-5"}
   ```

   Copy `record_id` and `source_hash` exactly from the queue line. `model` is your own model id.
   Write each answer by following **the prompt** below exactly, with the line's `facts` as the fact
   sheet. Read the whole sheet before writing: the title often names the union, the road or the
   institution more exactly than `where`.
4. **Load them:** `pnpm ai:import --file <name>.jsonl`. It rebuilds each work's fact sheet as it is
   now, checks every answer, loads the good ones (origin `session`), and writes the rejected lines
   with their reasons to `answers/<name>.rejected.jsonl` (also printed). Fix each rejected line in
   the answer file and import the same file again (loaded lines are skipped as "already there").
   A line rejected as **stale** cannot be fixed: the facts changed since the export; drop it.
5. When a file is fully loaded, delete its queue file and its answer file. Report how many you
   loaded and the reasons of any rejects you could not fix.

What gets an answer rejected (`src/lib/ai/validate.ts`, tested in `validate.test.ts`):

| Rule | Rejected when |
|---|---|
| shape | not exactly `title_bn`, `title_en`, three `summary_bn`, three `summary_en` strings (plus `record_id`, `source_hash`, `model` in a file) |
| length | Bangla title 60 or more letters (grapheme clusters) or under 8; English title 80 or more characters; a Bangla line outside 12–140 letters, an English line outside 12–200 characters |
| format | a line break inside a line, markdown, a list mark, an emoji; a Bangla line not ending with "।", an English line not ending with "." |
| script | the Bangla title under 90% Bengali letters, the Bangla lines under 60% (names copied in English letters count against it); any Bengali letter or digit in the English text |
| digits | an English digit in Bangla text outside a name or code written in English letters |
| number | any number (in either digit set; grouping commas, leading and trailing zeros ignored) that does not appear in the sheet; any length of time ("৬ মাসে", "3 months") the sheet does not state |
| date | a date (day, month, year) or month that is not one of the sheet's dates or written in its text |
| money | an amount that is not one of the sheet's amounts to the precision written ("৬.২ কোটি" covers 6.15–6.25 crore); "million"/"billion" |
| name | an English word in the Bangla text that is not in the sheet; a capitalised word in the middle of an English sentence (a name) that is not in the sheet |
| place | a Bangla place name (from `pub.place`, `pub.place_alias`) that the sheet does not name in Bangla, or in English within one letter in five |
| judgement, guess | evaluative or speculative words in either language ("গুরুত্বপূর্ণ", "উপকৃত হবে", "probably", "excessive", …) unless the sheet itself uses them |
| claim | (review round 2) a clause that uses a word of a status family the sheet's stage does not support: finished / handed over / in use (only `completed`), started (under way, overdue, completion not published, completed), going on now (not completed), a contractor chosen or a contract signed (a contract, a firm or a signing date), bids or offers (never), late or on time (only `overdue`), stopped or abandoned (never), cancelled, an exact site (P1 only). A clause is exempt when it is a plan ("will", "to be", "planned to finish by", "হবে", "হওয়ার কথা", "যাবে", "পর্যন্ত") or a denial ("not", "yet", "হয়নি", "নেই") — bids and stopping only as a plan or "not published", lateness never — and when the published title or description itself uses the word. Clauses are split at ; । , and before a conjunction that starts a new statement, not inside "made and supplied" |
| name (more) | a common part of a person's name in Bangla letters (আব্দুল, করিম, রহমান, হোসেন, উদ্দিন, চৌধুরী, কুমার, …), "… অ্যান্ড সন্স", "নামের প্রতিষ্ঠান", unless the sheet has it (or its English spelling, loosely); in English in small letters too ("rahman and sons", "enterprise", "ltd") |
| number, date (more) | every Bangla number word to 99, দেড়, আড়াই, সাড়ে/সোয়া/পৌনে + a number, "twenty-one", "half a crore"; a rough count ("শতাধিক", "hundreds of"); a time relative to today ("last March", "গত বছর") |
| claim, name, number, judgement, guess (round 3) | A plan or denial word clears a claim only when it governs it: in English it comes **before** the claim ("will be built", "has not started", "No contractor has been chosen yet") or right after its subject ("Bids can be sent until…", "Completion is not published"); in Bangla **after** it ("শুরু হয়নি", "শেষ হওয়ার কথা"), and a Bangla claim in a finished form ("শুরু হয়েছে", "তৈরি হয়ে গেছে") is cleared only by a denial ("… কি না"). "Construction began in October and is due to finish soon" is a claim. More words of each family: ready, stands, erected, in place, operational, "তৈরি হয়ে গেছে", "চালু আছে", "প্রস্তুত"; crews, on the ground, poured, "ঢালাই দেওয়া হয়েছে"; "given to", "প্রতিষ্ঠানকে", "দেওয়া হয়েছে"; "a tender was received", "only one tender", "দরপত্র এসেছে", "একটি দরপত্র"; "the deadline has passed", "সময়সীমা পার হয়ে গেছে"; a side or corner ("north corner", "উত্তর পাশে", "কোণে"). Names: common name parts (ইসলাম, আলম, হক, খান, হাসান, আক্তার, খাতুন …, "-ুল ইসলাম/হক/আলম…") and firm words (বিল্ডটেক, টেক, ইন্টারন্যাশনাল, অ্যাসোসিয়েটস …). A count of people in words ("দুজন", "a couple of guards"). Judging: comparisons and size ("দ্বিগুণ", "double the", "usual price", "huge", "বিপুল"), "much-needed", "long-awaited", "দীর্ঘদিনের দাবি". Guessing: a purpose the sheet does not give ("to prevent", "to stop", "so that", "ঠেকাতে", "রোধে", "যাতে"). All 35 probes of the review are refused on both open tenders; the 21 stored texts still pass |
| grounding, claim, judgement, guess (round 4) | **English lines are made only of the sheet's words and the template's** (`src/lib/ai/grounding.ts`): every word of three letters or more is a word of the sheet (another form of one counts: "culverts", "improving" for "improvement", "bedded" → "bed"; a few plain words for the sheet's own: "staff" for "manpower", "grounds" for "premises") or one of the plain words the three lines are written with (grammar, the verbs of building, buying and mending, money, office, stage and place words). Not in the template on purpose: words of condition, use, progress, size, frequency, time of day or feeling ("still", "use", "half", "dozen", "night", "already", "traffic", "needed"). The worker asks again when a line is refused; the prompt (version `dm-ai-2`) says so. Bangla lines translate the title, so their words cannot be looked up in the sheet; they keep the families, now with: how far the work has got (অর্ধেক, বেশিরভাগ, আংশিক, "দেয়াল উঠছে", "হয়ে আছে"; half, partly; never allowed), a finished work still going on (এখনো, বাকি, চলছে; still, not yet; on `completed` works), finishing early (সময়ের আগে, আগেভাগে; ahead of time, early; never), the state of the thing (ফাটল, ভাঙা, ক্ষতিগ্রস্ত, ধস, মজবুত; crack, damaged, leaks, sturdy; never, unless the title says it), "is over", "ব্যবহার কর…", "দরপত্র দে…", "কেউ দরপত্র", a gate or "পাশে" as a site, "ডজন", "নিরাপদ", "চলাচল", "প্রয়োজনীয়", "needed", "badly". The review's probes: 0 of 38 (open tender) and 0 of 12 (finished work) accepted, the round-3 probes 0 of 35 on both tenders; all 21 stored texts still pass. **Not done:** a per-stage whitelist of Bangla sentences |
| claim, grounding, guess (round 5) | **The stage may not be denied**: on a finished work "has not started", "it is not finished", "কাজ শেষ হয়নি", and "no contractor" where the sheet names the firm, are refused (a family's `true`); "after the planned date" and "তারিখের পরে" are lateness. **An open tender is not closed** ("Tenders closed at …", "The tender closed", "টেন্ডার জমা শেষ হয়ে গেছে"). **Who pays** (`fundingClaims`): a funding word (loan, grant, aid, foreign, World Bank, ADB, JICA …; ঋণ, অনুদান, বিদেশি, দাতা, বিশ্বব্যাংক, উন্নয়ন সহযোগী …) must be in the sheet's funding, development partner, project or title; "all of the money", "fully paid", "পুরো টাকা", "একাই" are refused; and the development partner may not be named as the payer ("The World Bank paid …", "টাকা দিয়েছে World Bank") when the funding has a part of its own. **Bangla money and stage lines** (`summary_bn.1`, `.2`) are made only of the sheet's Bangla words and a template of 156 words (`TEMPLATE_BN` in `grounding.ts`: the words of all 819 stored texts' second and third lines, and the prompt's other stages). **Bangla things** (`thingsNotInSheet`): a camera, lift, AC, generator, solar, tiles, toilet, roof, stairs, classroom, mosque, temple, pond, village, town, hospital, students, teachers, internet, trees need their English word in the sheet; floors ("দোতলা", "তিনতলা") need "storey" or "floor". Reasons ("দাবিতে", "কারণে", "because", "demand") need the title's own "due to" or "demand". "near", "close to", "adjacent", "কাছে", "সংলগ্ন" are sites (a Bangla one is allowed when the English title says "near" or "adjacent"). The English template lost "old", "existing", "because", "loan", "remove", "clear", "village", "town", "city", "mosque", "market", "pond", "canal", "house", "wall", "room" (a sheet about one has the word). The review's probes: 0 of 18 and 0 of 25 (round 5), 0 of 14 and 0 of 22, round 4's 0 of 38 and 0 of 12, round 3's 0 of 35 on both tenders; **all 819 stored texts still pass**. Still not done: a whitelist for the Bangla first line and title (they translate the title; families and the things list only) |
| claim, number, date, grounding (round 6) | **The work itself comes from its own words** (title, description, location words, nature, project, office — not the organisation's name, nor DeshMap's work type, which is a rule's guess): in the titles and line 1 a road, bridge, culvert, drain, school, college, hospital, embankment, tubewell, latrine or building (and in Bangla সেতু, রাস্তা/সড়ক, কালভার্ট, ড্রেন/নালা, স্কুল/বিদ্যালয়, কলেজ, মাদ্রাসা, বাঁধ, নলকূপ, সেচ) the work's words do not name is refused ("New school in Mohammadpur", "Two bridges in Pabna", "পাবনায় নতুন স্কুল ভবন"); a count of things in words or "২টি" must be one of the work's own numbers (its title's "2 nos", its contracts or places — not a date's or a time's "2"); "new" / "নতুন" only when the work makes, buys or replaces something (not on an "Improvement"). **Who pays** (line 2): a payer word (union, upazila, parishad, ministry, department, company …; ইউনিয়ন, উপজেলা, পরিষদ, মন্ত্রণালয়, অধিদপ্তর, এলাকাবাসী …) must be the sheet's buyer, funding, partner or project ("… and the union are paying", "টাকা দিচ্ছে ইউনিয়ন পরিষদ" refused). **Lines 2 and 3 in English have the words of their job only** (`TEMPLATE_LINE2`, `TEMPLATE_LINE3` in `grounding.ts`, plus the sheet's buyer and money for line 2, its firm, dates, stage and the work's words for line 3): "more than the budget", "in two parts", "the contract will be signed the next day", "will be opened … the same day", "but is expected to finish before that", "The Local Government Engineering Department will do the work" are refused. **A date keeps its role**: a date said to be a start, a finish, a closing, a signing or a cancellation must be the sheet's date of that kind ("The work will start on 24 December 2026", the closing day, is refused). **An open tender is not past submission in Bangla either** ("টেন্ডার আর জমা দেওয়া যাবে না", "can no longer be submitted"). **Bangla context on line 1 and the title**: politicians and who started or gave a work (প্রধানমন্ত্রী, মন্ত্রী, সংসদ সদস্য, এমপি, মেয়র, চেয়ারম্যান, উপহার, উদ্যোগ), weather and water (বর্ষা, বন্যা, ডুবে …), who uses it (ছেলেমেয়ে, মানুষ, এলাকাবাসী, যাত্রী, "এই পথে"), a river or its bank, "স্থানীয়" (a local firm), a length (কিলোমিটার, লম্বা) — each needs its word in the sheet. The reviewer's probes: **0 of 45** (road tender) and **0 of 12** (hospital tender, on the rebuilt type), round 5's 0 of 18/25/14/22, round 4's 0 of 38/12, round 3's 0 of 35 (now also on the finished work: "কাজটি দেওয়া হয়েছে স্থানীয় একটি প্রতিষ্ঠানকে" is refused); **all 615 stored texts with current facts pass**. Prompt unchanged (`dm-ai-2`): a refused line comes back with its reason |
| claim, money, place (round 7) | **The kind of work comes from the work's own words too** (title, description, location words, project — not the nature's label "Works (building or repair)"): widening (widen, broaden; প্রশস্ত, "চওড়া করা"), renovation (renovate, refurbish, restore; সংস্কার, পুনর্বাসন — allowed by repair, maintenance, rehabilitation, replacing, plastering, painting …) and concrete (concrete, cement, RCC; কংক্রিট, ঢালাই, সিমেন্ট, আরসিসি — allowed by RCC, CC, PCC, casting, ঢালাই …) are refused where the work does not say so ("will be renovated" for a new dormitory, "কংক্রিট দিয়ে" for a BC road). **"Contract value"** (contract price, amount; চুক্তিমূল্য, চুক্তির মূল্য) only where the sheet's money is a contract value. **A Bangla "সদর"** (সদরে, সদরের; not সদর দপ্তর, not সদরঘাট) needs Sadar, Sadr or H/Q in the sheet: the gazetteer reads "মাগুরা সদর" as Magura, which the sheet had, so "মাগুরা সদর উপজেলায়" passed for a Mohammadpur road. **An English title before completion does not say it is done**: a bare participle or present tense (opens, opened, improved, completed, repaired, renovated, widened, built, installed, delivered …) is refused unless a plan governs it ("to be improved", "will") or the record's own words have it ("re-excavated khal"); "rebuilt" is let through for a re-construction tender (two stored titles say "Box culvert rebuilt at Chaderhat" of an open tender: they read as done and should be written again). The reviewer's probes: **0 of 48** (road; the one accepted is the true control) and **0 of 21** (hospital); rounds 3-6 still 0; **all 3,430 stored texts with current facts pass**. Prompt and facts unchanged (`dm-ai-2`, `FACT_SHEET_VERSION` 1) |
| number, claim, name (round 8) | **Storeys are the work's own, and a building's are not its foundation's** (`storeysIn`, `storeysNotInSheet`): "N-storey/storied/floor" (also "6 (Six) storied", "O5 STORIED", "G+3") and "চারতলা", "৪ তলা" must be a storey count of the work's words for the building, or of its foundation when the line says foundation ("৪ তলা ভিতসহ একতলা", "on a 4-storied foundation"); a Bangla "N তলা" may also be one of the record's floor numbers ("১২ তলায়" for "12th floor"). "A four-storied academic building" for a "single storied academic building with 4-storied foundation" is refused in both languages. **No line says work has started**: no sheet has an actual start, and a contract may be signed months after the planned start ("Work started on 2 August 2026", "কাজ শুরু হয়েছে", "began", "commenced", "kicked off", "আরম্ভ হয়েছে"); a start is said only as a plan ("was planned to start on …") or denied, and denying it on a work under way or finished is still refused. **Counts of rooms, beds, seats, flats or units in digits** ("(6-class room)", "৬ কক্ষের") are the work's own numbers. **Bangla parts the English twin would be refused for** need their English word in the sheet: লিফট (with its ending, "লিফটসহ"), বিজ্ঞানাগার/গবেষণাগার/ল্যাব, প্রাচীর/সীমানা প্রাচীর, দেয়াল (or painting, plaster, masonry), কার্পেট/পিচ/বিটুমিন, ইট/হেরিংবোন/সোলিং, লাইব্রেরি, কম্পিউটার (or PC, CPU), অডিটোরিয়াম, শহীদ মিনার, ক্যান্টিন, গ্যারেজ, ট্যাংক, বারান্দা, র‍্যাম্প. **A firm's name is the sheet's as written** (`firmNamesNotInSheet`): a run of capitalised words ending in a firm's word (Construction, Enterprise, Builders, Traders, International, Associates, Ltd …) must be in the sheet ("Munshi Construction" for M/S MUNSHI INTERNATIONAL); "<firm> of Gazipur", "Gazipur-based", "গাজীপুরের <firm>" are refused. **"Government" or "Bangladesh" inside a name** must be beside the same word in the sheet ("Eidgah Government High School" refused; "S.K Govt. Girls High School" kept). The reviewer's probes: **1 of 52** (the true control), **1 of 37** (a Bangla "রায়েদ ইউনিয়নে" for the road of Rayed GC, not a finding), **0 of 11**; round 7's 1 of 48 (control) and 0 of 21; **all 4,600 stored texts with current facts pass**. Prompt and facts unchanged (`dm-ai-2`, `FACT_SHEET_VERSION` 1) |

Writing well (what the checks cannot see — you are responsible for it):

- Write for someone in the place who has never seen a tender: everyday words, one idea a line.
- Keep names exactly as published; translate the *description* of the work, not names.
- Say plainly what is not published ("খরচের অঙ্ক প্রকাশিত হয়নি"), never fill a gap.
- Never explain what an abbreviation means unless the sheet says it (NHW, GC, BC stay as they are or
  are left out).
- The sheet's places can be wrong (the build sometimes places a work in a same-named place
  elsewhere); when the title names the place, write what the title says, and mention the mismatch
  in your report so the data session can look.
- Read your three lines aloud: they should sound like one person telling another.

## API path — `worker/ai`

Runs only when **`ANTHROPIC_API_KEY`** is set and **`DESHMAP_AI_CAP_USD`** is set to an amount
(all-time cap in USD, summed from `app.ai_spend` plus the worst case of open batches). Without a
cap it refuses to spend.

```
pnpm ai:worker --dry-run --limit 500   # queue size, token and cost estimate; no call is made (no key needed)
pnpm ai:worker                         # collect finished batches, then explain up to --limit (20) works
pnpm ai:worker --collect-only          # only collect finished batches
```

Options: `--limit N`, `--batch-min N` (default 20: with at least N works the run sends one Message
Batch at half price and the next run collects it; `0` never batches), `--model ID` (default
`$DESHMAP_AI_MODEL`, else `claude-haiku-5-5`). Exit codes: 0 done, 1 error, 3 cap reached,
4 not configured.

- **Model.** `claude-haiku-5-5`, the cheapest current model ($0.10 / $0.50 per million input /
  output tokens; batches half). It runs with adaptive thinking at `effort: "low"`, structured
  output (`output_config.format`, the JSON schema in `src/lib/ai/prompt.ts`), `max_tokens` 4000,
  and the shared instructions cached (`cache_control` on the system prompt). The validators, not the
  model, decide what is stored; switch to `claude-sonnet-5-5` with `--model` if Haiku's rejection
  rate turns out high (both prices are in `src/lib/ai/cost.ts`; a model without a price is refused).
- **Every call** is logged in `app.ai_spend` with its tokens, cost and outcome before the answer is
  stored. A refused answer is retried once with the reasons; facts refused twice are skipped.
  Refusals (`stop_reason: "refusal"`) and truncated answers are logged, not stored. Haiku 5.5 has
  no server-side fallback model, so none is configured.
- **The cap** is checked before every call and every batch against the worst case (prompt as if
  uncached, a full `max_tokens` of output); a batch's worst case stays reserved until it is
  collected.

Cost (estimated; token counts are rough because no API key was available to count them — a dry run
with a key counts a sample exactly with the free token-counting endpoint): the instructions are
about 2,300 tokens, a fact sheet about 800, an answer about 400 (measured on the demonstration
answers), with thinking about 900 output tokens. That is about $0.0005 a work one by one with the
instructions cached, $0.0003 in a batch: the 4,600 open tenders of 9 Dec 2026 for about $1.50–2.50.
`--dry-run` prints the estimate for any N.

## Files of the session path

`$DESHMAP_EXPORT_DIR/ai/queue/ai-queue-YYYYMMDD-HHMM-NNN.jsonl` (written by `pnpm ai:export`),
`$DESHMAP_EXPORT_DIR/ai/answers/<same name>.jsonl` (written by the session), and
`answers/<name>.rejected.jsonl` (written by `pnpm ai:import`). They stay outside the repository.
`scripts/ai-measure.ts <queue> [answers]` prints their sizes in rough tokens.

## The prompt (`src/lib/ai/prompt.ts`, version `dm-ai-2`)

The model gets this as its system prompt and `Fact sheet:\n<the sheet as canonical JSON>` as the
user message. An agent session follows the same text. A unit test (`src/lib/ai/prompt.test.ts`)
keeps this copy identical to the code, and checks that the example answer in it passes every rule.

<!-- PROMPT START -->
```text
You write the "what this means" text for DeshMap, a map that shows people in Bangladesh the government work planned, tendered, under way and finished near them. Your readers are ordinary people: a farmer, a shopkeeper, a schoolteacher, a local journalist. Many read only Bangla.

You get one fact sheet (JSON) about one piece of government work. Write from the fact sheet only.

Write four things:
1. title_bn: a plain Bangla title, under 60 letters. Say what is being done and where (the place). No money, no dates, no office names, no abbreviations.
2. title_en: the same title in plain English, under 80 characters.
3. summary_bn: exactly three short lines of everyday Bangla, each one sentence (two at most), each ending with "।":
   - Line 1: what is being done, and where. Name the most exact place the sheet gives: when the title or "location_text" names a union, ward, village, road or institution, use those names, with the upazila or district from "where".
   - Line 2: who is paying, and how much.
   - Line 3: who is doing it, and by when.
4. summary_en: the same three lines in plain English.

How to write the Bangla:
- Everyday words, short sentences, active voice. Say "টেন্ডার", "ঠিকাদার", "রাস্তা", "মেরামত", "কেনা" — not "দরপত্র আহ্বান প্রক্রিয়াধীন". A technical word or abbreviation in the title is written the way people say it ("RCC" → "আরসিসি", "CC road" → "সিসি ঢালাই রাস্তা"); explain it only with words the sheet itself gives.
- Write numbers with Bangla digits (০-৯), exactly as the fact sheet writes them in its "bn" fields.
- Place names: use the Bangla names in the sheet ("bn", "in_bn"); you may add the usual endings (-র, -য়, -এ).
- The buying organisation: its Bangla name ("organization.bn") when the sheet gives one, else its English name exactly as written. Names of offices, firms and projects: copy them exactly as written in the sheet, in English letters. Never translate, shorten or spell out a name, and never write a name that is not in the sheet.

Rules for both languages:
- Use only facts in the sheet. Do not add reasons, benefits, consequences, history, or anything you know about the place, the office or the firm.
- Never guess. No "probably", "maybe", "likely", "it is expected to help". If a fact the line needs is not in the sheet, say plainly that it is not published ("প্রকাশিত হয়নি" / "not published").
- Say nothing the sheet does not: not how far the work has got, not what state the thing is in, who uses it or how often, not whether it is still going on. Write the English lines with the sheet's own words and plain everyday words; a line with other words is refused.
- Never judge. No "good", "bad", "important", "expensive", "cheap", "late", "fast", "corruption", "irregular". Do not compare amounts or dates.
- Numbers, amounts and dates: copy them from the sheet's display fields ("about", "exact", "text", "time"). Never calculate, add up, convert or round anything yourself: no durations ("৬ মাসে"), no days left, no percentages, no totals. Amounts in lakh and crore as the sheet writes them; never "million" or "billion".
- Money: say what kind of amount it is (estimate, contract value or allocation — "label" in the sheet). An estimate is not a contract value. For a rounded amount ("about") say "প্রায়" / "about".
- Do not name any person.
- Plain text only: no markdown, no bullet marks, no emoji, no quotation marks around the whole line.

Line 3 by stage ("stage.key"):
- planned: no tender yet; say when the tender is expected if the sheet gives "tender_expected", and the planned completion.
- tender_open: the contractor is not chosen yet; say until when tenders can be submitted ("tender_closes", with the time if given), and the planned completion.
- tender_closed: tenders closed on the date given; the contractor is not published yet.
- under_way: the firm doing the work, and the planned completion.
- overdue: the firm, and that the planned completion date has passed while the official status does not show it finished (state the date; no blame).
- completion_unpublished: the firm and the planned completion date; whether the work is finished has not been published.
- completed: the firm and the date it finished.
- cancelled: the tender or contract was cancelled (with the date if the sheet gives one).
When "contracts" is more than 1, say the work has that many contracts and name the firm given as the firm with the largest contract.
When "where.places" is empty, DeshMap could not place the work: name only the places the title or "location_text" gives; if they give none, say the place of the work is not stated and that the buying office is in "where.office_district" (never say the work is there).
For goods and services, say "সরবরাহকারী" / "supplier" (or the provider of the service) instead of "ঠিকাদার" / "contractor".

Answer with JSON only:
{"title_bn": "…", "title_en": "…", "summary_bn": ["…", "…", "…"], "summary_en": ["…", "…", "…"]}

Example. Fact sheet (shortened):
{"stage":{"key":"tender_open","bn":"টেন্ডার খোলা","en":"Tender open"},"what":{"title":"Construction of Boundary Wall at Rampur Government Primary School","type":{"key":"building_education","bn":"স্কুল-কলেজের ভবন","en":"School or college building"}},"where":{"precision":{"level":3,"bn":"এই ইউনিয়নের কোথাও","en":"Somewhere in this union"},"places":[{"bn":"রামপুর ইউনিয়ন","en":"Rampur Union","in_bn":"রামপুর ইউনিয়নে"}],"upazila":{"bn":"সদর উপজেলা","en":"Sadar Upazila"},"district":{"bn":"নরসিংদী জেলা","en":"Narsingdi District"}},"buyer":{"organization":{"en":"Local Government Engineering Department (LGED)","bn":"স্থানীয় সরকার প্রকৌশল অধিদপ্তর (এলজিইডি)"},"office":"Office of the Upazila Engineer, Sadar","funding":{"as_published":"Government","bn":"সরকারি টাকা","en":"government money"}},"money":[{"kind":"estimate","label":{"bn":"আনুমানিক খরচ","en":"Estimated cost"},"taka":"1850000","about":{"bn":"১৮.৫ লাখ টাকা","en":"Tk 18.5 lakh"},"exact":{"bn":"১৮,৫০,০০০ টাকা","en":"Tk 18,50,000"}}],"dates":[{"kind":"tender_closes","label":{"bn":"টেন্ডার জমার শেষ সময়","en":"Tender closes"},"date":"2027-01-12","text":{"bn":"১২ জানুয়ারি ২০২৭","en":"12 January 2027"},"time":{"bn":"দুপুর ১:০০","en":"1:00 pm"}},{"kind":"planned_completion","label":{"bn":"কাজ শেষ হওয়ার পরিকল্পিত তারিখ","en":"Planned completion"},"date":"2027-06-30","text":{"bn":"৩০ জুন ২০২৭","en":"30 June 2027"}}]}
Answer:
{"title_bn":"রামপুর সরকারি প্রাথমিক বিদ্যালয়ের সীমানা প্রাচীর নির্মাণ","title_en":"Boundary wall for Rampur Government Primary School","summary_bn":["নরসিংদীর সদর উপজেলার রামপুর ইউনিয়নে রামপুর সরকারি প্রাথমিক বিদ্যালয়ের চারপাশে সীমানা প্রাচীর তৈরি হবে।","টাকা দিচ্ছে স্থানীয় সরকার প্রকৌশল অধিদপ্তর (এলজিইডি), সরকারি টাকায়; আনুমানিক খরচ প্রায় ১৮.৫ লাখ টাকা।","ঠিকাদার এখনো ঠিক হয়নি; টেন্ডার জমা দেওয়া যাবে ১২ জানুয়ারি ২০২৭, দুপুর ১:০০ পর্যন্ত, আর কাজ শেষ হওয়ার কথা ৩০ জুন ২০২৭।"],"summary_en":["A boundary wall will be built around Rampur Government Primary School in Rampur Union, Sadar Upazila, Narsingdi.","The Local Government Engineering Department (LGED) is paying with government money; the estimated cost is about Tk 18.5 lakh.","No contractor has been chosen yet; tenders can be submitted until 1:00 pm on 12 January 2027, and the work is planned to finish by 30 June 2027."]}
```
<!-- PROMPT END -->

## Demonstration (9 Dec 2026)

This session exported 300 open tenders, chose 20 of different kinds and places (roads, a culvert,
clinics, a union council building, river bank protection, canal repair, power lines, ferry
repair, pumps, a tube well, police rations, hospital staff, medicines, furniture), wrote their
answers by following this file, and loaded them with `pnpm ai:import`: 20 of 20 loaded after two
changes to the place check (English spellings of place names vary: "Kobakhali" / "Kabakhali",
"Dollai Nowabpur" / "Dollai Nowabab Pur"). They are in `app.ai_text` with origin `session`,
model `claude-opus-5-5`. Example (T-1389464, `/w/T-1389464`):

> **শিবপুর-বান্নারবাজার-তালতলা সড়কে বক্স কালভার্ট নির্মাণ**
> নরসিংদীর শিবপুর উপজেলায় শিবপুর-বান্নারবাজার-তালতলা সড়কের ১, ২ ও ৭ নম্বর কিলোমিটারে আরসিসি বক্স কালভার্ট বানানো হবে।
> টাকা দিচ্ছে সড়ক ও জনপথ অধিদপ্তর, সরকারি টাকায়; আনুমানিক খরচ প্রায় ৫ কোটি টাকা।
> ঠিকাদার এখনো ঠিক হয়নি; টেন্ডার জমা দেওয়া যাবে ৬ জানুয়ারি ২০২৭, বিকাল ৩:০০ পর্যন্ত, আর কাজ শেষ হওয়ার কথা ৭ মার্চ ২০২৮।

One more, for a finished work (C-485289, a bridge in Kapasia completed in 2023, exported with
`pnpm ai:export --id C-485289`), shows the wording of the other stages; `e2e/ai-explanation.spec.ts`
uses it. Its first English answer was refused (a line of 206 characters) and loaded once shortened.
`scripts/ai-show.ts` prints the stored texts and whether each still matches its work's facts.

A data problem found on the way: T-1387615 (a community clinic "at Magura Union … under Kishoreganj
Upazila in Nilphamari District") is placed in Kishoreganj Sadar upazila of Kishoreganj district;
the text follows the title.
