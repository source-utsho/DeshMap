// Checks one reader's answer line against the facts of its item as they are now (docs/LOCATE.md,
// method 7 "Validators"). Nothing a reader writes is trusted: the pick must be one of the ids of
// *that reader's* file, the picked candidate must still be a possible site, and the reason must be
// one the line's facts support. A refused line goes back to the session with the rule it broke.

import { z } from 'zod';
import { candidateIds, HASH, looksLikeCoordinates, RECORD_ID, startIsEnd1, type Candidate, type CandidateRow, type End, type SitePayload, type StretchPayload } from './item';

export const SITE_WORDS = ['none', 'ambiguous', 'multi_site', 'coarser'] as const;
export const STRETCH_PICKS = ['end1', 'end2', 'unknown'] as const;

/** Which reasons go with which pick (rule 6 of the sheet). */
export const REASONS_FOR = {
  candidate: ['name_and_type_match', 'only_candidate_in_union', 'village_matches', 'two_sources_agree'],
  none: ['type_mismatch', 'road_landmark_not_site', 'names_differ'],
  coarser: ['type_mismatch', 'road_landmark_not_site', 'names_differ'],
  ambiguous: ['several_alike'],
  multi_site: ['several_sites'],
  end: ['meets_higher_class_road', 'end_name_matches'],
  unknown: ['ends_unclear'],
} as const;
export const REASONS = [...new Set(Object.values(REASONS_FOR).flat())] as const as readonly string[];

export const AnswerLineSchema = z.strictObject({
  record_id: z.string().regex(RECORD_ID),
  input_hash: z.string().regex(HASH),
  task: z.enum(['site', 'stretch']),
  pick: z.string().min(1).max(16),
  coarser_place_id: z.string().min(1).max(40).optional(),
  reason: z.string(),
  note: z.string().optional(),
  model: z.string().min(1).max(80).optional(),
});
export type AnswerLine = z.infer<typeof AnswerLineSchema>;

export type Rule = 'shape' | 'stale' | 'pick' | 'candidate' | 'reason' | 'coarser' | 'note';
export interface Problem {
  rule: Rule;
  field: string;
  message: string;
}

/** An answer as stored: for a site, the file's id with the feature it stands for; for a stretch, end1 = the line's start. */
export interface CheckedAnswer {
  recordId: string;
  inputHash: string;
  task: 'site' | 'stretch';
  pick: string;
  featureId: string | null;
  coarserPlaceId: string | null;
  reason: string;
  note: string | null;
}

export type Checked = { ok: true; answer: CheckedAnswer } | { ok: false; problems: Problem[] };

/**
 * The least name likeness (method 3's s_name) any candidate pick needs, whatever reason it gives:
 * the sheet's "same name" holds for every pick, so a reason that does not test names
 * (two_sources_agree, only_candidate_in_union, village_matches) cannot carry a pick whose name is
 * another institution's (independent check of L4: a reader could switch reasons until one passed).
 */
export const PICK_NAME_FLOOR = 0.5;

/**
 * LGED's school survey (2005-2006): its points lie 200-500 m off, so by the owner's ruling (23 Dec
 * 2026) a reader may read its names but never pick it, flagged or not; step 37 drops it as well.
 */
export const NAME_AID_SOURCES: readonly string[] = ['lged_edu'];

/** True when a reader may pick the candidate at all (every check of a pick but the name and the reason). */
export function pickable(c: Candidate): boolean {
  return c.type_match !== 'rejected' && c.site_ok && c.inside_area && c.flags.length === 0 && !NAME_AID_SOURCES.includes(c.source);
}

/**
 * The Latin rules of public.dm_norm and public.dm_skel (etl/places/dm_norm.sql): a consonant
 * skeleton that two romanisations of one Bangla name share ("Nolchira … Dhakhil" and "Nalchira …
 * Dakhil"). Bangla letters and digits drop out, so a Bangla name gives '' (nothing to compare).
 */
