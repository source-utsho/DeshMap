// Every number, amount and date a person sees goes through this file, so that Bangla digits,
// lakh/crore and the Dhaka calendar are decided once. Pure functions, no Intl: the output must be
// identical on the server, in every browser and in tests.

import type { Lang } from '../i18n/lang';

/* ───────────────────────── digits and plain numbers ───────────────────────── */

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

/** Swaps ASCII digits for Bangla digits in `bn`; leaves everything else alone. */
export function toDigits(input: string | number, lang: Lang): string {
  const text = String(input);
  if (lang !== 'bn') return text;
  return text.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

/** The reverse, for reading what people type (a tender id typed with a Bangla keyboard). */
export function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

/** South Asian grouping: 12,34,567 — the way amounts are written in Bangladesh in both languages. */
function groupSouthAsian(digits: string): string {
  if (digits.length <= 3) return digits;
  const tail = digits.slice(-3);
  let head = digits.slice(0, -3);
  const groups: string[] = [];
  while (head.length > 2) {
    groups.unshift(head.slice(-2));
    head = head.slice(0, -2);
  }
  if (head) groups.unshift(head);
  return `${groups.join(',')},${tail}`;
}

const MINUS = '−';

function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  // The epsilon nudge keeps 1.005 from rounding down because of its binary representation.
  return Math.round((value + Number.EPSILON * value) * f) / f;
}

export interface NumberOptions {
  /** Most decimals shown; trailing zeros are dropped. Default 0. */
  maxDecimals?: number;
}

export function formatNumber(value: number, lang: Lang, options: NumberOptions = {}): string {
  if (!Number.isFinite(value)) return '—';
  const decimals = options.maxDecimals ?? 0;
  const rounded = roundTo(Math.abs(value), decimals);
  const [int, frac = ''] = rounded.toFixed(decimals).split('.');
  const trimmed = frac.replace(/0+$/, '');
  const negative = value < 0 && rounded !== 0;
  const text = `${negative ? MINUS : ''}${groupSouthAsian(int)}${trimmed ? `.${trimmed}` : ''}`;
  return toDigits(text, lang);
}

/* ───────────────────────── lakh / crore ───────────────────────── */

export type MagnitudeUnit = 'none' | 'thousand' | 'lakh' | 'crore' | 'lakh_crore';

const UNITS: { key: MagnitudeUnit; size: number }[] = [
  { key: 'none', size: 1 },
  { key: 'thousand', size: 1e3 },
  { key: 'lakh', size: 1e5 },
  { key: 'crore', size: 1e7 },
  { key: 'lakh_crore', size: 1e12 },
];

const UNIT_WORDS: Record<Lang, Record<MagnitudeUnit, string | null>> = {
  bn: { none: null, thousand: 'হাজার', lakh: 'লাখ', crore: 'কোটি', lakh_crore: 'লাখ কোটি' },
  en: { none: null, thousand: 'thousand', lakh: 'lakh', crore: 'crore', lakh_crore: 'lakh crore' },
};

interface Magnitude {
  /** The number to print, already rounded: one decimal below 100 of a unit, whole above. */
  shown: number;
  unit: MagnitudeUnit;
}

/**
 * Picks the unit a person would say the amount in and rounds within it. An amount that rounds up to
 * the next unit moves there (99.95 lakh is "1 crore", never "100 lakh").
 */
function magnitude(abs: number): Magnitude {
  let i = UNITS.findLastIndex((u) => abs >= u.size);
  if (i < 0) i = 0;
  for (;;) {
    const unit = UNITS[i];
    const next = UNITS[i + 1];
    const timesTen = Math.round((abs * 10) / unit.size);
    const shown = unit.key === 'none' || timesTen >= 1000 ? Math.round(abs / unit.size) : timesTen / 10;
    if (next && shown >= next.size / unit.size) {
      i += 1;
      continue;
    }
    return { shown, unit: unit.key };
  }
}

