# Researched footprints: the sites of the largest contracts, found in public documents

Spec of 25 Dec 2026. Stage 1 of `docs/FACTORY.md` section 0. No code exists for it yet. Its plan is
[PLAN.md](PLAN.md). This spec is also the **pre-registration** of the measured reads in section 9:
it is written, committed and pushed before any sample is drawn.

## 1. Goal

The sources lane had machine readers look for the sites of the largest contracts (25 crore taka and
more) in public documents: tender pages, lenders' reports, government notices, road maps and
lists of places. A second, separate reading checked every finding blind. The checked findings are
now one table in the warehouse. This step copies that table into DeshMap and turns what can be
proved into drawings: exact pins, road lines and finer shaded places, and, for institutions only
one list places, the "about here" marker. Each kind of drawing has its own closed gate and opens
only on its own measured read.

Nothing shows until a gate has passed its read. Today all 976 works in the table are undrawn.

## 2. Rulings it rests on

| Ruling | Words or pick |
|---|---|
| Location honesty (hard rule) | A work is drawn as a pin or a line only at P1 or P2. Everything else is a shaded place with a badge. Never jitter, never invent coordinates, never a pin on a centroid. |
| Exact pins (owner, 23 Dec 2026) | A pin from a matched institution only when **two independent lists** put it within 150 m of each other. LGED's school survey is a name aid only. Another work's typed pin is not a list. |
| Typed coordinates | A coordinate the source itself prints is the strongest evidence there is (method 0, gate on). It still passes the pin checks: not shared by other works, not on a place centre, not outside the place the record names, not stopped at the second decimal. |
| "About here" (owner, 25 Dec 2026) | For a work whose institution two separate readings agreed on, where only **one** list gives the institution's position: an "about here" marker at that list's own point. Covers one-list institution sites only. Not lines, not areas. Never from another work's pin or LGED's survey. Behind its own read. |
| One-list reader sites (owner, 25 Dec 2026) | Allowed, except LGED's. |
| Chainage | A km mark gives a stretch, never a point. |
| No data giveaway (owner, 24 Dec 2026) | No open files, no open data, no public API. Make scraping hard. |
| Copy agreement with the sources lane (25 Dec 2026, 12:05) | DeshMap copies the table like `lgcrrp_scheme`, **without** `tie_quote` and `label`, and draws through a new method with its own closed gates and measured reads. The table carries facts, not verdicts about drawing. |
| What may be used (sources lane hand-over) | Rows the audit marked usable and not held. A held row rests on a resettlement or social document and waits for the owner (question 15). A re-tender row belongs to an earlier tender of the same package. A point shared with other works is a compound or town point, not a site. |
| Way of building (owner, 24 Dec 2026) | Spec, plan, small cards with a builder and a separate reviewer, gates at merge, cost told first. |

Where the owner has not ruled, section 14 lists what this spec decided, each with the default that
is built if no answer comes.

## 3. What the table is, in plain words

One row is one finding: "this contract's site is here", with how the reader knows. A reader session
looked for the site of a large undrawn contract and wrote down one or more findings. A second
session, which had not done the research, checked each one: the quoted sentence is on the page it
names, it ties the site to **this** contract and not a sister package, the position matches the list
or the printed numbers, and a point lies inside the area the contract names. The table keeps the
checker's findings beside each row.

A finding is of one of six kinds:

| Kind | What it is |
|---|---|
| point | a position: a coordinate printed in a document, or an object of a list cited by its id (a school in NSDI, a node in OpenStreetMap, a clinic in DGHS's list …) |
| line by id | a road or other line cited by its id: an LGED road code, an RHD road number with or without km marks, an OpenStreetMap way |
| outline by id | an area cited by its id: one of DeshMap's own places (a union, upazila, city corporation, district), or another outline (a polder, a campus) |
| stretch described | km marks or chainage with no line id |
| line described | a line described in words |
| other | anything else |

**Measured on 25 Dec 2026** (the table's first load: 2,017 rows for 976 works, batches pilot, t1 of
100 crore and more, t2 of 50-100 crore, t3 of 25-50 crore still being read):

| | Rows | Works |
|---|---|---|
| In the table | 2,017 | 976 |
| Usable, not held | 1,264 | 731 |
| … and not a re-tender, in the latest file (the rows that may ever draw) | 1,241 | 730 |
| Held (resettlement or social documents) | 61 | |
| Re-tender | 46 (23 of them usable) | |

All 976 works are undrawn on the live map today: 12 at P3, 397 at P4, 346 at P5, 221 at P6.

## 4. What a person sees

Each drawing looks like the drawing of its kind already looks. Nothing on the map is new in shape.
What is new is the words that say how DeshMap knows.

| Kind of drawing | On the map | Badge | Basis words (where the other bases' words show) |
|---|---|---|---|
| Printed pin | an exact pin with the **dotted ring** that every pin not typed in the record has | Exact place | "Exact place — from a document of this contract, checked by two machine readings" |
| Two-list pin | the same | Exact place | the same |
| RHD stretch | an RHD road line, as the RHD km lines are drawn today | On this road | "On this road — from a document of this contract" |
| LGED road | an LGED road line, as cited roads are drawn today | On this road | the same |
| Researched place | the work shaded in a finer place (a union, upazila, city corporation or district) | that place's badge, e.g. "Somewhere in this union" | none (an area has no basis); the story sheet's "where" line names the document kind |
| About here | the about-here ring of the about-here step, at the list's own point | unchanged (the shaded place's) | the about-here place line |

**On the work page, "How we know where"** gains one sentence per researched drawing (section 5 of
the words). It says:
- what kind of document ties the site to the contract: the tender's own page on e-GP, a document
  the project's lender published, a government document, an official notice, or a public web page;
- what the document gives: printed coordinates, two lists' institution, a road and km, a road code,
  a place;
- that one machine reading found it and a second, separate reading checked it.

It never shows a coordinate, a web address, a quote, a reader's label or note, or a row id. The
work page links the source record, as every work page does.

**Words that carry a rule** (the full list is in the plan, section 7b):

> bn: **সঠিক স্থান — এই চুক্তির একটি নথি থেকে, যন্ত্রে দুবার পড়ে যাচাই করা**
>
> en: **Exact place — from a document of this contract, checked by two machine readings**

> bn: একটি যন্ত্র-পাঠ তা খুঁজে পেয়েছে; আলাদা আরেকটি পাঠ তা মিলিয়ে দেখেছে। কেউ মাঠে গিয়ে দেখেনি।
>
> en: One machine reading found it; a second, separate reading checked it. Nobody has checked it on the ground.

The second sentence closes every researched "how we know" line. "Machine reading" is the word the
site already uses for reader sessions. No sentence says a person checked anything.

**Where nothing changes:** feed cards, search, alerts, the camera's cards and the AI text show the
work's badge as they do for any work of that precision.

## 5. The data rules

A rule here is checked again at every nightly build, from the copied table and DeshMap's own
tables. DeshMap never takes the table's computed facts (distances, "inside", "shared") as proof by
themselves: it recomputes each one on its own outlines and lists. The table's facts are used to
cross-check (section 11).

### 5.1 Every row, whatever its kind

A row may draw only when **all** of these hold:
1. The audit marked it usable.
2. It is not held, not a re-tender, and in the latest file.
3. Its batch is one its class's gate names (a batch is read before it draws; section 9).
4. Its record is a current DeshMap record. The row is joined by the **record** it rests on, never
   by the work id the table carries (a work id is not stable across builds). The work is the
   record's work in this build.
5. The work has no pin or line from any other method that runs before this one (section 10). It is
   not a purchase.
6. **Only finer, only inside.** The drawing lies inside the work's place as DeshMap shows it now:
   for a union, in it or within 2 km of its outline; for an upazila, city corporation, pourashava or
   district, in it. For a work DeshMap cannot place (P6), inside the buying office's district
   (decision D10).
7. **Researchers agree.** When two researchers' rows of one work give points of the same class more
   than 150 m apart, neither draws (fail closed). The rows of one researcher are a set (a document
   that lists several sites): every row of the set must pass, or none of it draws.

### 5.2 Points

**A printed pin** (the document prints the coordinate). A pin at the printed coordinate, never
moved, when:
- the row says the position was printed in a document;
- the printed numbers carry at least 4 decimals, or are written in degrees, minutes and seconds
  (the table records which; where it does not, there is no pin: decision D9);
- the point passes the pin checks typed coordinates pass today: inside Bangladesh, not within 30 m
  of the centre of a union, pourashava, upazila or district, not given to other works (the same
  point, 5 decimals, for another work in the table or in DeshMap), not within 50 m of an
  administrative centre the table records.

This is "a typed coordinate in the source itself". It is evidence of the same strength as method 0,
except that the source is a document of the contract rather than the record.

**A two-list pin** (the cited object is an institution two lists agree on). A pin when:
- the cited object is a feature in DeshMap's gazetteer from NSDI, OpenStreetMap or DGHS's located
  facilities (never LGED's survey, never DeshMap's own pins, never the name-only registers);
- the feature is still a site, has a point and no flag;
- a feature of **another** of those lists is the same institution: same kind group, the same core
  name (the gazetteer's existing cluster rule), within 150 m. An OpenStreetMap point copied from
  NSDI counts as NSDI, not a second list;
- the pin is at the pair's own point: an OpenStreetMap node first, then NSDI, then DGHS. **Never**
  a point worked out from an outline (an OpenStreetMap building or campus way), never a mean of the
  two.

This is the owner's two-list rule of 23 Dec 2026, unchanged; only the identity of the institution
comes from the document instead of the title.

**An about-here marker** (one list places the institution). Only when the finding is the same thing
the owner's "about here" covers: a named institution placed by one list. So:
- the cited object is a gazetteer point of NSDI, OpenStreetMap (a node: an outline gives no marker)
  or DGHS, of an institution kind (school, college, madrasa, clinic, hospital, market, office,
  place of worship), still a site, no flag;
- no second list agrees (else it is a two-list pin);
- every rule of the about-here step holds (not a place centre, not a landmark of a road or river
  work, inside the work's place, not shared across places, no pin or line, not a purchase, several
  institutions all or none);
- the marker is at the list's own point, with the about-here look and words. It is not a pin and the
  work keeps its precision.

The identity rests on a reader and a separate checker agreeing on the institution through a
document, where the about-here step rests on two readers agreeing on it through the title. This spec
treats that as the same claim (decision D1).

**Never drawn from a point** (rules, not gaps):
- a point shared with other works (`shared_point_n` above 1): a compound or town point;
- a point within 50 m of an administrative centre, or within 30 m of a place centre;
- a point outside the work's place;
- a point from LGED's school survey, or another work's typed pin;
- a point a reader stored for an outline (an OpenStreetMap way or relation) with no second list:
  that is a centre of an area;
- a point at a km mark (a km mark gives a stretch);
- a point from a list DeshMap does not hold (Overture, Wikidata, the other site lists): DeshMap cannot
  check the object, so it waits (decision D7);
- a one-list point of something that is not an institution (a bridge, a pump, a station, a port …):
  not covered by "about here" (decision D6).

### 5.3 Lines by id

**An RHD stretch** (an RHD road number with km marks). A line when:
- the road number is one RHD's own road map holds;
- both km marks are read, the first lower than the second, and together at most 20 km with the
  band;
- the stretch is cut out of RHD's road map exactly as the RHD km method cuts a title's km today:
  the same segments, the same direction rule, the same band of `max(300 m, 1.5% of the km)` at each
  end, the same refusals (a km beyond the road's ends, a gap, a segment drawn under half its length,
  a segment whose direction cannot be told);
- it lies within 2 km of the work's union or upazila (5 km of its district, when that is all).

A km mark that is one number (from = to) is a point on a road, so it gives nothing (rule of
chainage). An RHD road with no km marks gives nothing (decision D4).

**An LGED road** (a nine-digit LGED road code). A line when:
- the code is in DeshMap's road map (LGED's 2014 file, the same table the cited-road method uses);
- the road touches the work's upazila (within 2 km), and the line drawn is the road's pieces inside
  that upazila, as the road-named method draws; for a work placed only in a district, the whole road
  when it lies inside that district;
- the road is not a road network or scattered across upazilas other than the work's.

**Never drawn from a line:** an OpenStreetMap way (DeshMap holds no OpenStreetMap lines: decision
D5), a line described in words, a stretch with no line id.

### 5.4 Outlines by id

**A researched place.** When the outline is one of DeshMap's own places (union, upazila, city
corporation or district), the work is shaded there, at that place's precision (P3 for a union or
ward, P4 for an upazila or city corporation, P5 for a district), when:
- the place is finer than the work's place now and lies inside it (only finer, only inside);
- the work has no other researched or existing drawing that is finer;
- several researched places of one work: the finest one that all the others contain, else none.