export function latinSkeleton(t: string): string {
  const norm = t.toLowerCase().normalize('NFKD').replace(/[̀-ͯ​-‍⁠﻿­]/g, '').normalize('NFC')
    .replace(/['’‘`ʼ]/g, '').replace(/z/g, 'j').replace(/q/g, 'k').replace(/v/g, 'b').replace(/y/g, 'i')
    .replace(/[^a-z0-9ঀ-৿]+/g, ' ')
    .replace(/ph/g, 'f').replace(/chh/g, 'ch').replace(/sh/g, 's').replace(/ee/g, 'i').replace(/oo/g, 'u')
    .replace(/([a-z])\1+/g, '$1').trim();
  return norm.replace(/rh\b/g, 'r').replace(/[^a-z]/g, '')
    .replace(/x/g, 'ks').replace(/kh/g, 'k').replace(/gh/g, 'g').replace(/th/g, 't').replace(/dh/g, 'd').replace(/bh/g, 'b').replace(/jh/g, 'j')
    .replace(/ch/g, 'C').replace(/c/g, 'k').replace(/C/g, 'c')
    .replace(/[aeiouw]/g, '').replace(/([a-z])\1+/g, '$1');
}

/** The numbers a name has, as numbers ("No-02" and "No. 2" both give [2]); Bangla digits too. */
export function numbersOf(t: string): number[] {
  const ascii = t.normalize('NFKC').replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));
  return (ascii.match(/[0-9]+/g) ?? []).map(Number);
}

/**
 * The Latin words of three letters or fewer, unfolded: the skeleton folds "Ka" and "Kha" together,
 * yet "Rampur (Ka)" and "Rampur (Kha)" are two schools side by side.
 */
export function shortWords(t: string): string[] {
  return t.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^a-z]+/).filter((w) => w.length > 0 && w.length <= 3).sort();
}

/**
 * True when one of the candidate's names is the phrase's whole name in another romanisation, the
 * same name and not a sibling: equal skeletons of the whole names, equal numbers ("Kodalpur-2" is not
 * "Kodalpur-5"), equal short words ((Ka) is not (Kha)), a core of at least three consonants (as
 * method 3 asks of the core skeleton, 36_locate.sql), and no other candidate of the exact kind with a
 * near-perfect name (then that one is the school, and this a namesake elsewhere). Method 3 scores an
 * equal core skeleton 0.9 when the trigram likeness is at least 0.5; a generic word spelt two ways
 * ("Dakhil" stripped from one core, "Dhakhil" kept in the other) leaves the cores apart and the score
 * near 0.55 (C-351646), so this compares the whole names.
 */
export function sameNameRespelt(p: SitePayload, c: Candidate): boolean {
  const k = latinSkeleton(p.phrase.text);
  if (latinSkeleton(p.phrase.core).length < 3 || k.length < 3) return false;
  if (p.candidates.some((x) => x.feature_id !== c.feature_id && x.type_match === 'exact' && x.s_name >= 0.9)) return false;
  const nums = numbersOf(p.phrase.text).join(' ');
  const shorts = shortWords(p.phrase.text).join(' ');
  return c.names.some((n) => latinSkeleton(n) === k && numbersOf(n).join(' ') === nums && shortWords(n).join(' ') === shorts);
}

// The kinds a name spells out, for the kinds the lists mix up most (schools, colleges, madrasas):
// words of wordText(), also glued to the word before ("Degreecollege", "উচ্চবিদ্যালয়").
const kindWord = (words: string) => new RegExp(` [\\p{L}\\p{M}\\p{N}]*(?:${words}) `.normalize('NFC'), 'u');
const NAME_KIND: Record<string, RegExp> = {
  school: kindWord('school|gps|বিদ্যালয়|স্কুল'), // (rngps, ngps: glued)
  college: kindWord('college|কলেজ'),
  madrasa: kindWord('madrasa|madrasha|madrasah|madrassa|madrassah|madrsa|মাদ্রাসা|মাদরাসা|মাদ্রাছা'),
};
const PHRASE_KIND: Record<string, readonly string[]> = {
  school_primary: ['school'],
  school_secondary: ['school'],
  school: ['school'],
  school_college: ['school', 'college'],
  college: ['college'],
  medical_college: ['college'],
  madrasa: ['madrasa'],
};

