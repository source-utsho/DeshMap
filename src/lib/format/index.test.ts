import { describe, expect, it } from 'vitest';
import {
  currentFiscalYear,
  daysUntil,
  dhakaParts,
  formatDuration,
  fiscalYearLabel,
  fiscalYearOf,
  fiscalYearStart,
  formatAgo,
  formatCount,
  formatDate,
  formatDateTime,
  formatDateWithRelative,
  formatMonthYear,
  formatFiscalYear,
  formatNumber,
  formatPercent,
  formatRelativeDate,
  formatRelativeDays,
  formatTaka,
  formatTakaExact,
  formatTime,
  takaParts,
  toAsciiDigits,
  toDigits,
  toInstant,
} from './index';

describe('toDigits / toAsciiDigits', () => {
  it('uses Bangla digits in bn and leaves en alone', () => {
    expect(toDigits('2026-27', 'bn')).toBe('২০২৬-২৭');
    expect(toDigits(1234567890, 'bn')).toBe('১২৩৪৫৬৭৮৯০');
    expect(toDigits('2026-27', 'en')).toBe('2026-27');
  });
  it('keeps non-digits untouched', () => {
    expect(toDigits('T-104 km', 'bn')).toBe('T-১০৪ km');
  });
  it('reads Bangla digits back', () => {
    expect(toAsciiDigits('১০২৩৪৫৬')).toBe('1023456');
    expect(toAsciiDigits('T-৯৮৭')).toBe('T-987');
  });
});

describe('formatNumber', () => {
  it('groups the South Asian way', () => {
    expect(formatNumber(0, 'en')).toBe('0');
    expect(formatNumber(999, 'en')).toBe('999');
    expect(formatNumber(1000, 'en')).toBe('1,000');
    expect(formatNumber(100000, 'en')).toBe('1,00,000');
    expect(formatNumber(12345678, 'en')).toBe('1,23,45,678');
    expect(formatNumber(12345678, 'bn')).toBe('১,২৩,৪৫,৬৭৮');
  });
  it('rounds and trims decimals', () => {
    expect(formatNumber(2.34, 'en', { maxDecimals: 1 })).toBe('2.3');
    expect(formatNumber(2.0, 'en', { maxDecimals: 1 })).toBe('2');
    expect(formatNumber(1.005, 'en', { maxDecimals: 2 })).toBe('1.01');
    expect(formatNumber(2.5, 'en')).toBe('3');
  });
  it('handles negatives and non-numbers', () => {
    expect(formatNumber(-1234, 'en')).toBe('−1,234');
    expect(formatNumber(-0.01, 'en')).toBe('0');
    expect(formatNumber(Number.NaN, 'bn')).toBe('—');
  });
});