It is never a pin and never a line. It is the shaded place every work has; this is within the
location-honesty rule as it stands. A researched place outside the work's place is not used: it is
a lead for the area-fixes lane, counted by the nightly check.

**Never drawn from an outline:** a polder, a campus, a park or any outline that is not one of
DeshMap's places. Drawing an area lighter than a place ("about here, area") is not approved
(decision D6).

### 5.5 Every drawing carries

The method (method 12, "researched footprints"), the gate of its class, the finding's row id (never
shown), the kind of document that ties it, the batch, the list and its licence, the facts the
"how we know" sentence needs (names from DeshMap's own lists, km rounded to metres), and **no
coordinate**.

## 6. Counting

- A researched pin or line is P1 or P2 like any other and counts in "drawn exactly" on /data and on
  place pages.
- A researched place changes the work's precision to that place's, and counts there.
- An about-here marker counts as the about-here step says: in its second number, never as drawn.

## 7. Acceptance checks

Each check is tested on a phone screen of 360×740, in Bangla and in English, in the light and the dark
theme where it is visual.

| Id | Check |
|---|---|
| A1 | While every gate of this step is closed, a person sees the map, legend, work pages, story sheet, /data and place pages exactly as before: no new pin, line, shaded place, marker or sentence. |
| A2 | When the printed-pin gate is open, a person sees a work whose contract document prints its site's coordinates as an exact pin there, with the dotted ring of a pin not typed in the record, and, wherever basis words show, "Exact place — from a document of this contract, checked by two machine readings". A work whose document lists several sites shows a pin at each. |
| A3 | On that work's page, a person reads in "How we know where" what kind of document it is, that it prints the coordinates, and that one machine reading found them and a second checked them. No coordinate, web address or quote is shown. |
| A4 | When the two-list gate is open, a person sees a pin at the institution's point, and the page names the institution as the lists name it and both lists. |
| A5 | When the RHD gate is open, a person sees an RHD line for the km the document gives, with the band, and the page says the km come from a document of this contract, not from the title. |
| A6 | When the LGED-road gate is open, a person sees the LGED road's line inside the work's upazila, and the page names the road and its code. |
| A7 | When the place gate is open, a person sees the work shaded in the researched place with that place's badge, never a pin or a line, and only where that place lies inside the place the work showed before. |
| A8 | When the about-here gate of this step is open and the about-here switch is on, a person sees the about-here ring for a researched institution only one list places, with the about-here words and a "how we know" sentence that names the document kind. |
| A9 | A person never sees a researched pin or marker on a point other works share, on or next to a place's centre, outside the work's place, at a km mark, from LGED's survey, from another work's pin, or worked out from an outline. |
| A10 | A person never sees a researched drawing on a work another method already drew; that drawing stays as it was. |
| A11 | When the sources lane drops a finding, marks it held, not usable or a re-tender, a person no longer sees its drawing after the next nightly build. |
| A12 | A person never sees any free text of the researched table on any page, and never a row id, a coordinate or a document's web address. |
| A13 | On /data and on place pages a person sees researched pins and lines counted with the other drawn works, and researched places counted at their precision; nothing else changes. |
| A14 | A person using a screen reader hears the researched pin's basis words as for any pin. |

## 8. The gates

One gate per drawing class, each created **closed** by its own migration, each opening only on a
passing measurement of itself (the database refuses anything else, as for every gate). The method
number is 12.

| Gate | Draws | Bar |
|---|---|---|
| `rf_printed_pin` | printed pins, P1 | section 9 |
| `rf_two_list_pin` | two-list pins, P1 | section 9 |
| `rf_rhd_stretch` | RHD stretches, P2 | section 9 |
| `rf_lged_road` | LGED roads, P2 | section 9 |
| `rf_place` | researched places, P3-P5 | section 9 |
| `rf_about` | about-here markers (only while the about-here switch is also on) | section 9 |

Each gate's threshold also names the **batches** it was read on (`pilot`, `t1` …). A new batch draws
only after a later migration names it, on a read that includes it.

While a gate is closed, the build still works out what its class **would** draw (kept in the build's
working schema, never in `pub`), so that the read can sample it and the nightly can count it.

No separate switch: like methods 6, 9, 10 and 11, a closed gate draws nothing, so nothing half-built
is seen. The words land before any gate opens. The about-here markers also need the about-here
step's own switch.

## 9. The measured reads (pre-registered)

The same design for every class. What differs is what the readers see and what they are asked.

**What is sampled.**
- The class's **would-draw** drawings from the build after the gate's migration is applied. One
  drawing is one item.
- Seeded: ordered by md5 of `dm-rf-<class>-read-1:` with the row id. Strata by batch, in proportion
  to the would-draw counts. **At most 3 items from one work**, so one document's list of sites does
  not fill the sample.
- Size: 200 when the class has that many; otherwise **every** would-draw drawing (a census).
- **A read is drawn only when it can pass with one wrong:** at least 67 items. Below that the class
  waits for more batches to be read by the sources lane. (With 45 items and none wrong the Wilson
  bound is just 0.92; with 67 one wrong is allowed; with 87, two; with 200, eight.)
- Fresh: no item that any reader of this step has seen. A second read, if one is needed, uses seed
  `dm-rf-<class>-read-2:` and leaves out every item of the first; for a census class that means
  waiting for new rows.

**Who reads.** Two fresh reader sessions, not the original researchers or auditors, not each other.
Each gets its own file, in its own order. Neither sees the other's answers, any coordinate, metre
figure, feature id, row id, score, the table's free text, or which stratum an item is in. **Readers
open no web address** (the e-GP site is never requested by helpers; the audit already checked the
quote at its address). They judge from DeshMap's own facts.

**What each reader sees and answers, per class:**

| Class | Sees (besides the work's titles, description, location words and the places its records name) | Q1 (yes / no / unsure) | Q2 (no / yes / unsure) |
|---|---|---|---|
| printed pin | the union or pourashava and the upazila the point falls in; the named villages, settlements and institutions of DeshMap's lists within 1 km of it, by name (no distance); the kind of document; how many sites the document gives for this work | Do the places around this site fit what the work's texts say about where it is? | Does anything in the texts put the work somewhere else? |
| two-list pin | the institution as each list gives it: names, kind, village, union, upazila; the two lists' names | Is this institution one the work's texts name or describe? | Does anything in the texts put the work somewhere else, or name the institution only as a landmark along a road, river, embankment or drain? |
| RHD stretch | RHD's road number and name, the km range as the document gives it, the stretch's length, the unions and upazilas it passes through | Is this road, and this part of it, the work's road? | Does anything in the texts put the work on another road or another part of it? |
| LGED road | the road code, LGED's name of the road, its upazila, its length | Is this the road the work is on? | Does anything in the texts put the work on another road or somewhere else? |
| researched place | the place's name, kind and the places above it; the place the work shows now | Do the work's texts fit this place? (yes / they say nothing about it / no) | Does anything in the texts put the work in another place? |
| about here | exactly what the about-here read shows (the institution as its list gives it, the list's name) | Is the institution the work names this institution? | as the two-list pin |

**Right** = both readers answered Q1 yes (for a researched place: yes or "say nothing") and Q2 no.
Every other combination, a missing answer included, is **wrong**.

**The bar (the house bar):** at least 95% right **and** a Wilson lower bound of at least 0.92 (192 of
200; 66 of 67 in a census of 67), and no batch stratum with more than 2 wrong.

**If it fails.**
- It is recorded as failing; the gate stays closed.
- The orchestrator reads every wrong item, looking for a rule (as the landmark rule of 25 Dec came
  from a failed read).
- A rule added is a build change: a card, reviewed. Then a fresh read on the second seed, never a
  re-score of the same items.
- A batch that alone carries most of the wrong items may be left out of the gate's batches, with the
  owner's word, and the rest read again.
- After two failed reads of one class, that class stops and goes back to the owner.

**What a read can and cannot test.**

| Class | Can test | Cannot test |
|---|---|---|
| printed pin | that the site's surroundings (union, villages, institutions) fit the work's texts; that nothing contradicts it | metres: whether the printed point is the building; whether the reader copied the numbers right (the audit checked them against the page) |
| two-list pin | identity: the institution is the one the work names | metres beyond the 150 m two lists agree within |
| RHD stretch | that the road and its places fit the work | how exact the km are on the ground (the band covers km rounding, not a wrong km) |
| LGED road | that the road is the work's road | which part of the road the work is on |
| researched place | that nothing in the texts contradicts it; whether the texts fit it. Where the texts say nothing, the read tests only the absence of a contradiction, and the gate's record says what share of items were "say nothing" | that the document's place is right: that rests on the audit |
| about here | identity, as the about-here read | metres, as the about-here read |

No read tests the tie between the document and the contract a second time: that was the audit's
job, done blind on every row. A read that finds many wrong items points back to it.

**Today's pools against the minimum of 67** (capped at 3 a work, before DeshMap's own rule checks):
printed pins 25; two-list pins 8 (up to 35 if a looser name test were measured); RHD stretches 37;
LGED roads about 90; researched places 65; about here 65. Only the LGED-road read could be drawn
today. The others wait for tier 3 to finish and later tiers.

## 10. Where a researched footprint meets another drawing

- **Methods that run before it win**: typed coordinates (warehouse and title), cited roads and
  renumbered codes, two-list institution pins, compounds, LGED's urban schemes, reader pins, RHD's
  package and km lines. A work they draw keeps that drawing; the researched one is counted, not
  drawn. Why: those rest on the record's own text or the agency's own drawing of the record's own
  package; a researched finding rests on a reading of another document.
- **It wins over the road-named method** (a road whose two ends the title names): that method
  draws only works with no pin or line, and it runs later. A document that ties a site to the
  contract is stronger evidence than a road found by its name in the title. The same order as LGED's
  urban schemes.
- **The about-here marker** never shows beside a pin or a line, from any method, as the about-here
  step already rules. Where a work has both a reader-agreed marker and a researched one for the same
  institution, it shows one. Where they name different institutions, neither shows (fail closed).
- **Researched classes among themselves:** a work may have a researched pin and a researched line
  (a bridge on a road). A researched place applies only to a work with no researched or other pin
  or line.
- **A nightly check of conflicts.** For every work where a researched drawing would draw but another
  method drew first, the distance between the two: a point more than 1 km from the other drawing, or
  a line more than 1 km from it at its nearest. The share is printed; above 5% of such works the
  check fails and the orchestrator reads them (the house disagreement rule).

## 11. The reload

- The warehouse loads the table again at each reading checkpoint. Row ids are stable. A row a newer
  file drops is kept there with "not in the latest file".
- DeshMap copies the whole table (without held rows) at every nightly refresh, and by hand when
  needed. Its drawings are rebuilt from the copy at every build, so:
  - a row that turns "not in the latest file", held, not usable or a re-tender after it was drawn
    stops drawing at the next build; nothing is removed by hand;
  - a held row disappears from the copy; its drawing goes the same way.
- A row whose content changes under the same id is judged again by the rules at the next build. A
  nightly check lists drawn rows whose drawing columns changed since the gate's read (reported, not
  failing).
- A nightly check lists the drawings lost since the last build, by row id and reason.
- New batches never draw until their gate names them (section 8).

## 12. Licences, privacy and no data giveaway

- **Where the positions come from.** Every position comes from a public document or a public list,
  through the warehouse's copy. DeshMap shows them on its own pages only. Nothing new is exported: no
  file, no API, no download. The drawings travel in the map's existing tiles, under their rate limit
  and cache.
- **Licence per drawing**, shown as the existing pins and lines of that list show it:

  | Drawing | Licence code | Shown | Handed on |
  |---|---|---|---|
  | printed pin | `rf-doc` (a public document; no licence stated) | yes, on the site | never |
  | two-list pin | the list whose point it is: `ODbL-1.0`, `nsdi-none`, `dghs-site` | yes, with OpenStreetMap's credit where it is OpenStreetMap | never |
  | RHD stretch | `rhd-gis` | yes | never |
  | LGED road | `lged` | yes | as LGED's lines today |
  | researched place | DeshMap's own place outlines | yes | as places today |
  | about here | the list's, as the about-here step says | yes | never |

- **The document's web address is not shown** (decision D3). The "how we know" sentences follow the
  existing pattern: they name the source and what it gives, never a link. The work page links the
  source record, as every page does.
- **No free text from the table on any page.** The free-text columns are not copied at all (section
  13). Names on the page come from DeshMap's own lists (place names, road names, institution names
  as the gazetteer holds them), and the document kind comes from a fixed list of five.
