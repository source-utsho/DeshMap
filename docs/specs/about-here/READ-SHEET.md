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
  the name of the list. An empty field (`null`) means the list does not say.

## The questions

1. *Is the institution the work's title names this institution?* yes / no / unsure.
2. *Does anything in the work's texts say the work is somewhere else? For example, another village,
   union or institution, or the institution named only as a landmark along a road, river, embankment
   or drain.* no / yes / unsure.

(added 25 Dec 2026, before any read was drawn) If the work's title names several institutions,
answer 1 yes when this institution is one of them. The other institutions the title names do not,
by themselves, count as 'somewhere else' in question 2.

**Right** = both readers answered 1 *yes* and 2 *no*. Every other combination (a no, a yes to 2, any
unsure, a missing answer) counts as **wrong**.

## How to write your answers

Write one line of JSON for each item, for every item, to the answer file you were given:

```
{"item":"a0b1c2d3e","q1":"yes","q2":"no","note":""}
```

`q1` is `yes`, `no` or `unsure`; `q2` is `no`, `yes` or `unsure`, in small letters. A note is optional,
at most 200 characters, in English, with no position of any kind and no link. Say in it why, when the
answer is not a plain yes and no. Add no other field.
