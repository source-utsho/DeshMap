# DeshMap — what it does

One sentence: **open it, and see what the government is planning, tendering, building and has finished
where you live — what, where, who, how much, by when — in plain Bangla.**

People it is for: (1) anyone curious about the road, school or tube-well near them, on a mid-range
Android phone with patchy mobile data; (2) local journalists and civil-society groups; (3) contractors
looking for work nearby. Bangla first. No sign-in needed to read anything.

## The model in one paragraph

A **work** is one piece of government work: a planned package, the tender for it, and the contract
signed, shown as one story with a **stage** (planned → tender open → tender closed → under way →
completed; cancelled) and, where true, an **overdue** mark. A work belongs to **places** at an honest
**precision** (P1 exact … P6 not placed, `docs/DATA.md` §5). Places form a tree: division → district →
upazila / city corporation → union / pourashava.

## Routes

| Route | What |
|---|---|
| `/` | The map. Full-screen map + sheet with the feed for the current place. "Near me" button. Round 2: on a phone the first of three panes, `?pane=stories` (the place's works as stories) and `?pane=camera` (the camera view) beside it (docs/DESIGN.md "The three panes"). Network step 1 (switch on): that first pane is the **Feed**, with the tabs Now and All works (§2). |
| `/s/[recordId]` | A work as a story, tapped through part by part (docs/DESIGN.md "Stories"). Opened from inside the app it is drawn over the page it came from (`src/app/@story`); from a link it is a page of its own. |
| `/place/[placeId]` | Place page (also the sheet content when a place is selected on the map). |
| `/w/[recordId]` | Work page: the whole story. Any member record id resolves to the same work. |
| `/firm/[firmId]` | Firm page. |
| `/office/[officeId]` | Office page. |
| `/search?q=` | Search results; also the instant search overlay on the map. |
| `/following` | Followed places, works, firms and offices, with what is new since the last visit (an office can be followed only from screens the switch shows). |
| `/me` | Sign in / passkey, my reports and photos, language, alerts. Network step 2 (switch on): the Join button for a visitor; for a member the ways to sign in, the area, "Keep my area", the stored position and "Delete account" (§8). |
| `/auth/facebook/callback` | Network step 2: where Facebook sends a person back after its screen; answers a redirect to the screen they came from. |
| `/contribute/[recordId]` | Add a pin, a photo or a report to a work. |
| `/open-report/[id]` | One open report: a citizen's photos that match no work (§8). Pending: its author and moderators only; never indexed. |
| `/admin` | Moderation queue and audit log (admin key). |
| `/data` | Where this information comes from: the sources and the credit each asks for, how often each is refreshed, how precisely works are placed, known limits, and that the compilation is not offered for reuse (§12). |
| `/about`, `/corrections` | What DeshMap is; how to ask for a correction or reply to an indicator. |
| `/privacy`, `/terms` | What DeshMap learns, keeps and for how long (every cookie with its lifetime); the rules for using it and for what a citizen sends (the licence they give, takedowns via `/corrections`). Linked from every page's footer, the home sheet, `/about`, and the line under each photo and report send button. Drafts for the owner's legal check. |
| `/api/tiles/[layer]/[z]/[x]/[y]` | Vector tiles of DeshMap's own data; round 2 adds `cards` (JSON, zoom 12 only): the camera view's works with a pin or a road line and its union counts (docs/DESIGN.md "Camera view"). |
| `/api/stories?place=` | The stories pane's first view: a place's feed. |
| `/api/now?place=&reach=&older=&cursor=`, `/api/now?fold=` | Network step 1: a page of the Feed's Now view, or the works of one fold (§2). |
| `POST /api/now/following` | Network step 1: Now for what the device follows; the list is read, not stored (§9). |
| `/api/now/suggest?place=` | Network step 1: Pages to follow for the place on the map (§9). |
| `/api/card/[kind]/[id]` | Share-card image (1200×630 PNG). |

Every GET under `/api/` except `/api/health` and `/api/card/` answers DeshMap's own pages only (§12).

**Network step 1** (pages and feed, `docs/specs/network-1-pages-feed/`) is behind the server switch
`DESHMAP_NET_PAGES_FEED`, on only for the exact value `on`. Off, the site is as it was before the
step: the rail says গল্প, the pages keep their old headers, and `/api/now*` answers 404. The parts of
this spec marked "network step 1" describe the site with the switch on.

**Network step 2** (sign-up, `docs/specs/network-2-sign-up/`) is behind `DESHMAP_NET_SIGNUP`, on only
for `on`, and shows only when at least one way to join is set up on the server. Off, the site is as
before the step: `/me` has the passkey form, nothing offers to join, the sign-up addresses under
`/api/auth/` and `/auth/facebook/callback` answer 404, and Privacy, Terms and the console are
unchanged. Accounts, ways and positions already kept stay kept. The parts marked "network step 2"
describe the site with the switch on.

Language is a cookie (`lang`, default `bn`); `?lang=en` sets it. The request gate (`src/proxy.ts`)
enforces the preview key when `DESHMAP_PREVIEW_KEY` is set: without the key cookie every path answers
404, `/?key=…` sets the cookie. Known exception (review rounds 2-3, accepted): an address with
doubled slashes (`//api/feed`, `/api//feed`) is answered by Next.js itself with a 308 to the single-slash
address before the gate runs (no configuration turns that normalisation off). The redirect stays on
the site and leads to the gated 404, so nothing private is shown; it does tell a visitor without the
key that a Next.js server is there. Closing it needs a URL-normalisation rule at the CDN (Cloudflare
"Normalize URLs" / a Transform Rule merging slashes) once the site has its public hostname. While the
key is set, the gate also marks `/_next/static` files `private`, so a CDN does not cache them for
visitors without the key.

## Features and what "done" means

### 1. Map and near-me
- Basemap with Bangla labels. Data layers from `/api/tiles`: place fills (choropleth by number of
  current works, switchable to taka and taka per person), P1 pins and P2 road lines coloured by stage.
- Zoom decides the place tier shown: country → divisions/districts → upazilas → unions.
- Tapping a place selects it: outline highlighted, sheet shows that place's feed. Tapping a pin or line
  opens the work preview in the sheet.
- **Near me:** asks for location once, finds the visitor's union/upazila **in the browser** (point in
  polygon on the place tiles or a small place-lookup file — the coordinates are not sent to the server),
  selects it and flies there. If permission is refused: a place picker (district → upazila) and search.
  The last place is remembered on the device. Near me itself never sends the point. One exception
  for signed-in members (network step 2, switch `DESHMAP_NET_SIGNUP`, owner 25 December 2026): a
  member who presses **Where I am now** while choosing their area sends their exact position in the
  body of `POST /api/auth/position`; the server finds the upazila and union itself, keeps only the
  latest position, locked, shows it to nobody, and deletes it with `DELETE /api/auth/position` or the
  account (docs/specs/network-2-sign-up, B30, B32).
  **Keep my area where I am** (same switch, on `/me` and in the area step, off until the member
  turns it on): while DeshMap is open and the phone already allows the position, it sends one fix on
  opening and then only after moving 250 m, at most once a minute. The map then opens on the upazila
  the member is in (a city corporation where no upazila holds the point, else the district), ahead of
  the chosen area, and that place is followed; a follow made this way is the only one moving on
  removes. Turning it off, the stored position's delete button and deleting the account all delete
  the position and stop the sending. A visitor, and a member who turned nothing on, send nothing.