describe('formatTaka', () => {
  it('matches the examples in docs/DESIGN.md', () => {
    expect(formatTaka(23_000_000, 'bn')).toBe('৳ ২.৩ কোটি');
    expect(formatTaka(23_000_000, 'en')).toBe('Tk 2.3 crore');
  });
  it('shows small amounts whole', () => {
    expect(formatTaka(0, 'bn')).toBe('৳ ০');
    expect(formatTaka(0, 'en')).toBe('Tk 0');
    expect(formatTaka(999, 'bn')).toBe('৳ ৯৯৯');
    expect(formatTaka(999, 'en')).toBe('Tk 999');
    expect(formatTaka(12.4, 'en')).toBe('Tk 12');
  });
  it('uses thousand, lakh and crore', () => {
    expect(formatTaka(1000, 'en')).toBe('Tk 1 thousand');
    expect(formatTaka(12_500, 'bn')).toBe('৳ ১২.৫ হাজার');
    expect(formatTaka(100_000, 'bn')).toBe('৳ ১ লাখ');
    expect(formatTaka(100_000, 'en')).toBe('Tk 1 lakh');
    expect(formatTaka(4_567_000, 'en')).toBe('Tk 45.7 lakh');
    expect(formatTaka(10_000_000, 'bn')).toBe('৳ ১ কোটি');
    expect(formatTaka(1_234_500_000, 'en')).toBe('Tk 123 crore');
    expect(formatTaka(12_345_000_000, 'bn')).toBe('৳ ১,২৩৫ কোটি');
  });
  it('rounds up into the next unit instead of printing 100 of the smaller one', () => {
    expect(formatTaka(9_995_000, 'bn')).toBe('৳ ১ কোটি'); // 99.95 lakh
    expect(formatTaka(9_995_000, 'en')).toBe('Tk 1 crore');
    expect(formatTaka(9_994_999, 'en')).toBe('Tk 99.9 lakh');
    expect(formatTaka(99_950, 'en')).toBe('Tk 1 lakh'); // 99.95 thousand
    expect(formatTaka(999.6, 'en')).toBe('Tk 1 thousand');
    expect(formatTaka(99_999, 'en')).toBe('Tk 1 lakh');
  });
  it('says lakh crore for national-budget sizes', () => {
    expect(formatTaka(7_900_000_000_000, 'bn')).toBe('৳ ৭.৯ লাখ কোটি');
    expect(formatTaka(999_996_000_000, 'en')).toBe('Tk 1 lakh crore');
  });
  it('handles negatives (a contract below the estimate)', () => {
    expect(formatTaka(-23_000_000, 'bn')).toBe('−৳ ২.৩ কোটি');
    expect(formatTaka(-0.2, 'en')).toBe('Tk 0');
  });
  it('accepts Postgres numeric strings and reports missing amounts', () => {
    expect(formatTaka('23000000.00', 'en')).toBe('Tk 2.3 crore');
    expect(formatTaka(null, 'bn')).toBe('—');
    expect(formatTaka(undefined, 'bn')).toBe('—');
    expect(formatTaka('', 'bn')).toBe('—');
    expect(formatTaka('abc', 'bn')).toBe('—');
    expect(takaParts(null, 'bn')).toBeNull();
  });
  it('exposes the parts so the unit can be set lighter than the value', () => {
    expect(takaParts(23_000_000, 'bn')).toEqual({
      negative: false,
      symbol: '৳',
      value: '২.৩',
      unit: 'কোটি',
      unitKey: 'crore',
      text: '৳ ২.৩ কোটি',
    });
    expect(takaParts(500, 'en')).toMatchObject({ unit: null, unitKey: 'none', value: '500' });
  });
});

describe('blank amounts', () => {
  it('are no amount, never zero taka', () => {
    expect(formatTaka('  ', 'bn')).toBe('—');
    expect(takaParts(' ', 'en')).toBeNull();
    expect(formatTakaExact('\t', 'en')).toBe('—');
    expect(formatCount('  ', 'en')).toBe('—');
    expect(formatTaka(' 2300000 ', 'en')).toBe('Tk 23 lakh');
  });
});

describe('formatTakaExact', () => {
  it('writes every taka with grouping', () => {
    expect(formatTakaExact(23_456_789, 'bn')).toBe('৳ ২,৩৪,৫৬,৭৮৯');
    expect(formatTakaExact('23456789.40', 'en')).toBe('Tk 2,34,56,789');
    expect(formatTakaExact(0, 'en')).toBe('Tk 0');
    expect(formatTakaExact(-1500, 'en')).toBe('−Tk 1,500');
    expect(formatTakaExact(null, 'en')).toBe('—');
  });
});

describe('formatCount', () => {
  it('prints whole numbers with grouping', () => {
    expect(formatCount(0, 'bn')).toBe('০');
    expect(formatCount(42, 'bn')).toBe('৪২');
    expect(formatCount(205953, 'en')).toBe('2,05,953');
    expect(formatCount('907694', 'bn')).toBe('৯,০৭,৬৯৪');
    expect(formatCount(null, 'bn')).toBe('—');
  });
  it('can be compact', () => {
    expect(formatCount(999, 'en', { compact: true })).toBe('999');
    expect(formatCount(12_345, 'bn', { compact: true })).toBe('১২.৩ হাজার');
    expect(formatCount(205_953, 'en', { compact: true })).toBe('2.1 lakh');
    expect(formatCount(99_960, 'en', { compact: true })).toBe('1 lakh');
    // A map chip at the edge of a phone: "9.6k" in English; Bangla keeps its word.
    expect(formatCount(9_612, 'en', { compact: true, shortUnit: true })).toBe('9.6k');
    expect(formatCount(9_612, 'bn', { compact: true, shortUnit: true })).toBe('৯.৬ হাজার');
    expect(formatCount(205_953, 'en', { compact: true, shortUnit: true })).toBe('2.1 lakh');
  });
});

