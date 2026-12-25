# About here: works at an institution only one list places

Spec of 25 Dec 2026. Stage 1 of `docs/FACTORY.md` section 0. No code exists for it yet. Its plan is
[PLAN.md](PLAN.md). This spec is also the **pre-registration** of the measured read in section 9: it
is written, committed and pushed before any sample is drawn.

## 1. Goal

About 16,900 works are not on the map today. Two independent readers agreed which school, clinic,
college, market or office each one is at, but only one list (the Survey of Bangladesh's NSDI,
OpenStreetMap or the health directorate's DGHS) gives that institution's position. This step shows
each such work with an **"about here" marker** at that list's own point. The marker looks
unlike an exact pin and says it is not exact. The work keeps its shaded place and its badge.

Nothing shows until the marker's own measured read has passed and the step's walk is done.

## 2. Rulings it rests on (owner)

| Ruling | Words or pick |
|---|---|
| The marker | 25 Dec 2026, given directly. For works where two independent readers agreed on **which** institution the work is at, but only **one** list gives that institution's position: show the work with an "about here" marker. Put to the owner and chosen: *"The marker looks different from an exact pin and says 'about here, not exact'. The hard rule in CLAUDE.md is changed to allow it. Nothing shows on the site until its own measured read passes."* |
| Answers in the live database | The same hour: the readers' agreed answers may be loaded into the live database when ready. They are stored only. Drawing waits for the gates. |
| Exact pins | Only proven positions are exact pins: today P1 and P2. A reader's site becomes an exact pin only where a second list agrees and a measured read of that rule passes. That is not part of this step, except as the upgrade path (section 11). |
| One-list reader pins | 25 Dec 2026: one-list reader sites are allowed, except LGED's (the LGED school survey is a name aid only, 23 Dec 2026). |
| No data giveaway | 24 Dec 2026: nobody gets the data in bulk. No open files, no open data, no public API. Make scraping hard. |
| Way of building | 24 Dec 2026: spec, plan, then small cards with a builder and a separate reviewer, gates at merge, cost told first. |

Where the owner has not ruled, section 14 lists what this spec decided. Each decision has a default
that is built if no answer comes.

## 3. What it means and what it promises

**The promise, as a person reads it on the phone:**

> bn: **প্রায় এখানে, ঠিক এখানে নয়।** কাজটি এই প্রতিষ্ঠানে; একটি তালিকা প্রতিষ্ঠানটিকে এখানে দেখায়। মাঠে যাচাই করা হয়নি।
>
> en: **About here, not exact.** The work is at this institution, and one list shows the institution here. Not checked on the ground.

The marker makes two claims, and they are not equally sure:

1. **Which institution.** Two separate readings of the work's own texts chose the same institution.
   This is what the measured read tests (section 9). The earlier identity audit found 830 of 872
   accepted picks right: 95.2%, with a Wilson lower bound of 93.6%.
2. **Where the institution is.** This is the list's point, used as the list gives it. Nobody has
   measured how far a one-list point is from the real building. The wording promises no distance
   (section 10).

**It must never be mistaken for:**
- an exact pin, or the work's GPS position;
- a place someone has visited or checked;
- the institution being at fault, or getting the money (indicators are not accusations);
- a position worked out from the visitor's phone. The visitor's position plays no part.

**Its name.** bn **প্রায় এখানে**, en **About here**, in every place it appears (the legend, the
badge's second line, the preview, the work page, /data).

## 4. What a person sees

### On the map

| | Exact pin (P1) | About here (new) | Shaded place (P3–P5) |
|---|---|---|---|
| Shape | 28 px filled circle with the work-type glyph, white ring, shadow | **18 px hollow ring**, 2.5 px **dashed** stroke in the stage colour, paper fill (`--surface`, 85%), **no glyph, no white ring, no shadow** | the place shaded, with a count chip at its label point |
| Colour | the stage tokens `--st-*` (`--st-open`, `--st-underway` …) | the same stage tokens, used for the stroke only | the ramp |
| From zoom | 10 (half size), full from 13 | **12** (the union tier) | its tier |
| Crowding | always drawn ("hiding one would hide a work") | **always drawn** (lead's ruling, 25 Dec 2026, AH6b): no base-map name, label or other symbol hides it; where markers crowd they overlap. Base-map names give way to it. It never covers a pin, a road line or a chip: those are drawn over it | — |
| Clustering | none | none (at 18 px overlapping rings stay readable as rings) | — |
| Layer order | on top | above the shading and outlines, **below** the road lines, the chips and the pins (corrected 25 Dec 2026: A3 governs) | bottom |

**A ring is always visible and tappable; base-map names give way to it; it stays below roads; a tap
on a ring opens the work before the place.** Where a base-map name would lie over a ring, the name
is not drawn; the ring is never moved. A pin, a road line or a chip drawn over a ring keeps its own
tap (a chip only exactly under the finger; the selected place's chip does not: its place is open
already, so a tap where it lies over a ring opens the ring's work). A count chip whose box would cover a ring gives way to it, as it already gives way to a
base-map name (the map places the base map's names before the chips); the place stays shaded, its
tap and its sheet carry the count, and the selected place's chip is never hidden (ruled by the lead,
25 Dec 2026; built in AH6b).

It also differs from the place hint's 14 px hollow **diamond** (◇) on the work page's small map. That
diamond is "a place with a similar name", not the work.

**Zooming does not make it look more exact.** The ring stays 18 px at every zoom. When a person taps
a marker, the map also draws, around that one marker, a **soft disc 1 km in radius on the ground**
(the stage colour at 10%, a dashed hairline edge). At street zoom the disc covers the
neighbourhood, so nothing points at one building. Nothing makes the map fly closer than zoom 14 to a
marker: not "show on map", not a shared link, not search. The disc is only a picture of "about".
The words never say "within 1 km" (section 10).

**Legend.** From the union tier, when the switch is on, the key adds one row beside "Work at an exact
spot": a small dashed ring, then

> bn: প্রায় এখানে — প্রতিষ্ঠানের জায়গা, ঠিক নয় · en: About here — at the institution, not exact

### Tapping a marker

The sheet opens the work's preview as a pin does. Its place line reads:

> bn: **প্রায় এখানে, ঠিক এখানে নয়** · {প্রতিষ্ঠানের নাম} ({তালিকা}) · মাঠে যাচাই করা হয়নি
>
> en: **About here, not exact** · {institution's name} ({list}) · Not checked on the ground

{list} is the list's short name: bn "এনএসডিআই", "ওপেনস্ট্রিটম্যাপ", "ডিজিএইচএস"; en "NSDI",
"OpenStreetMap", "DGHS". The institution's name is **the list's own name** for it. That way a person
can see the list's spelling beside the title's and judge for themselves; health lists in particular
disagree most (section 10). The preview links to the work page as now.

### On the work page

- **Badge.** It stays what it is today, e.g. "এই ইউনিয়নের কোথাও / Somewhere in this union". A second
  line is added: "প্রায় এখানে: {name} / About here: {name}".
- **Small map.** The union or upazila is shaded as now, with the ring and its 1 km disc drawn inside.
  The caption stays the shaded place's caption.
- **The "about here" block** goes under the small map. It takes the place of the place-hint block for
  that work, so the work never shows both:
  - title: "প্রায় এখানে / About here";
  - "কাজটি {name}-এ। {list_long} প্রতিষ্ঠানটিকে এখানে দেখায়। / The work is at {name}. {list_long} shows the institution here.";
  - the institution's kind, union and upazila as the list gives them, in `--muted`;
  - "মাঠে যাচাই করা হয়নি। একই প্রতিষ্ঠানকে দুটি তালিকা সাধারণত এক কিলোমিটারের মধ্যে দেখায়, কখনো আরও দূরে। / Not checked on the ground. Two lists usually put the same institution within a kilometre of each other, sometimes further apart.";
  - the credit line of the list (section 12);
  - three links:
    - "ঠিক জায়গাটি জানেন? দেখিয়ে দিন / Know the exact spot? Show us": the existing pin contribution. It sends a position only on "pin it here", as today;
    - "প্রতিষ্ঠানটি ভুল? জানান / Wrong institution? Tell us": the existing correction request;
    - the source record, as every work page already links it.
- **"How we know where"** adds one sentence:
  > bn: দুটি আলাদা যন্ত্র-পাঠে কাজের লেখা পড়ে একই প্রতিষ্ঠান বাছাই করা হয়েছে: {name}। প্রতিষ্ঠানটির জায়গা শুধু {list_long}-এ আছে, তাই চিহ্নটি "প্রায় এখানে", পিন নয়।
  >
  > en: Two separate machine readings of the work's texts chose the same institution: {name}. Only {list_long} gives its position, so the mark says "about here", not a pin.

### On the story sheet

It gets the same place line as the preview, and no small map of its own beyond what it shows today.

### Where nothing changes

Feed cards, search results, alerts, the camera view's cards and the AI text keep the work's badge
as today, with no mention of the marker (section 13). "Find it" still counts these works as having
a site still to find. That is wanted: it asks people on the ground to show the exact spot.

## 5. The data rule

A work gets a marker for an institution only when **all** of these hold. The rule is checked again
at every nightly build and the tile reads it live (A8).

1. **Two readers agreed.** Two or more different reader labels picked the same feature on the
   item's **current** hash. This is the existing decision rule; `agreed_no_site`, `disagree` and
   waiting items give nothing.
2. **From an allowed list.** The picked point's list is NSDI, OpenStreetMap or DGHS's located
   facilities. **Never** another work's typed pin (`deshmap_pin`). **Never** LGED's school survey
   (`lged_edu`), nor an OpenStreetMap point whose source tag says LGED. Both of these get neither a
   pin nor a marker. DGHS is decision D1.
3. **The feature is still a site.** It is still in the gazetteer with a point, `site_ok`, and no
   flag. A flagged DGHS point (`duplicate_point`, `on_place_centre`, `admin_conflict`,
   `coarse_point`) is out.
4. **Not a place centre.** The point is more than 30 m from the centre of any union, pourashava,
   upazila or district (the same test as `point_on_place_centre`).
5. **Not a landmark.** The landmark rule holds as it does for exact reader pins: a market or bazar
   named only as a landmark of a river-bank, embankment, road or drain work is not the site. The same
   goes for any institution named in a road title with an RHD number and a chainage.
6. **Only finer, only inside.** The point lies inside the outline of the work's own finest place: its
   union or pourashava (P3), else its upazila (P4), with no allowance (tightened 25 Dec 2026, before any
   read was drawn). The page says "somewhere in this union" and shades it; a mark outside would contradict
   that. A point outside gets no marker, and the work stays shaded as today.
7. **Not shared across places.** One feature agreed for records whose best places are different
   unions or upazilas gives no marker to any of them (the `shared_point` rule).
8. **Not drawn exactly.** A work with any pin or line (P1 or P2), by any method, at any time, never
   shows a marker. That includes a pin an hourly update gave it since the night.
9. **A site, not a purchase.** A work whose kind is `purchase` gets no marker.
10. **Several institutions: all or none.** A work naming several institutions gets one marker per
    institution, and only when every part is accepted and passes 1-7, each on its own feature.
    **One marker per institution per work.** Two records of one work that agree on the feature give
    one marker. Two records of one work that picked different features for the same part give none
    (fail closed).
11. **No better-fitting look-alike.** (added 25 Dec 2026 after read 1 failed, card AH2c) No institution of a
    name-only list (BANBEIS, the DGHS registry: the item's look-alikes, which have no position) fits the
    institution's name in the work's texts better than every name the list gives the picked institution.
    It fits better when (a) it has more of the texts' words, or (b) both have all of them and it has fewer
    words the texts lack (the list says "Rimpa Kolapara High School", the texts and BANBEIS say "Kolapara
    High School"). Kind, level and status words (Govt., Registered, Model, Pilot, High, Degree), a kind
    word the texts put first, a kind word misspelt or kept in a name ("Grils", "Dakil", "Mohila") and a title before a
    person's name (Dr., Md., Alhaj, Begum …) do not count on either side. Spelling does not count either:
    the words are compared by their consonants (one consonant more or less, h left out, two words written
    as one, a run of initials as one word, the usual spellings of the four directions). A word of the
    texts of four letters or more also matches a word of a name that begins with it ("Rimpa" in
    "RimpaGrils"). Two runs of initials are compared after their letters c, n and s are dropped, and a
    lone initial, or a shorter run, stands for a longer run that begins with it ("K." for "K.C."). One
    consonant for another does count ("Dhalipur" is not "Dhanipur"). These allowances let a few markers through that the plain
    sentence above would refuse: the review of 25 Dec 2026 counted 22 allowed markers with a look-alike
    that differs from every picked name even with them. With rule 10, a work loses all its markers when
    one of its institutions is refused; rule 7 still counts the pick.
12. **No other district named.** (added 25 Dec 2026 after read 1, card AH2c, the coordinator's ruling) When
    the work's location words name one or more districts (a district's name as DeshMap's place names
    write it, of one district only, four letters or more, compared as whole words after the usual
    folding) and none of them is the district the marker lies in, there is no marker. A name that is
    also the name of one of the work's own unions or upazilas does not count. A blunt rule: it refuses
    about 17 markers (44 without that exception), many of them probably right, because the texts cannot
    tell an upazila or a division named like a district from the district, nor a district's name inside
    an institution's or a union's name from the district.
    With no district names to read, the build stops (card AH2d): the rule cannot be judged.

Rules 11 and 12 judge the item of the record the marker was read from (its phrase, look-alikes and
location words), not every record of the work. On 25 Dec 2026 no marker's work had more than one record
with an item, so the two are the same today; a later card may judge them by work.

**Where it sits.** At the list's own point, never moved, never snapped, never averaged with another
list, never a centroid. Where the list gives an outline and no point, there is no marker.

**What it is in the data. A marker, not a new precision.** The work's precision is not changed: it
stays P3 or P4, so every count, badge, chip and filter that reads precision stays as it is. The
marker is a separate row beside the work, with its own kind, "about" (bn প্রায় এখানে, en About
here). It carries:
- the work and the part;
- the feature and the list it comes from, the licence and the point;
- the readers' labels and the sheet version;
- the institution's names, kind, union and upazila as the list gives them.

Why not a new precision value between P2 and P3: the scale is a whole number from 1 to 6. About 45
files read it with fixed thresholds ("1 or 2 is drawn", "3 or 4 is an area", "6 is not placed"), in
the build, the nightly checks, the tiles, the pages, the counts and the AI facts. Each of them would
have to be found and changed, and one missed would draw a marker as a pin or count it as exact. A
row beside the work changes none of them. The plan gives the count and the files.

## 6. Counting

- **Markers are not "drawn exactly".** The headline share (today 114,927 of 1,291,905 works drawn)
  and the P1-P6 bars on /data and on each place page stay as they are.
- **The second number** is "works shown about here": works with at least one marker and no pin or
  line. It shows in two places:
  - **/data**, one line under the precision chart: "এর বাইরে {n}টি কাজ "প্রায় এখানে" চিহ্নে দেখানো: যে প্রতিষ্ঠানের নাম লেখা আছে তার জায়গায়, ঠিক স্থান নয়। এগুলো "সঠিক স্থান"-এর হিসাবে নেই। / Besides these, {n} works show an "about here" mark: at the institution they name, not at an exact spot. They are not counted as exact.";
  - **each place page's precision block**, the same line for that place's works.
- The map's count chips are unchanged: a work with a marker is counted in its shaded place, as today.

## 7. Acceptance checks

Each check is tested on a phone screen of 360×740, in Bangla and in English, in the light and the dark
theme where it is visual.

| Id | Check |
|---|---|
| A1 | When the switch is off, or the gate is closed, a person sees the map, legend, work page, story sheet, /data and place pages exactly as before: no marker, no legend row, no badge line, no block, no count line. |
| A2 | When both are on, from zoom 12 a person sees a work with a marker as an 18 px dashed hollow ring in its stage colour, with no glyph and no white ring, and can tell it from an exact pin at a glance in both themes. |
| A3 | When markers crowd, a person never sees one cover a pin, a road line or a count chip. |
| A4 | When a person taps a marker (a 44 px target), the sheet shows "About here, not exact", the list's name for the institution, the list, and "Not checked on the ground". |
| A5 | After that tap a person sees the 1 km disc around the marker, and at any zoom nothing finer than the disc points at a spot. "Show on map" and shared links never open closer than zoom 14. |
| A6 | From the union tier, the legend has the "About here" row. |
| A7 | On the work page a person sees the unchanged badge with its second line, the shaded place with the ring and disc on the small map, the "about here" block with its credit and its three links, and the "how we know" sentence. The place-hint block is not there. |
| A8 | When a work has a pin or a road line, a person never sees a marker for it. That holds also when an hourly update gave it the pin after the night's build. |
| A9 | For a work naming two institutions, both accepted, a person sees two markers. For one with only one part accepted, a person sees none. |
| A10 | On /data a person sees the P1-P6 shares unchanged and one line with the number of works shown about here. On a place page, the same line for that place. |
| A11 | A person never sees a coordinate, a feature id, a list's record id or a reader's label in any text. The map's tiles carry no institution name. |
| A12 | A person using a screen reader hears "{headline}: about here, not exact" for a marker. |
| A13 | When a person follows "Know the exact spot? Show us", the pin flow opens as today. No position leaves the phone before "pin it here". |
| A14 | From zoom 12, a person sees every marker even where a base-map name would lie over it (the name is not drawn there), and a tap on it opens the work, not the place. A pin, a road line or a chip over a marker still takes its own tap. |

## 8. The gate

- **Name:** `agent_site_about`, method 7. It is created **closed**. It opens only on a passing
  measurement of itself; the database refuses anything else, as for every gate.
- `agent_site` stays closed and stays the gate for **exact** reader pins. This step does not open it.
- While `agent_site_about` is closed, the build still works out which works **would** get a marker
  (kept in the build's working schema, never in `pub`), so the read can sample them. It writes no
  marker row.
- **The switch.** A server setting, off, hides every new thing on screen even when the gate is open.
  The gate says the data passed; the switch says the step passed its walk. Turning the switch off
  hides markers at once. Closing the gate removes them at the next build.

## 9. The measured read (pre-registered)

**What is sampled.**
- 200 **would-draw** markers from the build after the live import of the answers.
- Seeded: ordered by md5 of `dm-about-read-1:` with the work id, part and feature id; the first ones
  of each stratum are taken.
- Fresh: no item that was in any earlier audit or read (the 872 of the identity audit, the
  Overture read's items, any `loc_audit` row) and no back-test item.
- Strata by list, proportional to the would-draw counts, with at least 30 from each list that will
  draw (so with DGHS in: about 140 NSDI, 30 OpenStreetMap, 30 DGHS).
- A second read, if one is needed, uses the seed `dm-about-read-2:` and leaves out every item of the
  first, and (added 25 Dec 2026, before any read was drawn) every other part and record of the first
  one's works.

**Who reads.** Two fresh reader sessions. They are not the original readers, not the auditor and
not each other. Each gets its own file, in its own order. Neither sees the other's answers, the
original readers' reasons or notes, any coordinate, distance, feature id or score, or which list
stratum an item is in. Each item shows:
- the work's title (Bangla and English), its description and location words;
- the places the record names;
- the institution as the list gives it: name(s), kind, village, union, upazila;
- the list's name;
- (added 25 Dec 2026, before any read was drawn) the other candidates the original readers were
  shown for the item, each in the same form (names, kind, village, union, upazila, list) and without
  any id, distance or position;
- (added 25 Dec 2026, before any read was drawn) the look-alikes the original readers were shown:
  institutions of name-only lists, each with only its name and list.

(added 25 Dec 2026, before any sample was drawn) **Rulings A–H.** The session that will supply the
readers found four weaknesses in the read as card AH4 built it; the lead ruled on them, and on the
points of AH4b's review, before any sample was drawn, and card AH4b built the rulings into the tool
and the sheet. (A) Each item also shows `others`: the other candidates the original readers were
shown for it, the drawn one left out, each with only its names, kind, village, union, upazila and
list, sorted by name and then union so that the order tells nothing; when there are more than 12, the
12 whose names are most like the institution's, and the number left out. (B) Question 1 asks about
the work's title, description and location words, not only its title; likewise the rule for works
that name several institutions now speaks of the work's texts, not its title. (C) When the places or
the texts name an upazila and the institution lies in none of them, or, when the texts name unions,
in none of those, that is a yes to question 2; an empty field on either side is no reason for unsure and none for yes.
(D) Spelling, abbreviation and Bangla against English are the same name; another kind, or a
distinguishing word missing or added, is not a plain yes. (E) The general rule: when another entry
fits the work's texts as well as this institution, question 1 is unsure; when it fits better, no.
(F) A marker is also left out when any record of its work is in an exclude file, whatever the part;
each rule's count is printed by list; a second read leaves out every work of the first. (G) The clear
cases of E: an entry from another list with the same name and kind and no differing place field is
the same institution listed twice, and an entry the texts name as another of several institutions is
not a rival either; a rival has the same or a nearly identical name and the same kind and a differing
union or village, or stands in the institution's own list; a rival is never ignored but weighed by
the general rule, and 'another of several' comes before 'a rival'. (H) Each item also shows `look_alikes`, the
name-only institutions the original readers were shown, each with its name and list only: one with
this institution's name is ignored, one with another name that fits the texts better makes question 1
no, as well, unsure. Four more points, raised by the reader session on the final sheet and
ruled by the lead on what the marker promises ("the work is at this institution"), also before any
sample was drawn: (I) a union the texts name only inside the institution's own name is the name, not
a statement of place, and does not by itself make question 2 yes (a union office or union health
centre that stands in the town beside its union is still that institution); a union named on its own
does. (J) Status words (Govt., Non-Govt., Registered, Nationalised, Model, Pilot) do not distinguish,
unless a rival (an entry in the same list, or with a differing union or village) differs only by
such a word, while such a variant in another list or among the look-alikes is the institution listed
twice; level words of one stream (Dakhil to Kamil; Junior
to High; High School against School & College; College against Degree College) are the same
institution when the rest of the name and the place agree and no other entry fits as well (an
upgraded institution stands on the same ground); primary against secondary, school against madrasa
and the health tiers stay different kinds, and so do a union health and family welfare centre and
a union health centre or sub-centre (a union can have both; same kind only when texts and list
entry both say family welfare centre, or neither does; otherwise question 1 is unsure). (K) The same-name rule holds for upazila and union names;
a renamed or carved-out upazila is the same place when the reader is sure of it, otherwise question 2
is unsure. (L) A work on the institution's own ground (building, quarter, wall, gate, toilet, field,
inner road) is at the institution; a road to or past it, or a bank, drain, bridge or culvert beside
it, is the landmark case of question 2. I and J make the read a little less strict than the literal
words of C and D; they are registered here with their reason.
The sheet (READ-SHEET.md, "How to judge") holds C, D, E and G to L in full. No bar,
seed, size, floor or counting rule changed. One limit remains: the readers judge from the texts and
the list entries, not from the ground.

**What each reader answers, per item:**
1. *Is the institution that the work's title, description or location words name this institution?*
   yes / no / unsure. (changed 25 Dec 2026, before any read was drawn: it asked about the title only)
2. *Does anything in the work's texts say the work is somewhere else? For example, another village,
   union or institution, or the institution named only as a landmark along a road, river, embankment
   or drain.* no / yes / unsure.

(added 25 Dec 2026, before any read was drawn) If the work's texts name several institutions,
answer 1 yes when this institution is one of them. The other institutions the texts name do not,
by themselves, count as 'somewhere else' in question 2.

**Right** = both readers answered 1 *yes* and 2 *no*. Every other combination (a no, a yes to 2, any
unsure, a missing answer) counts as **wrong**.

**The bar (the house bar):**
- at least 95% right with a Wilson lower bound of at least 0.92, which is **192 of 200**;
- **and no list stratum with more than 2 wrong** (decision D4).

**If it fails.**
- It is recorded as failing and the gate stays closed.
- The orchestrator reads every wrong item, looking for a rule like the landmark rule of 25 Dec.
- A rule that is added is a build change: it is reviewed like any card. Then a fresh second read
  runs on the second seed, never a re-score of the same sample.
- A list whose stratum alone fails may be taken out (decision D1/D4) and the read repeated for the
  rest, on the second seed.
- After two failed reads the step stops and goes back to the owner.

(added 25 Dec 2026, after read 1) **Read 1 failed, recorded.** On seed `dm-about-read-1`, 193 of 200 were
right (Wilson lower bound 0.930, above 0.92), but NSDI had 6 wrong of 140 (OpenStreetMap 1 of 30, DGHS 0 of
30), over the floor of 2. Five of the seven wrong were one pattern: the work's texts carry a word (a
village, a person's name, a pair of initials) that the list's name for the picked institution lacks, while
a name-only look-alike shown to the readers has it; one more was the same with one letter that makes
another place name. One had the list's name carry a word more than the texts while a look-alike matched
them exactly, and one record's location words named another upazila and district than its places. Card
AH2c added rules 11 and 12 (section 5), measured on read 1's 200 as a tuning set. Rule 11 (a) takes the
first pattern and its one-letter variant (5 wrong), rule 11 (b) the look-alike that matches the texts
exactly (1 wrong), rule 12 the other district (1 wrong). Together they refuse all 7 wrong and 1 of the 193
right (a list's name with a word more, which (b) refuses), and 484 of the 15,359 would-draw markers
(3.2%: 339 by (a), 128 by (b), 17 by rule 12; 487 with rule 10's whole works): 469 of NSDI's 13,230, 13 of
OpenStreetMap's 1,072, 5 of DGHS's 1,057 (handoff 107). Most of what (b) refuses outside read 1 looks
right (the list's name adds the union's or upazila's name, or a typo), the price of read 1's one wrong
item of that kind, whose extra word was its upazila's name too. Both are on the conservative side by the coordinator's ruling: one more read is
allowed, and refusing right markers costs less than a third wrong item. The second read runs on seed
`dm-about-read-2:` and leaves out every work of read 1; no bar, size, floor or counting rule changed.

**What the read can and cannot test.**
- It **can** test identity: that the marker is at the institution the work names, and that nothing in
  the record contradicts it.
- It **cannot** test metres: how far the list's point is from the building. Readers see no position,
  and a one-list point has, by definition, nothing to compare with. Wherever a second list agreed
  within 150 m, the work was already drawn exactly and never queued.
- The wording therefore never promises a distance (section 10), and the disc is drawn as "about",
  not stated as a bound.

## 10. What is known about the metres (for the docs, not for the marker)

Where two lists hold the same-named institution (same core name, kind group and upazila, unique on
both sides), this is how far apart they put it. These are **disagreement rates between two lists,
not the error of either**. The reader lane measured them read-only on the live gazetteer on 25 Dec
2026. An earlier, rougher count had found about 84% within 150 m (NSDI vs OpenStreetMap, 309 pairs;
NSDI vs DGHS, 950 clinics, median 20 m, 9.5% over 1 km).

| pair | n | ≤150 m | ≤300 m | ≤500 m | ≤1 km | ≤2 km | >2 km | median |
|---|---|---|---|---|---|---|---|---|
| NSDI vs OSM, education | 696 | 77.6% | 80.3% | 81.8% | 86.6% | 90.8% | 9.2% | 38 m |
| NSDI vs OSM, health | 108 | 75.9% | 80.6% | 82.4% | 86.1% | 92.6% | 7.4% | 52 m |
| NSDI vs OSM, council | 93 | 89.2% | 90.3% | 92.5% | 93.5% | 95.7% | 4.3% | 24 m |
| NSDI vs OSM, market | 211 | 81.5% | 87.7% | 91.0% | 93.4% | 95.7% | 4.3% | 50 m |
| NSDI vs DGHS, health | 1,664 | 76.7% | 79.8% | 81.7% | 84.9% | 88.8% | 11.2% | 21 m |
| OSM vs DGHS, health | 187 | 51.9% | 56.1% | 58.3% | 62.6% | 68.4% | 31.6% | 135 m |

Reading:
- Two lists put the same institution within 150 m about 3 times in 4, and within 1 km about 6 times
  in 7.
- The rest are kilometres apart, in two heaps: the same spot, or another place of that name.
- A typed-pin back-test of reader picks gave 56% within 150 m, but 141 of its 173 picks were another
  work's typed pin. That is why those picks get no marker at all.

**What follows for the words:**
- No percentage and no metre figure is printed on the marker or in its preview.
- The work page says "Two lists usually put the same institution within a kilometre of each other,
  sometimes further apart". That is a true sentence about lists, measured, not a promise about this
  work.
- The disc's 1 km radius is that "usually" drawn (decision D2). The table lives in the docs (LOCATE,
  method 7).

## 11. The upgrade path (not built here)

A marker stops showing the moment the work is drawn exactly by any method (rule 8). Nothing has to
"upgrade" it by hand. The ways a marker becomes an exact pin:
- **A second list agrees.** Fixed today in another lane: a reader pick becomes an exact pin when an
  Overture place of the same name passes a written name filter and lies within 150 m. That rule
  passed its pre-registered read (193 of 200, on 2,025 items). It will be its own engine card,
  confirming in the existing reader step without touching the items' candidates or hashes. When it
  ships, those works become P1 and their markers go.
- **A person shows the spot.** An approved citizen pin is P1, so the marker goes.
- **`agent_site` opens** on its own read (not planned).

## 12. Privacy, licences and no data giveaway

- **No new address.** Markers travel in the map's existing works tiles, as one more layer. They take
  the tiles' rate limit (2,400 a visitor per 10 minutes), the same-site gate and the private cache, as
  today. No new API, file or download. The work page and the story sheet are pages that exist.
- **The tile is thin:** the work's record id, stage, work type, the list's short code and the point.
  No institution name, no feature id, no list record id. The name is seen one work at a time, on the
  preview and the work page, under the existing feed and story limits.
- **What could be scraped.** A script walking every zoom-12 tile could collect about 16,900 points
  with record ids, as it could collect today's pins. That is no worse than today and stays within the
  tile limit. The positions are public lists' own. What is new is DeshMap's work-to-institution link,
  and that is seen one record at a time.
- **No person's data.** The positions are institutions', from public lists. The visitor's position is
  not read; the "Show us" flow is unchanged.
- **Licence line shown with each marker** (on the preview's credit and the work page's block):

  | List | Licence code | Shown on the site | Handed on | Credit, bn / en |
  |---|---|---|---|---|
  | OpenStreetMap | `ODbL-1.0` | yes, with credit | never | "◯ জায়গার অবস্থান: © OpenStreetMap অবদানকারীরা" / "◯ Position: © OpenStreetMap contributors" |
  | NSDI | `nsdi-none` | yes | never | "◯ জায়গার অবস্থান: বাংলাদেশ জরিপ অধিদপ্তর (এনএসডিআই)" / "◯ Position: Survey of Bangladesh (NSDI)" |
  | DGHS located facilities | `dghs-site` | yes | never | "◯ জায়গার অবস্থান: স্বাস্থ্য অধিদপ্তর (ডিজিএইচএস)" / "◯ Position: Directorate General of Health Services (DGHS)" |
  | another work's pin, LGED survey | — | **never a marker** | — | — |

  /data's sources section already credits these lists (place hints, pins). It adds one sentence:
  the lists' points are also used for "about here".

## 13. What is out of this step

- **Exact pins for reader sites** (`agent_site` stays closed). The Overture second-list rule is its
  own engine card (section 11).
- **Overture as a second list** in this step.
- **Area "about here"**: a polder or scheme outline drawn lighter than complete. That is still an open
  question with the owner in another lane. The design keeps room for it: the marker's kind is a word,
  so a later "about here, area" is another kind, not a new precision.
- **Citizen confirmation of markers** (method 8: "Is this the site?"). Decision D6.
- The marker on feed cards, search results, alerts, the camera view and the AI text (decision D5).
- Any change to the readers' sheet, its version, the item payload or the hashes.

## 14. Open decisions for the owner

Each has a recommendation and the default built if no answer comes. None blocks the build.

| # | Decision | Recommendation | Built if no answer |
|---|---|---|---|
| D1 | **DGHS's points as markers.** On 24 Dec the coordinator ruled that DGHS's points alone give no place hint: 9% lie more than 5 km from a same-name OSM or NSDI point. The owner's ruling of 25 Dec allows one-list reader sites except LGED's. | Include DGHS. NSDI and DGHS agree as often as NSDI and OSM (76.7% vs 77.6% within 150 m). The worst pair is OSM vs DGHS, which tells nothing about which of the two is off. Flagged DGHS points are already out, the list's name is shown, and DGHS has its own stratum in the read. | DGHS included, with its 30-item stratum. If that stratum fails, DGHS is left out and the rest read again. |
| D2 | **The disc's radius.** | 1 km. About 6 in 7 same-name pairs agree within it, and it is the "usually within a kilometre" of the words. | 1 km. |
| D3 | **From which zoom markers show.** | 12 (the union tier). From 10, 16,900 extra rings crowd the upazila view. | 12. |
| D4 | **A floor per list in the read** (at least 30 items each; no list with more than 2 wrong). | Yes. 30 OpenStreetMap items out of 200 would otherwise be about 23, too few to see a bad list. | Yes. |
| D5 | **Feed cards, search and alerts mention the marker.** | Not in this step. Their badge stays the shaded place's, which is true. Add it after the walk if wanted. | Unchanged. |
| D6 | **Citizen confirmation on markers** (method 8). | Not in this step. Method 8's keys, its "ask within 300 m" rule and its gate were made for exact sites. The block links to "Show us" and "Tell us" instead. | Not built. |
| D7 | **Where the second number shows.** | /data and place pages only. | /data and place pages. |
| D8 | **The readers of the gate read.** | Two fresh agent sessions (the house model for helpers), as for the identity audit. The orchestrator reads every wrong one. | Two fresh agent sessions. |
| D9 | **The word.** | প্রায় এখানে / About here. | প্রায় এখানে / About here. |
| D10 | **The place hint where a marker shows.** | The marker's block replaces it: one possibility, said once. | Replaced. |

## 15. Rules this step changes, and which stay

**CLAUDE.md, "Location honesty".** The bullet's new text, word for word. The change goes in the same
pull request as the card that first draws a marker (`docs/FACTORY.md`: a written rule changes with the
code that carries it out):

> - **Location honesty.** A record is drawn as a pin or a line only when its precision is P1 or P2.
>   Everything else belongs to a shaded place and carries a precision badge. Never jitter, never
>   invent coordinates, never put a pin on a centroid. One exception (owner, 25 December 2026): a
>   work whose institution two independent readers agreed on, where only one list gives that
>   institution's position, may also show an "about here" marker (প্রায় এখানে) at that list's own
>   point, never moved. It looks unlike a pin, says "about here, not exact", keeps the work's shaded
>   place and badge, is not counted as drawn, and shows only while its gate `agent_site_about` is open
>   on a passing measured read. Never from another work's pin or LGED's school survey, never on a
>   place centre.

**Doc sections that change** (in the docs card, except CLAUDE.md as above):
- **SPEC:** §1 "Map and near-me" (the data layers: "P1 pins, P2 road lines and about-here markers");
  §3 "Work page" (the badge's second line and the block); §12 "No data giveaway" (markers travel in
  the works tiles, thin).
- **DESIGN:**
  - "The map": the marker's bullet beside the P1 and P2 bullets, the layer order and the legend row;
  - "Saying how sure a position is (all panes)": the first bullet gains the exception;
  - "The place hint (card PH)": replaced where a marker shows;
  - "Words": প্রায় এখানে / About here.
- **DATA:**
  - §3 the new `pub` table;
  - §5 "Location precision": one paragraph after the table. The scale is unchanged, and a marker is a
    row beside the work, not a level;
  - "Location (`work_place`)": one line saying markers are not in it;
  - "Checks": the new checks.
- **LOCATE:**
  - "Rules the engine keeps": rule 1, "the P1-P6 scale … do not change", gains "an about-here marker
    is not a level";
  - "The methods": method 7's row gains the gate `agent_site_about` and "about here" as a result;
  - "Method 7": a new part "About here (card AH)" with the data rule, the read, its result and the
    distance table;
  - "Gates": the row;
  - "What is stored and shown": the table;
  - "Licences": the per-list line.
- **ARCHITECTURE:** "The map route" (the third tile layer) and "No data giveaway" (the thin layer).

**Rules that stay as they are:**
- precision P1-P6 and how each level is drawn;
- "only finer, only inside";
- never a centroid; the landmark rule;
- LGED survey points never place anything; another work's pin is never a site;
- the licence codes;
- the hash and sheet invariants (no change to the sheet's version, the hash basis, the candidate
  hashing, the item payload or the reader prompt);
- the visitor's position stays on the phone;
- user content invisible until approved;
- no data giveaway.