- Filters: stage, work type, fiscal year (slider), value range. Filters are in the URL.
- Done when: on a 360×740 phone, from cold load to "works in my upazila" takes two taps; the feed and
  the map always agree; with location refused everything is still reachable.

As built (map session, 9 Dec 2026; code map in docs/ARCHITECTURE.md "The map route"):
- **What the map counts.** "Works now" = open tenders (closing today or later), work under way, overdue
  work — the first three sections of every place's feed, read from the same rows with the same
  conditions. With a stage filter the map counts the chosen stages (then exactly the feed's sections);
  type, year and value filters apply to both. The section headings of the feed carry the map's numbers,
  and the selected place's chip shows the sheet's own number at every zoom, so the two cannot differ.
  "Planned this year" and "finished recently" stay in the feed below; they are not counted on the map.
- **Taka** is the value of the counted works (whole value in every place, as `place_summary`), **taka
  per person** that over the 2022 population — known only for divisions, districts and most upazilas,
  so unions and city corporations show "population not known" (hatched), never zero.
- **Tiers by zoom:** divisions below 6, districts at 6, upazilas and city corporations 7–9, unions,
  pourashavas and city corporations from 10. P1 pins and P2 lines from zoom 10.
- **The URL:** `/?place=<id>&work=<recordId>&stage=…&type=…&fy=…&min=…&max=…&metric=works|taka|per_person`.
  A tap on a place or a pin, a place picked, "near me" are navigations (the back button undoes them); the
  map is never rebuilt by one.
- **Near me** selects the **upazila** (where most works are placed) and names the union the visitor
  seems to be in, one tap away, on a card that also says the position stayed on the device. The lookup
  reads two static files (the districts, then the one district's upazilas and unions: 35 KB gzipped
  for a typical district). Refused, unavailable or abroad: the place picker opens (division › district ›
  upazila, each with "all of …", and search). The last place opened is kept in `localStorage` (id and
  name only) and reopened once per visit on a bare `/`.

### 2. Feed
- For a place: sections in this order — *Tender open now* (closing soonest first), *Under way*,
  *Overdue*, *Planned this year*, *Finished recently*. Each card: plain headline, place + precision
  badge, value (lakh/crore), stage chip, key date, firm or office.
- Works placed only at a coarser level are shown under "Also somewhere in this district" — never mixed
  in as if they were local. A union also gets "also somewhere in this upazila"; a district lists last
  the works its offices buy whose place was not stated. Filtered by stage, the feed has one section per
  chosen stage (docs/ARCHITECTURE.md "Data layer").
- Infinite scroll; server-rendered first page.
- **The Feed pane (network step 1, switch on; off, the stories pane as before).** The foot rail's
  first word is ফিড / Feed. The pane has two tabs: এখন / Now, shown first, and সব কাজ / All works
  (the stories pane, unchanged). Back returns to the map.
- **Now** lists three kinds of event, each written from the record, newest first: a new tender (the
  Dhaka day it was published; never for a cancelled work), a contract signed (the day signed), and
  an end date passed (only when DeshMap already counts the work as overdue, by the Overdue list's
  rule). The last says the planned end date and that the record does not show the work as finished;
  never late, delayed or why. Nothing dated after today. An item: the kind, that sentence, the
  work's headline (a link to its story), place and precision badge, the amount and what it is, the
  buying office, the firm once there is a contract, Follow and Share. It shows nothing the work's
  own page does not.
- **Reach.** The heading names the place on the map. Chips choose union (only when the map is on a
  union or pourashava), upazila (the default), district or the whole country.
- **Window.** The last 30 days; "আরও পুরোনো" / "Older" goes on back to 180 days. At most 50 items a
  request, 10 pages deep (§12).
- **Folds.** More than 3 events of one kind from one office on one day are one item that says how
  many and opens their list in place.
- **Thin feed.** Fewer than 5 events in 30 days: one line ("The record has little that is new here
  in the last 30 days.") and a button for the next wider reach. A place with nothing at all shows the
  wider area's items under a line naming that area, so the screen is never empty; nothing is invented.
- **Following.** An item from a page the device follows (the work, its office, its firm, or its
  union, upazila or district) carries "আপনি অনুসরণ করেন" / "You follow", decided on the device. The
  chip "অনুসরণ" / "Following" shows only those items, from the whole country; with nothing followed
  it shows Pages to follow (§9).
- A full load of `/?pane=stories` sends the first Now page as HTML: its items are plain links that
  work before the scripts arrive; controls only scripts can work are not drawn without them.

### 3. Work page
- Headline (Bangla plain headline; original English title under it), stage, value, place with
  precision badge and mini-map (pin / line / shaded place).
- **Story timeline:** planned (estimate, planned dates) → tender (published, closing, method, number of
  bids) → award (firm, contract value, difference from estimate) → contract (signed, planned start and
  completion) → status (ongoing / completed, date). Missing steps are shown as "not published".
- Everything published: ministry, organisation, office, official contact as published, funding source,
  development partner, project, lots, security amount, eligibility text, document fee.
- "What this means" — the plain explanation (AI text when available, labelled as machine-written).
- Indicators that apply, each with the numbers behind it and a link to `/corrections`.
- Citizens' pins, photos (before / during / after) and approved reports.
- Source link to the official page, "last synced" time, share button, follow button, read-aloud button.
- As built: a member's id redirects to the work's own address (`?from=` marks the record it came
  by). The mini-map is a server-drawn SVG of the place among its neighbours (no map library on
  the page). The timeline tells apart "not published" (a later step exists, this one was never
  published), "not yet" and "did not happen" (after a cancellation); a contract whose tender
  notice was never collected tells the tender from its award page. Read-aloud shows only when
  the device has a voice for the page's language. Every work page ends with "Spotted a mistake?"
  → `/corrections?record=`.
- **The letter** ("Make a letter", after the photos and reports): a ready-made letter the visitor
  sends themselves, of two kinds: a question to the office that runs the work, or an information
  request under the Right to Information Act 2009 laid out as the Rules' form "ka" (items 1-7, the
  fee note under rule 8). Filled from what the page shows: the office as the office page names it,
  its address, the official's published post (never the name; the RTI officer's line stays blank,
  since the RTI register is never exported), the tender id of the contract's own tender, contract
  and package numbers, the value with what it is, the known dates, and the link to the page. What
  the records do not say is a dotted line to fill in by hand; nothing is invented. The visitor
  types their name, address and question (or the papers wanted and how they want them) on the
  phone; the screen says it stays there, and nothing is posted, stored or counted. Copy, print
  (the letter alone) and download as a `.txt`, in the page's language; the words ask, they do not
  accuse. DeshMap sends nothing.

