// Text-search queries for `pub.work.search` and friends, and the plan that keeps them fast.
// Isomorphic and pure (the statistics are passed in), so every rule here is unit-tested.
//
// Why a plan: the works index (GIN over 1.3 million tsvectors) answers "kapasia & road" in a few
// ms, because GIN skips through the long list of "road" using the short list of "kapasia". It
// cannot skip through a *prefix*: "kapasia & ro:*" first collects every work with any word that
// starts with "ro" (350,000) and takes 80 ms. And when every word is common ("road", "school
// building") the index is no help at all. So each word is costed from the column's own statistics
// (pg_stats.most_common_elems, the 1,000 most frequent words and their frequencies; see stats.ts)
// and the query is run one of two ways:
//   index — at least one word is rare enough to lead. GIN gets the words it can skip through
//           (whole words, cheap prefixes); expensive prefixes are checked on the rows it returns.
//   walk  — every word is common. Works are read newest first, stage by stage, and checked one
//           by one; with common words a match comes every few rows, so this stops early.

/** One spelling a word may have in the index; `prefix` matches every word that starts with it. */
export interface Alt {
  lexeme: string;
  prefix: boolean;
}

/** One condition of the query: any of its spellings (OR); terms are ANDed. */
export interface Term {
  alts: Alt[];
}

/** Word frequencies of a tsvector column (from pg_stats; see stats.ts). */
export interface LexemeStats {
  /** Rows in the table. */
  rows: number;
  /** Share of rows that contain the word, for the most common words; undefined for the rest. */
  freq(lexeme: string): number | undefined;
  /** The frequency below which words are not listed: every unlisted word is rarer than this. */
  floor: number;
  /** Listed words that start with `prefix`, most frequent first. */
  completions(prefix: string): { lexeme: string; freq: number }[];
}

/** Statistics from pg_stats: the listed words, their frequencies, then (as pg_stats has it) the lowest frequency. */
export function lexemeStats(rows: number, elems: string[], freqs: number[]): LexemeStats {
  const listed = elems.map((lexeme, i) => ({ lexeme, freq: freqs[i] ?? 0 })).filter((e) => e.freq > 0);
  const byWord = new Map(listed.map((e) => [e.lexeme, e.freq]));
  // The lowest listed frequency (pg_stats puts it after the per-word ones).
  const floor = freqs.length > elems.length ? freqs[elems.length] : Math.min(...listed.map((e) => e.freq), 1);
  const sorted = [...listed].sort((a, b) => b.freq - a.freq);
  return {
    rows,
    floor,
    freq: (lexeme) => byWord.get(lexeme),
    completions: (prefix) => sorted.filter((e) => e.lexeme.startsWith(prefix)),
  };
}

/** Statistics that know nothing: every word is rare. For tests and for a table without statistics. */
export const NO_STATS: LexemeStats = { rows: 0, freq: () => undefined, floor: 0, completions: () => [] };

// Characters that may not reach to_tsquery even inside quotes: the quote itself and the backslash
// (escapes). Everything else inside quotes is handed to the parser as text, never as an operator.
const UNSAFE = /['\\]/g;

/** A lexeme as a to_tsquery operand: quoted, so no character in it can be read as an operator. */
export function quoteAlt(alt: Alt): string | null {
  const text = alt.lexeme.replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}]/u.test(text)) return null;
  return `'${text}'${alt.prefix ? ':*' : ''}`;
}

/** "('kapasia' | 'কাপাসিয়া':*)"; null when no spelling is usable. */
export function termToTsQuery(term: Term): string | null {
  const parts = [...new Set(term.alts.map(quoteAlt).filter((x): x is string => x !== null))];
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0] : `(${parts.join(' | ')})`;
}

/** The AND of the terms, as text for `to_tsquery('simple', …)`; null when nothing is left. */
export function toTsQuery(terms: Term[]): string | null {
  const parts = terms.map(termToTsQuery).filter((x): x is string => x !== null);
  return parts.length ? parts.join(' & ') : null;
}

/* ───────────── costing ───────────── */

/** A prefix shorter than this (in letters) matches too many words to be worth costing: treated as everything. */
export function prefixLetters(lexeme: string): number {
  // Bangla vowel signs and marks are not letters of their own.
  return lexeme.replace(/[^\p{L}\p{N}]|[\u0981-\u0983\u09BC\u09BE-\u09CD\u09D7\u09E2\u09E3]/gu, '').length;
}

const MIN_PREFIX_LETTERS = 3;
const MIN_PREFIX_LETTERS_BN = 2;

function isBangla(lexeme: string): boolean {
  return /[\u0980-\u09FF]/.test(lexeme);
}