- **No person.** The table holds no person (its loader screens every text column). Held rows, which
  rest on resettlement and social documents, are not copied.

## 13. What is copied, and what is out of this step

**Copied:** every column of the table except its free text:
- not copied: `tie_quote`, `label` (agreed), `audit_note` (no rule needs it), `quote_address`,
  `held_reason`, `licence_note` (DeshMap gives each drawing its own licence code by list),
  `earlier_tender_or_package` (re-tender rows never draw), and the names beside ids
  (`pt_upazila_name`, `pt_union_name`, the five `near_*_name`, `near_admin_centre_what`): DeshMap
  reads names from its own tables by id;
- copied: ids, codes, classes, the reader's position as stored and as numbers, km marks, the host
  name of the document's web address (to tell the document's kind; never shown; the address itself
  is not copied, because readers wrote words in it that no screen read), the audit's findings, the flags,
  the computed facts (metres, ids, counts), value and provenance;
- held rows: **not copied at all** (decision D2).

**Out of this step:**
- drawing OpenStreetMap lines (113 works): DeshMap holds none; a copy of them is its own step (D5);
- RHD roads without km marks (56 works): no honest part of a national road to draw (D4);
- area outlines that are not DeshMap places (33 works) and any "about here, area" (D6);
- points from lists DeshMap does not hold (Overture, Wikidata, the other site lists): they wait for
  the Overture engine card (D7);
