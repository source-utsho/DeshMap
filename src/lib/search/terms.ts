// From a parsed query to the conditions of the works query (tsquery.ts terms). Pure; the server
// (server.ts) passes in what the database said about place spellings.
//
//   - a word (or run of up to three) that is a place's exact spelling stands for all of that
//     place's one-word spellings: "comilla" also finds "Cumilla" and "কুমিল্লা" in titles;
//   - a type word also finds the words the data uses for the type (intent.ts TYPE_DATA_WORDS);
//   - a tier or stage word is not matched as text (it chooses a place, or a feed filter);
//   - a word only just begun, after other words ("kapasia r"), waits until it says something.

import { TYPE_DATA_WORDS, wordMeaning, type WordMeaning } from './intent';
import { asciiDigits, banglaDigits, banglaVariants } from './normalize';
import type { QueryWord } from './query';
import { tooShortPrefix, type Alt, type Term } from './tsquery';

/** A run of query words that names a place, with the one-word spellings of the places it names. */
export interface PlaceSpan {
  start: number;
  len: number;
  places: { spellings: string[] | null }[];
}

/** Non-overlapping runs: the longest first, then the leftmost. */
export function resolveSpans<T extends { start: number; len: number }>(rows: T[]): { start: number; len: number }[] {
  const seen = new Map<string, { start: number; len: number }>();
  for (const r of rows) seen.set(`${r.start}:${r.len}`, { start: r.start, len: r.len });
  const chosen: { start: number; len: number }[] = [];
  for (const s of [...seen.values()].sort((a, b) => b.len - a.len || a.start - b.start)) {
    if (chosen.some((c) => s.start < c.start + c.len && c.start < s.start + s.len)) continue;
    chosen.push(s);
  }
  return chosen.sort((a, b) => a.start - b.start);
}

/** Every stored form of a word: its Bangla encodings, and both digit forms of a number. */
export function wordAlts(word: QueryWord): Alt[] {
  const forms = new Set<string>();
  for (const v of banglaVariants(word.text.toLowerCase())) {
    forms.add(v);
    if (/[0-9\u09E6-\u09EF]/.test(v)) {
      forms.add(asciiDigits(v));
      if (!/[A-Za-z]/.test(v)) forms.add(banglaDigits(v));
    }
  }
  return [...forms].map((lexeme) => ({ lexeme, prefix: word.prefix }));
}

/** Whole words, in every encoding. */
export function lexemeAlts(lexemes: string[]): Alt[] {
  return lexemes.flatMap((l) => banglaVariants(l.toLowerCase()).map((lexeme) => ({ lexeme, prefix: false })));
}

/** One-word spellings a place term carries, at most. */
const MAX_SPELLINGS = 12;

export interface WorkTerms {
  terms: Term[];
  /** What each word was read as, in order. */
  meanings: (WordMeaning & { place?: boolean })[];
  /** The words to mark in results. */
  marks: string[];
}

export function workTerms(words: QueryWord[], spans: PlaceSpan[]): WorkTerms {
  const terms: Term[] = [];
  const meanings: WorkTerms['meanings'] = [];
  const marks = new Set<string>();
  for (let i = 0; i < words.length; i++) {
    const span = spans.find((s) => s.start === i);
    if (span) {
      const covered = words.slice(i, i + span.len);
      for (const w of covered) {
        meanings.push({ place: true });
        marks.add(w.text);
      }
      if (span.len === 1) {
        const spellings = [...new Set(span.places.flatMap((p) => p.spellings ?? []))].filter((s) => !/\s/.test(s)).slice(0, MAX_SPELLINGS);
        spellings.forEach((s) => marks.add(s));
        terms.push({ alts: [...wordAlts(covered[0]), ...lexemeAlts(spellings)] });
      } else {
        for (const w of covered) terms.push({ alts: wordAlts(w) });
      }
      i += span.len - 1;
      continue;
    }
    const word = words[i];
    const meaning = wordMeaning(word);
    meanings.push(meaning);
    if (meaning.tier || meaning.stage) continue;
    marks.add(word.text);
    // A word just begun ("kapasia r") says nothing yet about works; the others answer meanwhile.
    if (word.prefix && word.script !== 'bn' && tooShortPrefix(word.text) && words.length > 1) continue;
    if (meaning.type) {
      const data = TYPE_DATA_WORDS[meaning.type];
      data.forEach((d) => marks.add(d));
      terms.push({ alts: [...wordAlts(word), ...lexemeAlts(data)] });
    } else {
      terms.push({ alts: wordAlts(word) });
    }
  }
  return { terms, meanings, marks: [...marks] };
}

/**
 * A firm name in the form of `pub.firm.name_norm` (the warehouse's firm key, etl.name_key): lower
 * case, letters and digits only, without the "M/s" most names start with. For "name starts with".
 */
export function firmNameKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/^\s*(?:m\s*\/\s*s|messrs)\b\.?\s*/u, '')
    .replace(/[^a-z0-9\u0980-\u09FF]+/gu, ' ')
    .trim();
}

/** A spelling as it is shown: some aliases are stored in lower case ("comilla", "comilla South" → "Comilla South"). */
export function displaySpelling(alias: string): string {
  return /^[A-Za-z][A-Za-z\s'-]*$/.test(alias) ? alias.replace(/(^|\s)([a-z])/g, (_, sep: string, c: string) => sep + c.toUpperCase()) : alias;
}