function toFiniteNumber(value: number | string | null | undefined): number | null {
  // Number('  ') is 0: a blank amount is no amount, never ৳ ০.
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export interface TakaParts {
  negative: boolean;
  /** "৳" or "Tk". */
  symbol: string;
  /** Digits in the language, e.g. "২.৩". */
  value: string;
  /** "কোটি", "crore", … or null below a thousand. */
  unit: string | null;
  unitKey: MagnitudeUnit;
  /** The whole thing: "৳ ২.৩ কোটি". */
  text: string;
}

const TAKA_SYMBOL: Record<Lang, string> = { bn: '৳', en: 'Tk' };

/**
 * An amount of taka the way people say it: "৳ ২.৩ কোটি", "Tk 2.3 crore". Returns null when there is
 * no amount, so the caller says "not published" instead of printing a zero that is not true.
 * Accepts strings because Postgres `numeric` arrives as one.
 */
export function takaParts(taka: number | string | null | undefined, lang: Lang): TakaParts | null {
  const n = toFiniteNumber(taka);
  if (n === null) return null;
  const { shown, unit } = magnitude(Math.abs(n));
  const negative = n < 0 && shown !== 0;
  const value = formatNumber(shown, lang, { maxDecimals: 1 });
  const unitWord = UNIT_WORDS[lang][unit];
  const symbol = TAKA_SYMBOL[lang];
  const text = `${negative ? MINUS : ''}${symbol} ${value}${unitWord ? ` ${unitWord}` : ''}`;
  return { negative, symbol, value, unit: unitWord, unitKey: unit, text };
}

/** "৳ ২.৩ কোটি"; an em dash when there is no amount. */
export function formatTaka(taka: number | string | null | undefined, lang: Lang): string {
  return takaParts(taka, lang)?.text ?? '—';
}

/** Every taka written out, for the full details of a record: "৳ ২,৩৪,৫৬,৭৮৯". */
export function formatTakaExact(taka: number | string | null | undefined, lang: Lang): string {
  const n = toFiniteNumber(taka);
  if (n === null) return '—';
  const body = formatNumber(Math.abs(n), lang);
  return `${n < 0 && Math.round(Math.abs(n)) !== 0 ? MINUS : ''}${TAKA_SYMBOL[lang]} ${body}`;
}

/* ───────────────────────── counts and percentages ───────────────────────── */

export interface CountOptions {
  /** "১২.৩ হাজার" instead of "১২,৩৪৫" — for chips on the map where space is short. */
  compact?: boolean;
  /** With compact: "9.6k" instead of "9.6 thousand" in English (a map chip at a phone's edge). Bangla keeps হাজার. */
  shortUnit?: boolean;
}

export function formatCount(count: number | string | null | undefined, lang: Lang, options: CountOptions = {}): string {
  const n = toFiniteNumber(count);
  if (n === null) return '—';
  if (!options.compact || Math.abs(n) < 1000) return formatNumber(Math.round(n), lang);
  const { shown, unit } = magnitude(Math.abs(n));
  const short = options.shortUnit && lang === 'en' && unit === 'thousand';
  const word = UNIT_WORDS[lang][unit];
  return `${n < 0 ? MINUS : ''}${formatNumber(shown, lang, { maxDecimals: 1 })}${short ? 'k' : word ? ` ${word}` : ''}`;
}

export interface PercentOptions {
  /** Decimals shown. Default 0. */
  decimals?: number;
  /** Always print the sign ("+১২%"), for differences. */
  signed?: boolean;
}

/**
 * A share given as a ratio (0.23 → "২৩%"). A share that is not zero is never printed as "০%":
 * it becomes "<১%", because "none" and "a few" are different facts.
 */
export function formatPercent(ratio: number | null | undefined, lang: Lang, options: PercentOptions = {}): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '—';
  const decimals = options.decimals ?? 0;
  const pct = Math.abs(ratio) * 100;
  const rounded = roundTo(pct, decimals);
  const sign = ratio < 0 ? MINUS : options.signed && ratio > 0 ? '+' : '';
  if (rounded === 0 && pct > 0) {
    const smallest = formatNumber(10 ** -decimals, lang, { maxDecimals: decimals });
    return `${ratio < 0 ? `>${MINUS}` : '<'}${smallest}%`;
  }
  return `${rounded === 0 ? '' : sign}${formatNumber(rounded, lang, { maxDecimals: decimals })}%`;
}