/**
 * True when the candidate's own names say it is another kind of institution than the phrase, whatever
 * its list tags it as: "… Government Girls High School" tagged a college, for "… Govt. Women College"
 * (C-103456). Only when some name has a kind word and none has a word of the phrase's kind, so
 * "… School and College" may still be the college.
 */
export function namedAsOtherKind(instType: string, c: Candidate): boolean {
  const want = PHRASE_KIND[instType];
  if (!want) return false;
  const said = Object.keys(NAME_KIND).filter((k) => c.names.some((n) => NAME_KIND[k].test(wordText(n))));
  return said.length > 0 && !said.some((k) => want.includes(k));
}

const ROAD_WORD = /\b(?:road|rd|sarak|sharak|sorok|rasta|raasta|highway|path)\b|সড়ক|সড়ক|রাস্তা|রোড|পথ/i;
// A link: a scheme, www., a name with a path ("maps.app.goo.gl/abc"), or a host on a common top-level domain.
const URL_LIKE = /[a-z][a-z0-9+.-]*:\/\/|www\.|\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|gov|edu|bd|info|io|ai|gl|ly|me|co|app|dev|page|link|site|xyz|us|uk|in|to|be|gle)\b/i;
// An Open Location Code ("plus code"): 7MMG+QC, 7MMGQC2V+QC.
const PLUS_CODE = /(?<![a-z0-9])[23456789cfghjmpqrvwx]{2,8}\+[23456789cfghjmpqrvwx]{2,3}(?![a-z0-9])/i;
// Degrees, minutes and seconds written without symbols: "N 23 48 37 E 90 24 45", "23 48 37.5".
const DMS_BARE = /(?<![0-9.])(?:2[0-6]|8[89]|9[0-2])\s+[0-5]?[0-9]\s+[0-5]?[0-9](?:\.[0-9]+)?(?![0-9])/;
/** A model id: letters, digits and . _ : @ - only (no spaces, no slashes: no links, no prose). */
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,79}$/;

