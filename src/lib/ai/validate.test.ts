import { describe, expect, it } from 'vitest';
import { CANAL_ANSWER, CANAL_SHEET, SMALL_GAZETTEER } from './test-fixtures';
import {
  banglaShare,
  datesIn,
  describeProblems,
  editDistance,
  graphemeCount,
  moneyIn,
  nameAmongWords,
  numberTokens,
  placesNamed,
  validateAnswer,
  type Answer,
  type ProblemRule,
} from './validate';

/** The answer with one field changed. */
function edit(change: (a: Answer) => void): Answer {
  const a = structuredClone(CANAL_ANSWER);
  change(a);
  return a;
}

function rules(answer: unknown): ProblemRule[] {
  const r = validateAnswer(answer, CANAL_SHEET, { gazetteer: SMALL_GAZETTEER });
  return r.ok ? [] : [...new Set(r.problems.map((p) => p.rule))];
}

describe('validateAnswer', () => {
  it('accepts the demonstration answer for a real fact sheet', () => {
    const r = validateAnswer(CANAL_ANSWER, CANAL_SHEET, { gazetteer: SMALL_GAZETTEER });
    expect(r.ok ? [] : describeProblems(r.problems)).toEqual([]);
  });

  it('refuses a wrong shape: two lines, a missing field, an extra field, not an object', () => {
    expect(rules({ ...CANAL_ANSWER, summary_bn: CANAL_ANSWER.summary_bn.slice(0, 2) })).toEqual(['shape']);
    expect(rules({ title_bn: 'x', summary_bn: [], summary_en: [] })).toEqual(['shape']);
    expect(rules({ ...CANAL_ANSWER, note: 'extra' })).toEqual(['shape']);
    expect(rules('just text')).toEqual(['shape']);
  });

  it('keeps the Bangla title under 60 letters and lines within their limits', () => {
    expect(rules(edit((a) => (a.title_bn = `${a.title_bn} ${a.title_bn} ${a.title_bn}`)))).toContain('length');
    expect(rules(edit((a) => (a.summary_bn[0] = 'খাল।')))).toContain('length');
    expect(rules(edit((a) => (a.summary_en[2] = `${a.summary_en[2]} ${a.summary_en[2]}`)))).toContain('length');
    expect(rules(edit((a) => (a.summary_bn[1] = '')))).toContain('length');
  });

  it('wants Bangla in Bangla script and English without Bangla', () => {
    expect(rules(edit((a) => (a.title_bn = 'Repair of the I3 canal dyke at Bera')))).toContain('script');
    expect(rules(edit((a) => (a.summary_en[0] = 'পাবনার বেড়ায় খাল মেরামত হবে.')))).toContain('script');
  });

  it('wants Bangla digits in Bangla text, except inside a name or code in English letters', () => {
    expect(rules(edit((a) => (a.summary_bn[1] = 'টাকা দিচ্ছে বাংলাদেশ পানি উন্নয়ন বোর্ড; আনুমানিক খরচ প্রায় 8 লাখ টাকা।')))).toContain('digits');
    // "I3" is a code as published: its digit may stay as it is.
    expect(rules(edit((a) => (a.title_bn = 'বেড়ায় I3 প্রধান সেচ খালের বাঁধ মেরামত')))).toEqual([]);
  });

  it('refuses numbers that are not in the fact sheet, in either language', () => {
    expect(rules(edit((a) => (a.summary_bn[0] = a.summary_bn[0].replace('১৬০', '২০০'))))).toContain('number');
    expect(rules(edit((a) => (a.summary_en[0] = a.summary_en[0].replace('160 m', '300 m'))))).toContain('number');
    // A duration the model worked out itself is new, even when its number happens to be in the sheet ("I3").
    expect(rules(edit((a) => (a.summary_bn[2] = 'ঠিকাদার এখনো ঠিক হয়নি; কাজটি ৯ মাসে শেষ হওয়ার কথা।')))).toContain('number');
    expect(rules(edit((a) => (a.summary_bn[2] = 'ঠিকাদার এখনো ঠিক হয়নি; কাজটি ৩ মাসে শেষ হওয়ার কথা।')))).toContain('number');
    expect(rules(edit((a) => (a.summary_en[2] = 'No contractor has been chosen yet; the work should take 3 months.')))).toContain('number');
  });

  it('refuses a date that is not in the sheet, even when its day and year are', () => {
    expect(rules(edit((a) => (a.summary_bn[2] = a.summary_bn[2].replace('৩১ মার্চ ২০২৭', '৩১ মে ২০২৭'))))).toContain('date');
    expect(rules(edit((a) => (a.summary_en[2] = a.summary_en[2].replace('31 March 2027', 'March 31, 2026'))))).toContain('date');
  });

  it('refuses an amount in the wrong unit, and million or billion', () => {
    expect(rules(edit((a) => (a.summary_bn[1] = 'টাকা দিচ্ছে বাংলাদেশ পানি উন্নয়ন বোর্ড; আনুমানিক খরচ প্রায় ৮ কোটি টাকা।')))).toContain('money');
    expect(rules(edit((a) => (a.summary_en[1] = 'The board is paying; the estimated cost is about Tk 0.8 million.')))).toContain('money');
    // The exact amount is fine too.
    expect(rules(edit((a) => (a.summary_bn[1] = 'টাকা দিচ্ছে বাংলাদেশ পানি উন্নয়ন বোর্ড; আনুমানিক খরচ ৮,০০,০০০ টাকা।')))).toEqual([]);
  });

  it('refuses names the sheet does not give: an English word in Bangla, a capitalised name in English', () => {
    expect(rules(edit((a) => (a.summary_bn[2] = 'কাজটি পেয়েছে Rahman Enterprise; কাজ শেষ হওয়ার কথা ৩১ মার্চ ২০২৭।')))).toContain('name');
    expect(rules(edit((a) => (a.summary_en[2] = 'The work went to Rahman Enterprise and is planned to finish by 31 March 2027.')))).toContain('name');
    // Names written as published are fine.
    expect(rules(edit((a) => (a.summary_bn[1] = 'টাকা দিচ্ছে বাংলাদেশ পানি উন্নয়ন বোর্ড (Bera WD Division); আনুমানিক খরচ প্রায় ৮ লাখ টাকা।')))).toEqual([]);
  });

  it('refuses a place the sheet does not name, with any Bangla ending', () => {
    expect(rules(edit((a) => (a.summary_bn[0] = a.summary_bn[0].replace('পাবনার বেড়ায়', 'গাজীপুরের বেড়ায়'))))).toContain('place');
    expect(rules(edit((a) => (a.summary_bn[0] = a.summary_bn[0].replace('পাবনার', 'সুজানগরে'))))).toContain('place');
  });

  it('refuses judging and guessing words', () => {
    expect(rules(edit((a) => (a.summary_bn[0] = `${a.summary_bn[0].slice(0, -1)}, এতে এলাকার মানুষ উপকৃত হবে।`)))).toContain('guess');
    expect(rules(edit((a) => (a.summary_bn[1] = 'টাকা দিচ্ছে বাংলাদেশ পানি উন্নয়ন বোর্ড; খরচ প্রায় ৮ লাখ টাকা, যা গুরুত্বপূর্ণ।')))).toContain('judgement');
    expect(rules(edit((a) => (a.summary_en[0] = 'The dyke will probably be repaired at Bera, Pabna.')))).toContain('guess');
    expect(rules(edit((a) => (a.summary_en[1] = 'The estimated cost of Tk 8 lakh looks excessive.')))).toContain('judgement');
  });

  it('refuses markdown, list marks and lines without a full stop', () => {
    expect(rules(edit((a) => (a.summary_bn[0] = `- ${a.summary_bn[0]}`)))).toContain('format');
    expect(rules(edit((a) => (a.summary_en[0] = `**${a.summary_en[0]}**`)))).toContain('format');
    expect(rules(edit((a) => (a.summary_bn[1] = a.summary_bn[1].slice(0, -1))))).toContain('format');
  });

  it('trims what it stores', () => {
    const r = validateAnswer(edit((a) => (a.title_en = `  ${a.title_en}  `)), CANAL_SHEET);
    expect(r.ok && r.answer.title_en).toBe(CANAL_ANSWER.title_en);
  });
});

