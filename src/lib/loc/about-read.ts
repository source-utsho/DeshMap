// The measured read behind the gate agent_site_about (docs/specs/about-here/SPEC.md section 9, which
// is its pre-registration): which would-draw markers are read, the line each of the two readers sees,
// and what their answers add up to. scripts/loc-about-read.ts does the files and the database.
//
// A reader sees no coordinate, distance, feature id, score, work id or stratum. The name of the list
// is shown (the spec asks for it); what is hidden is that the sample is drawn by list, so the ids say
// nothing and the order is mixed. Which item is which work is in a key file the readers are not given.

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { parseJsonl } from './files';
import { looksLikeCoordinates, RECORD_ID, renderItem, type Candidate, type CandidateRow, type SitePayload } from './item';
import { freeTextProblems } from './validate';

export const ABOUT_METHOD = 'agent_site_about';
export const ABOUT_TEST_SET = 'hand_read_200';
/** The seeds the spec pre-registers: the read, and the one repeat allowed after a failed one. */
export const ABOUT_SEEDS = ['dm-about-read-1', 'dm-about-read-2'] as const;
export const ABOUT_N = 200;
export const ABOUT_FLOOR = 30;
export const HALVES = ['a', 'b'] as const;
export type Half = (typeof HALVES)[number];

const Text = z.string().nullish();

/** What the read needs of a row of bld.about_would (PLAN.md section 3); its point is never read. */
export const WouldRowSchema = z.object({
  work_id: z.string().min(1),
  part: z.number().int().min(0),
  record_id: z.string().regex(RECORD_ID),
  feature_id: z.string().min(1),
  list: z.string().min(1),
  how: z.object({
    feature: z.object({ name_en: Text, name_bn: Text, kind: z.string().min(1), village: Text, union: Text, upazila: Text, source_title: z.string().min(1) }),
  }),
});
export type WouldRow = z.infer<typeof WouldRowSchema>;

const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const total = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------------------------
// The sample

/** A read of this gate recorded in app.loc_gate_eval. */
export interface RecordedRead {
  seed: string;
  passed: boolean;
}

/**
 * Why a sample with this seed may be neither drawn nor recorded, or null. The second read exists only
 * for a first one that failed, and the database must say so: a key file alone would let a failed first
 * read go unrecorded. After two failed reads the step goes back to the owner, so there is no third.
 */
export function seedProblem(seed: string, recorded: readonly RecordedRead[], live: boolean): string | null {
  const [first, second] = ABOUT_SEEDS;
  if (live && seed !== first && seed !== second) return `${seed} is not a pre-registered seed (${first}, ${second}); after two failed reads the step goes back to the owner`;
  if (recorded.some((r) => r.seed === seed)) return `${seed} is already recorded: a read is never drawn or scored again`;
  if (seed !== second) return null;
  const one = recorded.filter((r) => r.seed === first);
  if (!one.length) return `${second} is only for a failed ${first}, which is not recorded in app.loc_gate_eval: score it with --record first`;
  if (one.some((r) => r.passed)) return `${second} is only for a failed ${first}, which passed`;
  return null;
}

/** Why a live sample may not have this size or floor, or null: both are pre-registered. */
export const sizeProblem = (n: number, floor: number, live: boolean): string | null =>
  live && (n !== ABOUT_N || floor !== ABOUT_FLOOR) ? `the registered read has ${ABOUT_N} items and a floor of ${ABOUT_FLOOR}; other values run only with --test-db` : null;

export interface ItemRef {
  recordId: string;
  part: number;
}

/**
 * An exclude file: `record_id<TAB>part` a line, lines starting with # ignored. Anything else, or a
 * file that names no item, is an error: a list that reads as "nothing to exclude" would put items of
 * an earlier audit into a read that must be fresh.
 */
export function parseExclude(text: string, name: string): ItemRef[] {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const out: ItemRef[] = [];
  lines.forEach((l, i) => {
    if (l.startsWith('#')) return;
    const [recordId, part, ...more] = l.split('\t');
    if (!RECORD_ID.test(recordId) || !/^[0-9]{1,3}$/.test(part ?? '') || more.length) {
      throw new Error(`${name} line ${i + 1}: not "record_id<TAB>part"`);
    }
    out.push({ recordId, part: Number(part) });
  });
  if (!out.length) throw new Error(`${name} names no item`);
  return out;
}

