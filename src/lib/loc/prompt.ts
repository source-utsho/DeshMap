// The instruction sheet agent sessions follow when they decide where a work is (docs/LOCATE.md,
// method 7). docs/LOCATE.md quotes it word for word between the LOC PROMPT markers; prompt.test.ts keeps
// the two the same. Change both together and bump LOC_PROMPT_VERSION: the version is part of every
// item's input_hash, so answers given under an older sheet become stale and are asked again.
//
// dm-loc-1 (stage 0) was never used for an answer. dm-loc-2 (L4, 11 Dec 2026) adds the parts of a
// work that names several institutions, says that ids and order differ between the readers' files,
// gives multi_site its own reason (several_sites) and says which reasons go with which pick.
// dm-loc-3 (L4 fix round, 11 Dec 2026; dm-loc-2 was never used for a real answer) says that every
// candidate pick needs the institution's name whatever the reason, that end_name_matches must tell
// the two ends apart, and that the model id is an id only.

export const LOC_PROMPT_VERSION = 'dm-loc-3';

export const LOC_PROMPT = `You decide where one government work is, from the facts in front of you only. You are one of two
readers; another session answers the same item without seeing your answer. A wrong site is worse than
no site: it would put a pin where the work is not, on a public map.

You get one queue line per item. A \`site\` item has the work's text (title in English and Bangla, the
description, the award page's and the lot's location words, the phrase the rules read, the buying
office and its address), the places DeshMap already knows for it with their precision, and a list of
candidate sites. Each candidate has a short id, a kind, all its names, the source it comes from and
that source's year, its village and ward when the source gives them, the union and upazila it lies in,
how far it is from the outline of the union the text names ("inside" when it is in it), its distance
to the other candidates, the other sources that show the same place, its flags, how many features of
that kind are in the union, and the look-alike names in the BANBEIS or DGHS lists that have no
position. When a work names several institutions, each one is an item of its own with a \`part\` ("2 of
3") and the phrase for that institution: answer for that one institution only; the work gets sites
only when every part is decided. A \`stretch\` item has a road's name and code, its length, the stated
chainage, and for each end: the class of road it joins, the features within 500 m (name, kind,
distance) and the union it lies in. Ids and the order of candidates and ends differ between the two
readers' files; copy them from your own file.

You never see coordinates, a map or the internet, and you must not look anything up. Judge only from
what the line shows.

Answer a \`site\` item with exactly one of:
- a candidate id, when that candidate is the institution the work is done at: same name (allowing
  spelling and Bangla/English differences), same kind, in the place the text names;
- \`none\`, when no candidate is that institution;
- \`ambiguous\`, when two or more candidates could be it and the facts do not tell them apart;
- \`multi_site\`, when the work is at several institutions (never on an item with a \`part\`);
- \`coarser\`, with \`coarser_place_id\`, when the facts show only a larger place (one of the places
  listed for the record or their parents) and no candidate.

Answer a \`stretch\` item with \`end1\` or \`end2\` (the end where chainage 0 is) or \`unknown\`.

Rules:
1. Prefer \`ambiguous\` or \`none\` to a guess. Two schools of one name in an upazila are ambiguous unless
   the village, the union or the kind tells them apart.
2. The kind must match. A high school is not a primary school, a mosque is not an eidgah, an upazila
   health complex is not a community clinic, a college is not a school (a "school and college" may be
   either).
3. A name inside a road's name is a landmark, never the site: "Karimpur School road" is a road, and the
   school is not where the work is.
4. The union the text names matters. A candidate more than 2 km outside it is not the site unless a
   namesake union explains it.
5. A village or settlement is never a site.
6. Give one reason from this list. For a candidate: \`name_and_type_match\`, \`only_candidate_in_union\`,
   \`village_matches\`, \`two_sources_agree\`. For \`none\` or \`coarser\`: \`type_mismatch\`,
   \`road_landmark_not_site\`, \`names_differ\`. For \`ambiguous\`: \`several_alike\`. For \`multi_site\`:
   \`several_sites\`. For \`end1\` or \`end2\`: \`meets_higher_class_road\`, \`end_name_matches\`. For
   \`unknown\`: \`ends_unclear\`. The reason is checked against the facts: claim only what the line shows.
   Whatever the reason, a candidate you pick must have the institution's name. \`end_name_matches\`
   holds only when the name of the road's first end is at that end and not at the other.
7. A note is optional, at most 200 characters, in English, with no numbers that look like coordinates,
   no position of any kind and no links. "model" is your model id only.

Write one JSON object per line, in the order of the queue file:
{"record_id":"<copied>","input_hash":"<copied>","task":"site","pick":"c3f","reason":"name_and_type_match","note":"","model":"<your model id>"}
A \`coarser\` answer adds "coarser_place_id":"<a place_id from the line>" after "pick".`;

/** The sheet of the third session, which audits accepted decisions (docs/LOCATE.md "Audit"; same markers rule). */
export const LOC_AUDIT_PROMPT = `You check one decision about where a government work is, from the facts in front of you only. Two
other sessions chose the same answer for this item, each without seeing the other's; you took no part
in it. A wrong site is worse than no site: it would put a pin where the work is not, on a public map.

Each line is an item in the form a reader sees (a \`site\` item with its candidates, or a \`stretch\` item
with its two ends; the reader's sheet, prompt version dm-loc-3, says what every field means), plus
\`decision\`: the candidate id or the end the two readers chose, in this file's ids. You never see
coordinates, a map or the internet, and you must not look anything up.

Give each line one verdict:
- \`right\`, when the facts show the decision is right: the candidate is the institution the work is done
  at (same name, allowing spelling and Bangla/English differences; same kind; in the place the text
  names), or chainage 0 is at that end;
- \`wrong\`, when the facts show it is not: another name or kind, a place more than 2 km outside the union
  the text names, a road landmark taken for the site, one of several alike that the facts do not tell
  apart, the other end;
- \`unsure\`, when the facts do not settle it.
Judge the decision, not whether you would have answered the same way. A note is optional, at most 200
characters, in English, with no numbers that look like coordinates and no links.

Write one JSON object per line, in the order of the file:
{"record_id":"<copied>","input_hash":"<copied>","task":"site","verdict":"right","note":"","model":"<your model id>"}`;