describe('numberTokens', () => {
  it('reads Bangla digits, grouping, decimals, codes and ranges', () => {
    expect(numberTokens('৬,২১,২৪,০০০ টাকা')).toEqual(['62124000']);
    expect(numberTokens('Tk 1,234,567')).toEqual(['1234567']);
    expect(numberTokens('১.৫০০ থেকে ৫.৫ কিমি')).toEqual(['1.5', '5.5']);
    expect(numberTokens('Zone-05, 2026-27, ward 1,2,3')).toEqual(['5', '2026', '27', '1', '2', '3']);
    expect(numberTokens('160.00m and 2.0')).toEqual(['160', '2']);
  });
});

describe('datesIn', () => {
  it('finds dates in both languages and the shapes the sources write', () => {
    expect(datesIn('বন্ধ হবে ১০ ডিসেম্বর ২০২৬, বিকাল ৩:০০').dates).toEqual(['2026-12-10']);
    expect(datesIn('until 3:00 pm on 6 January 2027').dates).toEqual(['2027-01-06']);
    expect(datesIn('by March 31, 2027').dates).toEqual(['2027-03-31']);
    expect(datesIn('(01 January/2027 to 31 March/2027)').dates).toEqual(['2027-01-01', '2027-03-31']);
    expect(datesIn('১লা জানুয়ারি ২০২৭').dates).toEqual(['2027-01-01']);
    expect(datesIn('জুন ২০২৭ নাগাদ')).toEqual({ dates: [], months: ['2027-06'] });
  });
});