/** The items that are candidates now and those that are not (`candidates` holds "record part"). */
export function splitMatched(items: ItemRef[], candidates: ReadonlySet<string>): { matched: ItemRef[]; unmatched: ItemRef[] } {
  const is = (i: ItemRef) => candidates.has(`${i.recordId} ${i.part}`);
  return { matched: items.filter(is), unmatched: items.filter((i) => !is(i)) };
}

/**
 * The test for items of earlier reads and audits. `records` are left out whatever the part (an audit
 * row names no part). `anchors` maps a record to its work's anchor record, so an item read through
 * another record of the same work is left out too.
 */
export function excluder(x: { items: ItemRef[]; records: string[]; anchors: ReadonlyMap<string, string>; works?: ReadonlySet<string> }): (r: WouldRow) => boolean {
  const anchor = (id: string) => x.anchors.get(id) ?? id;
  const items = new Set(x.items.map((i) => `${anchor(i.recordId)} ${i.part}`));
  const records = new Set(x.records.map(anchor));
  return (r) => items.has(`${anchor(r.record_id)} ${r.part}`) || records.has(anchor(r.record_id)) || !!x.works?.has(r.work_id);
}

/**
 * The works (pub.record.work_id, as bld.about_would has it) of the items' records. A work a reader has
 * judged before must not come back through another of its records or parts (ruling F of 25 Dec), and
 * the candidates' anchors know only the records that are candidates now. A record pub does not know
 * adds no work.
 */
export const worksOf = (items: ItemRef[], workOf: ReadonlyMap<string, string>): Set<string> =>
  new Set(items.flatMap((i) => (workOf.has(i.recordId) ? [workOf.get(i.recordId)!] : [])));

/**
 * The tests of one exclude file: `item` is the rule of AH4 (that part, through any record of the work
 * the candidates know), `all` adds every marker of a work any of whose records the file names.
 */
export function excludeFileTests(items: ItemRef[], anchors: ReadonlyMap<string, string>, workOf: ReadonlyMap<string, string>) {
  const item = excluder({ items, records: [], anchors });
  const all = excluder({ items, records: items.map((i) => i.recordId), anchors, works: worksOf(items, workOf) });
  return { item, all };
}

/**
 * The test for an earlier sample: every work it read, whatever the part or record, so that a second
 * read never shows a reader a work of the first (the lead, 25 Dec). By the key's work ids, and by its
 * records and their anchors in case a rebuild gave a work another id.
 */
export const sampleExcluder = (k: { items: { record_id: string; work_id: string }[] }, anchors: ReadonlyMap<string, string>) =>
  excluder({ items: [], records: k.items.map((i) => i.record_id), anchors, works: new Set(k.items.map((i) => i.work_id)) });

/** `n` shared out in proportion to `counts`, with at least `floor` each; adds up to `n` (largest remainders). */
export function allocate(counts: Record<string, number>, n: number, floor: number): Record<string, number> {
  const lists = Object.keys(counts).sort(byText);
  if (!lists.length || n < lists.length * floor) throw new Error(`${n} items are too few for a floor of ${floor} in each of ${lists.length} lists`);
  const out: Record<string, number> = {};
  let open = lists;
  let left = n;
  // a list raised to the floor takes from the others, which may bring another one under it
  for (;;) {
    const sum = open.reduce((s, l) => s + counts[l], 0);
    const low = open.filter((l) => left * counts[l] < floor * sum || sum === 0);
    if (!low.length) {
      const share = open.map((l) => ({ l, whole: Math.floor((left * counts[l]) / sum), rest: (left * counts[l]) % sum }));
      let spare = left - share.reduce((s, x) => s + x.whole, 0);
      for (const x of share.sort((a, b) => b.rest - a.rest || byText(a.l, b.l))) out[x.l] = x.whole + (spare-- > 0 ? 1 : 0);
      return out;
    }
    for (const l of low) out[l] = floor;
    left -= low.length * floor;
    open = open.filter((l) => !low.includes(l));
    if (!open.length) {
      // every list is at the floor (only when n is exactly the floors)
      if (left > 0) throw new Error('nothing to share the rest of the sample over');
      return out;
    }
  }
}

export interface SampleItem {
  item: string;
  row: WouldRow;
}

export interface Sample {
  items: SampleItem[];
  /** Would-draw rows per list, before anything is left out: what the shares are proportional to. */
  counts: Record<string, number>;
  eligible: Record<string, number>;
  shares: Record<string, number>;
}

/**
 * The sample: per list its share, the first ones by md5 of `<seed>:<work_id>:<part>:<feature_id>`.
 * `lists` are the gate's, read from app.loc_gate. Refused while any of them has fewer fresh items
 * than the floor, and when the build has rows of a list the gate does not name.
 */