/** Lower case, letters and digits (Latin and Bangla) only, single spaces, padded: for whole-word tests. */
export function wordText(t: string | null | undefined): string {
  return ` ${(t ?? '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;
}

/** True when `phrase` occurs in `text` as whole words. */
export function hasWords(text: string, phrase: string | null | undefined): boolean {
  const p = wordText(phrase).trim();
  return p.length > 0 && wordText(text).includes(` ${p} `);
}

/** Problems of a free text a session writes (a note, a model id): no position of any kind, no link. */
export function freeTextProblems(field: string, text: string | undefined, max = 200): Problem[] {
  if (!text) return [];
  const out: Problem[] = [];
  const t = text.normalize('NFKC'); // full-width digits and letters read as ASCII
  if (text.length > max) out.push({ rule: 'note', field, message: `the ${field} has ${text.length} characters; at most ${max}` });
  if (looksLikeCoordinates(t) || DMS_BARE.test(t) || PLUS_CODE.test(t)) out.push({ rule: 'note', field, message: `the ${field} has something that looks like a position` });
  if (URL_LIKE.test(t)) out.push({ rule: 'note', field, message: `the ${field} has a link` });
  return out;
}

/** Problems of a line's model id (stored with every answer and verdict). */
export function modelProblems(model: string): Problem[] {
  const out = freeTextProblems('model', model, 80);
  if (!MODEL_ID.test(model)) out.push({ rule: 'shape', field: 'model', message: 'a model id has letters, digits and . _ : @ - only' });
  return out;
}

const noteProblems = (note: string | undefined) => freeTextProblems('note', note);

function siteTexts(p: SitePayload): string {
  return [p.work.title_en, p.work.title_bn, p.work.description, ...p.work.location_words].filter(Boolean).join(' . ');
}

function checkSite(a: AnswerLine, row: CandidateRow, p: SitePayload, salt: string): { problems: Problem[]; featureId: string | null; coarser: string | null } {
  const problems: Problem[] = [];
  const ids = candidateIds(salt, p.candidates.map((c) => c.feature_id));
  const byId = new Map([...ids].map(([f, id]) => [id, p.candidates.find((c) => c.feature_id === f)!]));
  const reason = (allowed: readonly string[], what: string) => {
    if (!allowed.includes(a.reason)) problems.push({ rule: 'reason', field: 'reason', message: `${what} takes one of ${allowed.join(', ')}; got "${a.reason}"` });
    return allowed.includes(a.reason);
  };
  const refute = (message: string) => problems.push({ rule: 'reason', field: 'reason', message: `"${a.reason}" does not hold: ${message}` });

  if (a.pick !== 'coarser' && a.coarser_place_id !== undefined) {
    problems.push({ rule: 'coarser', field: 'coarser_place_id', message: 'coarser_place_id goes only with pick "coarser"' });
  }

  const c = byId.get(a.pick);
  if (c) {
    if (c.type_match === 'rejected') problems.push({ rule: 'candidate', field: 'pick', message: `${a.pick} is a ${c.kind}, a kind the phrase rules out` });
    if (!c.site_ok) problems.push({ rule: 'candidate', field: 'pick', message: `${a.pick} is a ${c.kind}, which is never a site` });
    if (!c.inside_area) problems.push({ rule: 'candidate', field: 'pick', message: `${a.pick} lies outside the area the record names` });
    if (c.flags.length) problems.push({ rule: 'candidate', field: 'pick', message: `${a.pick} is flagged (${c.flags.join(', ')})` });
    if (NAME_AID_SOURCES.includes(c.source)) problems.push({ rule: 'candidate', field: 'pick', message: `${a.pick} is from LGED's school survey, a name aid only: its points are never a site` });
    // (sheet rule 2, whatever the reason: the twin of type_mismatch below, so one candidate never carries both)
    if (namedAsOtherKind(p.phrase.inst_type, c)) problems.push({ rule: 'candidate', field: 'pick', message: `${a.pick}'s name says it is another kind than "${p.phrase.text}"` });
    if (c.s_name < PICK_NAME_FLOOR) problems.push({ rule: 'candidate', field: 'pick', message: `${a.pick} does not have the name of "${p.phrase.text}" (sheet rule: same name), whatever the reason` });
    if (reason(REASONS_FOR.candidate, 'a candidate')) {
      if (a.reason === 'only_candidate_in_union') {
        const inside = p.candidates.filter((x) => x.outside_union_m === 0);
        if (p.phrase.union === null && !p.candidates.some((x) => x.outside_union_m !== null)) refute('the text names no union');
        else if (c.outside_union_m !== 0) refute(`${a.pick} is not inside the named union`);
        else if (inside.length !== 1) refute(`${inside.length} candidates lie inside the named union`);
      }
      if (a.reason === 'village_matches' && !(c.village && hasWords(siteTexts(p), c.village))) {
        refute(c.village ? `the work's text does not have the village "${c.village}" as a word` : `${a.pick} has no village`);
      }
      if (a.reason === 'two_sources_agree' && c.same_place.length < 1) refute(`no second source shows ${a.pick}`);
      // (a respelt whole name carries it only above PICK_NAME_FLOOR, as method 3's 0.9 needs a likeness of 0.5)
      if (a.reason === 'name_and_type_match' && !((c.s_name >= 0.6 || sameNameRespelt(p, c)) && c.type_match === 'exact')) {
        refute(c.type_match !== 'exact' ? `${a.pick} is a ${c.kind}, not the same kind as "${p.phrase.text}"` : 'the facts of this item do not support it');
      }
    }
    return { problems, featureId: c.feature_id, coarser: null };
  }

  switch (a.pick) {
    case 'none':
    case 'coarser': {
      if (reason(REASONS_FOR[a.pick], `"${a.pick}"`)) {
        if (a.reason === 'type_mismatch' && !p.candidates.some((x) => x.type_match !== 'exact' || namedAsOtherKind(p.phrase.inst_type, x))) {
          refute('every candidate is of the kind the phrase names, by its list and by its name');
        }
        if (a.reason === 'road_landmark_not_site' && !ROAD_WORD.test(siteTexts(p))) refute('the text names no road');
        // a same-name candidate the reader may not pick (an LGED survey point, a flagged one) is no site
        // either, so it cannot refute "no site": else such an item has no answer that loads (K11b)
        if (a.reason === 'names_differ' && p.candidates.some((x) => pickable(x) && x.s_name >= 0.95 && x.type_match === 'exact' && (x.outside_union_m ?? 0) === 0)) {
          refute('a candidate of that kind has the same name in the named place');
        }
      }
      if (a.pick === 'coarser') {
        const known = new Set(p.places.flatMap((x) => [x.place_id, ...x.ancestors]));
        if (!a.coarser_place_id) problems.push({ rule: 'coarser', field: 'coarser_place_id', message: '"coarser" needs coarser_place_id' });
        else if (!known.has(a.coarser_place_id)) problems.push({ rule: 'coarser', field: 'coarser_place_id', message: `${a.coarser_place_id} is not one of the record's places or their parents` });
        return { problems, featureId: null, coarser: a.coarser_place_id ?? null };
      }
      return { problems, featureId: null, coarser: null };
    }
    case 'ambiguous':
      if (reason(REASONS_FOR.ambiguous, '"ambiguous"') && p.candidates.filter((x) => x.type_match !== 'rejected').length < 2) {
        refute('fewer than two candidates of a possible kind');
      }
      return { problems, featureId: null, coarser: null };
    case 'multi_site':
      if (p.part) problems.push({ rule: 'pick', field: 'pick', message: `this item is part ${p.part.n} of ${p.part.of}: answer for its one institution` });
      if (reason(REASONS_FOR.multi_site, '"multi_site"') && p.work.n_named < 2) refute('the work names one institution');
      return { problems, featureId: null, coarser: null };
    default:
      problems.push({ rule: 'pick', field: 'pick', message: `"${a.pick}" is none of this item's candidate ids (${[...ids.values()].join(', ') || 'it has none'}) nor ${SITE_WORDS.join(', ')}` });
      return { problems, featureId: null, coarser: null };
  }
}

