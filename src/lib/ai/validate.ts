// The checks every machine-written text passes before it is stored (docs/SPEC.md §13, docs/AI.md):
// the right shape; lengths; Bangla in Bangla script and English in English; every number, amount
// and date present in the fact sheet; no name the sheet does not give; no judging or guessing.
// The same checks run on API answers (worker/ai) and on answers written by agent sessions
// (scripts/ai-import.ts). They are deliberately strict: a rejected text costs a retry, a wrong one
// costs trust.

import { z } from 'zod';
import { toAsciiDigits } from '../format';
import { nfc, sheetAmounts, sheetDates, sheetStrings, type FactSheet } from './facts';

/* ───────────────────────── limits ───────────────────────── */

/** "Under 60 characters", counted as the letters people see (grapheme clusters). */
export const TITLE_BN_MAX = 60;
export const TITLE_EN_MAX = 80;
export const TITLE_MIN = 8;
export const LINE_BN = { min: 12, max: 140 } as const;
export const LINE_EN = { min: 12, max: 200 } as const;
/** Share of letters that must be Bengali: the title is all Bangla; the lines may carry English names. */
export const BANGLA_SHARE = { title: 0.9, summary: 0.6 } as const;

/* ───────────────────────── shape ───────────────────────── */

export const AnswerSchema = z.strictObject({
  title_bn: z.string(),
  title_en: z.string(),
  summary_bn: z.array(z.string()).length(3),
  summary_en: z.array(z.string()).length(3),
});
export type Answer = z.infer<typeof AnswerSchema>;

export type ProblemRule =
  | 'shape'
  | 'format'
  | 'length'
  | 'script'
  | 'digits'
  | 'number'
  | 'date'
  | 'money'
  | 'name'
  | 'place'
  | 'judgement'
  | 'guess'
  /** A statement of stage, status, bids or precision that the fact sheet does not support. */
  | 'claim';

export interface Problem {
  rule: ProblemRule;
  field: string;
  message: string;
}

export type Validation = { ok: true; answer: Answer } | { ok: false; problems: Problem[] };

/* ───────────────────────── text helpers ───────────────────────── */

const segmenter = new Intl.Segmenter('bn', { granularity: 'grapheme' });

/** Letters as people count them: a conjunct with its vowel sign is one. */
export function graphemeCount(text: string): number {
  return Array.from(segmenter.segment(text)).length;
}

const BENGALI_LETTER = /[ঀ-৥ৰ-ৱৼ-৾]/gu; // letters and signs, not digits or ৳
const LATIN_LETTER = /[A-Za-z]/g;

/** Bengali letters as a share of all letters (Bengali + Latin); 1 when there are none. */
export function banglaShare(text: string): number {
  const bn = text.match(BENGALI_LETTER)?.length ?? 0;
  const latin = text.match(LATIN_LETTER)?.length ?? 0;
  return bn + latin === 0 ? 1 : bn / (bn + latin);
}

/* ───────────────────────── numbers ───────────────────────── */

function normNum(n: string): string {
  const [int, frac] = n.split('.');
  const i = int.replace(/^0+(?=\d)/, '');
  const f = (frac ?? '').replace(/0+$/, '');
  return f ? `${i}.${f}` : i;
}

/** "12,34,567" and "1,234,567" are one number; "1,2,3" is three. */
function isGrouped(parts: string[]): boolean {
  if (!/^\d{1,3}$/.test(parts[0])) return false;
  for (let i = 1; i < parts.length - 1; i++) if (!/^\d{2,3}$/.test(parts[i])) return false;
  return /^\d{3}(?:\.\d+)?$/.test(parts[parts.length - 1]);
}

function splitNumber(raw: string): string[] {
  const parts = raw.split(',');
  const pieces = parts.length > 1 && isGrouped(parts) ? [parts.join('')] : parts;
  const out: string[] = [];
  for (const p of pieces) {
    const dots = p.split('.');
    if (dots.length === 2 && dots[0] && dots[1]) out.push(normNum(p));
    else for (const d of dots) if (d) out.push(normNum(d));
  }
  return out;
}

/**
 * The numbers in a text, normalised: Bangla digits read as ASCII, grouping commas dropped, leading
 * zeros and trailing decimal zeros dropped. "৬.২০ কোটি", "Zone-05", "২০২৬-২৭" → "6.2", "5", "2026", "27".
 */
export function numberTokens(text: string): string[] {
  const out: string[] = [];
  for (const m of toAsciiDigits(text).matchAll(/\d+(?:[.,]\d+)*/g)) out.push(...splitNumber(m[0]));
  return out;
}