/* ───────────────────────── dates (Asia/Dhaka) ───────────────────────── */

export type DateInput = Date | string | number;

// Bangladesh has been UTC+6 with no daylight saving since 2009; a fixed offset is exact for the
// years this data covers and needs no time-zone database.
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface DhakaParts {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const BARE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** A date and time with no zone: "2026-12-31T20:00", "2026-12-31 20:00:00.5". */
const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/;

/** The parts of a calendar date and clock time, or null if there is no such moment ("2027-02-30"). */
function validParts(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): DhakaParts | null {
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  return { year, month, day, hour, minute };
}

/**
 * The calendar date and clock time in Dhaka. A bare "2027-01-12" is already a Dhaka calendar date
 * (that is how the sources publish dates) and is never shifted. So is a date and time without a
 * zone ("2026-12-31T20:00:00"): the sources write Dhaka clock time. Only a time with a zone ("…Z",
 * "…+06:00") or a Date is converted. Nothing here depends on the computer's own time zone.
 */
export function dhakaParts(input: DateInput | null | undefined): DhakaParts | null {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input === 'string') {
    const text = input.trim();
    const date = BARE_DATE.exec(text);
    if (date) return validParts(Number(date[1]), Number(date[2]), Number(date[3]));
    const local = LOCAL_DATE_TIME.exec(text);
    if (local) return validParts(Number(local[1]), Number(local[2]), Number(local[3]), Number(local[4]), Number(local[5]), Number(local[6] ?? 0));
  }
  const ms = toInstant(input);
  if (ms === null) return null;
  const shifted = new Date(ms + DHAKA_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

/**
 * The moment a date stands for, in milliseconds since 1970 UTC. Dates and times without a zone are
 * Dhaka time (see dhakaParts); a bare date is midnight in Dhaka. Null when it is not a date.
 */
export function toInstant(input: DateInput | null | undefined): number | null {
  if (input === null || input === undefined || input === '') return null;
  if (input instanceof Date) return Number.isFinite(input.getTime()) ? input.getTime() : null;
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  const text = input.trim();
  const local = BARE_DATE.exec(text) ?? LOCAL_DATE_TIME.exec(text);
  if (local) {
    const [year, month, day, hour, minute, second] = [1, 2, 3, 4, 5, 6].map((i) => Number(local[i] ?? 0));
    if (!validParts(year, month, day, hour, minute, second)) return null;
    const fraction = local[7] ? Math.round(Number(`0.${local[7]}`) * 1000) : 0;
    return Date.UTC(year, month - 1, day, hour, minute, second, fraction) - DHAKA_OFFSET_MS;
  }
  const ms = new Date(text).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function dayNumber(parts: DhakaParts): number {
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS);
}

/**
 * Whole calendar days from today (in Dhaka) to the date: 0 today, 1 tomorrow, −1 yesterday.
 * Calendar days, not 24-hour blocks: a tender closing at 10 am tomorrow is "tomorrow" all day today.
 */
export function daysUntil(input: DateInput | null | undefined, now: DateInput = new Date()): number | null {
  const target = dhakaParts(input);
  const today = dhakaParts(now);
  if (!target || !today) return null;
  return dayNumber(target) - dayNumber(today);
}

const MONTHS: Record<Lang, { long: string[]; short: string[] }> = {
  bn: {
    long: ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'],
    short: ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'],
  },
  en: {
    long: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    short: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  },
};

export interface DateOptions {
  /** "১২ জানু ২০২৭" — for cards. */
  short?: boolean;
}

/** "১২ জানুয়ারি ২০২৭" / "12 January 2027". An em dash when there is no date. */
export function formatDate(input: DateInput | null | undefined, lang: Lang, options: DateOptions = {}): string {
  const p = dhakaParts(input);
  if (!p) return '—';
  const month = MONTHS[lang][options.short ? 'short' : 'long'][p.month - 1];
  return `${toDigits(p.day, lang)} ${month} ${toDigits(p.year, lang)}`;
}

/** "জুন ২০২৬" / "June 2026": a month, where the day would be false precision (the camera's cards). */
export function formatMonthYear(input: DateInput | null | undefined, lang: Lang): string {
  const p = dhakaParts(input);
  if (!p) return '—';
  return `${MONTHS[lang].long[p.month - 1]} ${toDigits(p.year, lang)}`;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/**
 * A number of calendar days in words: "আর ৩৪ দিন", "গতকাল", "৩ মাস আগে".
 * Days up to two months, then months, then years — nobody counts 400 days.
 */
export function formatRelativeDays(days: number, lang: Lang): string {
  const n = Math.abs(Math.trunc(days));
  const future = days > 0;
  if (n === 0) return lang === 'bn' ? 'আজ' : 'today';
  if (n === 1) {
    if (lang === 'bn') return future ? 'আগামীকাল' : 'গতকাল';
    return future ? 'tomorrow' : 'yesterday';
  }
  let amount = n;
  let bnUnit = 'দিন';
  let enUnit = 'days';
  if (n >= 730) {
    // whole years and months gone by, never rounded up: 8 years 7 months is "8 years ago" (review round 3)
    amount = Math.floor(n / 365);
    bnUnit = 'বছর';
    enUnit = plural(amount, 'year', 'years');
  } else if (n > 60) {
    amount = Math.floor(n / 30.44);
    bnUnit = 'মাস';
    enUnit = plural(amount, 'month', 'months');
  }
  const count = toDigits(amount, lang);
  if (lang === 'bn') return future ? `আর ${count} ${bnUnit}` : `${count} ${bnUnit} আগে`;
  return future ? `in ${count} ${enUnit}` : `${count} ${enUnit} ago`;
}

/**
 * A length of time in its largest whole unit: "৩০ দিন", "12 hours", "5 minutes" (how long something
 * is kept, on /privacy). 90 minutes stays "90 minutes": a rule is stated exactly, never rounded.
 */
export function formatDuration(seconds: number, lang: Lang): string {
  const s = Math.max(0, Math.trunc(seconds));
  const units = [
    { size: 86_400, bn: 'দিন', one: 'day', other: 'days' },
    { size: 3_600, bn: 'ঘণ্টা', one: 'hour', other: 'hours' },
    { size: 60, bn: 'মিনিট', one: 'minute', other: 'minutes' },
  ];
  const unit = units.find((u) => s >= u.size && s % u.size === 0) ?? { size: 1, bn: 'সেকেন্ড', one: 'second', other: 'seconds' };
  const n = s / unit.size;
  const count = formatNumber(n, lang);
  return lang === 'bn' ? `${count} ${unit.bn}` : `${count} ${plural(n, unit.one, unit.other)}`;
}

/** How far a date is from today in Dhaka, in words; empty string when there is no date. */
export function formatRelativeDate(input: DateInput | null | undefined, lang: Lang, now: DateInput = new Date()): string {
  const days = daysUntil(input, now);
  return days === null ? '' : formatRelativeDays(days, lang);
}

/** "১২ জানুয়ারি ২০২৭ · আর ৩৪ দিন" — the way docs/DESIGN.md writes a date. */
export function formatDateWithRelative(
  input: DateInput | null | undefined,
  lang: Lang,
  now: DateInput = new Date(),
  options: DateOptions = {},
): string {
  const absolute = formatDate(input, lang, options);
  const relative = formatRelativeDate(input, lang, now);
  return relative ? `${absolute} · ${relative}` : absolute;
}

function bnDayPart(hour: number): string {
  if (hour < 4) return 'রাত';
  if (hour < 6) return 'ভোর';
  if (hour < 12) return 'সকাল';
  if (hour < 15) return 'দুপুর';
  if (hour < 18) return 'বিকাল';
  if (hour < 20) return 'সন্ধ্যা';
  return 'রাত';
}

/** Clock time in Dhaka: "সকাল ১০:৩০" / "10:30 am". */
export function formatTime(input: DateInput | null | undefined, lang: Lang): string {
  const p = dhakaParts(input);
  if (!p) return '—';
  const hour12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  const clock = `${hour12}:${String(p.minute).padStart(2, '0')}`;
  if (lang === 'bn') return `${bnDayPart(p.hour)} ${toDigits(clock, lang)}`;
  return `${clock} ${p.hour < 12 ? 'am' : 'pm'}`;
}

/** "৯ ডিসেম্বর ২০২৬, সকাল ১০:৩০" — for "last synced" and closing times. */
export function formatDateTime(input: DateInput | null | undefined, lang: Lang, options: DateOptions = {}): string {
  if (!dhakaParts(input)) return '—';
  return `${formatDate(input, lang, options)}, ${formatTime(input, lang)}`;
}

/** How long ago something happened: "এইমাত্র", "৩ ঘণ্টা আগে", then calendar days. */
export function formatAgo(input: DateInput | null | undefined, lang: Lang, now: DateInput = new Date()): string {
  const then = toInstant(input);
  const nowMs = toInstant(now);
  if (then === null || nowMs === null) return '—';
  const minutes = Math.floor((nowMs - then) / 60000);
  if (minutes < 1) return lang === 'bn' ? 'এইমাত্র' : 'just now';
  if (minutes < 60) {
    return lang === 'bn'
      ? `${toDigits(minutes, lang)} মিনিট আগে`
      : `${minutes} ${plural(minutes, 'minute', 'minutes')} ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return lang === 'bn' ? `${toDigits(hours, lang)} ঘণ্টা আগে` : `${hours} ${plural(hours, 'hour', 'hours')} ago`;
  }
  return formatRelativeDate(input, lang, now);
}

/* ───────────────────────── fiscal year (July to June) ───────────────────────── */

/** The calendar year in which the fiscal year of this date began: 15 Aug 2026 → 2026, 3 Feb 2027 → 2026. */
export function fiscalYearStart(input: DateInput | null | undefined): number | null {
  const p = dhakaParts(input);
  if (!p) return null;
  return p.month >= 7 ? p.year : p.year - 1;
}

/** The form the data uses: 2026 → "2026-27". */
export function fiscalYearLabel(startYear: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

/** The fiscal year a date falls in, in the data's form ("2026-27"). */
export function fiscalYearOf(input: DateInput | null | undefined): string | null {
  const start = fiscalYearStart(input);
  return start === null ? null : fiscalYearLabel(start);
}

export function currentFiscalYear(now: DateInput = new Date()): string {
  return fiscalYearOf(now) as string;
}

/** "২০২৬-২৭" / "2026-27". Accepts the data's label, a long "2026-2027", or the starting year. */
export function formatFiscalYear(fiscalYear: string | number | null | undefined, lang: Lang): string {
  if (fiscalYear === null || fiscalYear === undefined || fiscalYear === '') return '—';
  const m = /^(\d{4})(?:\s*[-–/]\s*(?:\d{2}|\d{4}))?$/.exec(String(fiscalYear).trim());
  if (!m) return '—';
  return toDigits(fiscalYearLabel(Number(m[1])), lang);
}
