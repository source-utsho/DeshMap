# Network step 1: pages and feed

Spec of 24 Dec 2026. Stage 1 of `docs/FACTORY.md` section 0. No code exists for it yet.

## 1. Goal

A person who opens DeshMap on a day when nobody else uses it still finds a feed that is full and
true, because the feed is written from the public record. Every work, place, office and contractor
firm has a page with the same header, and the person can follow any of them without an account.

This is the first of six steps of the DeshMap network. It needs nothing from outside: no sign-up, no
posts, no AI, no new service.

## 2. Rulings it rests on (owner, 24 Dec 2026)

| Ruling | Words or pick |
|---|---|
| The network adds to today's DeshMap and replaces nothing | owner did not object, then ruled on the next question |
| First screen | "MAP FIRST, FEED ONE TAP AWAY." |
| Subject | government contracts, public money and civic things only |
| Firm pages | full firm page: people can follow a contractor firm (posting comes in step 3) |
| Go | "i WANT TO GO FOR STEP 1" |
| Way of building | spec, plan, then cards by builder and reviewer (`docs/FACTORY.md`) |

## 3. What a person can do after this step

1. **Rahima opens DeshMap for the first time.** She sees the map, as today. One tap on the foot of
   the screen opens the feed for the upazila on her map: tenders published this week, contracts just
   signed, works whose end date has passed. Every line is from the record and links to it.
2. **She follows her upazila and the office that buys most works there,** from a row called
   "Pages to follow". No account is asked for.
3. **She comes back next week.** Items from the pages she follows are marked, and one tap shows
   only those, from anywhere in the country.
4. **A journalist opens a firm's page from a share link.** The header says what the page is, that
   the firm does not run it, and offers Follow. Work, place and office pages have the same header.

## 4. Acceptance checks

Each check is tested on a phone screen of 360×740, in Bangla and in English.

### The feed (card group N1)