### 4. Place page
- Totals for the current fiscal year and all time; **taka per person** against the parent place's and
  the national median (bar comparison); works by type; by stage; year-by-year chart; top firms and
  offices; children places ranked; the feed.
- Shown honestly: how many works could not be placed below this level.
- As built: per person is for the **last complete fiscal year** (the running one is partial), against
  the middle place of the same tier in the parent and in the country (a division: the country only);
  places without a population figure (city corporations, pourashavas, unions) say so and are ranked
  by last year's value. A stage, a type or a year opens the feed below filtered by it (`?stage=`,
  `?type=`, `?fy=`; a line above the feed says so and clears it). The places inside are a small
  choropleth and a ranked list per tier. The honest line: the works known only as "somewhere in
  this place" (with how many are known more exactly, by precision), and the works of the places
  above and the unplaced works of a district's offices, which the figures leave out. A key map
  shows the place inside its parent. The feed comes last (its lists grow as they are scrolled);
  chips at the top jump to it and to each block.
- A union, pourashava or city corporation lists its newest five approved open reports (§8) above
  "how exact", each with its first photo, what it shows, its road and date, with how many in all;
  they are not counted in any of the page's figures.

### 5. Firm and office pages
- Firm: all contracts (total, count, by year), where it works (map of places), offices it works for,
  completed / ongoing / overdue counts, debarment status with source, the list of works.
