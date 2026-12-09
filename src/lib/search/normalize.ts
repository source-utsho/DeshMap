// Text forms for search (docs/SPEC.md §6). Isomorphic: the overlay highlights with these in the
// browser, the server builds its queries with them.
//
// Bangla arrives in several encodings of the same letters, depending on the keyboard (Avro and other
// phonetic keyboards, Bijoy layouts, Gboard) and on the source the data came from:
//   - য় ড় ঢ় as one code point (U+09DF, U+09DC, U+09DD) or as base letter + nukta (U+09BC). NFC
//     always gives the two-code-point form; the data has both (docs/handoff foundation: "Bangla place
//     names in the data mix two Unicode forms of য়"; 105,270 headlines and 11,181 titles use U+09DF).
//   - ো ৌ as one code point or as ে + া / ে + ৗ (NFC composes them).
//   - zero-width joiners and non-joiners that phonetic keyboards insert (র\u200D্য, ক\u200C্ষ) and that change
//     nothing a reader sees.
// The database's tsvectors store each title as it was published, so a query word is sent in every
// form a stored word may have (`banglaVariants`); place names go through `public.dm_norm` on both
// sides instead (docs/DATA.md "public.dm_norm").

/** Characters that carry nothing a reader sees: zero-width space / non-joiner / joiner, word joiner, BOM, soft hyphen. */
export const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Bangla digits to ASCII digits; everything else unchanged. */
export function asciiDigits(text: string): string {
  return text.replace(/[\u09E6-\u09EF]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

/** ASCII digits to Bangla digits. */
export function banglaDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

/** The visible text of a query: NFC, no invisible characters, single spaces, trimmed. */
export function cleanText(text: string): string {
  return text.normalize('NFC').replace(INVISIBLE, '').replace(/\s+/gu, ' ').trim();
}

const BANGLA_LETTER = /[\u0985-\u09B9\u09CE\u09DC-\u09DF\u09F0\u09F1]/u;
const BANGLA_LETTERS = /[\u0985-\u09B9\u09CE\u09DC-\u09DF\u09F0\u09F1]/gu;
const LATIN_LETTER = /[A-Za-z]/;

export function hasBangla(text: string): boolean {
  return BANGLA_LETTER.test(text);
}

export function hasLatin(text: string): boolean {
  return LATIN_LETTER.test(text);
}

/** How many Bangla letters (independent vowels and consonants, not signs or marks) a word has. */
export function banglaLetterCount(text: string): number {
  return text.match(BANGLA_LETTERS)?.length ?? 0;
}

// The one-code-point nukta letters and their two-code-point forms.
const NUKTA_PAIRS: [string, string][] = [
  ['ড়', 'ড়'], // ড়
  ['ঢ়', 'ঢ়'], // ঢ়
  ['য়', 'য়'], // য়
];

/** য় ড় ঢ় written as one code point each. */
export function composeNukta(text: string): string {
  let out = text;
  for (const [one, two] of NUKTA_PAIRS) out = out.split(two).join(one);
  return out;
}

/**
 * Every form a stored word may have for this word: the NFC form (nukta letters as two code points)
 * and, when the word has a nukta letter, the one-code-point form. Invisible characters are dropped.
 */
export function banglaVariants(word: string): string[] {
  const nfc = word.normalize('NFC').replace(INVISIBLE, '');
  const composed = composeNukta(nfc);
  return composed === nfc ? [nfc] : [nfc, composed];
}

/**
 * The form two texts are compared in when matching by eye — for highlighting: canonical
 * decomposition (so every encoding above becomes one), no invisible characters, no Latin accents,
 * lower case, ASCII digits. Works one code point at a time, so it can say where each character
 * of the result came from (`foldWithMap`).
 */
function foldCodePoint(cp: string): string {
  return asciiDigits(
    cp
      .normalize('NFD')
      .replace(INVISIBLE, '')
      .replace(/[\u0300-\u036F]/g, '')
      .toLowerCase(),
  );
}

export function fold(text: string): string {
  let out = '';
  for (const cp of text) out += foldCodePoint(cp);
  return out;
}

/** The folded text and, for each UTF-16 unit of it, the index in `text` where its code point starts. */
export function foldWithMap(text: string): { folded: string; from: number[] } {
  let folded = '';
  const from: number[] = [];
  let index = 0;
  for (const cp of text) {
    const f = foldCodePoint(cp);
    folded += f;
    for (let i = 0; i < f.length; i++) from.push(index);
    index += cp.length;
  }
  return { folded, from };
}
