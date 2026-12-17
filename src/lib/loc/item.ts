// The items of the agent-session path (docs/LOCATE.md, method 7): what step 36 stores for an unclear
// case (`payload` in pub.loc_candidate), the line a reader sees in a queue file, and the input_hash
// that ties an answer to the facts it was given.
//
// Three kinds of queue file, two tasks in the answers:
//   site     one institution the work names; candidates from the gazetteer (task 'site')
//   multi    a work naming several institutions: one item per institution, with `part` (task 'site')
//   stretch  which end of an LGED road line is chainage 0 (task 'stretch')
//
// A reader never sees a coordinate: candidates carry names, kinds, sources and distances in words;
// the work's texts have typed coordinates masked. Candidate ids and the order of candidates and of
// a road's two ends are drawn from a salt (the queue file's name), so the two readers' files differ
// and neither can lean on the other's ids or order; the importer maps them back with the same salt.

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { LOC_PROMPT_VERSION } from './prompt';

export const RECORD_ID = /^[A-Z]{1,3}-[A-Za-z0-9-]{1,40}$/;
export const HASH = /^[0-9a-f]{32}$/;
/** As app.loc_answer.feature_id: '<source>:<source id>'. */
export const FEATURE_ID = /^[a-z][a-z0-9_]*:[^\s]{1,120}$/;

export type QueueKind = 'site' | 'multi' | 'stretch';
export type Task = 'site' | 'stretch';

const Int = z.number().int();
const Metres = Int.min(0);

export const PlaceSchema = z.object({
  place_id: z.string().min(1).max(40),
  tier: z.string(),
  name_en: z.string(),
  name_bn: z.string().nullable(),
  precision: Int.min(1).max(6),
  /** Its parents up to the division: a `coarser` answer may name one of these too. */
  ancestors: z.array(z.string()),
});

export const CandidateSchema = z.object({
  feature_id: z.string().regex(FEATURE_ID),
  kind: z.string(),
  names: z.array(z.string().min(1)).min(1),
  source: z.string(),
  source_title: z.string(),
  source_year: Int.nullable(),
  village: z.string().nullable(),
  ward: z.string().nullable(),
  union: z.string().nullable(),
  upazila: z.string().nullable(),
  /** Metres outside the outline of the union the text names; 0 inside; null when it names none. */
  outside_union_m: Metres.nullable(),
  /** Metres to each other candidate of the item, by feature_id. */
  between_m: z.record(z.string(), Metres),
  /** Titles of the other independent sources in its cluster (the same place). */
  same_place: z.array(z.string()),
  flags: z.array(z.string()),
  /** Features of a compatible kind in that union (null when no union is named). */
  kind_in_union: Metres.nullable(),
  // The facts the checks use and the reader does not see (method 3's scores, docs/LOCATE.md).
  s_name: z.number().min(0).max(1),
  type_match: z.enum(['exact', 'compatible', 'rejected']),
  site_ok: z.boolean(),
  inside_area: z.boolean(),
});
export type Candidate = z.infer<typeof CandidateSchema>;

export const SitePayloadSchema = z.object({
  task: z.literal('site'),
  gz_snapshot: z.string().min(1),
  work: z.object({
    title_en: z.string(),
    title_bn: z.string().nullable(),
    description: z.string().nullable(),
    /** The award page's and the lot's location words. */
    location_words: z.array(z.string()),
    office: z.string().nullable(),
    office_address: z.string().nullable(),
    /** How many institutions the work names (etl.site_phrase rows). */
    n_named: Int.min(1),
  }),
  /** The phrase this item is about (for a part, that part's). */
  phrase: z.object({
    text: z.string().min(1),
    inst_type: z.string(),
    core: z.string(),
    village: z.string().nullable(),
    union: z.string().nullable(),
    ward: z.string().nullable(),
  }),
  part: z.object({ n: Int.min(1), of: Int.min(2) }).nullable(),
  places: z.array(PlaceSchema),
  candidates: z.array(CandidateSchema),
  alikes: z.array(z.object({ name: z.string(), list: z.enum(['banbeis', 'dghs']) })),
});
export type SitePayload = z.infer<typeof SitePayloadSchema>;

export const EndSchema = z.object({
  /** The class of the road it meets, if any ("Upazila Road", "National Highway"). */
  joins: z.string().nullable(),
  /** That road is of a higher class than this one (rule a of method 4). */
  joins_higher: z.boolean(),
  features: z.array(z.object({ name: z.string(), kind: z.string(), m: Metres })),
  union: z.string().nullable(),
});
export type End = z.infer<typeof EndSchema>;