describe('formatPercent', () => {
  it('formats ratios', () => {
    expect(formatPercent(0, 'bn')).toBe('০%');
    expect(formatPercent(0.234, 'bn')).toBe('২৩%');
    expect(formatPercent(0.234, 'en', { decimals: 1 })).toBe('23.4%');
    expect(formatPercent(1, 'en')).toBe('100%');
    expect(formatPercent(1.5, 'en')).toBe('150%');
  });
  it('signs differences when asked', () => {
    expect(formatPercent(0.12, 'bn', { signed: true })).toBe('+১২%');
    expect(formatPercent(-0.08, 'en', { signed: true })).toBe('−8%');
    expect(formatPercent(-0.08, 'en')).toBe('−8%');
    expect(formatPercent(0, 'en', { signed: true })).toBe('0%');
  });
  it('never prints a non-zero share as zero', () => {
    expect(formatPercent(0.004, 'bn')).toBe('<১%');
    expect(formatPercent(0.0004, 'en', { decimals: 1 })).toBe('<0.1%');
    expect(formatPercent(-0.004, 'en')).toBe('>−1%');
  });
  it('reports missing values', () => {
    expect(formatPercent(null, 'en')).toBe('—');
    expect(formatPercent(Number.NaN, 'en')).toBe('—');
  });
});

describe('dates in Asia/Dhaka', () => {
  it('reads a bare date as a Dhaka calendar date', () => {
    expect(dhakaParts('2027-01-12')).toEqual({ year: 2027, month: 1, day: 12, hour: 0, minute: 0 });
  });
  it('shifts instants to Dhaka (UTC+6)', () => {
    // 19:30 UTC on 11 Jan is 01:30 on 12 Jan in Dhaka.
    expect(dhakaParts('2027-01-11T19:30:00Z')).toEqual({ year: 2027, month: 1, day: 12, hour: 1, minute: 30 });
    expect(dhakaParts(new Date('2026-12-31T18:00:00Z'))).toMatchObject({ year: 2027, month: 1, day: 1 });
  });
  it('rejects what is not a date', () => {
    expect(dhakaParts(null)).toBeNull();
    expect(dhakaParts('')).toBeNull();
    expect(dhakaParts('not a date')).toBeNull();
    expect(dhakaParts('2027-02-30')).toBeNull();
  });
  it('formats absolute dates', () => {
    expect(formatDate('2027-01-12', 'bn')).toBe('১২ জানুয়ারি ২০২৭');
    expect(formatDate('2027-01-12', 'en')).toBe('12 January 2027');
    expect(formatMonthYear('2026-06-30', 'bn')).toBe('জুন ২০২৬');
    expect(formatMonthYear('2026-06-30', 'en')).toBe('June 2026');
    expect(formatMonthYear(null, 'en')).toBe('—');
    expect(formatDate('2027-01-12', 'bn', { short: true })).toBe('১২ জানু ২০২৭');
    expect(formatDate('2027-09-05', 'en', { short: true })).toBe('5 Sep 2027');
    expect(formatDate('2027-01-11T19:30:00Z', 'en')).toBe('12 January 2027');
    expect(formatDate(null, 'bn')).toBe('—');
  });
  it('formats clock time with Bangla day parts', () => {
    expect(formatTime('2026-12-09T04:30:00Z', 'bn')).toBe('সকাল ১০:৩০');
    expect(formatTime('2026-12-09T04:30:00Z', 'en')).toBe('10:30 am');
    expect(formatTime('2026-12-09T06:05:00Z', 'en')).toBe('12:05 pm');
    expect(formatTime('2026-12-09T18:00:00Z', 'en')).toBe('12:00 am');
    expect(formatTime('2026-12-09T11:00:00Z', 'bn')).toBe('বিকাল ৫:০০');
    expect(formatTime('2026-12-09T16:00:00Z', 'bn')).toBe('রাত ১০:০০');
    expect(formatDateTime('2026-12-09T04:30:00Z', 'bn')).toBe('৯ ডিসেম্বর ২০২৬, সকাল ১০:৩০');
    expect(formatDateTime(null, 'bn')).toBe('—');
  });
});