/**
 * True when the road's first-end name is at this end: a feature there whose name holds the whole
 * first-end name ("Rampur Bazar" for "Rampur Bazar"; never a bare "Bazar"), or the end's union
 * whose name is a word of it ("Rampur" for "Rampur Bazar").
 */
function nameAtEnd(e: End, first: string[]): boolean {
  return first.some((f) => (e.union && hasWords(f, e.union)) || e.features.some((x) => hasWords(x.name, f)));
}

function checkStretch(a: AnswerLine, row: CandidateRow, p: StretchPayload, salt: string): { problems: Problem[]; pick: string } {
  const problems: Problem[] = [];
  if (a.coarser_place_id !== undefined) problems.push({ rule: 'coarser', field: 'coarser_place_id', message: 'a stretch item has no coarser answer' });
  if (!(STRETCH_PICKS as readonly string[]).includes(a.pick)) {
    problems.push({ rule: 'pick', field: 'pick', message: `a stretch item takes end1, end2 or unknown; got "${a.pick}"` });
    return { problems, pick: a.pick };
  }
  if (a.pick === 'unknown') {
    if (!REASONS_FOR.unknown.includes(a.reason as 'ends_unclear')) problems.push({ rule: 'reason', field: 'reason', message: `"unknown" takes ends_unclear; got "${a.reason}"` });
    return { problems, pick: 'unknown' };
  }
  // the file's end1 is the line's start unless this file shows the ends the other way round
  const isStart = (a.pick === 'end1') === startIsEnd1(salt, row.recordId);
  const [mine, other] = isStart ? [p.ends.start, p.ends.end] : [p.ends.end, p.ends.start];
  if (!(REASONS_FOR.end as readonly string[]).includes(a.reason)) {
    problems.push({ rule: 'reason', field: 'reason', message: `end1 or end2 takes ${REASONS_FOR.end.join(' or ')}; got "${a.reason}"` });
  } else if (a.reason === 'meets_higher_class_road' && !(mine.joins_higher && !other.joins_higher)) {
    problems.push({ rule: 'reason', field: 'reason', message: `"meets_higher_class_road" does not hold: ${mine.joins_higher ? 'both ends meet a higher-class road' : `${a.pick} meets no higher-class road`}` });
  } else if (a.reason === 'end_name_matches') {
    const first = p.first_end;
    if (!nameAtEnd(mine, first)) {
      problems.push({ rule: 'reason', field: 'reason', message: `"end_name_matches" does not hold: nothing at ${a.pick} has the name of the road's first end (${first.join(', ') || 'none read'})` });
    } else if (nameAtEnd(other, first)) {
      problems.push({ rule: 'reason', field: 'reason', message: '"end_name_matches" does not hold: both ends have the name of the road\'s first end, so it does not tell them apart' });
    }
  }
  return { problems, pick: isStart ? 'end1' : 'end2' };
}