- Office: works it buys, total, firms it uses most, places it works in.
- As built: a firm's figures count its **contracts** (they add up to its contract total); its list
  of works is the works where it holds the largest contract. Stages include "completion not
  published". Debarment is said as "a firm of this name", with how the name was matched (name and
  district, or name only, and how many firms share the name), every entry as listed, and the
  register. "Where it works" is a map of the 64 districts and a ranked list, with the contracts
  whose place is not stated counted apart. Both pages show the dominant-firm notes (SPEC §7) that
  concern them, next to the list they are about.
- **One page header (network step 1, switch on; off, each page keeps its old title block).** Work,
  place, firm and office pages open with the same header: what kind of page it is, the name, one
  line of facts from the record, Follow, Share, and the follower count when there is one (§9).
  Everything under it stays as before. Under it, the record line: on an office page "এই পাতা সরকারি
  নথি থেকে তৈরি। এই অফিস এটি চালায় না।" / "This page is made from the public record. This office
  does not run it."; on a firm page the same with "এই প্রতিষ্ঠান" / "This firm"; on place and work
  pages only the first sentence. An office page gains a Follow button.

### 6. Search
- One box: places (Bangla, English, old and new spellings), works (title words, tender id, package no),
  firms, offices. Results grouped by kind; places first. Instant results under 150 ms for prefixes.
- Typing a tender ID goes straight to the work (a record id too; a number of fewer than 5 digits —
  it may be a year — is offered first instead of followed).
