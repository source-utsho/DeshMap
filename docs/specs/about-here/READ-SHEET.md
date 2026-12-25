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
  `institution` is not among them. They are
  sorted by name and then union, so their order says nothing. `[]` means there was no other. When there
  were more than 12, the 12 whose names are most like this institution's are shown, and `others_more`
  says how many were left out.

## The questions

1. *Is the institution that the work's title, description or location words name this institution?*
   yes / no / unsure. (changed 25 Dec 2026, before any read was drawn: it asked about the title only)
2. *Does anything in the work's texts say the work is somewhere else? For example, another village,
   union or institution, or the institution named only as a landmark along a road, river, embankment
   or drain.* no / yes / unsure.

(added 25 Dec 2026, before any read was drawn) If the work's title names several institutions,
answer 1 yes when this institution is one of them. The other institutions the title names do not,
by themselves, count as 'somewhere else' in question 2.

**Right** = both readers answered 1 *yes* and 2 *no*. Every other combination (a no, a yes to 2, any
unsure, a missing answer) counts as **wrong**.

## How to judge

(added 25 Dec 2026, before any read was drawn)

- **Places.** If the institution lies in another upazila than the work's, or in another union than the
  one the work's texts name, answer question 2 yes. An empty field (`null`) is no reason for unsure.
- **The same name.** Differences of spelling, abbreviation, and Bangla against English are the same
  name. A different kind (primary against high school; health complex against family welfare centre),
  or a distinguishing word missing or added (a village, 'Girls', 'East', a number), is not a plain yes:
  answer no, or unsure when the texts cannot settle it.
- **The others.** If another institution in `others` fits the work's texts as well as this one, answer
  question 1 unsure; if it fits better, answer no.
  - An entry in `others` that comes from *another* list (its `list` differs from the `list` of
    `institution`) and has the same name and kind in the same union (or the same village) is the same
    institution listed twice: it is not a rival; ignore it.
  - A rival is an entry with the same or a nearly identical name and the same kind in a *different*
    union or village, or a second such entry in the *same* list as this institution.

## How to write your answers

Write one line of JSON for each item, for every item, to the answer file you were given:

```
{"item":"a0b1c2d3e","q1":"yes","q2":"no","note":""}
```

`q1` is `yes`, `no` or `unsure`; `q2` is `no`, `yes` or `unsure`, in small letters. A note is optional,
at most 200 characters, in English, with no position of any kind and no link. Say in it why, when the
answer is not a plain yes and no. Add no other field.