export const StretchPayloadSchema = z.object({
  task: z.literal('stretch'),
  gz_snapshot: z.string().min(1),
  work: z.object({ title_en: z.string(), title_bn: z.string().nullable(), description: z.string().nullable() }),
  road: z.object({ code: z.string().regex(/^[0-9]{9}$/), name: z.string().nullable(), length_m: Metres }),
  chainage: z.object({ text: z.string().min(1), from_m: Metres.nullable(), to_m: Metres.nullable() }),
  /** `start` is the first point of gz.road_line.line; the stored answer end1 means chainage 0 is there. */
  ends: z.object({ start: EndSchema, end: EndSchema }),
  /** The names of the road name's first end (etl.road_end_names), which chainage 0 usually is. */
  first_end: z.array(z.string()),
});
export type StretchPayload = z.infer<typeof StretchPayloadSchema>;

export const PayloadSchema = z.discriminatedUnion('task', [SitePayloadSchema, StretchPayloadSchema]);
export type Payload = z.infer<typeof PayloadSchema>;

/** One row of pub.loc_candidate (docs/LOCATE.md "Method 7"). */
export interface CandidateRow {
  recordId: string;
  workId: string | null;
  task: Task;
  /** 0 for a work with one item; 1..nParts for the parts of a multi-site work. */
  part: number;
  nParts: number;
  priority: number;
  inputHash: string;
  payload: Payload;
}

// ---------------------------------------------------------------------------------------------
// input_hash. The same text is built in SQL by etl.loc_hash_basis (etl/build/loc_agent_rules.sql);
// an integration test keeps the two equal. Only strings go in (no floats to format), joined with
// ASCII separators: \x1f between fields, \x1e between list items, \x1d inside an item. Lists that
// have no order of their own are sorted by code unit, which for these texts is the "C" collation.

const F = '\x1f';
const L = '\x1e';
const I = '\x1d';

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function endBasis(e: End): string {
  return [e.joins ?? '', e.union ?? '', e.features.map((f) => `${f.name}${I}${f.kind}`).sort(byCodeUnit).join(L)].join(I);
}

/**
 * The text the input_hash is the md5 of: everything the reader is shown that could change the answer
 * (the work's texts, the phrase and its kind, the record's places, every candidate with its names,
 * kind, village, ward, union and upazila; a road's ends), the gz snapshot and the sheet's version.
 * Distances, flags and the hidden scores are left out: an outline redrawn by a few metres is not a
 * new question, and step 37 checks flags and site_ok again at every build.
 *
 * `gz_snapshot` is the version of the rules that build the candidates (L2 / L3: the phrase reader,
 * the name and kind scores, the candidate filter), bumped by hand when they change; it is never a
 * load date, so a gazetteer reload re-asks only the items whose candidates' shown facts changed.
 */
export function hashBasis(recordId: string, part: number, p: Payload, version: string = LOC_PROMPT_VERSION): string {
  if (p.task === 'site') {
    const cands = [...p.candidates]
      .sort((a, b) => byCodeUnit(a.feature_id, b.feature_id))
      .map((c) => [c.feature_id, c.kind, c.village ?? '', c.ward ?? '', c.union ?? '', c.upazila ?? '', ...c.names].join(I))
      .join(L);
    const places = p.places.map((x) => x.place_id).sort(byCodeUnit).join(L);
    return [version, 'site', recordId, String(part), p.gz_snapshot, p.work.title_en, p.work.title_bn ?? '', p.work.description ?? '',
      p.work.location_words.join(L), p.phrase.text, p.phrase.inst_type, places, cands].join(F);
  }
  return [version, 'stretch', recordId, String(part), p.gz_snapshot, p.work.title_en, p.work.title_bn ?? '', p.work.description ?? '',
    p.road.code, p.road.name ?? '', p.chainage.text, endBasis(p.ends.start), endBasis(p.ends.end)].join(F);
}

export function inputHash(recordId: string, part: number, p: Payload, version: string = LOC_PROMPT_VERSION): string {
  return createHash('md5').update(hashBasis(recordId, part, p, version), 'utf8').digest('hex');
}

// ---------------------------------------------------------------------------------------------
// Words for distances; no coordinates anywhere.

/** "under 50 m", "about 350 m", "about 1.4 km": rounded, so a distance cannot be turned back into a position. */
export function distanceWords(m: number): string {
  if (!(m >= 0)) throw new Error(`not a distance: ${m}`);
  if (m < 50) return 'under 50 m';
  const r = Math.round(m / 50) * 50;
  if (r < 1000) return `about ${r} m`;
  return `about ${(Math.round(m / 100) / 10).toFixed(1)} km`;
}