- A type or stage word with a place ("কাপাসিয়া রাস্তা", "savar tender") offers that place's feed
  filtered by it ("কাপাসিয়া উপজেলায় রাস্তার কাজ · ১,০৪২টি"); works of the named type come first.
- Bangla from any keyboard: either encoding of য় ড় ঢ়, joiners from phonetic keyboards, Bangla
  digits; Bangla words match with their endings (রাস্তা finds রাস্তার). Matched words are marked.
- The overlay: full screen on a phone, keyboard-operable (arrows, Enter, Escape), the phone's back
  button closes it; recent searches are kept on the device only. `/search?q=` is the same search
  rendered on the server, one kind at a time with `&kind=`, works paged.
  How it is built: docs/ARCHITECTURE.md "Search".

### 7. Indicators (neutral, data-derived)
- `single_bidder` — one bid received. `overdue` — planned completion passed, status not completed.
  `far_from_estimate` — contract value more than 20% from the plan estimate. `dominant_firm` — one firm
  holds more than half of an office's contract value in a fiscal year (minimum 5 contracts).
- Each shows the rule, the numbers, and "This is a fact from published data, not a finding of
  wrongdoing." Thresholds live in one file with tests (`src/lib/indicators`; an integration test
  checks them against `etl.threshold`, which builds `pub.indicator`). Each links to its source
  record and to `/corrections?record=&indicator=` to reply or ask for a correction.
- `/corrections` (as built): mistakes in an official record are corrected by its office (the work
  page shows the office's contact as published) and followed at the next sync; DeshMap's own
  readings (place, type, headline, linking, indicator numbers) and replies to an indicator go
  through a form into `app.correction_request` for the moderators — no name, phone or e-mail
  asked; the sender sees the status of what their device sent. Moderators read them, oldest
  first, at `/admin/corrections` and mark each accepted, not right or corrected (logged).

### 8. Citizens' contributions
- **Pin the site:** drag a pin on the map for a work → pending → on approval the work gains a P1 place
  (`source = 'citizen'`).
- **Photos:** up to 4 per submission, taken now or from the gallery; tagged before / during / after;
  stored re-encoded (WebP, max 1600 px) with metadata stripped after capture time and GPS are read.
  With posts on (network step 3; docs/specs/network-3-posts, C9 to C11, C66): taken now, with the live
  camera, with the phone's position.
- **Report:** a category (work not started, stopped, poor quality, finished well, wrong information,
  other) and up to 500 characters. With posts on (network step 3, C66) this and the open report below
  give way to the post.
- Sign-in (network step 2, owner ruling 17; while `DESHMAP_NET_SIGNUP` is off, passkey only, as
  before): by a **code** sent to an email address or a Bangladesh mobile number, or by **Facebook**,
  or by a **passkey** (WebAuthn); any one is enough, and a passkey can be added as an extra. No
  password. The email, number and Facebook identity are shown to nobody and are kept locked
  (docs/specs/network-2-sign-up/SPEC.md B10, B17, B21). Contributing
  without an account is allowed from a device-bound anonymous identity, rate-limited. With posts on
  (network step 3): without an account a person can still suggest where a work is, report a mistake in
  the record, and ask for a blur or a removal. Photos and words about a work are members' posts (C66 to
  C68).
- **Accounts** (network step 2, switch on; docs/SIGNUP.md):
  - Joining: "Join DeshMap" on the Feed, `/following` and `/me` opens one sheet: mobile number,
    email or Facebook (only the ways set up on the server; a way at its daily stop is shut for the
    day), then a 6-digit code (10 minutes, 5 tries, a new one after a minute), then a name for a new
    person, then an area (offered: the place on screen; or search; or "Where I am now"; or skip),
    then the offer of a passkey. Until the code is right, a known and an unknown address get the same
    answers. In the private preview the code is shown on the screen instead of being sent.
  - The name is checked like any display name and may not pass for DeshMap, a moderator or an
    admin. The area is a district, upazila, union, city corporation or pourashava; choosing it
    follows it, and a member opens `/` on it (once per visit; "Whole country" stays one tap away).
  - `/me` lists the member's ways (email and number shortened, Facebook "connected") and passkeys;
    a way is added only after its code or Facebook's screen; the last way in has no remove button.
    It shows the area, "Keep my area where I am" and, when a position is kept, when it was last sent
    with a button that deletes it.
  - **Delete account** (`/me`, the foot): one confirmation, no password. The account, its ways and
    the kept details, its position, follows and areas go at once; what is still waiting is
    withdrawn; approved photos and reports stay with no link to the person. The device's follow list
    is cleared. A blocked account may delete itself, and its number, email or Facebook then cannot
    be used to join again. A blocked account that is not deleted still signs in and reads.
  - With the switch off none of this is shown, and accounts made by a code can sign in only with a
    passkey they added.