describe('dates and times without a zone are Dhaka time, whatever the computer’s zone', () => {
  const zones = ['UTC', 'Asia/Dhaka', 'America/Los_Angeles', 'Pacific/Kiritimati'];
  const original = process.env.TZ;
  const inEachZone = (check: () => void) => {
    try {
      for (const zone of zones) {
        process.env.TZ = zone;
        check();
      }
    } finally {
      process.env.TZ = original;
    }
  };

  it('reads "2026-12-31T20:00:00" as 8 pm in Dhaka on 31 December', () => {
    inEachZone(() => {
      expect(formatDate('2026-12-31T20:00:00', 'en')).toBe('31 December 2026');
      expect(formatDate('2026-12-31 20:00', 'en')).toBe('31 December 2026');
      expect(formatTime('2026-12-31T20:00:00.250', 'en')).toBe('8:00 pm');
      expect(fiscalYearOf('2026-06-30T20:00:00')).toBe('2025-26');
      expect(daysUntil('2027-01-01T00:30:00', '2026-12-31T23:30:00')).toBe(1);
    });
  });
  it('converts a time that carries a zone', () => {
    inEachZone(() => {
      expect(formatDate('2026-12-31T20:00:00Z', 'en')).toBe('1 January 2027');
      expect(formatDate('2026-12-31T20:00:00+06:00', 'en')).toBe('31 December 2026');
    });
  });
  it('gives the instant: Dhaka is six hours ahead of UTC', () => {
    expect(toInstant('2027-01-12T10:00:00')).toBe(Date.UTC(2027, 0, 12, 4));
    expect(toInstant('2027-01-12')).toBe(Date.UTC(2027, 0, 11, 18));
    expect(toInstant('2027-01-12T04:00:00Z')).toBe(Date.UTC(2027, 0, 12, 4));
    expect(toInstant(new Date(Date.UTC(2027, 0, 1)))).toBe(Date.UTC(2027, 0, 1));
    expect(toInstant('2027-02-30T10:00')).toBeNull();
    expect(toInstant('2027-01-12T24:00')).toBeNull();
    expect(toInstant('not a date')).toBeNull();
    expect(toInstant('')).toBeNull();
  });
  it('rejects a time that does not exist', () => {
    expect(formatDate('2027-02-30T10:00', 'en')).toBe('—');
    expect(dhakaParts('2027-01-12T25:00')).toBeNull();
  });
  it('counts minutes ago between zone-less times as Dhaka times', () => {
    inEachZone(() => {
      expect(formatAgo('2026-12-09T10:00:00', 'en', '2026-12-09T13:00:00')).toBe('3 hours ago');
      expect(formatAgo('2026-12-09T10:00:00', 'en', new Date(Date.UTC(2026, 11, 9, 4, 30)))).toBe('30 minutes ago');
    });
  });
});

describe('relative dates', () => {
  const now = '2026-12-09T05:00:00Z'; // 11:00 on 9 Dec 2026 in Dhaka

  it('counts calendar days in Dhaka', () => {
    expect(daysUntil('2027-01-12', now)).toBe(34);
    expect(daysUntil('2026-12-09', now)).toBe(0);
    expect(daysUntil('2026-12-08', now)).toBe(-1);
    // 23:30 Dhaka tonight is still today; 00:30 Dhaka is tomorrow.
    expect(daysUntil('2026-12-09T17:30:00Z', now)).toBe(0);
    expect(daysUntil('2026-12-09T18:30:00Z', now)).toBe(1);
    expect(daysUntil(null, now)).toBeNull();
  });
  it('says it the way the design asks', () => {
    expect(formatRelativeDays(34, 'bn')).toBe('আর ৩৪ দিন');
    expect(formatRelativeDays(34, 'en')).toBe('in 34 days');
    expect(formatDateWithRelative('2027-01-12', 'bn', now)).toBe('১২ জানুয়ারি ২০২৭ · আর ৩৪ দিন');
    expect(formatDateWithRelative('2027-01-12', 'en', now)).toBe('12 January 2027 · in 34 days');
    expect(formatDateWithRelative(null, 'en', now)).toBe('—');
  });
  it('has words for today, tomorrow and yesterday', () => {
    expect(formatRelativeDays(0, 'bn')).toBe('আজ');
    expect(formatRelativeDays(0, 'en')).toBe('today');
    expect(formatRelativeDays(1, 'bn')).toBe('আগামীকাল');
    expect(formatRelativeDays(1, 'en')).toBe('tomorrow');
    expect(formatRelativeDays(-1, 'bn')).toBe('গতকাল');
    expect(formatRelativeDays(-1, 'en')).toBe('yesterday');
  });
  it('handles negative days (the past)', () => {
    expect(formatRelativeDays(-2, 'bn')).toBe('২ দিন আগে');
    expect(formatRelativeDays(-34, 'en')).toBe('34 days ago');
    expect(formatRelativeDate('2026-11-05', 'bn', now)).toBe('৩৪ দিন আগে');
  });
  it('switches to months and years for long spans', () => {
    expect(formatRelativeDays(60, 'en')).toBe('in 60 days');
    expect(formatRelativeDays(61, 'en')).toBe('in 2 months');
    expect(formatRelativeDays(-200, 'bn')).toBe('৬ মাস আগে');
    expect(formatRelativeDays(729, 'en')).toBe('in 23 months');
    expect(formatRelativeDays(730, 'en')).toBe('in 2 years');
    expect(formatRelativeDays(-1500, 'bn')).toBe('৪ বছর আগে');
  });
  // Review round 3: "Finished 17 May 2018 · 9 years ago" on 9 Dec 2026 (8 years 7 months).
  it('never rounds a span up', () => {
    expect(formatRelativeDate('2018-05-17', 'en', now)).toBe('8 years ago');
    expect(formatRelativeDate('2015-05-31', 'en', now)).toBe('11 years ago');
    expect(formatRelativeDate('2021-02-28', 'bn', now)).toBe('৫ বছর আগে');
    expect(formatRelativeDays(-89, 'en')).toBe('2 months ago');
  });
  it('says how long ago something was checked', () => {
    expect(formatAgo('2026-12-09T04:59:40Z', 'bn', now)).toBe('এইমাত্র');
    expect(formatAgo('2026-12-09T04:59:00Z', 'en', now)).toBe('1 minute ago');
    expect(formatAgo('2026-12-09T04:15:00Z', 'bn', now)).toBe('৪৫ মিনিট আগে');
    expect(formatAgo('2026-12-09T02:00:00Z', 'bn', now)).toBe('৩ ঘণ্টা আগে');
    expect(formatAgo('2026-12-09T03:30:00Z', 'en', now)).toBe('1 hour ago');
    expect(formatAgo('2026-12-06T02:00:00Z', 'en', now)).toBe('3 days ago');
    expect(formatAgo(null, 'en', now)).toBe('—');
  });
});