export function drawSample(o: { rows: WouldRow[]; seed: string; n: number; floor: number; lists: string[]; excluded: (r: WouldRow) => boolean }): Sample {
  const zero = () => Object.fromEntries([...o.lists].sort(byText).map((l) => [l, 0]));
  const strange = [...new Set(o.rows.map((r) => r.list))].filter((l) => !o.lists.includes(l));
  if (strange.length) throw new Error(`the build would draw from ${strange.join(', ')}, which the gate's lists do not name (${o.lists.join(', ')}): rebuild first`);
  const [counts, eligible] = [zero(), zero()];
  const fresh: { h: string; row: WouldRow }[] = [];
  for (const row of o.rows) {
    counts[row.list]++;
    if (o.excluded(row)) continue;
    eligible[row.list]++;
    fresh.push({ h: md5(`${o.seed}:${row.work_id}:${row.part}:${row.feature_id}`), row });
  }
  const refuse = (short: string[], what: string) => {
    if (short.length) throw new Error(`no sample: ${short.map((l) => `${l} (${eligible[l]})`).join(', ')} ${short.length > 1 ? 'have' : 'has'} fewer fresh would-draw items than ${what}`);
  };
  refuse(Object.keys(counts).filter((l) => eligible[l] < o.floor), `the floor of ${o.floor}`);
  const shares = allocate(counts, o.n, o.floor);
  refuse(Object.keys(counts).filter((l) => eligible[l] < shares[l]), 'its share of the sample');

  fresh.sort((a, b) => byText(a.h, b.h));
  const items = Object.keys(counts).flatMap((l) => fresh.filter((f) => f.row.list === l).slice(0, shares[l]))
    // (another text than the drawing order's, so that an id does not tell how early it was drawn)
    .map(({ h, row }) => ({ item: `q${md5(`${o.seed}:item:${h}`).slice(0, 8)}`, row }));
  if (new Set(items.map((i) => i.item)).size !== items.length) throw new Error('two items have one id');
  return { items, counts, eligible, shares };
}

/** The id an item has in one reader's file. The two files share none, so an answer file belongs to one reader. */
export const readerId = (seed: string, half: Half, item: string) => `${half}${md5(`${seed}:id:${half}:${item}`).slice(0, 8)}`;

/** One reader's ids, each with the item it stands for. */
export function readerItems(items: { item: string }[], seed: string, half: Half): Map<string, string> {
  const m = new Map(items.map((i) => [readerId(seed, half, i.item), i.item]));
  if (m.size !== items.length) throw new Error('two items have one id');
  return m;
}

/** The items in one reader's order. */
export function readerOrder(items: SampleItem[], seed: string, half: Half): SampleItem[] {
  const at = new Map(items.map((i) => [i.item, md5(`${seed}:${half}:${i.item}`)]));
  return [...items].sort((x, y) => byText(at.get(x.item)!, at.get(y.item)!));
}

// ---------------------------------------------------------------------------------------------
// The line a reader sees

/** At most this many other candidates are shown; the rest are counted in `others_more`. */
export const OTHERS_MAX = 12;

/** A name as nameLikeness compares it: NFC, small letters, every run of other than letters, marks and digits one space. */
const plain = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const bigrams = (s: string) => {
  const t = [...` ${plain(s)} `];
  return t.slice(1).map((c, i) => t[i] + c);
};

/**
 * How like two names are, 0 to 1: the Dice coefficient of their character pairs (each name padded with a
 * space, so a one-letter name still has pairs), counted with repeats. Simple and deterministic, for
 * Bangla as for English; spelling variants score high, another script scores low.
 */
export function nameLikeness(a: string, b: string): number {
  const [x, y] = [bigrams(a), bigrams(b)];
  const left = new Map<string, number>();
  for (const g of x) left.set(g, (left.get(g) ?? 0) + 1);
  let common = 0;
  for (const g of y) {
    const n = left.get(g) ?? 0;
    if (n > 0) {
      common++;
      left.set(g, n - 1);
    }
  }
  return x.length + y.length ? (2 * common) / (x.length + y.length) : 0;
}

export interface Other {
  names: string[];
  kind: string;
  village: string | null;
  union: string | null;
  upazila: string | null;
  list: string;
}