- Everything is **pending until a moderator approves or rejects** it (with a reason); authors see their
  own pending items. Rate limits per identity and per IP; file type and size checked on the server;
  images re-encoded before they are ever served.
- `/admin`: queue (oldest first), approve / reject / remove, audit log of every action, ability to
  block an identity. Admin sign-in with `DESHMAP_ADMIN_KEY`. Under the queue, the time and age of
  the last good backup, a warning when it is over 26 hours old or missing (ARCHITECTURE "Backups and
  restore").
- As built (docs/ARCHITECTURE.md "Contributions, accounts and moderation"): one kind per
  submission (a pin, a set of 1–4 photos, or a report), each moderated on its own; a moderator can
  also take one photo of a set down. A pin counts only when it was put down or looked at from zoom
  15 or closer. Photos upload one at a time before the set is sent; a 480 px copy is kept besides
  the 1,600 px one. The capture day of a photo is shown with it; the place stored in it is shown to
  moderators only, as its distance from the work's place. Contributions appear as "a citizen", and
  the display name is seen by its owner and moderators only; with posts on (network step 3) the
  chosen name stands beside a member's posts and comments. Authors can take back an item that is
  still waiting; at most 20 wait per author. Blocking a sender also blocks the accounts it used
  and rejects what it has waiting. Signing out also forgets the device identity. The last way in
  of an account cannot be removed: its passkeys and its email addresses, mobile numbers and
  Facebook identity are counted together. A way is added only after a code sent to it (or
  Facebook's screen), and one that belongs to another account is refused with "sign in with it
  instead", said only after that proof.
- **Comments and likes** (network step 3, with posts on; docs/specs/network-3-posts, C7, C8, C31 to C33):
  comments exist, on posts only. A member comments under the name they chose, up to 300 letters of
  plain text, public at once, and deletes their own at any time; everybody reads them at the post's
  own address, oldest first, 50 at a time. A member likes a post once, and the same tap takes it
  back; the number shows from 1, and who liked a post is shown to nobody, its author neither.
- **The road you are on** (photo flow, 20 Dec 2026): on a good position (± 50 m or better) the phone
  asks for the LGED road lines of the nine zoom-12 tiles around it and works out itself which road it
  is on; it says the road's name and lists the works whose title names that road (while the gate
  `road_named` is open). None is chosen for the person; choosing one leads to "Pin it here". The
  position and the road stay on the phone (DESIGN "Capture and Find it").
- **What the photo shows** (photo flow, 20 Dec 2026): right after the photo the person may tap one of
  road, bridge or culvert, drain, building, something else. The tap keeps only works of that kind in
  the flow's lists (near works, works naming the road, its search); "Show all works" is always there.
  Works whose type names no object (other, repair) or is not known are never hidden. The tap is
  optional, goes with the photo set, and is shown to moderators only, as the sender's own choice;
  nothing checks it yet.
- **Open report** (photo flow, card 3a, 20 Dec 2026): a photo that is of none of the works listed is
  sent with "None of these" as an open report (kind `open`, about no work). The type tap is then
  required and is shown publicly with it. Where it is goes as the union, pourashava or city
  corporation the phone is in (required) and the LGED road it is on (when there is one; chosen at a
  junction, "Not on these roads" leaves it out), both worked out on the phone. The screen lists what
  will be sent and what stays on the phone. The exact position goes only when the person turns on
  "Also send my exact position" (offered on a fix of ± 1 km or better): moderators only, deleted at
  their decision and when the author takes it back. Moderated like everything else (approve, reject
  with a reason, remove). Approved, it is shown to all as from a citizen: on its own page
  (`/open-report/[id]`: photos, what they show, road by name, area, date), on its union's (or
  pourashava's, city corporation's) page, and in the capture flow under the road it is on. It is
  never a pin or a line, is counted in no figure and changes no official record. A report whose
  photos were all taken down is listed nowhere. With posts on (network step 3, C66) open reports and
  their answers take nothing new; what was approved before stays to be read.