/* ───────────────────────── dates ───────────────────────── */

const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'].map(nfc);
const EN_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const EN_SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function monthIndex(word: string): number {
  const w = nfc(word).toLowerCase().replace(/\.$/, '');
  let i = BN_MONTHS.indexOf(w);
  if (i >= 0) return i + 1;
  i = EN_MONTHS.indexOf(w);
  if (i >= 0) return i + 1;
  if (w === 'sept') return 9;
  i = EN_SHORT.indexOf(w);
  return i >= 0 ? i + 1 : 0;
}

const MONTH_ALT = [...BN_MONTHS, ...EN_MONTHS, 'sept', ...EN_SHORT].sort((a, b) => b.length - a.length).join('|');
// Bangla day endings: ১লা, ২রা, ৪ঠা, ৫ই, ১৯শে; English: 1st, 2nd …
const DAY_END = '(?:st|nd|rd|th|ই|শে|লা|রা|ঠা)?';
// Between month and year the sources also write "/" or "-" ("01 January/2027").
const MY = String.raw`\.?(?:,?\s+|\s*[/-]\s*)`;
const DAY_MONTH_YEAR = new RegExp(`(\\d{1,2})${DAY_END}[\\s-]+(${MONTH_ALT})${MY}(\\d{4})`, 'giu');
const MONTH_DAY_YEAR = new RegExp(`(${MONTH_ALT})\\.?\\s+(\\d{1,2})${DAY_END},?\\s+(\\d{4})`, 'giu');
const MONTH_YEAR = new RegExp(`(${MONTH_ALT})${MY}(\\d{4})`, 'giu');

const pad = (n: number) => String(n).padStart(2, '0');

/** Full dates ("YYYY-MM-DD") and months ("YYYY-MM", a month named without a day) in a text. */
export function datesIn(text: string): { dates: string[]; months: string[] } {
  const t = nfc(toAsciiDigits(text));
  const dates: string[] = [];
  const covered: [number, number][] = [];
  for (const m of t.matchAll(DAY_MONTH_YEAR)) {
    const month = monthIndex(m[2]);
    if (month) {
      dates.push(`${m[3]}-${pad(month)}-${pad(Number(m[1]))}`);
      covered.push([m.index!, m.index! + m[0].length]);
    }
  }
  for (const m of t.matchAll(MONTH_DAY_YEAR)) {
    const month = monthIndex(m[1]);
    if (month) {
      dates.push(`${m[3]}-${pad(month)}-${pad(Number(m[2]))}`);
      covered.push([m.index!, m.index! + m[0].length]);
    }
  }
  const months: string[] = [];
  for (const m of t.matchAll(MONTH_YEAR)) {
    const at = m.index!;
    if (covered.some(([a, b]) => at >= a && at < b)) continue;
    const month = monthIndex(m[1]);
    if (month) months.push(`${m[2]}-${pad(month)}`);
  }
  return { dates, months };
}

/* ───────────────────────── money ───────────────────────── */

const UNIT_SIZE: Record<string, number> = {
  'লাখ কোটি': 1e12,
  কোটি: 1e7,
  লাখ: 1e5,
  লক্ষ: 1e5,
  হাজার: 1e3,
  'lakh crore': 1e12,
  crore: 1e7,
  lakh: 1e5,
  thousand: 1e3,
};

export interface MoneyMention {
  text: string;
  taka: number;
  /** Half of the last written digit, in taka: "৬.২ কোটি" may stand for anything from 6.15 to 6.25 crore. */
  tolerance: number;
}

const NUM = String.raw`(\d+(?:,\d+)*(?:\.\d+)?)`;
const BN_MONEY = new RegExp(String.raw`(৳\s*)?${NUM}\s*(লাখ কোটি|কোটি|লাখ|লক্ষ|হাজার)?\s*(টাকা)?`, 'gu');
const EN_MONEY = new RegExp(String.raw`(?:(Tk\.?|BDT|৳|taka)\s*)?${NUM}\s*(lakh crore|crore|lakh|thousand)?(\s*(?:taka|Tk))?\b`, 'giu');

function mention(text: string, num: string, unit: string | undefined): MoneyMention {
  const digits = num.replace(/,/g, '');
  const decimals = digits.includes('.') ? digits.split('.')[1].length : 0;
  const size = unit ? UNIT_SIZE[unit.toLowerCase()] : 1;
  return { text, taka: Number(digits) * size, tolerance: 0.5 * 10 ** -decimals * size + 0.01 };
}

