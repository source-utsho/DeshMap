# About here: the sheet of the two readers

You read a file of items, each on one line of JSON, and answer two questions about each. Another
session answers the same items in another order. Do not look for its file, its answers, or anything
else about these items: no database, no map, no internet, no other file. Judge only from what the line
shows.

Each line has:
- `item`: the item's id in your file. Copy it.
- `work`: the work's title (English, and Bangla when there is one), its description and its location
  words. A typed position is replaced with "[coordinate removed]".
- `places`: the places the record names.
- `institution`: one institution as a list gives it: its names, kind, village, union and upazila, and
  the name of the list (`list`). An empty field (`null`) means the list does not say.
- `others` (added 25 Dec 2026, before any read was drawn): the other institutions that were candidates
  for this item, each in the same form as `institution`, its list's name also under `list`.
  `institution` is not among them. They are sorted by name and then union, so their order says
  nothing. `[]` means there was no other. When there were more than 12, the 12 whose names are most
  like this institution's are shown, and `others_more` says how many were left out.
- `look_alikes` (added 25 Dec 2026, before any read was drawn): institutions a name-only list knows in
  the same area, each with only its `name` and its `list`; no place is given for them. They are sorted
  by name. `[]` means there was none.

## The questions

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

## How to judge

(added 25 Dec 2026, before any read was drawn)

- **Places.** If `places` or the work's texts name an upazila and the institution lies in none of
  the upazilas they name, answer question 2 yes. If the texts name one or more unions and the institution's union is none of
  them, answer question 2 yes. An empty field (`null`), on either side, is no reason for unsure and no
  reason for yes.
- **The same name.** Differences of spelling, abbreviation, and Bangla against English are the same
  name. A different kind (primary against high school; health complex against family welfare centre),
  or a distinguishing word missing or added (a village, 'Girls', 'East', a number), is not a plain yes:
  answer no, or unsure when the texts cannot settle it.
- **The others.**
  - *The general rule.* If another entry fits the work's texts as well as this institution, answer
    question 1 unsure; if it fits better, answer no.
  - *Listed twice, not a rival.* An entry from *another* list (its `list` differs from the `list` of
    `institution`) whose name is the same by the same-name rule (spelling, abbreviation, Bangla against
    English), whose kind is the same, and none of whose place fields differs from this institution's
    (an empty field does not differ). Ignore it.
  - *Another of several, not a rival.* When the work's texts name several institutions, an entry in
    `others` that the texts name as another of them is not a rival: ignore it.
  - *A rival.* An entry with the same or a nearly identical name and the same kind whose union or
    village *differs* from this institution's; or any entry with the same or a nearly identical name
    and the same kind in the *same* list as this institution.
    A rival is not ignored:
    weigh it by the general rule. It fits as well as this institution unless the work's texts name a
    place or a distinguishing word that only one of the two has. *Another of several* comes before
    this case.
  - *Anything else:* judge by the general rule.
- **Look-alikes.** `look_alikes` are institutions a name-only list knows in the same area; no place is
  given for them. One whose name is the same as this institution's by the same-name rule is this
  institution in another list: ignore it. One with a *different* name that fits the work's texts
  better than this institution: answer question 1 no; one that fits as well: unsure.

## How to write your answers

Write one line of JSON for each item, for every item, to the answer file you were given:

```
{"item":"a0b1c2d3e","q1":"yes","q2":"no","note":""}
```

`q1` is `yes`, `no` or `unsure`; `q2` is `no`, `yes` or `unsure`, in small letters. A note is optional,
at most 200 characters, in English, with no position of any kind and no link. Say in it why, when the
answer is not a plain yes and no. Add no other field.