- **Answers** (card 3b, 20 Dec 2026): on an approved open report anyone can say "this is work X"
  (kind `answer`). The chooser on the report's page lists the works on its road (by road code, and
  the works naming the road while `road_named` is open) and in its union, pourashava or city
  corporation, at most 12 each, works happening now first; purchases, cancelled works and tenders
  past their closing day are left out; a search finds any other work. Only the report and the work
  are sent. One answer per device per report while it waits or stands. Pending, only its author (on
  the report's page, "waiting for review") and moderators see it; the moderator sees the report's
  photos and the answers already approved beside it. Approved, the report's page shows "a citizen
  says this is:" with the work, its place and precision badge and a link; when citizens name
  different works each is shown, in the order they were first approved, with how many named it,
  and none is taken as the right one. The work's page lists the report's photos as from citizens,
  with a link back. Nothing official changes: no stage, place, figure or link of the work moves, and
  the report is still about no work.
- **Daily queue alert** (card 3b): a moderator can switch on, under the `/admin` queue, one web-push
  notification a day in that browser ("N items waiting for review", opens `/admin`). The worker
  sends it once per Dhaka day, from 09:00, only when contributions wait; corrections are not
  counted. No e-mail, no SMS.

### 9. Follow and alerts
- Follow a place, a work or a firm — stored on the device for visitors, in the account for signed-in
  users. Network step 2: a member's chosen area is followed when chosen (unfollowing it later keeps
  the area), and "Keep my area where I am" follows the place the member is in. `/following` shows what is new. Network step 1 (switch on) adds the office: its page has a
  Follow button, `/following` lists it under Offices, and what is new for it is its tenders
  published and contracts signed in the last 180 days. Office follows get no push yet (step 5).
- **Follower count** (network step 1, switch on): the page header shows how many signed-in people
  follow the page, only from 5 up. Below 5 nothing is shown, never "0 followers". Devices without an
  account are not counted, and who follows is never shown.
- **The Following chip** of the Feed's Now view (§2) sends the device's list with the request to
  build that view; the server reads it and stores nothing, so the promise below holds.
- **Pages to follow** (network step 1, switch on): a row in Now, at the top when the device follows
  nothing when the feed opens for a place, else after the second item; a Follow does not move it.
  It offers 6 pages for the feed's place, drawn from the upazila and its district, the offices that
  buy most works there, the firms with most contracts there and the largest works under way there,
  each with its reason as a number from the record ("এই উপজেলায় ৪২টি কাজ কেনে"). A page already
  followed is not offered; one tap follows and the next takes its slot. "সব দেখুন" / "See all" opens
  the full list grouped Places, Offices, Firms, Works under way.
- Web Push for followed items: new tender in a followed place, a followed work changes stage, a
  followed firm wins a contract. Sent by the worker after each refresh; at most one digest notification
  per followed item per day.
- As built (docs/ARCHITECTURE.md "Follow, alerts and offline"): a visitor's list never leaves the
  device until they turn on alerts; then it is kept on the server under their anonymous device
  identity, and turning alerts off deletes it there. "New" for a place means open tenders not seen
  at the last visit (also ones DeshMap learnt of late), for a firm contracts signed in the last 180
  days not seen before, for a work a change of its stage chip (overdue and "completion not
  published" count). A device that has never looked since following gets only what is dated after
  the follow. "Per day" is enforced both ways: 24 hours between two digests of one item, and one
  per Dhaka calendar day. Signed in with a passkey, the list is the account's: sign-in moves the
  device's server-side follows to the account, and `/following` then sends the device's list, so
  it reaches every device of the account. `/me` links to `/following`, where alerts are turned on.
  The moderators' daily queue alert (§8) shares the browser's push subscription but not the list:
  turning one off leaves the other on.

### 10. Sharing
- Every work, place and firm has a share card (Bangla by default): headline, place, value, stage,
  DeshMap mark. Open Graph tags on the page. Share sheet (native share → WhatsApp / Facebook / copy link).
- As built: offices have a card too; `?lang=en` gives the English card; a work's card shows its
  place drawn as on the mini-map, a place's card the place in its parent. The fallback menu also
  links the share picture. The shared address is the work's own (whatever member id the page was
  opened with), with `?lang=en` only when shared from English.

