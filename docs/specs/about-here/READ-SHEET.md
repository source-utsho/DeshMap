# About here: the sheet of the two readers

You read a file of items, each on one line of JSON, and answer two questions about each. Another
session answers the same items in another order. Do not look for its file, its answers, or anything
else about these items: no database, no map, no internet, no other file. Judge only from what the line
shows.

Each line has:
- `item`: the item's id. Copy it.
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

**Right** = both readers answered 1 *yes* and 2 *no*. Every other combination (a no, a yes to 2, any
unsure, a missing answer) counts as **wrong**.

## How to write your answers

Write one line of JSON for each item, for every item, to the answer file you were given:

```
{"item":"q0a1b2c3d","q1":"yes","q2":"no","note":""}
```

`q1` is `yes`, `no` or `unsure`; `q2` is `no`, `yes` or `unsure`, in small letters. A note is optional,
at most 200 characters, in English, with no position of any kind and no link. Say in it why, when the
answer is not a plain yes and no. Add no other field.