function fromUnionWords(m: number | null): string {
  if (m === null) return 'the text names no union';
  if (m === 0) return 'inside';
  return `${distanceWords(m)} outside`;
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
/** Bangla and full-width digits (and the full-width point and comma) read as ASCII, one code unit each, so positions do not move. */
const asciiDigits = (t: string) =>
  t.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xff10))
    .replace(/．/g, '.').replace(/，/g, ',');

// What counts as a coordinate (Bangladesh lies within latitude 20-26 and longitude 88-92):
//  * one number of that range with four or more decimals (about 10 m): officers type 4-6;
//  * a latitude and a longitude with two or more decimals each, in either order, at most 30
//    characters apart ("22.39, 91.81", "23.81 N 90.41 E");
//  * degrees with minutes ("23° 48'").
// A space may stand around the point ("90. 988044"). A lone number with two or three decimals is not
// taken for one: "Bridge 24.38 m", "Tk 25.50 lakh" and a chainage "Ch. 22.500-24.000 km" are facts a
// reader needs (independent check of L4: they were masked, and items holding them left out), and half
// a coordinate to a kilometre is no position.
//  * any decimal right after the word latitude / longitude / lat (or lon / long / lng with 70-99),
//    with or without a colon or comma, whatever its range ("Longitude:88.994", "Latitude 28.8217":
//    a typo is still the officer's pin; review of L4-c found these three in back-test items).
// A number may follow a word and a comma ("Longitude,88.20656"): only a digit before the point or
// comma rules it out.
const NOT_IN_NUMBER = String.raw`(?<![0-9]|[0-9][.,])`;
const LAT = String.raw`${NOT_IN_NUMBER}2[0-6]\s?[.,]\s?[0-9]{2,}`;
const LON = String.raw`${NOT_IN_NUMBER}(?:8[89]|9[0-2])\s?[.,]\s?[0-9]{2,}`;
const AFTER_WORD = String.raw`\s*[:=,.\-]?\s*`;
const COORD_SOURCE =
  // the word-led forms first, so that a pair after two words masks only the two numbers
  String.raw`(?<=(?:\b(?:latitude|longitude|lat)|অক্ষাংশ|দ্রাঘিমাংশ)${AFTER_WORD})[0-9]{1,3}\s?[.,]\s?[0-9]{2,}` +
  String.raw`|(?<=\b(?:lon|long|lng)${AFTER_WORD})[7-9][0-9]\s?[.,]\s?[0-9]{2,}` +
  String.raw`|${NOT_IN_NUMBER}(?:2[0-6]|8[89]|9[0-2])\s?[.,]\s?[0-9]{4,}` +
  String.raw`|${LAT}[^0-9]{1,30}?${LON}|${LON}[^0-9]{1,30}?${LAT}` +
  String.raw`|[0-9]{1,3}\s*[°º]\s*[0-9]{1,2}(?:\.[0-9]+)?\s*['′’]`;
const coordRegex = (flags = 'i') => new RegExp(COORD_SOURCE, flags);

// What a back-test item may not show at all after masking: any number with two digits before and
// three or more after a point. A back-test work had a typed pin, so its text is where a leftover of
// it would be; a chainage or a length in such an item costs only the item (renderItem, `backtest`).
const BACKTEST_DECIMAL = /[0-9]{2}\s?\.\s?[0-9]{3,}/;

/** True when the text has a number that looks like a coordinate. */
export function looksLikeCoordinates(text: string): boolean {
  // a fresh, non-global copy: a shared global regex keeps its lastIndex between calls
  return coordRegex().test(asciiDigits(text));
}

/** The text with every coordinate-like number replaced, so a typed pin never reaches a reader. */
export function maskCoordinates(text: string): string;
export function maskCoordinates(text: string | null): string | null;
export function maskCoordinates(text: string | null): string | null {
  if (text === null) return null;
  const ascii = asciiDigits(text);
  let out = '';
  let last = 0;
  for (const m of ascii.matchAll(coordRegex('gi'))) {
    out += `${text.slice(last, m.index)}[coordinate removed]`;
    last = m.index + m[0].length;
  }
  return out + text.slice(last);
}

// ---------------------------------------------------------------------------------------------
// Rendering a queue line for one reader's file.

const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');

/** Candidate ids for one file: 'c' + the shortest prefix (3+ hex digits) of md5(salt, feature_id) unique in the item. */
export function candidateIds(salt: string, featureIds: string[]): Map<string, string> {
  const hashes = featureIds.map((f) => md5(`${salt}${F}${f}`));
  for (let k = 3; k <= 12; k++) {
    const ids = hashes.map((h) => `c${h.slice(0, k)}`);
    if (new Set(ids).size === ids.length) return new Map(featureIds.map((f, i) => [f, ids[i]]));
  }
  throw new Error('candidate ids collide at 12 hex digits');
}