describe('moneyIn', () => {
  it('reads amounts with their unit and how exactly they are written', () => {
    const [m] = moneyIn('প্রায় ৬.২ কোটি টাকা', 'bn');
    expect(m.taka).toBe(62_000_000);
    expect(m.tolerance).toBeCloseTo(500_000.01);
    expect(moneyIn('Tk 6,21,24,000', 'en')[0].taka).toBe(62_124_000);
    expect(moneyIn('about Tk 18.5 lakh', 'en')[0].taka).toBe(1_850_000);
    expect(moneyIn('৳ ২.৩ কোটি', 'bn')[0].taka).toBe(23_000_000);
    // A date or a count is not money.
    expect(moneyIn('১২ জানুয়ারি ২০২৭, ৭টি ড্রেন', 'bn')).toEqual([]);
    expect(moneyIn('7 U-drains on 12 January 2027', 'en')).toEqual([]);
  });
});

describe('script and length helpers', () => {
  it('measures the Bangla share of letters', () => {
    expect(banglaShare('রাস্তা মেরামত')).toBe(1);
    expect(banglaShare('road')).toBe(0);
    expect(banglaShare('৳ ১২')).toBe(1);
    expect(banglaShare('কাজ Rahman')).toBeCloseTo(3 / 9, 1);
  });
  it('counts letters as people see them', () => {
    expect(graphemeCount('ক্ষ')).toBeLessThanOrEqual(2);
    expect(graphemeCount('abc')).toBe(3);
  });
});

describe('places and spellings', () => {
  it('finds gazetteer places with their endings', () => {
    expect(placesNamed('পাবনার বেড়ায় খাল', SMALL_GAZETTEER)).toEqual(['পাবনা', 'বেড়া'.normalize('NFC')]);
    expect(placesNamed('৬ নম্বর দোল্লাই নবাবপুর ইউনিয়নে', SMALL_GAZETTEER)).toEqual(['দোল্লাই নবাবপুর'.normalize('NFC')]);
    expect(placesNamed('কোনো জায়গার নাম নেই', SMALL_GAZETTEER)).toEqual([]);
  });
  it('accepts English spellings that differ a little', () => {
    expect(editDistance('kobakhali', 'kabakhali')).toBe(1);
    expect(nameAmongWords('dollai nowabab pur', ['at', '6', 'no', 'dollai', 'nowabpur', 'union'])).toBe(true);
    expect(nameAmongWords('kabakhali', ['kobakhali', 'union'])).toBe(true);
    expect(nameAmongWords('dhaka', ['chattogram', 'district'])).toBe(false);
  });
});
