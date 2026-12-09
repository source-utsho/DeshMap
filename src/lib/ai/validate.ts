// The checks every machine-written text passes before it is stored (docs/SPEC.md §13, docs/AI.md):
// the right shape; lengths; Bangla in Bangla script and English in English; every number, amount
// and date present in the fact sheet; no name the sheet does not give; no judging or guessing.
// The same checks run on API answers (worker/ai) and on answers written by agent sessions
// (scripts/ai-import.ts). They are deliberately strict: a rejected text costs a retry, a wrong one
// costs trust.

import { z } from 'zod';
import { toAsciiDigits } from '../format';
import { nfc, sheetAmounts, sheetDates, sheetStrings, type FactSheet } from './facts';
import { sheetVocabulary, sheetVocabularyBn, ungroundedWords, ungroundedWordsBn } from './grounding';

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
  | 'claim'
  /** An English word neither the fact sheet's nor one of the plain words the lines are made of (./grounding.ts). */
  | 'grounding';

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

/** No letter or sign of a word right before or after (JavaScript's \b knows only Latin letters). */
const B = String.raw`(?<![\p{L}\p{M}])`;
const E = String.raw`(?![\p{L}\p{M}])`;
const bnRe = (source: string) => new RegExp(nfc(source), 'u');

/* ───────────────────────── words that judge or guess ───────────────────────── */

const JUDGING_BN = [
  'দুর্নীতি', 'অনিয়ম', 'সন্দেহ', 'অপচয়', 'অতিরিক্ত দাম', 'বেশি দামে', 'চমৎকার', 'দারুণ', 'প্রশংসনীয়', 'গুরুত্বপূর্ণ',
  'দুঃখজনক', 'দুর্ভাগ্য', 'ব্যর্থ', 'অবহেলা', 'দায়ী', 'ভালো উদ্যোগ', 'খারাপ', 'ব্যয়বহুল', 'সস্তা', 'দ্রুত গতিতে',
  // review round 2
  'অস্বাভাবিক', 'অযৌক্তিক', 'যৌক্তিক', 'প্রশ্নবিদ্ধ', 'সন্দেহজনক', 'নিম্নমান', 'দাম বেশি', 'বেশি দাম', 'অনেক বেশি', 'অনেক কম',
  'অভিযোগ', 'সমালোচনা', 'বিতর্ক',
  // review round 3: comparisons and size the sheet does not make, and "long demanded"
  'দ্বিগুণ', 'তিনগুণ', 'কয়েকগুণ', 'স্বাভাবিকের', 'বাজারদর', 'বিপুল', 'বিশাল অঙ্ক', 'মোটা অঙ্ক', 'দীর্ঘদিনের দাবি', 'দীর্ঘদিনের',
  'দীর্ঘ প্রতীক্ষিত', 'বহুল প্রত্যাশিত', 'প্রত্যাশিত', 'জরুরি প্রয়োজন',
].map(nfc);
const GUESSING_BN = [
  'সম্ভবত', 'হয়তো', 'আশা করা', 'ধারণা করা', 'মনে হয়', 'নিশ্চয়ই', 'উপকৃত', 'উপকার', 'লাভবান', 'সুবিধা পাবে',
  'সুবিধা হবে', 'ভোগান্তি', 'স্বস্তি', 'কমবে', 'বাড়বে', 'সহজ হবে', 'উন্নত হবে',
  // review round 2
  'উন্নতি', 'সুফল', 'উপকারে', 'নিরাপদ হবে', 'লাভ হবে', 'দুর্ভোগ', 'স্বাচ্ছন্দ্য', 'পাবে', 'পাবেন', 'বদলে যাবে', 'জীবনযাত্রা',
  // review round 3: a purpose the sheet does not give ("চুরি ঠেকাতে")
  'ঠেকাতে', 'রোধে', 'রোধ করতে', 'প্রতিরোধে', 'যাতে', 'নিশ্চিত করতে', 'সুরক্ষায়', 'সাহায্য করবে', 'কাজে লাগবে', 'উদ্দেশ্যে',
  // review round 4: feelings, need and use the sheet does not give
  'নিরাপদ', 'বোধ করবে', 'বোধ করবেন', 'প্রয়োজনীয়', 'দরকারি', 'জরুরি', 'চলাচল', 'যাতায়াত', 'প্রতিদিন', 'প্রতি রাতে', 'হাজার হাজার মানুষ',
].map(nfc);
// Review round 5: a reason or a demand the sheet does not give ("ছাত্রছাত্রীদের দাবিতে"); the
// title's own "due to transfer" may be said ("বদলির কারণে").
const REASON_BN = ['দাবিতে', 'দাবির', 'দাবি ', 'দাবী', 'অনুরোধে', 'কারণে'].map(nfc);
const REASON_EN = ['because', 'owing to', 'demand', 'demanded', 'requested', 'on request'];
const SHEET_REASON = /\b(?:due\s+to|because|owing\s+to|demand\w*|request\w*|reason)\b/i;
const JUDGING_EN = [
  'corrupt', 'irregular', 'suspicious', 'suspect', 'wasteful', 'waste of', 'overpriced', 'inflated', 'excessive', 'excellent',
  'great', 'important', 'crucial', 'vital', 'unfortunately', 'sadly', 'failed', 'failure', 'negligence', 'expensive', 'cheap',
  'too late', 'delayed', 'scandal',
  // review round 2
  'too high', 'too low', 'too costly', 'too much', 'costly', 'questionable', 'dubious', 'unusual', 'unusually', 'abnormal',
  'unreasonable', 'reasonable', 'fair price', 'high price', 'lavish', 'shoddy', 'poor quality', 'many say', 'critics',
  'allegedly', 'alleged', 'controversial',
  // review round 3
  'much-needed', 'much needed', 'long-awaited', 'long awaited', 'long-demanded', 'huge', 'enormous', 'massive', 'hefty', 'whopping',
  'staggering', 'vast', 'double the', 'twice the', 'twice as', 'triple', 'usual price', 'normal price', 'market price',
  // review round 4
  'needed', 'badly', 'urgently', 'desperately',
];
const GUESSING_EN = [
  'probably', 'likely', 'perhaps', 'maybe', 'might', 'may be', 'presumably', 'hopefully', 'will benefit', 'benefit',
  'will help', 'will improve', 'will reduce', 'will ease', 'will make it easier', 'it seems', 'seems to',
  // review round 2
  'gain', 'will gain', 'will get', 'will enjoy', 'will bring', 'will allow', 'will enable', 'will protect', 'will save',
  'safer', 'easier', 'better', 'quality of life', 'residents will', 'people will', 'locals will', 'villagers will',
  'students will', 'patients will', 'farmers will', 'commuters will', 'the public will', 'the community will',
  // review round 3: a purpose the sheet does not give ("to stop thefts")
  'to stop', 'to prevent', 'to curb', 'to protect', 'to ensure', 'to reduce', 'to improve', 'to ease', 'so that', 'in order to',
  'aimed at', 'aims to', 'meant to', 'intended to',
];