/**
 * Checks a parsed answer line against the item it answers. `row` is the item as it is *now* (from
 * pub.loc_candidate by record and hash) or null when the hash is no longer current (stale: drop the
 * line, the item will be asked again). `salt` is the queue file's name, which drew the ids.
 */
export function validateAnswer(value: unknown, row: CandidateRow | null, salt: string): Checked {
  const parsed = AnswerLineSchema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, problems: parsed.error.issues.map((i) => ({ rule: 'shape', field: i.path.join('.') || '(line)', message: i.message })) };
  }
  const a = parsed.data;
  if (!row || row.recordId !== a.record_id || row.inputHash !== a.input_hash) {
    return { ok: false, problems: [{ rule: 'stale', field: 'input_hash', message: 'stale: this item is not in the current candidates (the facts or the candidates changed); drop the line' }] };
  }
  if (row.task !== a.task) return { ok: false, problems: [{ rule: 'shape', field: 'task', message: `the item is a ${row.task} item` }] };
  const problems = [...noteProblems(a.note), ...(a.model ? modelProblems(a.model) : [])];
  if (!REASONS.includes(a.reason)) problems.push({ rule: 'reason', field: 'reason', message: `"${a.reason}" is not a reason on the sheet` });

  let pick = a.pick;
  let featureId: string | null = null;
  let coarser: string | null = null;
  if (row.payload.task === 'site') {
    const r = checkSite(a, row, row.payload, salt);
    problems.push(...r.problems);
    featureId = r.featureId;
    coarser = r.coarser;
  } else {
    const r = checkStretch(a, row, row.payload, salt);
    problems.push(...r.problems);
    pick = r.pick;
  }
  // one message per problem, even when two checks reach the same conclusion
  const seen = new Set<string>();
  const unique = problems.filter((p) => !seen.has(p.message) && seen.add(p.message));
  if (unique.length) return { ok: false, problems: unique };
  return {
    ok: true,
    answer: { recordId: a.record_id, inputHash: a.input_hash, task: a.task, pick, featureId, coarserPlaceId: coarser, reason: a.reason, note: a.note || null },
  };
}

export function describeProblems(problems: Problem[]): string {
  return problems.map((p) => `[${p.rule}] ${p.field}: ${p.message}`).join('\n');
}