- held rows (D2);
- the document's link on the work page (D3);
- any change to the reader sheets, their version, the item payload or the hashes.

## 14. Open decisions for the owner

Each has a recommendation and the default built if no answer comes. None blocks the build.

| # | Decision | Recommendation | Built if no answer |
|---|---|---|---|
| D1 | **Does a researcher and a separate blind checker agreeing on an institution through a document count as the "two readers" of the about-here ruling?** | Yes. It is the same claim (which institution; one list places it), and it rests on a quoted page, checked blind. The marker, its words and its read are the same. | Counts: the class is built behind its closed gate `rf_about` and its own read. The words say "a document", not "the title". |
| D2 | **Held rows** (61 rows on resettlement or social documents; your question 15). | Keep them out until you rule; if you allow them, they come in as a batch of their own with its own read. | Not copied. |
| D3 | **Show the document's web address on the work page.** | Later, for a lender's or a government's document only (never an e-GP page: the record is linked already; never a warehouse address). It makes the claim checkable by anyone. | Not shown. |
| D4 | **RHD roads with no km marks** (70 rows, 56 works, 6,488 crore). | Not drawn. A national road is hundreds of km; drawing it whole, or its part in the work's upazila, promises a line the document does not give. | Not drawn. |
| D5 | **OpenStreetMap lines** (190 rows, 113 works, 23,940 crore, the largest group). DeshMap holds no OpenStreetMap lines. | A separate step: copy the cited ways only (ODbL, with credit), draw a road way under a gate of its own, never a river. | Not in this step. |
| D6 | **One-list points that are not institutions** (a bridge, a pump, a station: 38 rows, 23 works) and **areas that are not DeshMap places** (polders, campuses: 38 rows, 33 works). "About here" for these is not approved. | Ask again after the about-here walk: a ring at a bridge is as honest as a ring at a school; an area drawn lighter needs its own design. | Not drawn. |
| D7 | **Lists DeshMap does not hold** (Overture 29 works, Wikidata 7, site lists 2). | Wait for the Overture engine card; when it copies Overture, Overture becomes a second list for two-list pins by one threshold change. | Not drawn. |
| D8 | **Small pools.** Most classes cannot reach 67 items today. Pool two small classes into one read (for example printed and two-list pins)? | No: they rest on different evidence and a pooled pass could hide one bad class. Wait for tier 3. | Separate reads; each class waits for its pool. |
| D9 | **Printed points with no recorded decimals** (80 rows, 9 works, 6,124 crore). | Ask the sources lane to fill the column from the page; until then no pin. | Not drawn. |
| D10 | **Works DeshMap cannot place (P6)**: a researched drawing must lie in the buying office's district. | Keep it: it is the only place the record gives. A large national contract whose site lies elsewhere stays unplaced until a record names its place. | Office district only. |
| D11 | **A document beats a road the title names** (section 10). | Yes. | Researched first. |
| D12 | **The readers of the reads.** | Two fresh agent sessions (the house model for helpers), as for the about-here read. | Two fresh agent sessions. |