function containsWord(text: string, phrase: string): boolean {
  return new RegExp(`(^|[^a-z])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`, 'i').test(text);
}

/* ───────────────────────── numbers written in words ───────────────────────── */

// "দশ লাখ টাকা", "ten new guard rooms": a number in words is checked like one in digits (review
// round 1, 9 Dec 2026). Not "এক"/"একটি"/"one": in both languages they are also the article.
// Not "নয়" (also "is not"). Round 2: every Bangla number word to a hundred (একুশ, বাহান্ন …), the
// fractions (দেড়, আড়াই, সাড়ে তিন, পৌনে দুই, সোয়া এক), "twenty-one", "half a crore".
const BN_NUMBER_WORDS: [string, number][] = (
  [
    ['দুই', 2], ['দু', 2], ['তিন', 3], ['চার', 4], ['পাঁচ', 5], ['ছয়', 6], ['ছয়', 6], ['সাত', 7], ['আট', 8], ['দশ', 10],
    ['এগারো', 11], ['বারো', 12], ['তেরো', 13], ['চৌদ্দ', 14], ['পনেরো', 15], ['ষোলো', 16], ['ষোল', 16], ['সতেরো', 17], ['আঠারো', 18],
    ['উনিশ', 19], ['ঊনিশ', 19], ['বিশ', 20], ['কুড়ি', 20], ['একুশ', 21], ['বাইশ', 22], ['তেইশ', 23], ['চব্বিশ', 24], ['পঁচিশ', 25],
    ['ছাব্বিশ', 26], ['সাতাশ', 27], ['আটাশ', 28], ['ঊনত্রিশ', 29], ['উনত্রিশ', 29], ['ত্রিশ', 30], ['তিরিশ', 30], ['একত্রিশ', 31],
    ['বত্রিশ', 32], ['তেত্রিশ', 33], ['চৌত্রিশ', 34], ['পঁয়ত্রিশ', 35], ['ছত্রিশ', 36], ['সাঁইত্রিশ', 37], ['আটত্রিশ', 38],
    ['ঊনচল্লিশ', 39], ['উনচল্লিশ', 39], ['চল্লিশ', 40], ['একচল্লিশ', 41], ['বিয়াল্লিশ', 42], ['তেতাল্লিশ', 43], ['চুয়াল্লিশ', 44],
    ['পঁয়তাল্লিশ', 45], ['ছেচল্লিশ', 46], ['সাতচল্লিশ', 47], ['আটচল্লিশ', 48], ['ঊনপঞ্চাশ', 49], ['উনপঞ্চাশ', 49], ['পঞ্চাশ', 50],
    ['একান্ন', 51], ['বাহান্ন', 52], ['তিপ্পান্ন', 53], ['চুয়ান্ন', 54], ['পঞ্চান্ন', 55], ['ছাপ্পান্ন', 56], ['সাতান্ন', 57], ['আটান্ন', 58],
    ['ঊনষাট', 59], ['উনষাট', 59], ['ষাট', 60], ['একষট্টি', 61], ['বাষট্টি', 62], ['তেষট্টি', 63], ['চৌষট্টি', 64], ['পঁয়ষট্টি', 65],
    ['ছেষট্টি', 66], ['সাতষট্টি', 67], ['আটষট্টি', 68], ['ঊনসত্তর', 69], ['উনসত্তর', 69], ['সত্তর', 70], ['একাত্তর', 71], ['বাহাত্তর', 72],
    ['তিয়াত্তর', 73], ['চুয়াত্তর', 74], ['পঁচাত্তর', 75], ['ছিয়াত্তর', 76], ['সাতাত্তর', 77], ['আটাত্তর', 78], ['ঊনআশি', 79], ['উনআশি', 79],
    ['আশি', 80], ['একাশি', 81], ['বিরাশি', 82], ['তিরাশি', 83], ['চুরাশি', 84], ['পঁচাশি', 85], ['ছিয়াশি', 86], ['সাতাশি', 87],
    ['আটাশি', 88], ['ঊননব্বই', 89], ['উননব্বই', 89], ['নব্বই', 90], ['একানব্বই', 91], ['বিরানব্বই', 92], ['তিরানব্বই', 93],
    ['চুরানব্বই', 94], ['পঁচানব্বই', 95], ['ছিয়ানব্বই', 96], ['সাতানব্বই', 97], ['আটানব্বই', 98], ['নিরানব্বই', 99],
    ['একশ', 100], ['একশো', 100], ['শত', 100], ['দেড়', 1.5], ['আড়াই', 2.5],
    // "দোতলা", "দোতালা" (two-storey; review round 5)
    ['দো', 2], ['দোতালা', 2],
  ] as [string, number][]
).map(([w, n]) => [nfc(w), n]);
const EN_NUMBER_WORDS: [string, number][] = [
  ['two', 2], ['three', 3], ['four', 4], ['five', 5], ['six', 6], ['seven', 7], ['eight', 8], ['nine', 9], ['ten', 10],
  ['eleven', 11], ['twelve', 12], ['thirteen', 13], ['fourteen', 14], ['fifteen', 15], ['sixteen', 16], ['seventeen', 17],
  ['eighteen', 18], ['nineteen', 19], ['twenty', 20], ['thirty', 30], ['forty', 40], ['fifty', 50], ['sixty', 60],
  ['seventy', 70], ['eighty', 80], ['ninety', 90], ['hundred', 100], ['dozen', 12],
];
const EN_UNITS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const EN_TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const BN_COUNT_ENDINGS = '(?:টি|টা|জন|খানা|তলা)?';
const BN_FRACTION: [string, number][] = [['সাড়ে', 0.5], ['সোয়া', 0.25], ['পৌনে', -0.25]].map(([w, n]) => [nfc(w as string), n as number]);