describe('fiscal year (July to June)', () => {
  it('starts on 1 July in Dhaka', () => {
    expect(fiscalYearStart('2026-07-01')).toBe(2026);
    expect(fiscalYearStart('2026-06-30')).toBe(2025);
    expect(fiscalYearStart('2027-02-03')).toBe(2026);
    // 30 June 20:00 UTC is already 1 July in Dhaka.
    expect(fiscalYearStart('2026-06-30T20:00:00Z')).toBe(2026);
    expect(fiscalYearStart(null)).toBeNull();
  });
  it('labels the year the way the data does', () => {
    expect(fiscalYearLabel(2026)).toBe('2026-27');
    expect(fiscalYearLabel(1999)).toBe('1999-00');
    expect(fiscalYearLabel(2008)).toBe('2008-09');
    expect(fiscalYearOf('2026-12-09')).toBe('2026-27');
    expect(currentFiscalYear('2026-12-09T05:00:00Z')).toBe('2026-27');
  });
  it('formats in both languages and accepts the usual spellings', () => {
    expect(formatFiscalYear('2026-27', 'bn')).toBe('২০২৬-২৭');
    expect(formatFiscalYear('2026-27', 'en')).toBe('2026-27');
    expect(formatFiscalYear('2026-2027', 'bn')).toBe('২০২৬-২৭');
    expect(formatFiscalYear(2026, 'en')).toBe('2026-27');
    expect(formatFiscalYear('', 'en')).toBe('—');
    expect(formatFiscalYear('FY26', 'en')).toBe('—');
  });
});

describe('formatDuration', () => {
  it('says a length of time in its largest whole unit', () => {
    expect(formatDuration(30 * 86_400, 'bn')).toBe('৩০ দিন');
    expect(formatDuration(30 * 86_400, 'en')).toBe('30 days');
    expect(formatDuration(86_400, 'en')).toBe('1 day');
    expect(formatDuration(400 * 86_400, 'en')).toBe('400 days');
    expect(formatDuration(12 * 3_600, 'bn')).toBe('১২ ঘণ্টা');
    expect(formatDuration(3_600, 'en')).toBe('1 hour');
    expect(formatDuration(300, 'en')).toBe('5 minutes');
    expect(formatDuration(300, 'bn')).toBe('৫ মিনিট');
  });
  it('never rounds: 90 minutes stays 90 minutes', () => {
    expect(formatDuration(5_400, 'en')).toBe('90 minutes');
    expect(formatDuration(45, 'en')).toBe('45 seconds');
    expect(formatDuration(1, 'en')).toBe('1 second');
  });
});
