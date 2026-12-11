// What a search query says (docs/SPEC.md §6). Isomorphic and pure: the overlay, the /search page,
// /api/search and the tests all read a query the same way.
//
//   "T-1048576", "t 1048576"            → a record id: straight to its work
//   "1048576", "টেন্ডার ১০৪৮৫৭৬"          → a tender number: straight to its work (5+ digits)
//   "2024"                              → maybe a tender number, maybe a year: offered first, not followed
//   "kapasia ro"                        → words; the last one still being typed (a prefix)

import { parseRecordId } from '../ids/record';
import { asciiDigits, banglaLetterCount, cleanText, hasBangla, hasLatin } from './normalize';

/** Longer queries are cut: no place, firm or title needs more, and it bounds the work a query costs. */
export const MAX_QUERY_LENGTH = 100;
/** Words past this many are ignored (each word is one more condition in the query). */
export const MAX_WORDS = 6;
/** Tender numbers of this many digits or more go straight to their work; shorter ones look like years. */
export const TENDER_GO_DIGITS = 5;

export type WordScript = 'bn' | 'latin' | 'number' | 'mixed';

export interface QueryWord {
  /** As typed (NFC, invisible characters removed). */
  text: string;
  /** Lower case, ASCII digits: the form compared with dictionaries. */
  key: string;
  script: WordScript;
  /**
   * Match as a prefix: the word being typed, and every Bangla word (Bangla adds endings to the
   * word itself — রাস্তা, রাস্তার, রাস্তায় — so a whole-word match would miss most of them).
   */
  prefix: boolean;
}

export type ExactTarget =
  | { kind: 'record'; recordId: string; go: true }
  | { kind: 'tender'; tenderId: string; go: boolean };

export interface ParsedQuery {
  /** The query as it will be searched: cleaned and cut to MAX_QUERY_LENGTH. */
  text: string;
  words: QueryWord[];
  /** A record id or tender number this query names, if it is one. */
  exact: ExactTarget | null;
}

// Characters that separate words. Kept inside words: - / . _ (package numbers such as
// "LGED/KAP/W-12" are one token in the index), letters, marks and digits.
const SEPARATORS = /[\s,;:!?"'`\u201C\u201D\u2018\u2019()[\]{}<>|*&^~=+@#$%\\\u0964\u0965]+/u;
const EDGE_JOINERS = /^[-/._]+|[-/._]+$/g;

function scriptOf(word: string): WordScript {
  const bn = hasBangla(word);
  const latin = hasLatin(word);
  if (bn && latin) return 'mixed';
  if (bn) return 'bn';
  if (latin) return 'latin';
  return 'number';
}

/** True when a word is worth a condition: two letters at least (one Bangla letter with its signs is not). */
function meaningful(word: string, script: WordScript): boolean {
  if (script === 'bn') return banglaLetterCount(word) >= 2;
  if (script === 'number') return asciiDigits(word).replace(/\D/g, '').length >= 2;
  return word.replace(/[^\p{L}\p{N}]/gu, '').length >= 2;
}

/** Words of a cleaned query, in order. `partial`: the last word is still being typed. */
export function splitWords(text: string, partial: boolean): QueryWord[] {
  const raw = text.split(SEPARATORS).map((w) => w.replace(EDGE_JOINERS, ''));
  // A query that ends in a separator has no word being typed.
  const typing = partial && !SEPARATORS.test(text.slice(-1));
  const words: QueryWord[] = [];
  raw.forEach((w, i) => {
    if (!w) return;
    const script = scriptOf(w);
    if (!meaningful(w, script)) return;
    const last = i === raw.length - 1;
    words.push({ text: w, key: asciiDigits(w.toLowerCase()), script, prefix: script === 'bn' || (typing && last) });
  });
  return words.slice(0, MAX_WORDS);
}

// "tender 1048576", "Tender ID: 1048576", "টেন্ডার নং ১০৪৮৫৭৬", "#1048576"
const TENDER_LEAD = /^(?:(?:e-?gp|tender|tenders|id|no|nos|number|টেন্ডার|দরপত্র|আইডি|নং|নম্বর|নাম্বার)[\s.:#-]*|#\s*)*/iu;

/** The record id or tender number a whole query names, if any. */
export function exactTarget(text: string): ExactTarget | null {
  const compact = asciiDigits(text.trim());
  // "T-1048576", also typed as "T 1048576" or "t1048576".
  const rec = /^([TCPLGtcplg])\s*[-\u2013]?\s*([0-9a-fA-F-]{1,36})$/.exec(compact);
  if (rec) {
    const parsed = parseRecordId(`${rec[1]}-${rec[2]}`);
    if (parsed) return { kind: 'record', recordId: parsed.id, go: true };
  }
  // The other sources' ids (round 2, R1) only as written, with the hyphen: "A-224402300",
  // "WN-OP00100015", "B-12840". Not "R-…": that is how a regional highway is named (R-545).
  const other = /^(WN|WC|BN|MC|MN|ER|DL|AP|A|E|B)\s*[-\u2013]\s*([0-9A-Za-z-]{1,40})$/i.exec(compact);
  if (other) {
    const parsed = parseRecordId(`${other[1]}-${other[2]}`);
    if (parsed) return { kind: 'record', recordId: parsed.id, go: true };
  }
  const rest = compact.replace(TENDER_LEAD, '').trim();
  const tender = /^0*([1-9]\d{0,8})$/.exec(rest);
  if (tender) return { kind: 'tender', tenderId: tender[1], go: tender[1].length >= TENDER_GO_DIGITS };
  return null;
}

/**
 * Reads a query. `partial` is for the instant results while typing: the last word is a prefix
 * unless the query ends with a space. The /search page reads it the same way (people press Enter
 * in the middle of a word too).
 */
export function parseQuery(input: string, options: { partial?: boolean } = {}): ParsedQuery {
  const text = cleanText(input).slice(0, MAX_QUERY_LENGTH).trimEnd();
  const endsWithSpace = /\s$/u.test(input) && text.length > 0;
  const words = splitWords(endsWithSpace ? `${text} ` : text, options.partial ?? true);
  return { text, words, exact: exactTarget(text) };
}

/** A key that says when two queries ask the same thing (recent searches, the client's cache). */
export function queryKey(text: string): string {
  return cleanText(text).toLowerCase();
}