## 15. Rules this step changes, and which stay

**CLAUDE.md:** no change for pins, lines and places: they are P1 to P5 under the rules as written.
Only if D1 is yes, the about-here exception (as the about-here step words it) gains, in the same
pull request as the card that first shows a researched marker: "or a document one reading found and
a second, separate reading checked ties the work to that institution".

**Doc sections that change** (in the docs card): LOCATE (the methods table, a new "Method 12 —
researched footprints" part with the rules, reads, results and the numbers of section 16, the gates
table, evidence codes, licences); DATA (§2 the allow-list line for the copy, the location table's
rows, the checks); SOURCE (the table and its traps); ARCHITECTURE (migrations); DESIGN "Words" (the
basis line).

**Rules that stay as they are:**
- precision P1-P6 and how each is drawn;
- only finer, only inside; never a centroid; a km mark gives a stretch;
- two lists within 150 m for a matched pin; LGED's survey and another work's pin never place
  anything;
- the pin checks of typed coordinates;
- the about-here rules, words and look;
- the licence codes of the existing lists;
- the hash and sheet invariants of the reader engine;
- the warehouse is read-only; nothing is exported; the visitor's position stays on the phone.

## 16. Numbers

Measured on 25 Dec 2026 about 14:00, from the warehouse table (2,017 rows) and DeshMap's live
database, read-only. Rows that may draw (usable, not held, not a re-tender, latest), after the
table's own facts and only lists DeshMap holds, **before** DeshMap's own rule checks; so each is an
upper bound. Value is the contract value the reader packs give, summed over distinct works.
Every one of these works is undrawn on the live map today.