/** True when a prefix is too short to say anything (fewer than 3 Latin letters, 2 Bangla). */
export function tooShortPrefix(lexeme: string): boolean {
  return prefixLetters(lexeme) < (isBangla(lexeme) ? MIN_PREFIX_LETTERS_BN : MIN_PREFIX_LETTERS);
}

/**
 * How many times the floor the unlisted words starting with a prefix are assumed to add up to. A
 * short Latin prefix starts thousands of rare words \u2014 package numbers above all ("lged" begins
 * 'lged/kap/2025-26/w-12' and 20,000 more) \u2014 a long one few; a Bangla prefix is a word and its endings.
 */
function tailFactor(lexeme: string): number {
  if (isBangla(lexeme)) return 2;
  const n = prefixLetters(lexeme);
  return n <= 3 ? 16 : n === 4 ? 8 : n === 5 ? 4 : 2;
}

/** About how many rows contain this spelling (from the statistics; rare words count as half the floor). */
export function estimateAlt(alt: Alt, stats: LexemeStats): number {
  const lexeme = alt.lexeme.toLowerCase();
  if (!alt.prefix) return (stats.freq(lexeme) ?? stats.floor / 2) * stats.rows;
  if (tooShortPrefix(lexeme)) return stats.rows;
  const listed = stats.completions(lexeme).reduce((sum, c) => sum + c.freq, 0);
  return Math.min(1, listed + stats.floor * tailFactor(lexeme)) * stats.rows;
}

export function estimateTerm(term: Term, stats: LexemeStats): number {
  return Math.min(stats.rows, term.alts.reduce((sum, alt) => sum + estimateAlt(alt, stats), 0));
}

/** Completions of a dear prefix the index is given instead of the prefix: at most this many. */
const MAX_COMPLETIONS = 8;

/**
 * The term as GIN gets it: a prefix too dear for GIN is replaced by its common completions as
 * whole words (GIN skips through those), "roa" \u2192 road | roads | \u2026. The rare completions are left
 * to the check on each row, so a row is never wrongly matched \u2014 at worst, while a word is still
 * being typed, a work whose only match is a rare completion is not among the first results.
 * Null when the term cannot use the index at all (a prefix too short, or with no common completion).
 */
export function indexTerm(term: Term, stats: LexemeStats): Term | null {
  const alts: Alt[] = [];
  for (const alt of term.alts) {
    if (!alt.prefix || estimateAlt(alt, stats) <= PREFIX_GIN_MAX) {
      alts.push(alt);
      continue;
    }
    if (tooShortPrefix(alt.lexeme)) return null;
    const completions = stats.completions(alt.lexeme.toLowerCase()).slice(0, MAX_COMPLETIONS);
    if (completions.length === 0) return null;
    for (const c of completions) alts.push({ lexeme: c.lexeme, prefix: false });
  }
  return alts.length ? { alts } : null;
}

/* ───────────── the plan ───────────── */

/** A prefix whose words are in more rows than this is too dear for GIN: checked on the rows instead. */
export const PREFIX_GIN_MAX = 20_000;
/** A term in fewer rows than this can lead an index search. */
export const LEAD_MAX = 50_000;
/**
 * Common words that seldom meet ("chattogram bridge": 80,000 and 60,000 rows, together a few
 * thousand) are found faster by GIN, which skips through both lists, than by walking: a walk would
 * read its whole budget and find little. Below this many rows expected together (the words taken
 * as independent), GIN leads.
 */
export const SPARSE_MAX = 25_000;

export type WorkPlan =
  | { mode: 'none' }
  | {
      mode: 'index';
      /** For the GIN index: the terms it can skip through. */
      index: string;
      /** Every term, checked on each row the index gives. */
      full: string;
      /** Rows the leading term is estimated to have. */
      lead: number;
    }
  | { mode: 'walk'; full: string };

/** How to run a works query for these terms (see the top of this file). */
export function planWorks(terms: Term[], stats: LexemeStats): WorkPlan {
  const full = toTsQuery(terms);
  if (!full) return { mode: 'none' };
  const indexable = terms
    .map((term) => indexTerm(term, stats))
    .filter((t): t is Term => t !== null)
    .map((term) => ({ term, est: estimateTerm(term, stats) }));
  const index = toTsQuery(indexable.map((c) => c.term));
  if (!index) return { mode: 'walk', full };
  const lead = Math.min(...indexable.map((c) => c.est));
  if (lead <= LEAD_MAX) return { mode: 'index', index, full, lead };
  // No rare word; but if the words seldom meet, GIN still wins.
  const together = indexable.length > 1 && stats.rows > 0 ? indexable.reduce((p, c) => p * (c.est / stats.rows), stats.rows) : Infinity;
  if (together <= SPARSE_MAX) return { mode: 'index', index, full, lead };
  return { mode: 'walk', full };
}