### 11. App behaviour
- Installable (manifest, icons, service worker). Offline: the shell, the last viewed place's feed and
  the works opened recently are readable; the map shows cached tiles; a clear "offline — showing saved"
  notice.
- Bangla / English switch, Bangla digits, lakh / crore, dark mode (follows the device, switchable).
- Read aloud (browser speech synthesis, `bn-BD` voice when the device has one; hidden otherwise).
  As built: a `bn-BD` voice first, then another Bangla voice (`bn-IN` reads the same script with an
  Indian accent — better than nothing for someone who wants it read); hidden when the device has no
  Bangla voice at all. English pages read in English (`en-BD`/`en-IN`, then `en-GB`, then any).
- Offline as built: pages opened inside the app are saved as well as pages loaded; the notice says
  how old the saved copy on screen is ("saved 3 hours ago"), or only "no internet" when the device
  has none; a page never saved lists the pages that are saved.
- Accessible: keyboard reachable, visible focus, labels on every control, contrast AA, reduced motion
  respected, the feed is a complete alternative to the map.

### 12. No data giveaway
Owner, 24 Dec 2026: nobody gets the data from DeshMap in bulk; it is not to be scraped or collected.
The site shows works to people, one place or one record at a time (card ND1).
- **No open files, no API, no download.** The public API (`/api/v1`), the OCDS bulk file and
  `/data/download` were removed. `/data` is "Where this information comes from": the sources with
  the credit each requires (OpenStreetMap's ODbL notice, COD-AB's CC BY-IGO …), how often each is
  refreshed, how precise the locations are, and the known limits. The compilation is not offered for
  reuse; every record links to its official source, where it can be taken on that source's terms
  (`/terms` "data").
- **The site's JSON and tiles answer its own pages only.** A GET, HEAD or OPTIONS under `/api/`
  (except `/api/health` and the share card `/api/card/`) is refused 403 by the gate (`src/proxy.ts`)
  unless `Sec-Fetch-Site` is `same-origin`, or, when a browser sends no `Sec-Fetch-Site`, its
  Origin or Referer is the site's own. No CORS. A script can forge these headers: this is a speed
  bump, the per-visitor limits below are the next one, and an operator's edge rules
  (docs/handoff/64-no-data-giveaway.md) the one after.
- **Lists are capped.** A feed list is at most 10 pages of 20 per place, firm or office (5 for the
  whole country); search at most 5 pages of works; Find it 4 places. The next-page cursor is sealed
  (signed, and counts its depth), so it cannot be forged to reach further. The Feed's Now view
  (network step 1) gives at most 50 items a request, 10 pages deep; Pages to follow, six of a kind.
- **Limits per visitor (IP) per 10 minutes:** feed and stories 200 (Now and Pages to follow share
  it), Now for what one follows 120, search 600, near 180, roads 180, tiles 2,400, camera cards 180,
  outlines 300 (docs/ARCHITECTURE.md "Rate limits").
- `/robots.txt` keeps crawlers off `/api/` (the share card excepted); pages stay indexable.
- Citizens' contributions, open reports included (§8), are shown only on the site's pages, under the
  moderation rules.

### 13. AI text (worker)
- Table `app.ai_text` (`record_id`, `source_hash`, `title_bn`, `summary_bn`, `summary_en`, `model`,
  `created_at`, `origin` (`session`/`api`)). The work page shows it when present.
- API path: only with `ANTHROPIC_API_KEY` set; queue of records to explain (new open tenders first,
  then first-opened works); every call logged to `app.ai_spend` with tokens and cost; the worker stops
  at `DESHMAP_AI_CAP_USD`. Output validated: valid structure, Bangla script, every number in the text
  present in the source record.
- As built (docs/AI.md): the table also has `title_en` (the English version needs a plain title too)
  and `prompt_version`; a text is keyed by the hash of the work's fact sheet and shown only while the
  facts are unchanged. Besides the API path, a session path writes queue files of fact sheets that
  agent sessions answer at no API cost (`pnpm ai:export`, `pnpm ai:import`). The checks also cover
  dates, amounts, names, places, lengths and judging or guessing words.

## Not in this build
Play Store wrapper, sign-up by a number outside Bangladesh, satellite before/after, natural-language questions.