/** Amounts of taka written in a text ("প্রায় ৬.২ কোটি টাকা", "Tk 6,21,24,000", "Tk 6.2 crore"). */
export function moneyIn(text: string, lang: 'bn' | 'en'): MoneyMention[] {
  const t = nfc(toAsciiDigits(text));
  const out: MoneyMention[] = [];
  if (lang === 'bn') {
    for (const m of t.matchAll(BN_MONEY)) {
      const [, symbol, num, unit, word] = m;
      if (symbol || word || unit === 'কোটি' || unit === 'লাখ' || unit === 'লক্ষ' || unit === 'লাখ কোটি') out.push(mention(m[0].trim(), num, unit));
    }
  } else {
    for (const m of t.matchAll(EN_MONEY)) {
      const [, symbol, num, unit, word] = m;
      if (symbol || word || (unit && unit.toLowerCase() !== 'thousand')) out.push(mention(m[0].trim(), num, unit));
    }
  }
  return out;
}

/* ───────────────────────── durations ───────────────────────── */

const DURATION_BN = /(\d+(?:\.\d+)?)\s*(?:টি\s*)?(দিন|সপ্তাহ|মাস|বছর)/gu;
const DURATION_EN = /(\d+(?:\.\d+)?)[\s-]*(days?|weeks?|months?|years?)\b/giu;

/**
 * Lengths of time written in a text ("৬ মাসে", "180 days"), normalised to "<n> <unit>". The sheet
 * gives dates, not durations: a duration in an answer was worked out by the writer — unless the
 * published text itself says it.
 */
export function durationsIn(text: string): string[] {
  const t = nfc(toAsciiDigits(text));
  const unit: Record<string, string> = { দিন: 'day', সপ্তাহ: 'week', মাস: 'month', বছর: 'year' };
  const out: string[] = [];
  for (const m of t.matchAll(DURATION_BN)) out.push(`${normNum(m[1])} ${unit[m[2]]}`);
  for (const m of t.matchAll(DURATION_EN)) out.push(`${normNum(m[1])} ${m[2].toLowerCase().replace(/s$/, '')}`);
  return out;
}

/* ───────────────────────── words that judge or guess ───────────────────────── */

const JUDGING_BN = [
  'দুর্নীতি', 'অনিয়ম', 'সন্দেহ', 'অপচয়', 'অতিরিক্ত দাম', 'বেশি দামে', 'চমৎকার', 'দারুণ', 'প্রশংসনীয়', 'গুরুত্বপূর্ণ',
  'দুঃখজনক', 'দুর্ভাগ্য', 'ব্যর্থ', 'অবহেলা', 'দায়ী', 'ভালো উদ্যোগ', 'খারাপ', 'ব্যয়বহুল', 'সস্তা', 'দ্রুত গতিতে',
].map(nfc);
const GUESSING_BN = [
  'সম্ভবত', 'হয়তো', 'আশা করা', 'ধারণা করা', 'মনে হয়', 'নিশ্চয়ই', 'উপকৃত', 'উপকার', 'লাভবান', 'সুবিধা পাবে',
  'সুবিধা হবে', 'ভোগান্তি', 'স্বস্তি', 'কমবে', 'বাড়বে', 'সহজ হবে', 'উন্নত হবে',
].map(nfc);
const JUDGING_EN = [
  'corrupt', 'irregular', 'suspicious', 'suspect', 'wasteful', 'waste of', 'overpriced', 'inflated', 'excessive', 'excellent',
  'great', 'important', 'crucial', 'vital', 'unfortunately', 'sadly', 'failed', 'failure', 'negligence', 'expensive', 'cheap',
  'too late', 'delayed', 'scandal',
];
const GUESSING_EN = [
  'probably', 'likely', 'perhaps', 'maybe', 'might', 'may be', 'presumably', 'hopefully', 'will benefit', 'benefit',
  'will help', 'will improve', 'will reduce', 'will ease', 'will make it easier', 'it seems', 'seems to',
];

function containsWord(text: string, phrase: string): boolean {
  return new RegExp(`(^|[^a-z])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`, 'i').test(text);
}

/* ───────────────────────── numbers written in words ───────────────────────── */