// by name, then union; the other fields only break full ties, so the order never depends on an id or on which was drawn
const otherKey = (o: Other) => [o.names.join(' / '), o.union ?? '', o.kind, o.village ?? '', o.upazila ?? '', o.list];
const byOther = (a: Other, b: Other) => {
  const [x, y] = [otherKey(a), otherKey(b)];
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return byText(x[i], y[i]);
  return 0;
};

/**
 * The candidates the original readers were shown for this item, but the drawn one: so a reader sees a
 * second institution of the same name or kind in the place (ruling A of 25 Dec). Each with only what a
 * list says of it; never an id, a distance, a score or a position. Over OTHERS_MAX, the ones whose
 * names are most like the drawn institution's names (nameLikeness, best pair) are kept.
 */
export function otherCandidates(candidates: Candidate[], drawnFeatureId: string, drawnNames: string[]): { others: Other[]; more: number } {
  const all = candidates.filter((c) => c.feature_id !== drawnFeatureId)
    .map((c): Other => ({ names: [...c.names], kind: c.kind, village: c.village, union: c.union, upazila: c.upazila, list: c.source_title }))
    .sort(byOther);
  if (all.length <= OTHERS_MAX) return { others: all, more: 0 };
  const like = (o: Other) => Math.max(...o.names.flatMap((n) => drawnNames.map((d) => nameLikeness(n, d))));
  const kept = all.map((o, i) => ({ o, i, l: like(o) })).sort((a, b) => b.l - a.l || a.i - b.i).slice(0, OTHERS_MAX);
  return { others: kept.sort((a, b) => a.i - b.i).map((k) => k.o), more: all.length - OTHERS_MAX };
}

/** The item's own texts cannot be shown without a coordinate: it is left out and the next one drawn. */
export class NotShowable extends Error {}

/**
 * The look-alikes the original readers were shown (institutions of name-only lists, no position), each
 * with only its name and its list as they saw it (ruling H of 25 Dec), sorted by name, then list.
 */
export const lookAlikes = (alikes: SitePayload['alikes']): { name: string; list: string }[] =>
  alikes.map((a) => ({ name: a.name, list: a.list.toUpperCase() })).sort((a, b) => byText(a.name, b.name) || byText(a.list, b.list));

const otherFields = ({ others, more }: { others: Other[]; more: number }) => (more ? { others, others_more: more } : { others });

/**
 * One line of a reader's file. `cand` is the item as the first readers had it (pub.loc_candidate):
 * its texts come masked from renderItem. The buying office is not on the spec's list of what an item
 * shows, so it is left out. Every field is named here, so nothing new in a row reaches a reader.
 * `others` are the item's other candidates (otherCandidates), `look_alikes` its name-only look-alikes;
 * the line's coordinate check covers both.
 */
export function aboutLine(item: string, would: WouldRow, cand: CandidateRow) {
  const p = cand.payload;
  if (p.task !== 'site' || cand.recordId !== would.record_id || cand.part !== would.part || !p.candidates.some((c) => c.feature_id === would.feature_id)) {
    throw new Error(`${would.record_id} part ${would.part}: the marker and the item's candidates do not belong together (two different builds?)`);
  }
  let shown: { title: string; title_bn: string | null; description: string | null; location_words: string[] };
  try {
    shown = renderItem(cand, item).work as typeof shown;
  } catch (e) {
    throw new NotShowable((e as Error).message);
  }
  const f = would.how.feature;
  const names = [f.name_en, f.name_bn].filter((n): n is string => !!n);
  if (!names.length) throw new Error(`${would.record_id} part ${would.part}: the list gives the institution no name`);
  const line = {
    item,
    work: { title: shown.title, title_bn: shown.title_bn, description: shown.description, location_words: shown.location_words },
    places: p.places.map((x) => ({ name: x.name_bn ? `${x.name_en} (${x.name_bn})` : x.name_en, tier: x.tier })),
    institution: { names, kind: f.kind, village: f.village ?? null, union: f.union ?? null, upazila: f.upazila ?? null, list: f.source_title },
    ...otherFields(otherCandidates(p.candidates, would.feature_id, names)),
    look_alikes: lookAlikes(p.alikes),
  };
  if (looksLikeCoordinates(JSON.stringify(line))) throw new NotShowable(`${would.record_id}: the item would show a coordinate-like number`);
  return line;
}

// ---------------------------------------------------------------------------------------------
// The key, the answers and the score