/** The text with numbers written in words turned into digits, for the number and money checks. */
export function numberWordsToDigits(text: string, lang: 'bn' | 'en'): string {
  if (lang === 'en') {
    let out = text
      .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/gi, (_, t: string, u: string) => String(EN_TENS[t.toLowerCase()] + EN_UNITS[u.toLowerCase()]))
      .replace(/\b(?:one\s+and\s+a\s+half)\b/gi, '1.5')
      .replace(/\bhalf\s+an?\b/gi, '0.5')
      .replace(/\ba\s+quarter\s+(?:of\s+)?an?\b/gi, '0.25');
    out = EN_NUMBER_WORDS.reduce((t, [w, n]) => t.replace(new RegExp(`\\b${w}\\b`, 'gi'), String(n)), out);
    return out;
  }
  let out = nfc(text);
  const words = [...BN_NUMBER_WORDS].sort((a, b) => b[0].length - a[0].length);
  // "সাড়ে তিন" = 3.5, "পৌনে দুই" = 1.75: the fraction and the number as one.
  for (const [f, add] of BN_FRACTION) {
    for (const [w, n] of words) {
      out = out.replace(new RegExp(`(?<![\\p{L}\\p{M}])${f}\\s*${w}${BN_COUNT_ENDINGS}(?![\\p{L}\\p{M}])`, 'gu'), String(n + add));
    }
  }
  for (const [w, n] of words) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{M}])${w}${BN_COUNT_ENDINGS}(?![\\p{L}\\p{M}])`, 'gu'), String(n));
  }
  return out;
}

/**
 * Counts and times given only roughly ("শতাধিক", "hundreds of", "last March", "গত বছর"): the sheet
 * gives exact numbers and dates, so a rough one was made up (review round 2).
 */
const VAGUE_BN = bnRe(String.raw`${B}ডজন|শতাধিক|হাজারো|শত\s+শত|হাজার\s+হাজার|কয়েক\s*(?:শ|শো|হাজার|লাখ|ডজন)|অসংখ্য|${B}বহু${E}`);
const VAGUE_EN = /\b(?:hundreds|thousands|dozens|lakhs|scores)\s+of\b|\b(?:a\s+few|several|many)\s+(?:hundred|thousand|dozen|lakh|crore)\b/i;
const RELATIVE_BN = bnRe(String.raw`${B}গত\s+(?:বছর|মাস|সপ্তাহ|অর্থবছর|সপ্তাহে|মাসে|বছরে)|আগামী\s+(?:বছর|মাস|সপ্তাহ|অর্থবছর)|সম্প্রতি|গতকাল|আগামীকাল|${B}আজ${E}|আগের\s+বছর|এ\s+বছর|এই\s+বছর`);
const RELATIVE_EN = /\b(?:last|next|previous|coming|this)\s+(?:year|month|week|summer|winter|spring|january|february|march|april|may|june|july|august|september|october|november|december)\b|\b(?:ago|recently|yesterday|tomorrow|today)\b/i;

/** "rough count: শতাধিক", "relative date: last March", for the number and date checks. */
export function roughNumbersAndDates(text: string, lang: 'bn' | 'en'): { rough: string[]; relative: string[] } {
  const t = lang === 'bn' ? nfc(text) : text;
  const rough = t.match(lang === 'bn' ? VAGUE_BN : VAGUE_EN);
  const relative = t.match(lang === 'bn' ? RELATIVE_BN : RELATIVE_EN);
  return { rough: rough ? [rough[0]] : [], relative: relative ? [relative[0]] : [] };
}

/**
 * How many people a work is for or employs, in words ("দুজন প্রহরীর জন্য", "a couple of guards"):
 * a sheet gives such counts in digits if at all, so these were made up (review round 3).
 */
const PEOPLE_BN = bnRe(String.raw`${B}(?:[০-৯0-9]+|দু|দুই|তিন|চার|পাঁচ|ছয়|সাত|আট|দশ|কয়েক|বেশ\s+কয়েক)\s*জন${E}`);
const PEOPLE_EN = /\b(?:a\s+couple\s+of|couple\s+of|a\s+few|\d+|two|three|four|five|six|seven|eight|nine|ten|dozens?\s+of|several)\s+(?:\w+\s+)?(?:guards|people|persons|men|women|workers|labou?rers|students|pupils|patients|families|households|residents|staff|teachers|villagers|farmers|children)\b/i;

export function peopleCounts(text: string, lang: 'bn' | 'en'): string[] {
  const m = lang === 'bn' ? nfc(text).match(PEOPLE_BN) : text.match(PEOPLE_EN);
  // A count in digits is checked as a number, against the sheet's ("Aya-20" → "২০ জন আয়া").
  return m && !/[0-9০-৯]/.test(m[0]) ? [m[0]] : [];
}

/* ───────────────────────── claims of stage, status, bids, precision ───────────────────────── */

// A model asked for a plain explanation can say a work is finished, cancelled, signed, late or
// stopped when the sheet says none of it. Round 1 (9 Dec 2026) listed the phrasings it was shown;
// round 2 found every paraphrase passing ("construction is complete", "the job went to a local
// firm", "হস্তান্তর করা হয়েছে", "কাজ বন্ধ আছে"). So the check now works the other way: a clause
// that uses any word of a status family (finishing, starting, choosing a firm, bids, lateness,
// stopping, cancelling, an exact site) is a claim, unless the sheet's stage supports that family
// or the clause is a plan or a denial ("will be built", "planned to finish by", "No contractor has
// been chosen yet", "শেষ হওয়ার কথা", "এখনো ঠিক হয়নি"), as the prompt's own lines are. Words the
// published title or description itself uses are the record's, not the model's.

/** How a clause may use a family's words without claiming it. */
type Exempt = 'plan-or-denial' | 'plan' | 'denial' | 'never';

interface ClaimFamily {
  name: string;
  bn: RegExp;
  en: RegExp;
  exempt: Exempt;
  /** Whether the sheet supports the claim. */
  allowed: (sheet: FactSheet) => boolean;
  /**
   * Whether the sheet says it is so: then denying it is the claim ("the work has not started",
   * "কাজ শেষ হয়নি" on a finished work; review round 5).
   */
  true?: (sheet: FactSheet) => boolean;
}

const UNDER_WAY_KEYS = new Set(['under_way', 'overdue', 'completion_unpublished', 'completed']);

const PLAN_EN = /\b(?:will|shall|would|to\s+be|to\s+(?:start|begin|finish|complete|end|close)|planned|plans?|due|expected|scheduled|must|should|can|could|may|until|is\s+to|are\s+to|deadline|closes?)\b/i;
const DENIAL_EN = /\b(?:not|no|never|yet|unknown|whether|none|nobody|nor)\b|n't\b|\bnot\s+(?:been\s+)?published\b/i;
const PLAN_BN = bnRe(String.raw`হবে${E}|হওয়ার\s+কথা|কথা${E}|করতে\s+হবে|যাবে${E}|পর্যন্ত|নাগাদ|চলবে|পরিকল্পনা|পরিকল্পিত`);
// The negative ending of a verb (হয়নি, করেনি), not any word ending in নি (তিনি, "he").
const DENIAL_BN = bnRe(String.raw`(?:য়|ে)নি${E}|নেই${E}|${B}না${E}|নয়${E}|কি\s*না|কিনা|অজানা|প্রকাশিত\s+হয়নি`);

const FAMILIES: ClaimFamily[] = [
  {
    name: 'that the work is finished, handed over or in use',
    bn: bnRe(String.raw`${B}শেষ(?!\s+(?:সময়|দিন|তারিখ|সীমা))|সম্পন্ন|সমাপ্ত|হস্তান্তর|ব্যবহার\s+(?:হচ্ছে|করা\s+হচ্ছে|শুরু)|ব্যবহৃত|উদ্বোধন|(?:তৈরি|বানানো|নির্মাণ|বসানো|সরবরাহ|কেনা|মেরামত|স্থাপন)\s+(?:করা\s+)?(?:হয়েছে|হয়ে\s*(?:গেছে|গিয়েছে)|হলো|হল${E})|নির্মিত|চালু\s+(?:আছে|হয়েছে|করা\s+হয়েছে|রয়েছে)|প্রস্তুত|(?:তৈরি|দাঁড়িয়ে)\s+(?:আছে|রয়েছে)|ব্যবহার\s+কর`),
    en: /\b(?:(?:is|was|are|were)\s+over|complet(?:e|ed|ion)|finish(?:ed|es)?|done|handed\s+over|hand(?:ing)?\s+over|in\s+use|inaugurat\w*|opened|built|constructed|installed|delivered|supplied|repaired|erected|ready|stands?|standing|in\s+place|up\s+and\s+running|operational|in\s+service|wrapped\s+up)\b/i,
    exempt: 'plan-or-denial',
    allowed: (s) => s.stage.key === 'completed',
    true: (s) => s.stage.key === 'completed',
  },
  {
    name: 'that work has started',
    bn: bnRe(String.raw`শুরু\s+(?:হয়েছে|হয়েছিল|করেছে|হয়${E})`),
    en: /\b(?:start(?:ed|s)?|began|begun|commenc\w*)\b/i,
    exempt: 'plan-or-denial',
    allowed: (s) => UNDER_WAY_KEYS.has(s.stage.key),
    true: (s) => ['under_way', 'overdue', 'completed'].includes(s.stage.key),
  },
  {
    // Not for a finished work: "is building it now" is false there.
    name: 'that work is going on now',
    bn: bnRe(String.raw`চলছে|চলমান|কাজ\s+করছে|করছেন|করছে${E}|হচ্ছে|নির্মাণাধীন|বাস্তবায়নাধীন|ঢালাই\s+(?:দেওয়া|করা)\s+(?:হয়েছে|হয়ে\s*গেছে)|(?:খোঁড়া|খনন\s+করা|গাঁথা|বসানো)\s+(?:হয়েছে|হয়ে\s*গেছে)|শ্রমিকেরা|শ্রমিকরা`),
    en: /\b(?:under\s*way|ongoing|in\s+progress|going\s+on|(?:is|are)\s+being|(?:is|are)\s+(?:now\s+)?(?:building|constructing|repairing|working|doing|supplying|carrying)|on\s+site|on\s+the\s+ground|builders|workers|labou?rers|crews?|poured|laid|dug|excavat\w*)\b/i,
    exempt: 'plan-or-denial',
    allowed: (s) => ['under_way', 'overdue', 'completion_unpublished'].includes(s.stage.key),
  },
  {
    name: 'that a contractor was chosen or a contract signed',
    bn: bnRe(String.raw`ঠিকাদার|সরবরাহকারী|চুক্তি(?!ভিত্তিক)|কার্যাদেশ|নিয়োগ|পেয়েছে|পেয়েছেন|প্রতিষ্ঠানকে|প্রতিষ্ঠান(?:টি)?\s+(?:করছে|করবে|করেছে)|(?:দেওয়া|দেয়া)\s+হয়েছে`),
    en: /\b(?:contractors?|suppliers?|firms?|compan(?:y|ies)|builder|vendors?|outfit|award\w*|signed|went\s+to|won|hired|appointed|chosen|selected|given\s+to)\b/i,
    exempt: 'plan-or-denial',
    allowed: (s) => UNDER_WAY_KEYS.has(s.stage.key) || s.dates.some((d) => d.kind === 'contract_signed') || !!s.firm,
    // "the firm is not published" is true of a finished work without one
    true: (s) => !!s.firm,
  },
  {
    // Review round 5: "Tenders closed at 1:00 pm on 22 December 2026" of a tender still open.
    name: 'that the tender has closed',
    bn: bnRe(String.raw`(?:টেন্ডার|দরপত্র|জমা)(?:ের|এর|র)?\s+(?:\S+\s+){0,2}?(?:বন্ধ|শেষ)\s+(?:হয়ে|হয়েছে|হলো|হল${E})`),
    en: /\b(?:closed|(?:tenders?|bidding|submissions?)\s+(?:is|are|was|were)\s+over|no\s+longer\s+(?:open|accepted))\b/i,
    exempt: 'plan-or-denial',
    allowed: (s) => !['tender_open', 'planned'].includes(s.stage.key),
  },
  {
    name: 'how many bids or offers came in',
    bn: bnRe(String.raw`${B}দর(?:দাতা|\s*দিয়েছে|\s*দিয়েছিল)|প্রস্তাব(?!িত)|প্রতিযোগ|জমা\s+(?:পড়ে|পড়েছে|পড়েছিল|দিয়েছে|দেয়${E})|দরপত্র(?:ই|টি)?\s+(?:এসেছে|পড়েছে|জমা\s+পড়েছে|পাওয়া\s+গেছে)|(?:একটি|একটা|মাত্র\s+\S+)\s+দরপত্র|দরপত্র\s+(?:দে|দি)|${B}কেউ\s+(?:দরপত্র|টেন্ডার|অংশ)|অংশ\s*নি(?:য়েছে|য়েছিল|য়েছেন)`),
    en: /\b(?:bids?|bidders?|offers?|compet\w*|tenderers?|quotations?|submissions?|applicants?)\b|\btenders?\s+(?:was|were|has|have|had)\s+(?:been\s+)?(?:received|submitted|placed|filed|made)\b|\b(?:only|just)\s+(?:one|\d+|a\s+single)\s+tenders?\b|\bsingle\s+tender\b/i,
    exempt: 'plan',
    allowed: () => false,
  },
  {
    name: 'that the work is late or on time',
    bn: bnRe(String.raw`দেরি|বিলম্ব|সময়মতো|সময়মত|নির্ধারিত\s+সময়ে|(?:তারিখের|সময়ের)\s+(?:পরে|আগে)|সময়\s*পেরিয়ে|পিছিয়ে|মেয়াদ\s+(?:শেষ|পেরিয়ে|বাড়ানো|বাড়)|সময়সীমা\s+(?:পার|পেরিয়ে|শেষ|অতিক্রম)|পার\s+হয়ে\s*(?:গেছে|গিয়েছে)`),
    en: /\b(?:late|delay\w*|overdue|behind\s+schedule|on\s+time|in\s+time|past\s+(?:its|the)\s+(?:due|deadline|planned|finish)|missed|extended|extension|deadline\s+(?:has\s+)?(?:already\s+)?(?:passed|gone|lapsed)|(?:after|before)\s+(?:the|its)\s+(?:planned|due|scheduled|set|agreed)\s+(?:date|day|time))\b/i,
    exempt: 'never',
    allowed: (s) => s.stage.key === 'overdue',
  },
  {
    name: 'that the work stopped or was abandoned',
    bn: bnRe(String.raw`${B}বন্ধ|থেমে|থমকে|পরিত্যক্ত|ফেলে\s+রেখে|চলে\s+গেছে`),
    en: /\b(?:stop(?:ped|s)?|halt\w*|abandon\w*|suspend\w*|stalled|stuck|left\s+unfinished)\b/i,
    exempt: 'plan',
    allowed: () => false,
  },
  {
    name: 'that something was cancelled',
    bn: bnRe('বাতিল'),
    en: /\bcancel(?:l?ed|lation)\b|\bterminated\b/i,
    exempt: 'denial',
    allowed: (s) => s.stage.key === 'cancelled' || s.dates.some((d) => d.kind === 'cancelled'),
  },
  // Review round 4 (10 Dec 2026): progress, a finished work still going on, finishing early and
  // the state of the thing built are claims no fact sheet makes.
  {
    name: 'how far the work has got',
    bn: bnRe(String.raw`অর্ধেক|বেশিরভাগ|অধিকাংশ|প্রায়\s+শেষ|কিছু\s+অংশ|অনেকটা|আংশিক|অসম্পূর্ণ|অসমাপ্ত|(?:দেয়াল|ছাদ|ভিত|পিলার|খুঁটি|ঢালাই)\s*(?:উঠছে|উঠেছে|হয়েছে|হচ্ছে|দেওয়া|ঢালা)|উঠছে|গড়ে\s+উঠছে|হয়ে\s+আছে`),
    en: /\b(?:half(?:way|[-\s]done|[-\s]built|[-\s]finished)?|partly|partially|unfinished|incomplete|percent|per\s+cent)\b/i,
    exempt: 'never',
    allowed: () => false,
  },
  {
    name: 'that the finished work is still going on or not done',
    bn: bnRe(String.raw`এখনো|এখনও|বাকি|${B}চলছে|শুরু\s+হয়নি`),
    en: /\b(?:still|not\s+yet|yet\s+to|remain(?:s|ed|ing)?\s+(?:to|unfinished|open|closed)|unfinished|incomplete)\b/i,
    exempt: 'never',
    allowed: (s) => s.stage.key !== 'completed',
  },
  {
    name: 'that the work finished early',
    bn: bnRe(String.raw`সময়ের\s+আগে|আগেভাগে|আগেই\s+(?:শেষ|সম্পন্ন)`),
    en: /\b(?:ahead\s+of\s+(?:time|schedule)|earlier\s+than\s+(?:planned|scheduled|due)|early)\b/i,
    exempt: 'never',
    allowed: () => false,
  },
  {
    name: 'what state the thing built is in',
    bn: bnRe(String.raw`ফাটল|${B}ভাঙা|ভেঙে|ভেঙ্গে|ক্ষতিগ্রস্ত|${B}ধস|ধসে|ত্রুটি|${B}নষ্ট|জরাজীর্ণ|ঝুঁকিপূর্ণ|ফুটো|চুইয়ে|মজবুত|টেকসই|${B}দেবে\s+(?:গেছে|গিয়েছে|যাচ্ছে)|দেবে\s+যাওয়া|হেলে|ডুবে\s+(?:গেছে|থাকে)|ফেটে|খসে|বসে\s+(?:গেছে|যাচ্ছে)`),
    en: /\b(?:crack\w*|damag\w*|broken|collaps\w*|defect\w*|faulty|leak\w*|crumbl\w*|dilapidated|unsafe|risky|erod\w*|erosion|potholes?|sturdy|durable|solid|strong)\b/i,
    exempt: 'never',
    allowed: () => false,
  },
  {
    name: 'that the exact site is known',
    bn: bnRe(String.raw`সঠিক\s+(?:জায়গা|স্থান)|নির্দিষ্ট\s+(?:জায়গা|স্থান)|(?:ম্যাপে|মানচিত্রে)\s+চিহ্নিত|ঠিক\s+(?:পাশে|সামনে|পেছনে|উল্টো)|পাশেই|ঠিক\s+এই\s+জায়গায়|গা\s+ঘেঁষে|লাগোয়া|(?:উত্তর|দক্ষিণ|পূর্ব|পশ্চিম)(?:\s*-?\s*(?:পূর্ব|পশ্চিম))?\s*(?:পাশে|দিকে|কোণে|অংশে|প্রান্তে|দিকের|পাশের)|কোণে|পেছনে|প্রাঙ্গণের\s+(?:ভেতরে|মধ্যে)|ফটক|প্রবেশপথ|${B}পাশে${E}|কাছে|নিকটে|কাছাকাছি|সংলগ্ন`),
    en: /\b(?:exact\s+(?:site|place|location|spot)|marked\s+on\s+the\s+map|pinned|right\s+(?:next\s+to|beside|by|at|in\s+front\s+of|behind)|next\s+to|beside|near(?:by)?|close\s+to|adjacent|opposite|in\s+front\s+of|across\s+from|behind|(?:north|south|east|west)(?:ern|-?(?:east|west)(?:ern)?)?\s+(?:corner|side|end|part|edge|gate|wing|of)|corner\s+of|(?:main\s+)?gate|entrance)\b/i,
    exempt: 'denial',
    allowed: (s) => s.where.precision.level === 1,
  },
];

/**
 * The clauses of a line: split at ; । ! ? and ", ", and before a conjunction that starts a new
 * statement ("… chosen yet and work has started", "… আর কাজ …"), not inside "made and supplied".
 */
export function clausesOf(text: string, lang: 'bn' | 'en'): string[] {
  const parts = text.split(/[;।!?]|,\s+|\.\s+/u);
  const out: string[] = [];
  const join = lang === 'en'
    ? /\s+(?=(?:and|but|while|so|which|whereas)\s+(?:the|a|an|its?|this|that|they|there|work|construction|no|[A-Z]))/u
    : bnRe(String.raw`\s+(?=(?:আর|এবং|কিন্তু|তবে|তাই)${E})`);
  for (const p of parts) for (const c of p.split(join)) if (c.trim()) out.push(c.trim());
  return out;
}

// Round 3 (9 Dec 2026): a plan or denial word anywhere in a clause cleared it ("Construction began
// in October and is due to finish soon" passed on "due"). Now the word must govern the claim: in
// English it comes before it ("will be built", "has not started", "No contractor has been chosen
// yet"), or right after the subject ("Bids can be sent", "Completion is not published"); in Bangla
// after it ("শুরু হয়নি", "শেষ হওয়ার কথা"). A Bangla claim made with a finished verb ("শুরু হয়েছে",
// "তৈরি হয়ে গেছে") is never a plan; only a denial can clear it ("শুরু হয়েছে কি না").
const PAST_CLAIM_BN = bnRe(String.raw`(?:হয়েছে|হয়েছিল|গেছে|গিয়েছে|করেছে|করেছেন|এসেছে|পড়েছে|পেয়েছে|পেয়েছেন|হলো|আছে|রয়েছে)$`);
const AFTER_SUBJECT_EN = /^\s*(?:\S+\s+){0,1}?(?:can|will|may|must|should|shall|would|could|(?:is|are|was|were)\s+(?:not|never|due|to|expected|scheduled|planned)|(?:has|have|had)\s+(?:not|never)|not)\b/i;

function exempted(clause: string, at: number, word: string, exempt: Exempt, bn: boolean): boolean {
  if (exempt === 'never') return false;
  const before = clause.slice(0, at);
  const after = clause.slice(at + word.length);
  // (English needs no such rule: its plan word must come before the claim, as in "will be repaired".)
  const finished = bn && PAST_CLAIM_BN.test(word);
  let plan: boolean;
  let denial: boolean;
  if (bn) {
    plan = !finished && PLAN_BN.test(after);
    denial = DENIAL_BN.test(after);
  } else {
    const governed = AFTER_SUBJECT_EN.test(after);
    plan = !finished && (PLAN_EN.test(before) || (governed && PLAN_EN.test(after.slice(0, 40))));
    denial = DENIAL_EN.test(before) || (governed && DENIAL_EN.test(after.slice(0, 40)));
  }
  if (exempt === 'plan-or-denial') return plan || denial;
  if (exempt === 'plan') {
    const unpublished = bn ? /প্রকাশিত\s+হয়নি|জানা\s+(?:নেই|যায়নি)/u.test(nfc(after)) : /\bnot\s+(?:been\s+)?(?:published|known)\b|\bunknown\b/i.test(clause);
    return plan || unpublished;
  }
  return denial;
}

/** The claims of a field the sheet does not support: "<family>: <words>". */
export function unsupportedClaims(text: string, lang: 'bn' | 'en', sheet: FactSheet): string[] {
  const bn = lang === 'bn';
  const published = nfc([sheet.what.title, sheet.what.description, sheet.what.location_text].filter(Boolean).join('\n')).toLowerCase();
  const out: string[] = [];
  for (const clause of clausesOf(bn ? nfc(text) : text, lang)) {
    for (const family of FAMILIES) {
      const m = clause.match(bn ? family.bn : family.en);
      if (family.allowed(sheet)) {
        // What the sheet says is so may not be denied (review round 5).
        if (m && family.true?.(sheet) && exempted(clause, m.index ?? 0, m[0], 'denial', bn)) out.push(`the opposite of what the sheet says, ${family.name}: "${m[0]}"`);
        continue;
      }
      if (!m || exempted(clause, m.index ?? 0, m[0], family.exempt, bn) || published.includes(m[0].toLowerCase())) continue;
      // A Bangla word for "near" or "beside" translates the published English one.
      if (bn && NEAR_BN.test(m[0]) && NEAR_EN.test(published)) continue;
      out.push(`${family.name}: "${m[0]}"`);
    }
  }
  return out;
}

const NEAR_BN = bnRe(String.raw`^(?:কাছে|নিকটে|কাছাকাছি|সংলগ্ন|পাশে)$`);
const NEAR_EN = /\b(?:near|nearby|beside|adjacent|close\s+to|by\s+the\s+side|next\s+to)\b/i;

/* ───────────────────────── who pays ───────────────────────── */

// Review round 5: "is paying with a loan", "বিশ্বব্যাংকের ঋণে" on a work paid with government
// money, and "The World Bank paid for the work" or "পুরো টাকা দিয়েছে বিশ্বব্যাংক" where the sheet
// says government money and World Bank aid. A word of how a work is funded must be the sheet's
// (its funding, development partner, project or title), and no line may say one party paid all of it.
const FUNDING_EN = /\b(?:loans?|credit|grants?|aid|donors?|donated|donation|foreign|overseas|world\s+bank|asian\s+development\s+bank|adb|jica|usaid|unicef|undp|kfw|islamic\s+development\s+bank|isdb|development\s+partners?|lenders?)\b/gi;
const FUNDING_BN = bnRe(String.raw`ঋণ|অনুদান|বৈদেশিক|বিদেশি|বিদেশী|${B}দাতা${E}|${B}দাতাসংস্থা|${B}দাতা\s+সংস্থা|বিশ্ব\s*ব্যাংক|এডিবি|এশীয়\s+উন্নয়ন|জাইকা|ইউনিসেফ|উন্নয়ন\s+সহযোগী|উন্নয়ন\s+অংশীদার`);
const ALL_PAID_EN = /\b(?:all\s+of\s+(?:it|the\s+(?:money|cost|work))|all\s+the\s+(?:money|cost)|the\s+(?:whole|entire|full)\s+(?:cost|amount|sum|bill|money)|(?:fully|entirely|wholly|solely|only|alone)\s+(?:paid|funded|financed|paying|funding)|paid\s+(?:for\s+)?(?:it\s+)?in\s+full)\b/i;
const ALL_PAID_BN = bnRe(String.raw`(?:পুরো|সম্পূর্ণ|সব|সমস্ত)\s*(?:টাকা|খরচ|অর্থ|ব্যয়)|পুরোটা|একাই|এককভাবে`);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Review round 5: Bangla lines translate the title, so their nouns cannot be looked up in the sheet
// word by word; these are the things a line can add that the title does not have ("সিসি
// ক্যামেরাসহ", "মসজিদের পাশে", "গ্রামে", "দোতলা"). Each needs its English word in the sheet (or
// the Bangla word itself).
const THINGS_BN: [RegExp, RegExp][] = (
  [
    ['সিসি\\s*ক্যামেরা|সিসিটিভি|ক্যামেরা', /cctv|camera|surveillance/],
    ['লিফট${E}', /\blift|elevator/],
    ['${B}এসি${E}|শীতাতপ', /\ba\.?c\b|air[\s-]*condition/],
    ['জেনারেটর', /generator|genset/],
    ['সোলার|সৌর', /solar/],
    ['টাইলস|টাইল', /tiles?\b|tiling/],
    ['গ্রিল', /gril/],
    ['টয়লেট|শৌচাগার|বাথরুম|ওয়াশরুম', /toilet|latrine|wash\s*(?:room|block)|bath\s*room|sanitary|sanitation|wash/],
    ['সিঁড়ি', /stair/],
    ['ছাদ', /roof|slab|ceiling/],
    ['শ্রেণিকক্ষ|শ্রেণীকক্ষ|ক্লাসরুম', /class\s*room/],
    ['পার্কিং', /parking/],
    ['খেলার\\s+মাঠ|খেলাধুলা', /play\s*ground|field|sports?|games?/],
    ['মসজিদ', /mosque|masjid|moszid|mosjid/],
    ['মন্দির', /temple|mandir|mondir/],
    ['গির্জা', /church/],
    ['পুকুর', /pond|pukur|tank/],
    ['${B}গ্রাম(?:ে|ের|টি)?${E}|গ্রামবাসী', /village|gram|para\b|bari\b/],
    ['শহর(?:ে|ের)?${E}', /city|town|pourashava|paurashava|municipal|metro|cit\b/],
    ['হাসপাতাল', /hospital|medical|health/],
    ['ছাত্রছাত্রী|শিক্ষার্থী|ছাত্র|ছাত্রী', /student|pupil|hostel|hall\b/],
    ['রোগী', /patient/],
    ['শিক্ষক', /teach|faculty|academic|staff/],
    ['ইন্টারনেট|ওয়াই-?ফাই', /internet|wi-?fi|network|broadband/],
    ['বাগান|গাছ', /garden|tree|plant|landscap|forest|nursery|green|vegetation|sapling|seed|herb|fruit|timber|wood/],
  ] as [string, RegExp][]
).map(([bn, en]) => [bnRe(`${B}(?:${bn.replace(/\$\{B\}/g, '').replace(/\$\{E\}/g, E)})`), en]);

// "দোতলা", "তিনতলা ভবন": a number of floors the sheet does not give (its "2" may be a date's).
const STOREYS_BN = bnRe(String.raw`(?:[০-৯]+|এক|দো|দু|দুই|তিন|চার|পাঁচ|ছয়|সাত|আট|নয়|দশ)\s*-?\s*তলা|তলাবিশিষ্ট`);
const SHEET_STOREYS = /stor(?:e)?(?:y|ys|ies|eyed|ied)|floor|তলা/i;

/** Things, places and floors a Bangla line names that the sheet does not. */
export function thingsNotInSheet(text: string, sheetText: string): string[] {
  const t = nfc(text);
  const en = sheetText.toLowerCase();
  const out: string[] = [];
  for (const [bn, latin] of THINGS_BN) {
    const m = t.match(bn);
    if (m && !nfc(sheetText).includes(m[0]) && !latin.test(en)) out.push(m[0]);
  }
  const floors = t.match(STOREYS_BN);
  if (floors && !SHEET_STOREYS.test(sheetText)) out.push(floors[0]);
  return out;
}

/** What a line says about who pays that the sheet does not: "<what>: <words>". */
export function fundingClaims(text: string, lang: 'bn' | 'en', sheet: FactSheet): string[] {
  const b = sheet.buyer;
  const own = [b.funding?.as_published, b.funding?.en, b.funding?.bn, b.development_partner, b.project, sheet.what.title, sheet.what.description]
    .filter(Boolean)
    .map((t) => nfc(t!).toLowerCase())
    .join('\n');
  const out: string[] = [];
  const t = lang === 'bn' ? nfc(text) : text;
  const partnerWord = /^(?:donors?|development\s+partners?|দাতা|দাতাসংস্থা|দাতা\s+সংস্থা|উন্নয়ন\s+সহযোগী|উন্নয়ন\s+অংশীদার)$/iu;
  const matches = lang === 'bn' ? [...t.matchAll(new RegExp(FUNDING_BN.source, 'gu'))] : [...t.matchAll(FUNDING_EN)];
  for (const m of matches) {
    const w = m[0].toLowerCase().replace(/\s+/g, ' ');
    if (own.includes(w) || (partnerWord.test(m[0]) && b.development_partner)) continue;
    out.push(`a way of paying the sheet does not give: "${m[0]}"`);
  }
  const all = t.match(lang === 'bn' ? ALL_PAID_BN : ALL_PAID_EN);
  if (all) out.push(`that one party paid all of it: "${all[0]}"`);
  // The partner named as the one who pays, where the sheet's funding has a part of its own.
  const partner = b.development_partner?.trim();
  const shared = (b.funding?.as_published ?? '').split(',').some((p) => !/aid|grant|loan/i.test(p));
  if (partner && shared) {
    const p = escapeRe(partner);
    const asPayer =
      lang === 'bn'
        ? new RegExp(`(?:টাকা|অর্থ)\\s+(?:দিচ্ছে|দিয়েছে|দেবে|দিত)\\s+(?:the\\s+)?${p}|${p}(?:-?এর)?\\s+(?:টাকায়|অর্থায়নে|অর্থে)`, 'iu')
        : new RegExp(`${p}\\s+(?:\\w+\\s+){0,2}?(?:paid|pays|paying|funded|funds|financed|finances|covered|covers|bore|bears)\\b|(?:paid|funded|financed)\\s+(?:for\\s+)?by\\s+(?:the\\s+)?${p}`, 'i');
    const m = t.match(asPayer);
    if (m) out.push(`that ${partner} pays for it, where the sheet gives a share of its own: "${m[0]}"`);
  }
  return out;
}

// A person's or a firm's name written in Bangla letters cannot be checked against the sheet's
// English names, so the words that mark one need the sheet to carry them (review round 1: an
// invented "মেসার্স করিম ট্রেডার্স" and "মোহাম্মদ রহিম উদ্দিন" passed; round 2: "রহমান অ্যান্ড
// সন্স", "উপজেলা প্রকৌশলী আব্দুল করিম" passed). Common parts of people's names are markers too,
// each with its English spelling, and "… নামের প্রতিষ্ঠান" introduces a name.
const BN_NAME_MARKERS: [RegExp, RegExp][] = (
  [
    ['মেসার্স', /\b(?:m\/s|messrs)\b/i],
    ['ট্রেডার্স|ট্রেডিং', /\btrad(?:ers|ing)\b/i],
    ['এন্টারপ্রাইজ|এন্টারপ্রাইজেস', /\benterprises?\b/i],
    ['কনস্ট্রাকশন', /\bconstructions?\b/i],
    ['লিমিটেড|লিঃ', /\b(?:limited|ltd)\b/i],
    ['বিল্ডার্স', /\bbuilders\b/i],
    ['ইঞ্জিনিয়ার্স|ইঞ্জিনিয়ারিং', /\bengineer(?:s|ing)\b/i],
    ['কর্পোরেশন', /\bcorporation\b/i],
    // round 3: firm names without the older markers ("সালেহা বিল্ডটেক")
    ['বিল্ডটেক|বিল্ডকন|বিল্ডওয়েল', /\bbuild\s*(?:tech|con|well)\b/i],
    ['(?:টেক(?:নোলজি|নোলজিস)?|ইন্টারন্যাশনাল|অ্যাসোসিয়েটস|এসোসিয়েটস|ডেভেলপার্স|সলিউশনস?|ইন্ডাস্ট্রিজ)(?:ের|এর|কে)?(?![\\p{L}\\p{M}])', /\b(?:tech\w*|international|associates|developers|solutions?|industries)\b/i],
    // common parts of people's names (round 3: "শফিকুল ইসলাম" passed)
    ['(?:ইসলাম|আলম|হক|খান|হাসান|শেখ|আক্তার|আখতার|খাতুন|নাহার|সুলতানা|পারভীন|মাহমুদ|মজুমদার|প্রামানিক|প্রামাণিক)(?:ের|এর|কে)?(?![\\p{L}\\p{M}])|[ঀ-৿]+(?:ুল|ূল)\\s+(?:ইসলাম|হক|আলম|হাসান|করিম|রহমান|হোসেন|আমিন|কবির|কাদের)', /\b(?:islam|alam|haque|hoque|khan|hasan|hassan|sheikh|shaikh|akter|akhter|khatun|nahar|sultana|parvin|parveen|mahmud|sardar|majumder|pramanik)\b/i],
    ['(?:অ্যান্ড|এন্ড|এ্যান্ড)\\s+(?:সন্স|কোং|কোম্পানি)|সন্স', /\b(?:and|&)\s*(?:sons?|co)\b|\bsons\b/i],
    ['নামের|নামে(?![\\p{L}\\p{M}])', /(?!)/],
    ['মোহাম্মদ|মোহাম্মাদ|মুহাম্মদ|মোঃ|মো\\.|জনাব|বেগম', /\b(?:md|mohammad|mohammed|muhammad|mst|mrs|begum)\b/i],
    ['আব্দুল|আবদুল', /\ba?bd[ue]l\b/i],
    ['আবু', /\babu\b/i],
    ['করিম', /\bk[ao]ree?m\b|\bk[ao]rim\b/i],
    ['রহমান', /\br[ao]h?m[ae]n\b/i],
    ['রহিম', /\br[ao]h[ie]e?m\b/i],
    ['হোসেন|হোসাইন', /\bh[ou]ss?(?:ain|ein|en|ian)\b/i],
    ['উদ্দিন|উদ্দীন', /\bu?dd?(?:i|ee)n\b/i],
    ['আহমেদ|আহমদ', /\bahm[ae]d\b/i],
    ['চৌধুরী', /\bcho?w?dh?u?ri?y?\b/i],
    ['মিয়া', /\bmi(?:y|a)h?\b/i],
    ['তালুকদার', /\btalukd?er\b/i],
    ['সিকদার|শিকদার', /\bsikd?er\b/i],
    ['মোল্লা', /\bmoll?ah?\b/i],
    ['ভূঁইয়া|ভূইয়া|ভুঁইয়া', /\bbhuiy?an\b/i],
    ['হাওলাদার', /\bhowlader\b/i],
    ['কুমার', /\bkumar\b/i],
    ['চন্দ্র', /\bchandra\b/i],
  ] as [string, RegExp][]
).map(([bn, latin]) => [bnRe(`${B}(?:${bn})`), latin]);

// The same in English when written in small letters ("the builder rahman and sons").
const EN_NAME_MARKERS = /\b(?:and|&)\s+sons?\b|&\s*co\b|\b(?:m\/s|messrs|enterprises?|traders|ltd|limited|builders)\b|\b(?:abdul|karim|rahman|rahim|hossain|hossen|uddin|ahmed|ahmad|chowdhury|miah|talukder|sikder|bhuiyan|howlader|kumar|chandra|mr|mrs|md)\b/gi;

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
    const rough = roughNumbersAndDates(fieldText(answer, field), lang);
    for (const r of rough.rough) if (!sheetText.includes(r)) add('number', field, `gives a rough count the fact sheet does not: "${r}"`);
    for (const r of rough.relative) if (!sheetText.includes(r)) add('date', field, `gives a time relative to today, which goes stale: "${r}"`);
    for (const p of peopleCounts(fieldText(answer, field), lang)) if (!sheetText.toLowerCase().includes(p.toLowerCase())) add('number', field, `counts people the fact sheet does not: "${p}"`);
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
  for (const field of [...FIELDS_BN, ...FIELDS_EN]) {
    const bn = field.includes('_bn');
    const text = bn ? nfc(fieldText(answer, field)) : fieldText(answer, field);
    for (const claim of unsupportedClaims(text, bn ? 'bn' : 'en', sheet)) {
      add('claim', field, `says ${claim}, which the fact sheet does not (stage: ${sheet.stage.key})`);
    }
    for (const claim of fundingClaims(text, bn ? 'bn' : 'en', sheet)) add('claim', field, `says ${claim}`);
    if (bn) {
      for (const thing of thingsNotInSheet(text, sheetText)) add('claim', field, `names "${thing}", which the fact sheet does not`);
      for (const [mark, latin] of BN_NAME_MARKERS) {
        const m = text.match(mark);
        if (m && !nfc(sheetText).includes(m[0]) && !latin.test(sheetText)) add('name', field, `names a person or firm the fact sheet does not: "${m[0]}"`);
      }
    } else {
      for (const m of text.matchAll(EN_NAME_MARKERS)) {
        if (!sheetText.toLowerCase().includes(m[0].toLowerCase())) add('name', field, `names a person or firm the fact sheet does not: "${m[0]}"`);
      }
    }
  }

  // English words must be the sheet's or the template's (./grounding.ts; review round 4).
  const vocabulary = sheetVocabulary(sheetText);
  for (const field of FIELDS_EN) {
    const strange = ungroundedWords(fieldText(answer, field), vocabulary);
    if (strange.length) add('grounding', field, `uses words that neither the fact sheet nor a plain line about it needs: ${strange.join(', ')}`);
  }

  // The Bangla money and stage lines: the sheet's words and the template's (./grounding.ts; review round 5).
  const vocabularyBn = sheetVocabularyBn(sheetText, options.gazetteer?.keys());
  for (const field of ['summary_bn.1', 'summary_bn.2']) {
    const strange = ungroundedWordsBn(fieldText(answer, field), vocabularyBn);
    if (strange.length) add('grounding', field, `uses words that neither the fact sheet nor the line about money or stage needs: ${strange.join(', ')}`);
  }

  // Judging and guessing words.
  for (const field of FIELDS_BN) {
    const text = nfc(fieldText(answer, field));
    for (const w of JUDGING_BN) if (text.includes(w) && !sheetText.includes(w)) add('judgement', field, `judges: "${w}"`);
    for (const w of GUESSING_BN) if (text.includes(w) && !sheetText.includes(w)) add('guess', field, `guesses or promises: "${w}"`);
    for (const w of REASON_BN) if (text.includes(w) && !sheetText.includes(w) && !SHEET_REASON.test(sheetText)) add('guess', field, `gives a reason the fact sheet does not: "${w.trim()}"`);
  }
  for (const field of FIELDS_EN) {
    const text = fieldText(answer, field);
    const lowerSheet = sheetText.toLowerCase();
    for (const w of JUDGING_EN) if (containsWord(text, w) && !containsWord(lowerSheet, w)) add('judgement', field, `judges: "${w}"`);
    for (const w of GUESSING_EN) if (containsWord(text, w) && !containsWord(lowerSheet, w)) add('guess', field, `guesses or promises: "${w}"`);
    for (const w of REASON_EN) if (containsWord(text, w) && !SHEET_REASON.test(sheetText)) add('guess', field, `gives a reason the fact sheet does not: "${w}"`);
  }

  return problems.length ? { ok: false, problems } : { ok: true, answer };
}

/** One line per problem, for reports and for telling the model what to fix. */
export function describeProblems(problems: Problem[]): string {
  return problems.map((p) => `${p.field}: ${p.message} [${p.rule}]`).join('\n');
}