// "দশ লাখ টাকা", "ten new guard rooms": a number in words is checked like one in digits (review
// round 1, 9 Dec 2026). Not "এক"/"একটি"/"one": in both languages they are also the article.
// Not "নয়" (also "is not").
const BN_NUMBER_WORDS: [string, number][] = (
  [
    ['দুই', 2], ['দু', 2], ['তিন', 3], ['চার', 4], ['পাঁচ', 5], ['ছয়', 6], ['ছয়', 6], ['সাত', 7], ['আট', 8], ['দশ', 10],
    ['এগারো', 11], ['বারো', 12], ['তেরো', 13], ['চৌদ্দ', 14], ['পনেরো', 15], ['ষোলো', 16], ['সতেরো', 17], ['আঠারো', 18],
    ['উনিশ', 19], ['বিশ', 20], ['কুড়ি', 20], ['পঁচিশ', 25], ['ত্রিশ', 30], ['চল্লিশ', 40], ['পঞ্চাশ', 50], ['ষাট', 60],
    ['সত্তর', 70], ['আশি', 80], ['নব্বই', 90], ['একশ', 100], ['একশো', 100], ['শত', 100],
  ] as [string, number][]
).map(([w, n]) => [nfc(w), n]);
const EN_NUMBER_WORDS: [string, number][] = [
  ['two', 2], ['three', 3], ['four', 4], ['five', 5], ['six', 6], ['seven', 7], ['eight', 8], ['nine', 9], ['ten', 10],
  ['eleven', 11], ['twelve', 12], ['thirteen', 13], ['fourteen', 14], ['fifteen', 15], ['sixteen', 16], ['seventeen', 17],
  ['eighteen', 18], ['nineteen', 19], ['twenty', 20], ['thirty', 30], ['forty', 40], ['fifty', 50], ['sixty', 60],
  ['seventy', 70], ['eighty', 80], ['ninety', 90], ['hundred', 100], ['dozen', 12],
];
const BN_COUNT_ENDINGS = '(?:টি|টা|জন|খানা|তলা)?';