| Id | Check |
|---|---|
| A1 | The map is still the first screen. From the map, one tap on the first button of the foot rail opens the feed; the phone's Back returns to the map. |
| A2 | The first button of the rail reads "ফিড" / "Feed". The feed has two views: "এখন" / "Now" (new, shown first) and "সব কাজ" / "All works" (today's list of the place by stage, unchanged). |
| A3 | "Now" lists events of three kinds only, each written from the record: **new tender** (date published), **contract signed** (date signed), **end date passed** (the planned end date has passed and DeshMap already counts the work as overdue, by the same rule as today's Overdue list). A work whose end date has passed but whose completion the source simply never publishes is not announced. |
| A4 | Each item shows: the kind, a plain sentence, the date of the event, the place with its precision badge, the amount and what it is (estimate or contract), the buying office, and the firm when there is a contract. A tap opens the work (its story on a phone). Follow and Share for the work are on the item. |
| A5 | An item never shows anything the work's own page does not show. No official's name, phone or email appears in the feed. |
| A6 | The wording of "end date passed" is neutral: it gives the planned end date and says the record does not show the work as finished. It does not say late, delayed, failed or abandoned, and it names no cause. |
| A7 | Events dated after today are not shown. A cancelled work is not announced as a new tender. |
| A8 | The feed covers the place on the map. Its heading names that place. The default reach is the upazila; a row lets the person choose union (when the map is on one), upazila, district or the whole country. |
| A9 | Newest event first. The feed starts with the last 30 days; "আরও পুরোনো" / "Older" continues back to 180 days. Never more than 50 items for one request. |
| A10 | When more than 3 events of one kind come from one office on one day, they are folded into one item that says how many and opens the list. |
| A11 | When the chosen reach has fewer than 5 events in 30 days, the feed says so in one line and offers the next wider reach. It never shows an empty screen while the country has events, and never pads with invented items. |
| A12 | Items that come from a page the person follows carry the mark "আপনি অনুসরণ করেন" / "You follow". A chip "অনুসরণ" / "Following" shows only those, from anywhere in the country. With nothing followed, the chip leads to "Pages to follow". |
| A13 | The follow list of a person without alerts or an account still never stays on the server: it is read to build the feed and not stored (the promise of SPEC §9 holds). |
| A14 | On a wide screen (1024 px and up) a "Feed" button in the map panel opens the same feed as a dialog over the map. |

### One page header (card group N2)

| Id | Check |
|---|---|
| A15 | Work, place, office and firm pages have the same header: what kind of page it is, the name, one line of facts from the record, Follow, Share. Everything under the header stays as today. |
| A16 | Office and firm pages carry this line under the header (wording in section 5). Place and work pages say only that the page is made from the public record. |
| A17 | Follow works on all four kinds without an account, in one tap, and can be undone by the same button. The state is right after a reload and on the Following page. |
| A18 | The follower count is the number of signed-in people who follow the page. It is shown only from 5 up. Below 5 nothing is shown: no "0 followers" anywhere. |

### Pages to follow, and offices (card group N3)

| Id | Check |
|---|---|
| A19 | An office can be followed. The Following page lists it and shows what is new for it: its new tenders and its newly signed contracts. |
| A20 | "অনুসরণ করার পাতা" / "Pages to follow" is a row in the "Now" view: at the top when the person follows nothing, after the second item otherwise. It offers up to 6 pages for the feed's place: the upazila and the district, the offices that buy most works there, the firms with most contracts there, and the largest works under way there. |
| A21 | Each suggestion says why in one line of numbers from the record (for example "এই উপজেলায় ৪২টি কাজ কেনে"). A page already followed is not suggested. One tap follows it and the next suggestion takes its place. |
| A22 | "সব দেখুন" / "See all" opens the full list, grouped as Places, Offices, Firms, Works. |

### For every card

| Id | Check |
|---|---|
| A23 | Every string exists in Bangla and English. No sideways scrolling at 360 px. Every button is at least 44 px. |
| A24 | With the switch off, the site behaves exactly as before this step: the existing tests pass unchanged. |
| A25 | The first screen stays within its size budget, and the first page of the feed is sent from the server (it reads without waiting for scripts). |
| A26 | The feed gives no data away in bulk: pages of at most 50, a request limit per visitor, not part of the public API, never cached for others while the preview gate is on. |

## 5. Words on screen that are part of a rule

| Where | বাংলা | English |
|---|---|---|
| Office page, under the header | এই পাতা সরকারি নথি থেকে তৈরি। এই অফিস এটি চালায় না। | This page is made from the public record. This office does not run it. |
| Firm page, under the header | এই পাতা সরকারি নথি থেকে তৈরি। এই প্রতিষ্ঠান এটি চালায় না। | This page is made from the public record. This firm does not run it. |
| End date passed | চুক্তিতে কাজ শেষ হওয়ার তারিখ ছিল {date}। নথিতে কাজ শেষ হওয়ার খবর নেই। | The contract's end date was {date}. The record does not show the work as finished. |
| Thin feed | এই এলাকায় গত ৩০ দিনে নথিতে নতুন কিছু কম। | The record has little that is new here in the last 30 days. |

The lines for office and firm pages gain "and people's posts" in step 3, when posts exist. Until
then they say only what is true.

## 6. What is out of this step

| Out | Comes in |
|---|---|
| Sign-up by email, mobile number or Facebook; a saved home place; a public name | step 2 |
| Posts, comments, reactions, the report flag, removal requests | step 3 |
| Problems with no contract, meetings, notices, public services | step 4 |
| Push alerts for followed offices, the weekly note, share cards for feed items | step 5 |
| DeshMap AI | step 6 |
| Who follows a page (a list of followers) | not planned |

## 7. Rules

**No written rule changes in this step.** The six reversals the owner confirmed belong to steps 2,
3 and 6 and change with their code.

Rules this step must keep:
- Location honesty: a feed item shows a place name and a precision badge; a pin only for P1 or P2.
- Indicators are not accusations (A6).
- Nothing election-related, no beneficial owners, no ID numbers, no closed columns (A5).
- A visitor's follow list and position stay on the device unless they choose otherwise (A13).
- DeshMap gives no data away in bulk (A26).
- The numbers on screen are from the record. No invented activity, counts or people.

When the switch goes on, SPEC §2, §5 and §9, DESIGN and ARCHITECTURE are changed to say how things
are, in the last card of the step.

## 8. What the record can supply (checked 24 Dec 2026, read-only)

| Fact | Number |
|---|---|
| Works with a tender published in the last 30 days | 10,457 |
| Works with a contract signed in the last 30 days | 13,868 |
| Works whose end date passed in the last 30 days and are not shown finished | 202 |
| Upazilas with at least one such event in 30 days | 510 of 514 |
| Unions with at least one in 30 days / in 180 days | 446 / 1,131 of 4,606 |
| Works whose end date passed in 30 days but whose completion the source never publishes (not announced, A3) | about 15,100 |
| Records dated in the future (left out, A7) | 0 published, 1 signed |

This is why the default reach is the upazila and not the union (A8), and why folding is needed (A10).

## 9. Questions put to the owner

Answered on 24 Dec 2026, verbatim: "yes to all three defaults, go ahead".

| # | Question | Answer |
|---|---|---|
| 1 | The rail's first word changes from "গল্প" to "ফিড". | yes |
| 2 | Follower counts: signed-in followers only, shown from 5. | as written |
| 3 | When the step has passed its walk, the switch goes on in the private preview and the owner is told, with the release to roll back to. | yes |

Not yet put to the owner: A3 announces only works DeshMap counts as overdue (202 in 30 days), not
every work with a passed end date (about 15,100). Built that way unless the owner says otherwise.
