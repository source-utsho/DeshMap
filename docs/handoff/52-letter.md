# 52 — Card 7: the letter

Branch `card-7-letter`, from `main` c4f6683. No migration, no data change, no gate opened, nothing
written to `deshmap` or the warehouse, no deploy. The ETL and the build are untouched.

## What was built

- **"Make a letter" on every work page** (`src/components/work/Letter.tsx`), after the photos and
  reports and before "Spotted a mistake?". A heading and one line, then a `<details>` that opens the
  letter maker (`LetterPanel.tsx`, the only client part).
- **Two kinds.** A question to the office that runs the work; and an information request under the
  Right to Information Act 2009, laid out as form "ka" of the Right to Information (Obtaining
  Information) Rules 2009: the designated officer's line, items 1-7 (applicant with father's and
  mother's names, present and permanent address, contact, occupation; the information wanted;
  how it should be given; the receiver; a helper; the authority; the date), the signature, and the
  rule 8 fee note.
- **Prefill** from the page's own fields (`letter-facts.ts`, server only): the office as the office
  page names it (`officeNameFor`) and its published address, the official's published post, the
  tender id, contract number, package number, the value with what it is (contract, estimate,
  allocation; a foreign amount as printed, never converted), the known dates and the link to the
  work page (`?lang=en` in English). The work comes into the letter as its official title.
- **Typed by the visitor, kept on the phone:** name, address, the question (enquiry) or other papers
  wanted and the delivery way (RTI). React state only: no form, no fetch, no storage, no
  analytics. The note under the kinds says so ("What you type stays on this phone…").
- **Copy** (toast), **Print** (the letter alone: a portal copy shown only under
  `html.printing-letter` in print), **Download** (`deshmap-<kind>-<record>.txt`, UTF-8).
- Bangla by default, English with `?lang=en`; digits and dates through `src/lib/format`.
- `share/copy.ts`: the share button's clipboard code (with the textarea fallback) moved out so the
  letter uses the same one. `fields.ts` exports `publishedText` (its existing `s` helper: e-GP's
  "N/A", "Not applicable", "-" are empty).

## Decisions not in the brief

- **The enquiry is addressed to the published post only** ("Upazila Engineer"), never the
  official's name, then the office and its address; "The head of office" when no post is
  published. The brief allowed names on tender pages but asked not to invent an officer; using the
  post keeps the letter valid when the person changes.
- **The RTI officer's line is blank** ("…… (name and designation) / Designated officer / office").
  The designated officers' register (`rti_authorities`) is never exported (DATA §2), and the post
  of the tender's official is not the designated officer.
- **Father's and mother's names, permanent address, contact and occupation are dotted lines** to
  fill by hand. Asking for them on screen would invite people to type more personal data than the
  letter needs on a phone; the form needs them on paper.
- **Which facts always show:** work, tender id, contract number and value always (a dotted line if
  unknown, because the office needs them to find the file); package number only when known and
  different from the contract number (e-GP often uses one for both); dates only when known.
- **The tender id is the contract's own tender.** C-520801's work also holds T-449328, a cancelled
  notice; the contract came from tender 504641, whose notice was never collected. The work page's
  "tender id" field reads the first tender (449328) and the dates are that notice's. The letter
  names the contract's tender (504641) and leaves out the published and closing dates when that
  tender's notice is not among the records, as the timeline does (`story.ts`). The work page's own
  "who" field was left as it is: changing it is a work-page decision, not this card's.
- **The papers asked for depend on the stage:** with a contract, the contract and its bill of
  quantities, the bills paid, inspection and measurement reports, the timetable; without one, the
  approved estimate and the plan. The visitor adds others in "Other".
- **Delivery ways offered: 4 of the form's 6** (photocopy, printed, e-mail, written). Fax and CD are
  still named in the form item's own text, so a person can cross out and write in.
- **The letter sits behind a disclosure**, after the contribution entry: most visitors will not use
  it and its preview is long on a phone.
- **The date is today in Dhaka** on the phone (`dhakaToday`), not the server's render date, so a
  cached page never dates a letter yesterday.
- **No BOM** in the `.txt` (Android viewers show it as a stray character); no `localStorage` draft:
  "keeps nothing" means nothing, even on the device.
- **The numbering lives in the labels** (`১। আবেদনকারীর নাম` / `1. Applicant's name`), not in a
  `{n}। {label}` template: the i18n check needs a Bangla letter in every Bangla message.

## What was measured

- Unit: `src/components/work` and `src/lib/i18n`, 138 tests pass (letter 16, letter-facts 7, one
  new `publishedText` case).
- e2e (dev server on 3244, phone and desktop): `work-letter.spec.ts` (new: prefill, typing, RTI
  form, delivery chip, copy toast and clipboard, download name and content, print hides the page
  and shows the letter, no request carries the typed name or address, Bangla default),
  `work-page.spec.ts`, `share-card.spec.ts` (the share button's copy moved).
- C-520801 in dev: the letter section is 10.7 KB of HTML, 3.0 KB gzip; the client part is one
  small component plus `letter.ts` (no new dependency).

## Left open

- The work page's "who" field shows the first tender's id (449328) for C-520801, while the
  contract came from 504641 (see above). Worth a look by whoever owns `fields.ts`.
- The RTI officer could be prefilled if a designated-officer list were ever allowed on the
  allow-list; today it is not, and the line stays blank.
- The office name is English when the office has no Bangla name (as on the office page).
- Not measured under `next start` (JS gzip of the work route); only dev-mode HTML.