/** The text with numbers written in words turned into digits, for the number and money checks. */
export function numberWordsToDigits(text: string, lang: 'bn' | 'en'): string {
  if (lang === 'en') {
    return EN_NUMBER_WORDS.reduce((t, [w, n]) => t.replace(new RegExp(`\\b${w}\\b`, 'gi'), String(n)), text);
  }
  let out = nfc(text);
  for (const [w, n] of [...BN_NUMBER_WORDS].sort((a, b) => b[0].length - a[0].length)) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{M}])${w}${BN_COUNT_ENDINGS}(?![\\p{L}\\p{M}])`, 'gu'), String(n));
  }
  return out;
}

/* ───────────────────────── claims of stage, status, bids, precision ───────────────────────── */

interface Claim {
  name: string;
  bn: RegExp;
  en: RegExp;
  /** Whether the sheet supports the claim. */
  allowed: (sheet: FactSheet) => boolean;
}

const UNDER_WAY_KEYS = new Set(['under_way', 'overdue', 'completion_unpublished', 'completed']);

// A model asked for a plain explanation can say a work is finished, cancelled, signed or late when
// the sheet says none of it (review round 1, 9 Dec 2026: all accepted for an open tender). Each
// claim is a positive statement; "not yet", "no contractor has been chosen" are not claims.
const CLAIMS: Claim[] = [
  {
    name: 'that the work is finished',
    bn: /কাজ(?:টি|টা)?\s+(?:ইতিমধ্যে\s+|এরই মধ্যে\s+)?(?:শেষ|সম্পন্ন|সমাপ্ত)\s+(?:হয়ে\s*গেছে|হয়েছে|হয়েছিল)/u,
    en: /\b(?:work|it|project)\s+(?:has|had)\s+(?:already\s+)?been\s+(?:finished|completed)\b|\b(?:work|it|project)\s+(?:is|was)\s+(?:already\s+)?(?:finished|completed|complete)\b|\balready\s+(?:been\s+)?(?:finished|completed)\b/i,
    allowed: (s) => s.stage.key === 'completed',
  },
  {
    name: 'that something was cancelled',
    bn: /বাতিল/u,
    en: /\bcancel(?:l?ed|lation)\b|\bterminated\b/i,
    allowed: (s) => s.stage.key === 'cancelled' || s.dates.some((d) => d.kind === 'cancelled'),
  },
  {
    name: 'that a contract was signed or awarded',
    bn: /চুক্তি\s+(?:সই|স্বাক্ষর|স্বাক্ষরিত|হয়েছে|হয়ে\s*গেছে)|কাজ\s+পেয়েছে|কার্যাদেশ\s+(?:দেওয়া|পেয়েছে)/u,
    en: /\bcontract\s+(?:has|had)\s+been\s+(?:signed|awarded)\b|\bcontract\s+was\s+(?:signed|awarded)\b|\bsigned\s+(?:a|the)\s+contract\b|\b(?:was|has been)\s+awarded\s+to\b|\bwon\s+the\s+(?:contract|tender)\b/i,
    allowed: (s) => UNDER_WAY_KEYS.has(s.stage.key) || s.dates.some((d) => d.kind === 'contract_signed') || !!s.firm,
  },
  {
    name: 'that the work is late',
    bn: /দেরি|দেরিতে|সময়\s*পেরিয়ে|পিছিয়ে\s+(?:আছে|পড়েছে)|মেয়াদ\s+(?:শেষ|পেরিয়ে)/u,
    en: /\b(?:is|was|running)\s+late\b|\boverdue\b|\bbehind\s+schedule\b|\bdelay(?:ed|s)?\b|\bpast\s+(?:its|the)\s+(?:due|planned|finish)/i,
    allowed: (s) => s.stage.key === 'overdue',
  },
  {
    name: 'that work is going on',
    bn: /কাজ(?:টি|টা)?\s+(?:এখন\s+)?চলছে|কাজ\s+চলমান|নির্মাণ\s+চলছে/u,
    en: /\b(?:work|construction)\s+is\s+(?:now\s+)?(?:under\s*way|ongoing|in\s+progress|going\s+on)\b/i,
    allowed: (s) => s.stage.key === 'under_way' || s.stage.key === 'overdue',
  },
  {
    name: 'how many bids came in',
    bn: /দর\s*(?:দিয়েছে|দিয়েছিল|জমা\s*(?:পড়েছে|দিয়েছে|দেয়))|দরদাতা/u,
    en: /\bbids?\s+(?:was|were|has|have)\s+(?:been\s+)?(?:received|submitted|made)\b|\bbidders?\b|\b(?:only|just)\s+(?:one|1|a single)\s+(?:bid|firm|company|offer)\b/i,
    allowed: () => false,
  },
  {
    name: 'that the exact site is known',
    bn: /সঠিক\s+(?:জায়গা|স্থান)|নির্দিষ্ট\s+(?:জায়গা|স্থান)|(?:ম্যাপে|মানচিত্রে)\s+চিহ্নিত/u,
    en: /\bexact\s+(?:site|place|location|spot)\b|\bmarked\s+on\s+the\s+map\b|\bpinned\b/i,
    allowed: (s) => s.where.precision.level === 1,
  },
];

// A person's or a firm's name written in Bangla letters cannot be checked against the sheet's
// English names, so the words that mark one need the sheet to carry them (review round 1: an
// invented "মেসার্স করিম ট্রেডার্স" and "মোহাম্মদ রহিম উদ্দিন" passed).
const BN_NAME_MARKERS: [RegExp, RegExp][] = [
  [/মেসার্স/u, /\b(?:m\/s|messrs)\b/i],
  [/ট্রেডার্স|ট্রেডিং/u, /\btrad(?:ers|ing)\b/i],
  [/এন্টারপ্রাইজ|এন্টারপ্রাইজেস/u, /\benterprises?\b/i],
  [/কনস্ট্রাকশন/u, /\bconstructions?\b/i],
  [/লিমিটেড|লিঃ/u, /\b(?:limited|ltd)\b/i],
  [/বিল্ডার্স/u, /\bbuilders\b/i],
  [/ইঞ্জিনিয়ার্স|ইঞ্জিনিয়ারিং/u, /\bengineer(?:s|ing)\b/i],
  [/কর্পোরেশন/u, /\bcorporation\b/i],
  [/মোহাম্মদ|মোহাম্মাদ|মুহাম্মদ|মোঃ|মো\.|জনাব|বেগম/u, /\b(?:md|mohammad|mohammed|muhammad|mst|mrs|begum)\b/i],
];

/* ───────────────────────── names ───────────────────────── */

/** Latin words a text may use: those of the sheet, plus words any plain sentence needs. */
const PLAIN_EN = new Set([
  'tk', 'bdt', 'bangladesh', 'government', 'the', 'a', 'an', 'no', 'it', 'its', 'this', 'tenders', 'tender', 'work', 'works',
  ...EN_MONTHS,
  'sept',
  ...EN_SHORT,
  'am', 'pm',
]);

function latinWords(text: string): string[] {
  return (text.match(/[A-Za-z][A-Za-z']*/g) ?? []).map((w) => w.replace(/'s$|'$/i, ''));
}

/** Capitalised words that do not start a sentence: in plain English, those are names. */
function namesInEnglish(text: string): string[] {
  const out: string[] = [];
  const re = /[A-Za-z][A-Za-z']*/g;
  for (const m of text.matchAll(re)) {
    const word = m[0];
    if (!/^[A-Z]/.test(word)) continue;
    const before = text.slice(0, m.index).trimEnd();
    if (before === '' || /[.!?:;]$/.test(before)) continue;
    out.push(word.replace(/'s$|'$/i, ''));
  }
  return out;
}

/**
 * Bangla names of places (src/lib/ai/gazetteer.ts), normalised, each with the English names of the
 * places it can mean (lowercase). A Bangla place name is allowed when the sheet has it in Bangla, or
 * one of its English names in its English text; any other is refused: the model must not move the
 * work somewhere else.
 */
export type Gazetteer = ReadonlyMap<string, readonly string[]>;

// The Bangla endings of a place name in a sentence: কাপাসিয়ার, কাপাসিয়ায়, সিলেটে, রাজশাহীতে.
const BN_ENDINGS = ['ের', 'র', 'য়', 'তে', 'কে', 'ে', 'এ', 'এর', 'ও'].map(nfc);

function banglaWords(text: string): string[] {
  return nfc(text)
    .split(/[^ঀ-৿‌‍]+/u)
    .map((w) => w.replace(/[‌‍]/g, ''))
    .filter(Boolean);
}

function stems(word: string): string[] {
  const out = [word];
  for (const e of BN_ENDINGS) if (word.endsWith(e) && word.length > e.length + 1) out.push(word.slice(0, -e.length));
  return out;
}

/** Edit distance, for spellings of one name ("Kobakhali" / "Kabakhali"). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/**
 * True when an English place name appears among the words, spelled as given or nearly so: English
 * spellings of Bangla names vary ("Nowabpur" / "Nababpur", "Nowabab Pur"), up to one letter in
 * five, spaces ignored.
 */
export function nameAmongWords(name: string, words: readonly string[]): boolean {
  const parts = name.split(' ').filter(Boolean);
  if (parts.length === 0) return false;
  const key = parts.join('');
  const allowed = Math.floor(key.length / 5);
  for (let n = Math.max(1, parts.length - 1); n <= parts.length + 1; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      const window = words.slice(i, i + n).join('');
      if (window === key) return true;
      if (allowed > 0 && Math.abs(window.length - key.length) <= allowed && editDistance(window, key) <= allowed) return true;
    }
  }
  return false;
}

/** Places of the gazetteer named in a Bangla text (1-3 word names, with their endings). */
export function placesNamed(text: string, gazetteer: Gazetteer): string[] {
  const words = banglaWords(text);
  const found: string[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let n = 3; n >= 1; n--) {
      if (i + n > words.length) continue;
      const head = words.slice(i, i + n - 1);
      const hit = stems(words[i + n - 1]).map((last) => [...head, last].join(' ')).find((c) => gazetteer.has(c));
      if (hit) {
        found.push(hit);
        i += n - 1;
        break;
      }
    }
  }
  return found;
}

/* ───────────────────────── the check ───────────────────────── */

export interface ValidateOptions {
  /** Bangla place names; without it the place check is skipped (unit tests pass a small one). */
  gazetteer?: Gazetteer;
}

const FIELDS_BN = ['title_bn', 'summary_bn.0', 'summary_bn.1', 'summary_bn.2'] as const;
const FIELDS_EN = ['title_en', 'summary_en.0', 'summary_en.1', 'summary_en.2'] as const;

function fieldText(answer: Answer, field: string): string {
  const [name, i] = field.split('.');
  const v = (answer as Record<string, unknown>)[name];
  return Array.isArray(v) ? String(v[Number(i)] ?? '') : String(v ?? '');
}

/** Trims every string; the stored text is exactly what was checked. */
export function tidyAnswer(answer: Answer): Answer {
  const t = (s: string) => nfc(s).replace(/[ \t]+/g, ' ').trim();
  return { title_bn: t(answer.title_bn), title_en: t(answer.title_en), summary_bn: answer.summary_bn.map(t), summary_en: answer.summary_en.map(t) };
}

export function validateAnswer(input: unknown, sheet: FactSheet, options: ValidateOptions = {}): Validation {
  const parsed = AnswerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map((i) => ({ rule: 'shape' as const, field: i.path.join('.') || '(answer)', message: i.message })),
    };
  }
  const answer = tidyAnswer(parsed.data);
  const problems: Problem[] = [];
  const add = (rule: ProblemRule, field: string, message: string) => problems.push({ rule, field, message });

  const strings = sheetStrings(sheet);
  const sheetText = strings.join('\n');
  const allowedNumbers = new Set(strings.flatMap(numberTokens));
  // Dates the sheet states, and dates written in its own text ("… 01 January/2027 to 31 March/2027").
  const textDates = strings.flatMap((s) => datesIn(s));
  const allowedDates = new Set([...sheetDates(sheet), ...textDates.flatMap((d) => d.dates)]);
  const allowedMonths = new Set([...allowedDates].map((d) => d.slice(0, 7)).concat(textDates.flatMap((d) => d.months)));
  const amounts = sheetAmounts(sheet);
  const allowedDurations = new Set(strings.flatMap(durationsIn));
  const sheetLatin = new Set(latinWords(sheetText).map((w) => w.toLowerCase()));

  // Format and length.
  for (const field of [...FIELDS_BN, ...FIELDS_EN]) {
    const text = fieldText(answer, field);
    if (!text) {
      add('length', field, 'is empty');
      continue;
    }
    if (/\n/.test(text)) add('format', field, 'has a line break inside a line');
    if (/^\s*(?:[-*•·]|\d+[.)])\s/.test(text) || /\*\*|__|`|^#/.test(text)) add('format', field, 'has markdown or a list mark');
    if (/\p{Extended_Pictographic}/u.test(text)) add('format', field, 'has an emoji');
  }
  const titleLen = graphemeCount(answer.title_bn);
  if (titleLen >= TITLE_BN_MAX) add('length', 'title_bn', `is ${titleLen} letters; it must be under ${TITLE_BN_MAX}`);
  if (answer.title_bn && titleLen < TITLE_MIN) add('length', 'title_bn', `is only ${titleLen} letters`);
  if (answer.title_en.length >= TITLE_EN_MAX) add('length', 'title_en', `is ${answer.title_en.length} characters; it must be under ${TITLE_EN_MAX}`);
  if (answer.title_en && answer.title_en.length < TITLE_MIN) add('length', 'title_en', `is only ${answer.title_en.length} characters`);
  answer.summary_bn.forEach((line, i) => {
    const n = graphemeCount(line);
    if (line && (n < LINE_BN.min || n > LINE_BN.max)) add('length', `summary_bn.${i}`, `is ${n} letters; a line has ${LINE_BN.min}-${LINE_BN.max}`);
    if (line && !/[।?!]$/.test(line)) add('format', `summary_bn.${i}`, 'must end with "।"');
  });
  answer.summary_en.forEach((line, i) => {
    if (line && (line.length < LINE_EN.min || line.length > LINE_EN.max)) add('length', `summary_en.${i}`, `is ${line.length} characters; a line has ${LINE_EN.min}-${LINE_EN.max}`);
    if (line && !/[.?!]$/.test(line)) add('format', `summary_en.${i}`, 'must end with "."');
  });

  // Script.
  const titleShare = banglaShare(answer.title_bn);
  if (titleShare < BANGLA_SHARE.title) add('script', 'title_bn', `is ${Math.round(titleShare * 100)}% Bangla letters; at least ${BANGLA_SHARE.title * 100}%`);
  const summaryShare = banglaShare(answer.summary_bn.join(' '));
  if (summaryShare < BANGLA_SHARE.summary) add('script', 'summary_bn', `is ${Math.round(summaryShare * 100)}% Bangla letters; at least ${BANGLA_SHARE.summary * 100}%`);
  for (const field of FIELDS_EN) {
    const text = fieldText(answer, field);
    if (/[ঀ-৿]/u.test(text)) add('script', field, 'has Bangla letters or digits in the English text');
  }

  // Digits: Bangla text writes Bangla digits, except inside a name or code copied in English letters.
  for (const field of FIELDS_BN) {
    for (const token of fieldText(answer, field).split(/\s+/)) {
      if (/[0-9]/.test(token) && !/[A-Za-z]/.test(token)) {
        add('digits', field, `"${token}" has English digits; write Bangla digits`);
        break;
      }
    }
  }

  // Numbers, dates and money must be the sheet's own (numbers written in words too).
  for (const field of [...FIELDS_BN, ...FIELDS_EN]) {
    const text = numberWordsToDigits(fieldText(answer, field), field.includes('_bn') ? 'bn' : 'en');
    const strange = [...new Set(numberTokens(text).filter((n) => !allowedNumbers.has(n)))];
    if (strange.length) add('number', field, `has numbers not in the fact sheet: ${strange.join(', ')}`);
    for (const d of durationsIn(text)) if (!allowedDurations.has(d)) add('number', field, `gives a length of time the fact sheet does not: ${d}`);
    const { dates, months } = datesIn(text);
    for (const d of dates) if (!allowedDates.has(d)) add('date', field, `has a date not in the fact sheet: ${d}`);
    for (const m of months) if (!allowedMonths.has(m)) add('date', field, `names a month not in the fact sheet: ${m}`);
    const lang = field.includes('_bn') ? 'bn' : 'en';
    for (const m of moneyIn(text, lang)) {
      if (!amounts.some((a) => Math.abs(a - m.taka) <= m.tolerance)) add('money', field, `has an amount not in the fact sheet: "${m.text}"`);
    }
    if (lang === 'en' && /\b(million|billion|mn|bn)\b/i.test(text)) add('money', field, 'uses million or billion; write lakh and crore as the sheet does');
  }

  // Names.
  for (const field of FIELDS_BN) {
    const strange = [...new Set(latinWords(fieldText(answer, field)).filter((w) => w.length > 1 && !sheetLatin.has(w.toLowerCase())))];
    if (strange.length) add('name', field, `has English words not in the fact sheet: ${strange.join(', ')}`);
  }
  for (const field of FIELDS_EN) {
    const strange = [
      ...new Set(namesInEnglish(fieldText(answer, field)).filter((w) => !sheetLatin.has(w.toLowerCase()) && !PLAIN_EN.has(w.toLowerCase()))),
    ];
    if (strange.length) add('name', field, `names something not in the fact sheet: ${strange.join(', ')}`);
  }
  if (options.gazetteer) {
    const gazetteer = options.gazetteer;
    const sheetBangla = banglaWords(sheetText).join(' ');
    const sheetLatinWords = sheetText.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const known = (p: string) => ` ${sheetBangla} `.includes(` ${p}`) || (gazetteer.get(p) ?? []).some((en) => nameAmongWords(en, sheetLatinWords));
    for (const field of FIELDS_BN) {
      const strange = [...new Set(placesNamed(fieldText(answer, field), gazetteer).filter((p) => !known(p)))];
      if (strange.length) add('place', field, `names a place not in the fact sheet: ${strange.join(', ')}`);
    }
  }

  // Claims of stage, status, bids and precision, and names in Bangla letters.
  const sheetLower = sheetText.toLowerCase();
  for (const field of [...FIELDS_BN, ...FIELDS_EN]) {
    const bn = field.includes('_bn');
    const text = bn ? nfc(fieldText(answer, field)) : fieldText(answer, field);
    for (const claim of CLAIMS) {
      const re = bn ? claim.bn : claim.en;
      const match = text.match(re);
      // "… is not known", "… কি না, তা জানা নেই": a denial or a doubt right after is not the claim.
      const after = match ? text.slice((match.index ?? 0) + match[0].length, (match.index ?? 0) + match[0].length + 30) : '';
      const negated = /নেই|নয়|নয়|হয়নি|হয়নি|যায়নি|যায়নি|কি না|কিনা|\bnot\b|n't\b|\bunknown\b|\bwhether\b/iu.test(after);
      // A claim the sheet's own words make (its title, its labels) is the sheet's, not the model's.
      if (match && !negated && !claim.allowed(sheet) && !(bn ? nfc(sheetText) : sheetLower).includes(bn ? match[0] : match[0].toLowerCase())) {
        add('claim', field, `says ${claim.name}, which the fact sheet does not (stage: ${sheet.stage.key}): "${match[0]}"`);
      }
    }
    if (bn) {
      for (const [mark, latin] of BN_NAME_MARKERS) {
        const m = text.match(mark);
        if (m && !nfc(sheetText).includes(m[0]) && !latin.test(sheetText)) add('name', field, `names a person or firm the fact sheet does not: "${m[0]}"`);
      }
    }
  }

  // Judging and guessing words.
  for (const field of FIELDS_BN) {
    const text = nfc(fieldText(answer, field));
    for (const w of JUDGING_BN) if (text.includes(w) && !sheetText.includes(w)) add('judgement', field, `judges: "${w}"`);
    for (const w of GUESSING_BN) if (text.includes(w) && !sheetText.includes(w)) add('guess', field, `guesses or promises: "${w}"`);
  }
  for (const field of FIELDS_EN) {
    const text = fieldText(answer, field);
    const lowerSheet = sheetText.toLowerCase();
    for (const w of JUDGING_EN) if (containsWord(text, w) && !containsWord(lowerSheet, w)) add('judgement', field, `judges: "${w}"`);
    for (const w of GUESSING_EN) if (containsWord(text, w) && !containsWord(lowerSheet, w)) add('guess', field, `guesses or promises: "${w}"`);
  }

  return problems.length ? { ok: false, problems } : { ok: true, answer };
}

/** One line per problem, for reports and for telling the model what to fix. */
export function describeProblems(problems: Problem[]): string {
  return problems.map((p) => `${p.field}: ${p.message} [${p.rule}]`).join('\n');
}