/** Whether this file shows the line's start as `end1` (else the ends are shown the other way round). */
export function startIsEnd1(salt: string, recordId: string): boolean {
  return parseInt(md5(`${salt}${F}${recordId}${F}ends`).slice(0, 2), 16) % 2 === 0;
}

export interface QueueLine {
  record_id: string;
  input_hash: string;
  task: Task;
  [k: string]: unknown;
}

const placeLine = (p: z.infer<typeof PlaceSchema>) => ({ place_id: p.place_id, name: p.name_bn ? `${p.name_en} (${p.name_bn})` : p.name_en, tier: p.tier, precision: `P${p.precision}` });

function renderSite(row: CandidateRow, p: SitePayload, salt: string): QueueLine {
  const ids = candidateIds(salt, p.candidates.map((c) => c.feature_id));
  const order = [...p.candidates].sort((a, b) => byCodeUnit(md5(`${salt}${F}${a.feature_id}`), md5(`${salt}${F}${b.feature_id}`)));
  return {
    record_id: row.recordId,
    input_hash: row.inputHash,
    task: 'site',
    ...(p.part ? { part: `${p.part.n} of ${p.part.of}` } : {}),
    work: {
      title: maskCoordinates(p.work.title_en),
      title_bn: maskCoordinates(p.work.title_bn),
      description: maskCoordinates(p.work.description),
      location_words: p.work.location_words.map((w) => maskCoordinates(w)),
      office: p.work.office,
      office_address: maskCoordinates(p.work.office_address),
    },
    phrase: {
      text: p.phrase.text,
      kind: p.phrase.inst_type,
      village: p.phrase.village,
      union: p.phrase.union,
      ward: p.phrase.ward,
    },
    known_places: p.places.map(placeLine),
    candidates: order.map((c) => ({
      id: ids.get(c.feature_id)!,
      kind: c.kind,
      names: c.names,
      source: c.source_year ? `${c.source_title} (${c.source_year})` : c.source_title,
      village: c.village,
      ward: c.ward,
      union: c.union,
      upazila: c.upazila,
      from_named_union: fromUnionWords(c.outside_union_m),
      to_other_candidates: Object.fromEntries(
        order.filter((o) => o.feature_id !== c.feature_id && c.between_m[o.feature_id] !== undefined)
          .map((o) => [ids.get(o.feature_id)!, distanceWords(c.between_m[o.feature_id])]),
      ),
      same_place_in: c.same_place,
      flags: c.flags,
      same_kind_in_union: c.kind_in_union,
    })),
    look_alikes_without_position: p.alikes.map((a) => `${a.name} (${a.list.toUpperCase()})`),
  };
}

function endLine(e: End) {
  return {
    joins: e.joins ?? 'no other road',
    features_within_500_m: e.features.map((f) => ({ name: f.name, kind: f.kind, distance: distanceWords(f.m) })),
    union: e.union,
  };
}

function renderStretch(row: CandidateRow, p: StretchPayload, salt: string): QueueLine {
  const flip = !startIsEnd1(salt, row.recordId);
  const [e1, e2] = flip ? [p.ends.end, p.ends.start] : [p.ends.start, p.ends.end];
  return {
    record_id: row.recordId,
    input_hash: row.inputHash,
    task: 'stretch',
    work: { title: maskCoordinates(p.work.title_en), title_bn: maskCoordinates(p.work.title_bn), description: maskCoordinates(p.work.description) },
    road: { code: p.road.code, name: p.road.name, length: distanceWords(p.road.length_m) },
    chainage: p.chainage.text,
    end1: endLine(e1),
    end2: endLine(e2),
  };
}

/**
 * The line one reader sees. Throws when anything coordinate-like is left in it, and for a back-test
 * item (`backtest`) also when any longer decimal is left (BACKTEST_DECIMAL).
 */
export function renderItem(row: CandidateRow, salt: string, opts: { backtest?: boolean } = {}): QueueLine {
  const line = row.payload.task === 'site' ? renderSite(row, row.payload, salt) : renderStretch(row, row.payload, salt);
  const text = asciiDigits(JSON.stringify(line));
  if (looksLikeCoordinates(text)) throw new Error(`${row.recordId}: the item would show a coordinate-like number`);
  if (opts.backtest && BACKTEST_DECIMAL.test(text)) throw new Error(`${row.recordId}: a back-test item would show a long decimal`);
  return line;
}