export const KeySchema = z.object({
  seed: z.string().min(1),
  database: z.string().min(1),
  n: z.number().int().positive(),
  floor: z.number().int().positive(),
  lists: z.array(z.string()).min(1),
  items: z.array(z.object({ item: z.string(), a: z.string(), b: z.string(), work_id: z.string(), record_id: z.string().regex(RECORD_ID), part: z.number().int(), feature_id: z.string(), list: z.string() })).min(1),
}).refine((k) => k.items.length === k.n && new Set(k.items.map((i) => i.item)).size === k.n, 'the items are not the n of the sample');
export type Key = z.infer<typeof KeySchema>;

export const AboutAnswerSchema = z.strictObject({
  item: z.string(),
  q1: z.enum(['yes', 'no', 'unsure']),
  q2: z.enum(['no', 'yes', 'unsure']),
  note: z.string().optional(),
});
export type AboutAnswer = z.infer<typeof AboutAnswerSchema>;

/** A note follows the rules of every reader's note: no position of any kind, no link, 200 characters. */
export const answerProblems = (a: AboutAnswer): string[] => freeTextProblems('note', a.note).map((p) => p.message);

/** A reader's answers by item; `known` has the ids of that reader's file. A line with a problem goes back to the reader; it is never scored as a wrong. */
export function parseAnswers(text: string, known: ReadonlyMap<string, string>): { answers: Map<string, AboutAnswer>; problems: string[] } {
  const answers = new Map<string, AboutAnswer>();
  const problems: string[] = [];
  for (const { line, value, error } of parseJsonl(text)) {
    const r = AboutAnswerSchema.safeParse(value);
    const why = error ? [error]
      : !r.success ? [r.error.issues.map((i) => `${i.path.join('.') || '(line)'}: ${i.message}`).join('; ')]
        : !known.has(r.data.item) ? [`${r.data.item} is not an item of this reader's file`]
          : answers.has(known.get(r.data.item)!) ? [`${r.data.item} is answered twice`]
            : answerProblems(r.data);
    if (why.length) problems.push(`line ${line}: ${why.join('; ')}`);
    else answers.set(known.get(r.data!.item)!, r.data!);
  }
  return { answers, problems };
}

export interface Score {
  n: number;
  right: number;
  strata: Record<string, { n: number; wrong: number }>;
  wrong: { item: string; list: string; a: AboutAnswer | null; b: AboutAnswer | null }[];
  missing: Record<Half, number>;
}

const says = (x: AboutAnswer | undefined) => x?.q1 === 'yes' && x.q2 === 'no';

/**
 * Right = both readers answered 1 yes and 2 no; a no, a yes to 2, an unsure or a missing answer of
 * either is wrong. `lists` are the gate's lists now: a sample drawn over others cannot be judged.
 */
export function scoreRead(items: { item: string; list: string }[], lists: string[], a: ReadonlyMap<string, AboutAnswer>, b: ReadonlyMap<string, AboutAnswer>): Score {
  const drawn = [...new Set(items.map((i) => i.list))].sort(byText);
  if (drawn.join(' ') !== [...lists].sort(byText).join(' ')) {
    throw new Error(`the sample's lists (${drawn.join(', ')}) are not the gate's lists now (${lists.join(', ')}): it takes a new sample`);
  }
  const strata = Object.fromEntries(drawn.map((l) => [l, { n: 0, wrong: 0 }]));
  const wrong: Score['wrong'] = [];
  for (const { item, list } of items) {
    strata[list].n++;
    if (says(a.get(item)) && says(b.get(item))) continue;
    strata[list].wrong++;
    wrong.push({ item, list, a: a.get(item) ?? null, b: b.get(item) ?? null });
  }
  const missing = (m: ReadonlyMap<string, AboutAnswer>) => items.filter((i) => !m.has(i.item)).length;
  return { n: items.length, right: items.length - wrong.length, strata, wrong, missing: { a: missing(a), b: missing(b) } };
}

/** The arguments of etl/build/loc_gate_eval.sh, which alone judges the bar. The note and the detail carry the seed, which seedProblem goes by. */
export function gateArgs(seed: string, s: Score, sha256: Record<Half, string>): string[] {
  const note = `${seed}: two readers, ${s.right} of ${s.n} right; missing answers ${s.missing.a} and ${s.missing.b}`;
  return [ABOUT_METHOD, ABOUT_TEST_SET, String(s.n), String(s.right), note, JSON.stringify({ strata: s.strata, seed, answers_sha256: sha256 })];
}

/** The totals of a per-list count, for printing. */
export const perList = (c: Record<string, number>) => `${total(c)} (${Object.entries(c).map(([l, x]) => `${l} ${x}`).join(', ')})`;