| Class | Rows | Works | Undrawn now | Crore |
|---|---|---|---|---|
| Printed pin (4+ decimals or DMS) | 56 | 12 | 12 | 3,962 |
| Two-list pin (same institution, two lists, 150 m) | 8 | 7 | 7 | 446 |
| … with a same-kind point of another list within 150 m but no name agreement: not pins; about-here candidates where they are institutions with a point | 27 | 25 | 25 | 2,782 |
| RHD stretch (km from below km to, at most 20 km) | 42 | 28 | 28 | 4,562 |
| LGED road (code in DeshMap's road map) | 100 | 60 | 60 | 4,027 |
| Researched place (a DeshMap place) | 73 | 46 | 46 | 23,879 |
| … of which finer than the work's place now | | 39 | 39 | 21,628 |
| About here (one list, an institution, a point) | 75 | 51 | 51 | 4,970 |
| **Pins and lines** | 206 | 107 | 107 | 12,997 |
| **All six classes** | 354 | 192 | 192 | 40,781 |

(The two totals leave out the 27 rows of the third line.)

**Not drawn, by rule or because DeshMap does not hold the list** (rows / works / crore):
shared points 217 / 202 / 23,540; OpenStreetMap lines 190 / 113 / 23,940; cited objects that
DeshMap's gazetteer does not hold 85 / 69 / 11,429; printed points with no recorded decimals 80 / 9 /
6,124; RHD roads with no km marks 70 / 56 / 6,488; one-list points that are not institutions 38 / 23 /
4,793; outlines that are not DeshMap places 38 / 33 / 3,191; Overture, Wikidata and site-list points
40 / 38 / 2,850; one-list OpenStreetMap outlines 28 / 28 / 1,914; gazetteer features no longer a site
or flagged 20 / 19 / 1,332; RHD km at one point 15 / 1 / 282; outside the work's upazila 10 / 10 /
532; LGED's survey 7 / 3 / 240; RHD stretches over 20 km 5 / 5 / 360; `other`, described stretches 13
/ 6 / 1,518.
