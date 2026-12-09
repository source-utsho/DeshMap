// Marks the words of a query in a result ("কাপাসিয়া উপজেলা", "Improvement of Kapasia Road").
// Isomorphic and pure: the server page and the overlay mark the same way.
//
// A query word matches the start of a word in the text, in any of the encodings Bangla comes in
// (normalize.ts `fold`): typing "রাস্তা" marks "রাস্তার", typing "kap" marks "Kapasia". A mark never
// ends inside a letter cluster — a vowel sign, a nukta, a hasanta and the consonant it joins stay
// with their letter — so a conjunct is never split between two styles.

import { fold, foldWithMap } from './normalize';

export interface Segment {
  text: string;
  hit: boolean;
}

const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;

// Signs that belong to the letter before them (Bangla vowel signs, candrabindu, anusvara, visarga,
// nukta, hasanta, au length mark) and the zero-width joiners.
const JOINS_PREVIOUS = /[\u0981-\u0983\u09BC\u09BE-\u09CD\u09D7\u09E2\u09E3\u200C\u200D\u0300-\u036F]/u;
const HASANTA = '\u09CD';

/** Moves an end index forward until it is not inside a letter cluster. */
function clusterEnd(text: string, end: number): number {
  let i = end;
  while (i < text.length) {
    const ch = text[i];
    if (JOINS_PREVIOUS.test(ch)) {
      i++;
      continue;
    }
    // A hasanta joins the next consonant to this cluster (ক্ষ, ন্ত).
    if (i > 0 && text[i - 1] === HASANTA) {
      i++;
      continue;
    }
    break;
  }
  return i;
}

/** The query words worth marking: folded, without duplicates, longest first (a longer match wins). */
export function highlightTerms(words: string[]): string[] {
  const out = new Set<string>();
  for (const w of words) {
    const f = fold(w).replace(/[^\p{L}\p{M}\p{N}/._-]/gu, '');
    if (f.length >= 1) out.add(f);
  }
  return [...out].sort((a, b) => b.length - a.length);
}

/** The text cut into marked and unmarked runs. Marks start at word starts only. */
export function highlight(text: string, words: string[]): Segment[] {
  const terms = highlightTerms(words);
  if (!text || terms.length === 0) return text ? [{ text, hit: false }] : [];
  const { folded, from } = foldWithMap(text);
  const marks: [number, number][] = [];
  let i = 0;
  while (i < folded.length) {
    const atWordStart = WORD_CHAR.test(folded[i]) && (i === 0 || !WORD_CHAR.test(folded[i - 1]));
    if (atWordStart) {
      const term = terms.find((t) => folded.startsWith(t, i));
      if (term) {
        const start = from[i];
        // A code point can fold to two units (য় → য + ়): a match that ends between them takes the whole letter.
        let endFolded = i + term.length;
        while (endFolded < folded.length && from[endFolded] === from[endFolded - 1]) endFolded++;
        const end = clusterEnd(text, endFolded < folded.length ? from[endFolded] : text.length);
        marks.push([start, end]);
        // Skip past the mark in the folded text.
        while (i < folded.length && from[i] < end) i++;
        continue;
      }
    }
    i++;
  }
  if (marks.length === 0) return [{ text, hit: false }];
  const out: Segment[] = [];
  let at = 0;
  for (const [start, end] of marks) {
    if (start > at) out.push({ text: text.slice(at, start), hit: false });
    out.push({ text: text.slice(start, end), hit: true });
    at = end;
  }
  if (at < text.length) out.push({ text: text.slice(at), hit: false });
  return out;
}
