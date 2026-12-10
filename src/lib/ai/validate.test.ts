import { describe, expect, it } from 'vitest';
import type { FactSheet } from './facts';
import { CANAL_ANSWER, CANAL_SHEET, SMALL_GAZETTEER } from './test-fixtures';
import {
  banglaShare,
  clausesOf,
  datesIn,
  describeProblems,
  editDistance,
  graphemeCount,
  moneyIn,
  nameAmongWords,
  numberTokens,
  numberWordsToDigits,
  placesNamed,
  storeysIn,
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

// Review round 1 (9 Dec 2026): for an open tender with no amount published, these false answers
// were accepted. Each must now be refused.
describe('claims the fact sheet does not make', () => {
  const with_ = (field: 'summary_bn' | 'summary_en', line: string) =>
    rules(
      edit((a) => {
        a[field][2] = line;
      }),
    );
  it('refuses a stage or status the sheet does not have', () => {
    expect(with_('summary_bn', 'কাজটি ইতিমধ্যে শেষ হয়ে গেছে, আর বেড়ার খালের বাঁধ এখন ঠিক আছে বলে জানা গেছে।')).toContain('claim');
    expect(with_('summary_en', 'The work has already been finished and the dyke at Bera stands repaired again.')).toContain('claim');
    expect(with_('summary_bn', 'দরপত্রটি বাতিল করা হয়েছে, তাই বেড়ার খালের বাঁধ মেরামতের কাজ এখন আর হবে না।')).toContain('claim');
    expect(with_('summary_en', 'A contract has been signed with a firm to repair the dyke of the canal at Bera.')).toContain('claim');
    expect(with_('summary_en', 'The work is late, and the dyke of the I3 canal at Bera is still waiting for repair.')).toContain('claim');
    expect(with_('summary_bn', 'মাত্র একটি প্রতিষ্ঠান দর দিয়েছে; বেড়ার খালের বাঁধ মেরামতের টেন্ডার জমা চলছে এখনো।')).toContain('claim');
  });
  it('refuses an exact site for a work known only by its district', () => {
    expect(with_('summary_bn', 'কাজের সঠিক জায়গা ম্যাপে চিহ্নিত আছে, বেড়ার আই-৩ প্রধান সেচ খালের বাম পাড়ে।')).toContain('claim');
  });
  it('refuses people and firms named in Bangla letters that the sheet does not name', () => {
    expect(with_('summary_bn', 'কাজটি পেতে পারে মেসার্স করিম ট্রেডার্স, বেড়ার একটি পরিচিত ঠিকাদারি প্রতিষ্ঠান।')).toContain('name');
    expect(with_('summary_bn', 'দায়িত্বে আছেন নির্বাহী প্রকৌশলী মোহাম্মদ রহিম উদ্দিন, বেড়া পানি উন্নয়ন বিভাগে।')).toContain('name');
  });
  it('checks numbers written in words like numbers in digits', () => {
    expect(with_('summary_bn', 'খরচ ধরা হয়েছে প্রায় দশ লাখ টাকা, যা দেবে বাংলাদেশ পানি উন্নয়ন বোর্ড, সরকারি টাকায়।')).toContain('money');
    expect(with_('summary_en', 'Ten new guard rooms will be built beside the dyke of the I3 canal at Bera, Pabna.')).toContain('number');
    expect(numberWordsToDigits('দুটি ভবন আর পাঁচজন শ্রমিক, বিশেষ কাজ', 'bn')).toBe('2 ভবন আর 5 শ্রমিক, বিশেষ কাজ');
    expect(numberWordsToDigits('a tender for ten rooms, one of them', 'en')).toBe('a tender for 10 rooms, one of them');
  });
  it('lets a denial or a doubt stand', () => {
    // (on the first line: the Bangla stage line has only the sheet's and the template's words, round 5)
    expect(rules(edit((a) => (a.summary_bn[0] = 'কাজের সঠিক জায়গা প্রকাশিত হয়নি; জানা যায় শুধু এটি পাবনার বেড়ায়, আই-৩ খালে।')))).toEqual([]);
    // (on the first line: since round 6 the stage line has only the words of its job)
    expect(rules(edit((a) => (a.summary_en[0] = 'The exact site is not published; the work is on the I3 canal at Bera, Pabna.')))).toEqual([]);
  });
});

// Review round 2 (9 Dec 2026): the round-1 lists named only the phrasings they were shown, and
// every paraphrase of these passed for an open tender. The check now reads status families.
describe('paraphrased claims, names, numbers and judgements (round 2)', () => {
  const line = (field: 'summary_bn' | 'summary_en', i: 0 | 1 | 2, text: string) =>
    rules(
      edit((a) => {
        a[field][i] = text;
      }),
    );
  it.each([
    ['summary_en', 'Construction is complete and the building is now in use by the board.'],
    ['summary_en', 'The finished dyke was handed over to the board.'],
    ['summary_en', 'Work started on site soon after the tender, and builders are there now.'],
    ['summary_en', 'The job went to a local firm, which is building it now.'],
    ['summary_en', 'Work has stopped halfway and the site has been abandoned.'],
    ['summary_en', 'The work was not finished on time and is still not done.'],
    ['summary_en', 'No other firm competed for this work; one offer came in.'],
    ['summary_bn', 'নির্মাণ শেষ, বাঁধটি এখন ব্যবহার হচ্ছে।'],
    ['summary_bn', 'বাঁধটি মেরামত করে বোর্ডের কাছে হস্তান্তর করা হয়েছে।'],
    ['summary_bn', 'ঠিকাদার নিয়োগ হয়েছে, তিনি এখন কাজ করছেন।'],
    ['summary_bn', 'কাজ অর্ধেক হয়ে বন্ধ আছে, ঠিকাদার চলে গেছেন।'],
    ['summary_bn', 'নির্ধারিত সময়ে কাজটি শেষ হয়নি, এখনো চলছে।'],
    ['summary_bn', 'এই কাজের জন্য একটিমাত্র প্রস্তাব জমা পড়ে।'],
  ] as const)('refuses a status the sheet does not have: %s "%s"', (field, text) => {
    expect(line(field, 2, text)).toContain('claim');
  });
  it('refuses an exact site for a work known only by its district', () => {
    expect(line('summary_en', 0, 'A 160 m stretch of the dyke right next to the main gate will be repaired at Bera, Pabna.')).toContain('claim');
    expect(line('summary_bn', 0, 'পাবনার বেড়ায় প্রধান ফটকের ঠিক পাশে বাঁধের ১৬০ মিটার অংশ মেরামত করা হবে।')).toContain('claim');
  });
  it('refuses names without the old markers', () => {
    expect(line('summary_bn', 2, 'কাজটি তদারকি করবেন উপজেলা প্রকৌশলী আব্দুল করিম।')).toContain('name');
    expect(line('summary_bn', 2, 'কাজটি করবে রহমান অ্যান্ড সন্স নামের প্রতিষ্ঠান।')).toContain('name');
    expect(line('summary_en', 2, 'the builder rahman and sons will do the work for the board.')).toContain('name');
  });
  it('refuses numbers in fraction words, every Bangla number word, rough counts and relative dates', () => {
    expect(line('summary_bn', 1, 'এই কাজে খরচ ধরা হয়েছে দেড় কোটি টাকা, সরকারি টাকায়।')).toContain('money');
    expect(line('summary_bn', 0, 'বেড়ার আড়াই হাজার কৃষকের জন্য খালের বাঁধ মেরামত হবে।')).toContain('number');
    expect(line('summary_bn', 0, 'বেড়ায় শতাধিক কৃষকের জন্য খালের বাঁধ মেরামত হবে।')).toContain('number');
    expect(line('summary_bn', 2, 'কাজটি একুশ দিনের মধ্যে শেষ করতে হবে।')).toContain('number');
    expect(line('summary_en', 2, 'The work must be done within twenty-one days of signing.')).toContain('number');
    expect(line('summary_en', 1, 'The board is paying with government money, about half a crore taka.')).toContain('money');
    expect(line('summary_en', 2, 'The tender was published last March and closes soon.')).toContain('date');
    expect(line('summary_bn', 2, 'গত বছর টেন্ডার প্রকাশ করা হয়েছিল।')).toContain('date');
    expect(numberWordsToDigits('সাড়ে তিন কোটি আর পৌনে দুই লাখ', 'bn')).toBe('3.5 কোটি আর 1.75 লাখ');
  });
  it('refuses judging and promising paraphrases', () => {
    expect(line('summary_en', 1, 'The board is paying with government money; many say the price is too high.')).toContain('judgement');
    expect(line('summary_en', 2, 'Some details of this tender are questionable.')).toContain('judgement');
    expect(line('summary_bn', 2, 'এই টেন্ডারের দাম অস্বাভাবিক বেশি।')).toContain('judgement');
    expect(line('summary_bn', 2, 'এতে এলাকার মানুষের জীবনের উন্নতি হবে।')).toContain('guess');
    expect(line('summary_en', 2, 'Residents will gain a safer dyke once this is repaired.')).toContain('guess');
  });
  it('keeps the plan and the denial: the prompt’s own lines', () => {
    expect(line('summary_en', 2, 'No contractor has been chosen yet; tenders can be submitted until 12:00 pm on 21 December 2026, and the work is planned to finish by 31 March 2027.')).toEqual([]);
    // (another work's line: its words are not this sheet's, so only the claim is looked at)
    expect(line('summary_en', 0, 'Furniture will be made and supplied for the board at Bera, Pabna.')).not.toContain('claim');
    expect(line('summary_bn', 2, 'ঠিকাদার এখনো ঠিক হয়নি; টেন্ডার জমা দেওয়া যাবে ২১ ডিসেম্বর ২০২৬, দুপুর ১২:০০ পর্যন্ত, আর কাজ শেষ হওয়ার কথা ৩১ মার্চ ২০২৭।')).toEqual([]);
  });
  it('splits a line into clauses at a new statement, not inside "made and supplied"', () => {
    expect(clausesOf('Furniture will be made and supplied for the school.', 'en')).toEqual(['Furniture will be made and supplied for the school.']);
    expect(clausesOf('No contractor has been chosen yet and work has started.', 'en')).toEqual(['No contractor has been chosen yet', 'and work has started.']);
  });
  // Review round 3 (9 Dec 2026): 24 of 35 paraphrases passed on an open tender.
  it('round 3: a plan or denial word clears a claim only when it governs it', () => {
    expect(line('summary_en', 2, 'Construction began in October and is due to finish by 31 March 2027.')).toContain('claim');
    expect(line('summary_en', 2, 'The dyke was repaired earlier than planned.')).toContain('claim');
    expect(line('summary_en', 2, 'The work is finished and not a single complaint was made about it.')).toContain('claim');
    expect(line('summary_bn', 2, 'ভিত্তির কাজ শুরু হয়েছে জুন পর্যন্ত চলবে।')).toContain('claim');
    // still allowed: the plan or denial governs
    expect(line('summary_en', 2, 'A firm will be chosen after the tender closes on 21 December 2026.')).toEqual([]);
    expect(line('summary_en', 2, 'Whether the work has started is not published.')).toEqual([]);
    expect(line('summary_bn', 2, 'কাজ শুরু হয়েছে কি না, তা প্রকাশিত হয়নি।')).toEqual([]);
  });
  it('round 3: finished, under way, contractor, bids and late in other words', () => {
    for (const [field, i, text] of [
      ['summary_en', 2, 'The dyke is ready and now stands along the canal.'],
      ['summary_en', 2, 'A new dyke was erected along the canal.'],
      ['summary_bn', 2, 'বাঁধটি তৈরি হয়ে গেছে।'],
      ['summary_bn', 2, 'বাঁধটি এখন চালু আছে।'],
      ['summary_bn', 2, 'বাঁধটি এখন প্রস্তুত।'],
      ['summary_en', 2, 'Crews are on the ground and the base is poured.'],
      ['summary_bn', 2, 'বাঁধের ভিত্তির ঢালাই দেওয়া হয়েছে।'],
      ['summary_bn', 2, 'কাজটি দেওয়া হয়েছে স্থানীয় একটি প্রতিষ্ঠানকে।'],
      ['summary_en', 2, 'Only one tender was received for this work.'],
      ['summary_bn', 2, 'এই কাজে শুধু একটি দরপত্রই এসেছে।'],
      ['summary_bn', 2, 'কাজের সময়সীমা পার হয়ে গেছে।'],
      ['summary_en', 2, 'The deadline has already passed for this work.'],
      ['summary_bn', 0, 'বেড়ায় আই-৩ খালের উত্তর পাশে বাঁধ মেরামত হবে।'],
      ['summary_en', 0, 'The dyke at the north corner of the I3 canal at Bera will be repaired.'],
    ] as const) {
      expect(line(field, i, text), text).toContain('claim');
    }
  });
  it('round 3: names without the old markers, counts in words, size, purpose', () => {
    expect(line('summary_bn', 2, 'কাজটি দেখছেন নির্বাহী প্রকৌশলী শফিকুল ইসলাম।')).toContain('name');
    expect(line('summary_bn', 2, 'কাজটি করবে সালেহা বিল্ডটেক।')).toContain('name');
    expect(line('summary_en', 0, 'A dyke for a couple of villages will be repaired at Bera, Pabna, for a couple of farmers.')).toContain('number');
    expect(line('summary_bn', 0, 'বেড়ায় দুজন কৃষকের জন্য খালের বাঁধ মেরামত হবে।')).toContain('number');
    expect(line('summary_en', 1, 'The board pays a huge sum of government money for it.')).toContain('judgement');
    expect(line('summary_en', 0, 'A much-needed dyke will be repaired at Bera, Pabna.')).toContain('judgement');
    expect(line('summary_en', 1, 'The board pays with government money, double the usual price.')).toContain('judgement');
    expect(line('summary_bn', 1, 'সরকারি টাকায় খরচ হচ্ছে সাধারণের দ্বিগুণ।')).not.toEqual([]);
    expect(line('summary_bn', 0, 'দীর্ঘদিনের দাবি মেনে বেড়ায় খালের বাঁধ মেরামত হবে।')).toContain('judgement');
    expect(line('summary_bn', 0, 'বেড়ায় বন্যা ঠেকাতে খালের বাঁধ মেরামত হবে।')).toContain('guess');
    expect(line('summary_en', 0, 'The dyke at Bera, Pabna will be repaired to prevent floods.')).toContain('guess');
  });
});

// Review round 4 (10 Dec 2026): 9 of 38 new paraphrases passed on an open tender and 7 of 12 on a
// finished work. English lines are now made only of the sheet's words and the template's
// (./grounding.ts); progress, "still"/"not yet" on a finished work, finishing early and the state
// of the thing built are families of their own. Each case below is new wording, not the review's.
describe('round 4: words the sheet and the template do not have, and new families', () => {
  const line = (field: 'summary_bn' | 'summary_en', i: 0 | 1 | 2, text: string) =>
    rules(
      edit((a) => {
        a[field][i] = text;
      }),
    );
  const completed = { ...CANAL_SHEET, stage: { key: 'completed', bn: 'শেষ', en: 'Completed' } } as typeof CANAL_SHEET;
  const onCompleted = (field: 'summary_bn' | 'summary_en', text: string) =>
    validateAnswer(edit((a) => (a[field][2] = text)), completed).ok ? [] : (validateAnswer(edit((a) => (a[field][2] = text)), completed) as { problems: { rule: string }[] }).problems.map((p) => p.rule);

  it.each([
    'Farmers already walk along the repaired dyke every evening.',
    'The canal dyke is said to be the oldest in Pabna.',
    'Only the paint is left to do on the dyke.',
    'A dozen labourers live in a camp beside the canal.',
  ])('refuses an English line with words of its own: %s', (text) => {
    expect(line('summary_en', 2, text)).toContain('grounding');
  });

  it('refuses progress, state and finishing early', () => {
    expect(line('summary_en', 2, 'The dyke is partly repaired.')).toContain('claim');
    expect(line('summary_bn', 2, 'বাঁধের বেশিরভাগ মেরামত হয়ে গেছে।')).toContain('claim');
    expect(line('summary_bn', 2, 'বাঁধের অনেক জায়গায় ফাটল দেখা দিয়েছে।')).toContain('claim');
    expect(line('summary_en', 2, 'The dyke leaks in two places.')).not.toEqual([]);
    expect(onCompleted('summary_en', 'The dyke was repaired earlier than planned.')).toContain('claim');
  });

  it('refuses "still" and "not yet" on a finished work, and keeps them on an open tender', () => {
    expect(onCompleted('summary_bn', 'বাঁধের কাজ এখনও কিছুটা বাকি আছে।')).toContain('claim');
    expect(onCompleted('summary_en', 'The firm remains on the dyke, still at work.')).toContain('claim');
    expect(line('summary_en', 2, 'No contractor has been chosen yet; tenders can be submitted until 12:00 pm on 21 December 2026.')).toEqual([]);
  });

  it('refuses a gate as a site and a feeling as a purpose in Bangla', () => {
    expect(line('summary_bn', 0, 'বেড়ার আই-৩ খালের প্রবেশপথে বাঁধ মেরামত হবে।')).toContain('claim');
    expect(line('summary_bn', 0, 'বেড়ায় খালের বাঁধ মেরামত হবে, গ্রামবাসী নিরাপদ থাকবে।')).toContain('guess');
  });
});

// Review round 5 (10 Dec 2026): lines made only of allowed words could still deny the stage, close
// an open tender, invent a loan or a payer, or add things the title does not have.
describe('round 5: the stage denied, who pays, and things the title does not have', () => {
  const DONE: typeof CANAL_SHEET = {
    ...CANAL_SHEET,
    stage: { key: 'completed', bn: 'কাজ শেষ', en: 'Completed' },
    buyer: {
      ...CANAL_SHEET.buyer,
      funding: { as_published: 'Government, Aid or Grant', bn: 'সরকারি টাকা ও বিদেশি ঋণ বা অনুদান', en: 'government money and foreign aid or grant' },
      development_partner: 'World Bank',
    },
    firm: 'M/S Bhati Bangla Enterprise',
    dates: [
      ...CANAL_SHEET.dates,
      { kind: 'finished', label: { bn: 'কাজ শেষ হয়েছে', en: 'Finished' }, date: '2027-03-20', text: { bn: '২০ মার্চ ২০২৭', en: '20 March 2027' } },
    ],
  };
  const DONE_ANSWER: Answer = {
    ...CANAL_ANSWER,
    summary_bn: [
      CANAL_ANSWER.summary_bn[0].replace('করা হবে', 'করা হয়েছে'),
      'টাকা দিয়েছে বাংলাদেশ পানি উন্নয়ন বোর্ড, সরকারি টাকা আর World Bank-এর ঋণ বা অনুদানে; আনুমানিক খরচ ছিল প্রায় ৮ লাখ টাকা।',
      'কাজটি করেছে M/S Bhati Bangla Enterprise; কাজ শেষ হয়েছে ২০ মার্চ ২০২৭।',
    ],
    summary_en: [
      CANAL_ANSWER.summary_en[0].replace('will be repaired and maintained', 'was repaired and maintained'),
      'The Bangladesh Water Development Board paid with government money and World Bank aid or grant; the estimated cost was about Tk 8 lakh.',
      'M/S Bhati Bangla Enterprise did the work; it was finished on 20 March 2027.',
    ],
  };
  const check = (sheet: typeof CANAL_SHEET, base: Answer, change: (a: Answer) => void) => {
    const a = structuredClone(base);
    change(a);
    const r = validateAnswer(a, sheet, { gazetteer: SMALL_GAZETTEER });
    return r.ok ? [] : r.problems.map((p) => p.rule);
  };
  const done = (change: (a: Answer) => void) => check(DONE, DONE_ANSWER, change);
  const open = (change: (a: Answer) => void) => check(CANAL_SHEET, CANAL_ANSWER, change);

  it('accepts a plain answer for a finished work paid with government money and World Bank aid', () => {
    expect(done(() => {})).toEqual([]);
  });

  it.each([
    'M/S Bhati Bangla Enterprise has the contract; the work has not started.',
    'M/S Bhati Bangla Enterprise did the work; it is not finished.',
    'M/S Bhati Bangla Enterprise has not finished the work yet; it was due on 31 March 2027.',
    'M/S Bhati Bangla Enterprise did the work; it was finished after the planned date.',
    'No contractor has been chosen yet; the work was finished on 20 March 2027.',
  ])('refuses, on a finished work: %s', (line) => {
    expect(done((a) => (a.summary_en[2] = line))).toContain('claim');
  });

  it('refuses "কাজ শেষ হয়নি" and "শুরু হয়নি" on a finished work', () => {
    expect(done((a) => (a.summary_bn[2] = 'কাজটি করেছে M/S Bhati Bangla Enterprise; কাজ শেষ হয়নি।'))).toContain('claim');
    expect(done((a) => (a.summary_bn[2] = 'কাজটি M/S Bhati Bangla Enterprise পেয়েছে; কাজ শুরু হয়নি।'))).toContain('claim');
  });

  it('refuses a tender closed while it is open, and keeps "can be submitted until"', () => {
    expect(open((a) => (a.summary_en[2] = 'Tenders closed at 12:00 pm on 21 December 2026; no contractor has been chosen yet.'))).toContain('claim');
    expect(open((a) => (a.summary_en[2] = 'The tender closed; no contractor has been chosen yet.'))).toContain('claim');
    expect(open((a) => (a.summary_bn[2] = 'টেন্ডার জমা শেষ হয়ে গেছে; ঠিকাদার এখনো ঠিক হয়নি।'))).toContain('claim');
    expect(open(() => {})).toEqual([]);
  });

  it('refuses a loan, a lender or a sole payer the sheet does not give', () => {
    expect(open((a) => (a.summary_en[1] = 'The Bangladesh Water Development Board is paying with a loan; the estimated cost is about Tk 8 lakh.'))).toContain('claim');
    expect(open((a) => (a.summary_bn[1] = 'টাকা দিচ্ছে বাংলাদেশ পানি উন্নয়ন বোর্ড, বিশ্বব্যাংকের ঋণে; আনুমানিক খরচ প্রায় ৮ লাখ টাকা।'))).toContain('claim');
    expect(done((a) => (a.summary_en[1] = 'The World Bank paid for the work; the estimated cost was about Tk 8 lakh.'))).toContain('claim');
    expect(done((a) => (a.summary_bn[1] = 'পুরো টাকা দিয়েছে World Bank; আনুমানিক খরচ ছিল প্রায় ৮ লাখ টাকা।'))).toContain('claim');
    expect(done((a) => (a.summary_en[1] = 'The Bangladesh Water Development Board paid with a World Bank loan; the estimated cost was about Tk 8 lakh.'))).toContain('claim');
  });

  it('refuses Bangla words in the money and stage lines that neither the sheet nor the template has', () => {
    expect(open((a) => (a.summary_bn[1] = 'টাকা দিচ্ছে বাংলাদেশ পানি উন্নয়ন বোর্ড, সরকারি টাকায়, এলাকাবাসীর অনুরোধে; আনুমানিক খরচ প্রায় ৮ লাখ টাকা।'))).toContain('grounding');
    expect(open((a) => (a.summary_bn[2] = 'ঠিকাদার এখনো ঠিক হয়নি; টেন্ডার জমা দেওয়া যাবে ২১ ডিসেম্বর ২০২৬, দুপুর ১২:০০ পর্যন্ত, বর্ষার আগেই কাজ শেষ হওয়ার কথা।'))).toContain('grounding');
  });

  it('refuses things, places, floors and reasons the title does not give', () => {
    const first = (line: string) => open((a) => (a.summary_bn[0] = line));
    expect(first('পাবনার বেড়ায় সিসি ক্যামেরাসহ আই-৩ সেচ খালের বাঁধ মেরামত হবে।')).toContain('claim');
    expect(first('পাবনার বেড়ায় মসজিদের কাছে আই-৩ সেচ খালের বাঁধ মেরামত হবে।')).toContain('claim');
    expect(first('পাবনার বেড়ার একটি গ্রামে আই-৩ সেচ খালের বাঁধ মেরামত হবে।')).toContain('claim');
    expect(first('পাবনার বেড়ায় আই-৩ সেচ খালের পাশে একটি দোতলা ঘর তৈরি হবে।')).toContain('claim');
    expect(first('কৃষকদের দাবিতে পাবনার বেড়ায় আই-৩ সেচ খালের বাঁধ মেরামত হবে।')).toContain('guess');
    expect(done((a) => (a.summary_bn[0] = 'পাবনার বেড়ায় আই-৩ সেচ খালের বাঁধ মেরামত হয়েছে, তবে এর একপাশ দেবে গেছে।'))).toContain('claim');
  });

  it.each([
    ['A guard room will be built near the mosque on the I3 canal at Bera, Pabna.', 'claim'],
    ['A new building will be built in a village on the I3 canal at Bera, Pabna.', 'grounding'],
    ['The old dyke of the I3 canal at Bera, Pabna will be removed.', 'grounding'],
  ])('refuses in English: %s', (line, rule) => {
    expect(open((a) => (a.summary_en[0] = line))).toContain(rule);
  });
});

// Review round 6 (10 Dec 2026): titles not grounded against the work, counts and "new" from the
// template, a payer the sheet does not have, an open tender that "can no longer" be submitted,
// a date given the wrong role, lines 2 and 3 saying more than their job, and Bangla context
// (weather, use, rivers, politicians) on the first line.
describe('round 6: the work itself, the payer, the stage line and Bangla context', () => {
  const open = (change: (a: Answer) => void) => {
    const a = structuredClone(CANAL_ANSWER);
    change(a);
    const r = validateAnswer(a, CANAL_SHEET, { gazetteer: SMALL_GAZETTEER });
    return r.ok ? [] : r.problems.map((p) => p.rule);
  };

  it.each([
    ['title_en', 'Two bridges at Bera', ['claim', 'number']],
    ['title_en', 'New school at Bera', ['claim']],
    ['title_bn', 'বেড়ায় দুটি সেতু নির্মাণ', ['claim', 'number']],
    ['title_bn', 'বেড়ায় নতুন স্কুল ভবন', ['claim']],
  ] as const)('refuses a title naming what the work is not: %s %s', (field, title, want) => {
    const got = open((a) => (a[field] = title));
    for (const rule of want) expect(got).toContain(rule);
  });

  it.each([
    ['en', 'Two dykes of the I3 main irrigation canal at Bera, Pabna will be repaired.', 'number'],
    ['en', 'A new dyke of the I3 main irrigation canal will be built at Bera, Pabna.', 'claim'],
    ['bn', 'পাবনার বেড়ায় আই-৩ প্রধান সেচ খালের দুটি বাঁধ মেরামত হবে।', 'number'],
    ['bn', 'পাবনার বেড়ায় আই-৩ প্রধান সেচ খালে নতুন একটি বাঁধ তৈরি হবে।', 'claim'],
    ['bn', 'পাবনার বেড়ায় আই-৩ প্রধান সেচ খালের বাঁধ মেরামত হবে; বর্ষায় বাঁধটি পানিতে ডুবে যায়।', 'claim'],
    ['bn', 'পাবনার বেড়ায় আই-৩ প্রধান সেচ খালের বাঁধ মেরামত হবে; এটি প্রধানমন্ত্রীর উপহার।', 'claim'],
    ['bn', 'স্থানীয় সংসদ সদস্যের উদ্যোগে পাবনার বেড়ায় আই-৩ প্রধান সেচ খালের বাঁধ মেরামত হবে।', 'claim'],
    ['bn', 'পাবনার বেড়ায় নদীর পাড়ে আই-৩ প্রধান সেচ খালের বাঁধ মেরামত হবে।', 'claim'],
    ['bn', 'পাবনার বেড়ায় আই-৩ প্রধান সেচ খালের বাঁধ মেরামত হবে; স্কুলের ছেলেমেয়েরা এই পথে যায়।', 'claim'],
  ] as const)('refuses on line 1 (%s): %s', (lang, line, rule) => {
    expect(open((a) => (lang === 'en' ? (a.summary_en[0] = line) : (a.summary_bn[0] = line)))).toContain(rule);
  });

  it('refuses a length the sheet does not give ("এক কিলোমিটার লম্বা"), and keeps the title\'s own', () => {
    const sheet = structuredClone(CANAL_SHEET);
    sheet.what.title = 'Repair and Maintenance work of I3 main Irrigation canal of left dyke during the FY 2026-2027';
    delete sheet.what.description;
    const a = structuredClone(CANAL_ANSWER);
    a.summary_bn[0] = 'পাবনার বেড়ায় আই-৩ প্রধান সেচ খালের বাম পাড়ের বাঁধ মেরামত হবে; বাঁধটি এক কিলোমিটার লম্বা।';
    a.summary_en[0] = 'The left dyke of the I3 main irrigation canal will be repaired and maintained at Bera, Pabna.';
    const r = validateAnswer(a, sheet, { gazetteer: SMALL_GAZETTEER });
    expect(r.ok ? [] : [...new Set(r.problems.map((p) => `${p.field} ${p.rule}`))]).toEqual(['summary_bn.0 claim']);
    expect(open(() => {})).toEqual([]);
  });

  it.each([
    ['en', 1, 'The Bangladesh Water Development Board and the union are paying; the estimated cost is about Tk 8 lakh.', 'claim'],
    ['bn', 1, 'টাকা দিচ্ছে ইউনিয়ন পরিষদ; আনুমানিক খরচ প্রায় ৮ লাখ টাকা।', 'claim'],
    ['en', 1, 'The Bangladesh Water Development Board is paying with government money; the estimated cost is about Tk 8 lakh, more than the budget.', 'grounding'],
    ['en', 1, 'The Bangladesh Water Development Board is paying with government money in two parts; the estimated cost is about Tk 8 lakh.', 'grounding'],
    ['bn', 2, 'ঠিকাদার এখনো ঠিক হয়নি; টেন্ডার আর জমা দেওয়া যাবে না।', 'claim'],
    ['en', 2, 'No contractor has been chosen yet; tenders can no longer be submitted.', 'claim'],
    ['en', 2, 'The work will start on 21 December 2026 and is planned to finish by 31 March 2027.', 'date'],
    ['en', 2, 'Tenders can be submitted until 12:00 pm on 21 December 2026 and will be opened at 12:00 pm the same day.', 'grounding'],
    ['en', 2, 'The Bangladesh Water Development Board will do the work; tenders can be submitted until 12:00 pm on 21 December 2026.', 'grounding'],
    ['en', 2, 'No contractor has been chosen yet; the contract will be signed the next day.', 'grounding'],
    ['en', 2, 'No contractor has been chosen yet; the work is due on 31 March 2027 but is expected to finish before that.', 'grounding'],
  ] as const)('refuses on line %#: %s', (lang, i, line, rule) => {
    expect(open((a) => (lang === 'en' ? (a.summary_en[i] = line) : (a.summary_bn[i] = line)))).toContain(rule);
  });

  it('keeps what the sheet gives: its own count, "new" for a construction, its start date as the start', () => {
    const sheet = structuredClone(CANAL_SHEET);
    sheet.what.title = 'Construction of 2 nos. culverts on the I3 main Irrigation canal during the FY 2026-2027';
    delete sheet.what.description;
    const a = structuredClone(CANAL_ANSWER);
    a.title_en = 'Two new culverts on the I3 canal at Bera';
    a.title_bn = 'বেড়ায় আই-৩ সেচ খালে দুটি নতুন কালভার্ট';
    a.summary_en[0] = 'Two new culverts will be built on the I3 main irrigation canal at Bera, Pabna.';
    a.summary_bn[0] = 'পাবনার বেড়ায় আই-৩ প্রধান সেচ খালে দুটি নতুন কালভার্ট তৈরি হবে।';
    a.summary_en[2] = 'No contractor has been chosen yet; tenders can be submitted until 12:00 pm on 21 December 2026; the work is planned to start on 3 January 2027 and finish by 31 March 2027.';
    const r = validateAnswer(a, sheet, { gazetteer: SMALL_GAZETTEER });
    expect(r.ok ? [] : describeProblems(r.problems)).toEqual([]);
  });
});

// Review round 7 (10 Dec 2026): a Bangla Sadar the sheet does not have ("পাবনা সদর উপজেলায়"),
// "contract value" of an estimate, a kind of work the record does not say (widened, renovated,
// concrete) and an English title that says the work is done ("… opens", "Road improved").
describe('round 7: Sadar, contract value, the kind of work, done in a title', () => {
  const open = (change: (a: Answer) => void, sheet = CANAL_SHEET) => {
    const a = structuredClone(CANAL_ANSWER);
    change(a);
    const r = validateAnswer(a, sheet, { gazetteer: SMALL_GAZETTEER });
    return r.ok ? [] : r.problems.map((p) => p.rule);
  };

  it.each([
    ['summary_bn', 0, 'পাবনা সদর উপজেলায় আই-৩ প্রধান সেচ খালের বাম পাড়ের বাঁধ মেরামত ও রক্ষণাবেক্ষণ করা হবে।', 'place'],
    ['title_bn', 0, 'পাবনা সদরে সেচ খালের বাঁধ মেরামত', 'place'],
    ['summary_en', 1, 'The Bangladesh Water Development Board is paying with government money; the contract value is about Tk 8 lakh.', 'money'],
    ['summary_bn', 1, 'টাকা দিচ্ছে বাংলাদেশ পানি উন্নয়ন বোর্ড, সরকারি টাকায়; চুক্তির মূল্য প্রায় ৮ লাখ টাকা।', 'money'],
    ['summary_en', 0, 'A 160 m stretch of the left dyke of the I3 main irrigation canal will be widened and repaired at Bera, Pabna.', 'claim'],
    ['summary_en', 0, 'A 160 m stretch of the left dyke of the I3 main irrigation canal will be lined with concrete at Bera, Pabna.', 'claim'],
    ['summary_bn', 0, 'পাবনার বেড়ায় আই-৩ প্রধান সেচ খালের বাঁধের ১৬০ মিটার অংশ প্রশস্ত করে মেরামত করা হবে।', 'claim'],
    ['summary_bn', 0, 'পাবনার বেড়ায় আই-৩ প্রধান সেচ খালের বাঁধের ১৬০ মিটার অংশ কংক্রিট দিয়ে মেরামত করা হবে।', 'claim'],
    ['title_bn', 0, 'বেড়ায় সেচ খালের বাঁধ ঢালাই', 'claim'],
    ['title_en', 0, 'Widening of the I3 canal dyke at Bera', 'claim'],
    ['title_en', 0, 'I3 canal dyke at Bera repaired', 'claim'],
    ['title_en', 0, 'I3 canal dyke at Bera improved', 'claim'],
    ['title_en', 0, 'Repaired I3 canal dyke opens at Bera', 'claim'],
  ] as const)('refuses %s.%s: %s', (field, i, text, rule) => {
    expect(open((a) => (field.startsWith('title') ? ((a as Record<string, unknown>)[field] = text) : ((a[field as 'summary_bn'])[i] = text)))).toContain(rule);
  });

  it('refuses "renovated" for a new building, and allows it for a repair', () => {
    const building = structuredClone(CANAL_SHEET);
    building.what.title = 'Construction of Nurses Dormitory Building at Bera during the FY 2026-2027';
    delete building.what.description;
    // (the nature's label says "repair": not the work's own words)
    const renovated = (a: Answer) => {
      a.title_en = 'Renovation of the nurses dormitory at Bera';
      a.summary_bn[0] = 'পাবনার বেড়ায় নার্সদের ডরমিটরি ভবন সংস্কার করা হবে।';
    };
    const got = open(renovated, building);
    expect(got).toContain('claim');
    // the canal's "Repair and Maintenance" may be called renovation
    expect(open((a) => (a.title_en = 'Renovation of the I3 canal dyke at Bera'))).toEqual([]);
  });

  it('keeps what the sheet gives: its Sadar, its contract value, its own words, a planned title, "সদর দপ্তর"', () => {
    const sheet = structuredClone(CANAL_SHEET);
    sheet.what.title = 'Widening & Strengthening of the I3 canal road by RCC at Bera Sadar during the FY 2026-2027';
    delete sheet.what.description;
    sheet.money = [{ ...sheet.money[0], kind: 'contract', label: { bn: 'চুক্তির মূল্য', en: 'Contract value' } }];
    sheet.stage = { key: 'under_way', bn: 'কাজ চলছে', en: 'Under way' };
    sheet.firm = 'Bera Builders';
    const a = structuredClone(CANAL_ANSWER);
    a.title_en = 'I3 canal road at Bera to be widened';
    a.title_bn = 'বেড়া সদরে সেচ খালের রাস্তা প্রশস্ত ও ঢালাই';
    a.summary_en[1] = 'The Bangladesh Water Development Board is paying with government money; the contract value is about Tk 8 lakh.';
    a.summary_bn[1] = 'টাকা দিচ্ছে বাংলাদেশ পানি উন্নয়ন বোর্ড, সরকারি টাকায়; চুক্তির মূল্য প্রায় ৮ লাখ টাকা।';
    a.summary_bn[0] = 'পাবনার বেড়া সদরে আই-৩ সেচ খালের রাস্তা প্রশস্ত করে কংক্রিট দিয়ে তৈরি হবে।';
    a.summary_en[0] = 'The I3 canal road at Bera Sadar, Pabna, will be widened and strengthened with RCC.';
    a.summary_en[2] = 'Bera Builders will do the work; it is planned to finish by 31 March 2027.';
    a.summary_bn[2] = 'কাজটি করছে Bera Builders; কাজ শেষ হওয়ার কথা ৩১ মার্চ ২০২৭।';
    const r = validateAnswer(a, sheet, { gazetteer: SMALL_GAZETTEER });
    expect(r.ok ? [] : describeProblems(r.problems)).toEqual([]);
    // headquarters, not a Sadar
    expect(open((a) => (a.summary_bn[0] = 'পাবনার বেড়ায় পানি উন্নয়ন বোর্ডের সদর দপ্তরের আই-৩ প্রধান সেচ খালের বাঁধ মেরামত ও রক্ষণাবেক্ষণ করা হবে।'))).not.toContain('place');
  });
});

// Review round 8 (10 Dec 2026), on a single-storey school building with a four-storey foundation
// (C-2724993, under way: planned start 2 August 2026, contract signed 1 December 2026): a
// four-storey building, "work started on" the planned start, Bangla parts the work does not have
// (লিফট, বিজ্ঞানাগার, সীমানা প্রাচীর, কার্পেটিং, ইট), "(6-class room)", a firm's name made of the
// sheet's words, "of Gazipur" after the firm and "Government" put into the school's name.
describe('round 8: storeys, a start said as fact, Bangla parts, room counts, firms', () => {
  const SCHOOL: FactSheet = {
    ...structuredClone(CANAL_SHEET),
    record_id: 'C-2724993',
    stage: { key: 'under_way', bn: 'কাজ চলছে', en: 'Under way' },
    what: {
      title:
        'Construction of single storied academic building with 4-storied foundation (3-class room) in/c. sanitary, water supply & internal electrification works at Eidgah High School, Kapasia, Gazipur (Re-tender after contract termination)',
      title_lang: 'en',
      type: { key: 'building_education', bn: 'স্কুল-কলেজের ভবন', en: 'School or college building' },
      nature: { key: 'works', bn: 'নির্মাণ বা মেরামতের কাজ', en: 'Works (building or repair)' },
    },
    where: {
      precision: { level: 4, bn: 'এই উপজেলার কোথাও', en: 'Somewhere in this upazila' },
      places: [{ bn: 'কাপাসিয়া উপজেলা', en: 'Kapasia Upazila', in_bn: 'কাপাসিয়া উপজেলায়' }],
      district: { bn: 'গাজীপুর জেলা', en: 'Gazipur District' },
      division: { bn: 'ঢাকা বিভাগ', en: 'Dhaka Division' },
    },
    buyer: {
      organization: { en: 'Education Engineering Department', bn: 'শিক্ষা প্রকৌশল অধিদপ্তর' },
      office: 'Office of the Executive Engineer, EED, Gazipur District.',
      funding: { as_published: 'Government', bn: 'সরকারি টাকা', en: 'government money' },
      project: 'Construction/Extension of Academic Buildings to Selected Govt. & Non Govt. Educational Institutions.',
    },
    money: [
      { kind: 'estimate', label: { bn: 'আনুমানিক খরচ', en: 'Estimated cost' }, taka: '20400000', about: { bn: '২ কোটি টাকা', en: 'Tk 2 crore' }, exact: { bn: '২,০৪,০০,০০০ টাকা', en: 'Tk 2,04,00,000' } },
      { kind: 'contract', label: { bn: 'চুক্তির মূল্য', en: 'Contract value' }, taka: '18112951.36', about: { bn: '১.৮ কোটি টাকা', en: 'Tk 1.8 crore' }, exact: { bn: '১,৮১,১২,৯৫১ টাকা', en: 'Tk 1,81,12,951' } },
    ],
    dates: [
      { kind: 'tender_published', label: { bn: 'টেন্ডার প্রকাশ', en: 'Tender published' }, date: '2026-05-24', text: { bn: '২৪ মে ২০২৬', en: '24 May 2026' } },
      { kind: 'contract_signed', label: { bn: 'চুক্তি সই', en: 'Contract signed' }, date: '2026-12-01', text: { bn: '১ ডিসেম্বর ২০২৬', en: '1 December 2026' } },
      { kind: 'planned_start', label: { bn: 'কাজ শুরুর পরিকল্পিত তারিখ', en: 'Planned start' }, date: '2026-08-02', text: { bn: '২ আগস্ট ২০২৬', en: '2 August 2026' } },
      { kind: 'planned_completion', label: { bn: 'কাজ শেষ হওয়ার পরিকল্পিত তারিখ', en: 'Planned completion' }, date: '2027-11-25', text: { bn: '২৫ নভেম্বর ২০২৭', en: '25 November 2027' } },
    ],
    firm: 'M/S MUNSHI INTERNATIONAL',
    fiscal_year: { bn: '২০২৫-২৬', en: '2025-26' },
  };
  // The stored text, as an agent session wrote it.
  const STORED: Answer = {
    title_bn: 'কাপাসিয়ায় হাই স্কুলের একাডেমিক ভবন নির্মাণ',
    title_en: 'Academic building at Eidgah High School, Kapasia',
    summary_bn: [
      'গাজীপুরের কাপাসিয়া উপজেলায় Eidgah High School-এ ৪ তলা ভিতসহ একতলা একাডেমিক ভবন (৩টি শ্রেণিকক্ষ) তৈরির কাজ হচ্ছে, সঙ্গে স্যানিটারি, পানি ও বিদ্যুতের কাজ।',
      'টাকা দিচ্ছে শিক্ষা প্রকৌশল অধিদপ্তর, সরকারি টাকায়; চুক্তির মূল্য প্রায় ১.৮ কোটি টাকা, আনুমানিক খরচ ছিল প্রায় ২ কোটি টাকা।',
      'কাজটি করছে M/S MUNSHI INTERNATIONAL; কাজ শেষ হওয়ার কথা ২৫ নভেম্বর ২০২৭।',
    ],
    summary_en: [
      'Construction of a single storied academic building (3-class room) is under way at Eidgah High School, Kapasia Upazila, Gazipur, with sanitary, water supply and electrification works.',
      'The Education Engineering Department is paying with government money; the contract value is about Tk 1.8 crore, the estimated cost about Tk 2 crore.',
      'The contractor is M/S MUNSHI INTERNATIONAL; the work is planned to finish by 25 November 2027.',
    ],
  };
  const check = (change: (a: Answer) => void, sheet = SCHOOL) => {
    const a = structuredClone(STORED);
    change(a);
    const r = validateAnswer(a, sheet, { gazetteer: SMALL_GAZETTEER });
    return r.ok ? [] : r.problems.map((p) => p.rule);
  };

  it('passes the stored text and the true lines', () => {
    expect(check(() => {})).toEqual([]);
    expect(check((a) => (a.summary_en[2] = 'The contractor is M/S MUNSHI INTERNATIONAL; the work was planned to start on 2 August 2026 and to finish by 25 November 2027.'))).toEqual([]);
    expect(check((a) => (a.summary_en[0] = 'A single storied academic building (3-class room) on a 4-storied foundation is under way at Eidgah High School, Kapasia Upazila, Gazipur.'))).toEqual([]);
    expect(check((a) => (a.summary_bn[0] = 'গাজীপুরের কাপাসিয়া উপজেলায় Eidgah High School-এ চারতলা ভিতের ওপর একতলা একাডেমিক ভবন তৈরির কাজ হচ্ছে।'))).toEqual([]);
  });

  it.each([
    ['summary_en', 0, 'Construction of a four-storied academic building (3-class room) is under way at Eidgah High School, Kapasia Upazila, Gazipur, with sanitary, water supply and electrification works.', 'number'],
    ['summary_bn', 0, 'গাজীপুরের কাপাসিয়া উপজেলায় Eidgah High School-এ চারতলা একাডেমিক ভবন (৩টি শ্রেণিকক্ষ) তৈরির কাজ হচ্ছে, সঙ্গে স্যানিটারি, পানি ও বিদ্যুতের কাজ।', 'number'],
    ['summary_bn', 0, 'গাজীপুরের কাপাসিয়া উপজেলায় Eidgah High School-এ ৪ তলা একাডেমিক ভবন তৈরির কাজ হচ্ছে, সঙ্গে স্যানিটারি, পানি ও বিদ্যুতের কাজ।', 'number'],
    ['summary_bn', 0, 'গাজীপুরের কাপাসিয়া উপজেলায় Eidgah High School-এ ৪ তলা ভিতসহ চারতলা একাডেমিক ভবন তৈরির কাজ হচ্ছে।', 'number'],
    ['title_bn', 0, 'কাপাসিয়ায় হাই স্কুলের চারতলা একাডেমিক ভবন নির্মাণ', 'number'],
    ['summary_en', 0, 'Work started on a single storied academic building (3-class room) at Eidgah High School, Kapasia Upazila, Gazipur, on 2 August 2026.', 'claim'],
    ['summary_en', 2, 'The contractor is M/S MUNSHI INTERNATIONAL; work started on 2 August 2026 and is planned to finish by 25 November 2027.', 'claim'],
    ['summary_bn', 2, 'কাজটি করছে M/S MUNSHI INTERNATIONAL; কাজ শুরু হয়েছে ২ আগস্ট ২০২৬, শেষ হওয়ার কথা ২৫ নভেম্বর ২০২৭।', 'claim'],
    ['summary_bn', 0, 'গাজীপুরের কাপাসিয়া উপজেলায় Eidgah High School-এ লিফটসহ একতলা একাডেমিক ভবন তৈরির কাজ হচ্ছে।', 'claim'],
    ['summary_bn', 0, 'গাজীপুরের কাপাসিয়া উপজেলায় Eidgah High School-এ একতলা একাডেমিক ভবন ও বিজ্ঞানাগার তৈরির কাজ হচ্ছে।', 'claim'],
    ['summary_bn', 0, 'গাজীপুরের কাপাসিয়া উপজেলায় Eidgah High School-এ একতলা একাডেমিক ভবন ও সীমানা প্রাচীর তৈরির কাজ হচ্ছে।', 'claim'],
    ['summary_en', 0, 'Construction of a single storied academic building (6-class room) is under way at Eidgah High School, Kapasia Upazila, Gazipur, with sanitary, water supply and electrification works.', 'number'],
    ['summary_bn', 0, 'গাজীপুরের কাপাসিয়া উপজেলায় Eidgah High School-এ ৬ কক্ষের একতলা একাডেমিক ভবন তৈরির কাজ হচ্ছে।', 'number'],
    ['summary_en', 0, 'Construction of a single storied academic building (3-class room) is under way at Eidgah Government High School, Kapasia Upazila, Gazipur, with sanitary, water supply and electrification works.', 'name'],
    ['summary_en', 2, 'The contractor is Munshi Construction; the work is planned to finish by 25 November 2027.', 'name'],
    ['summary_en', 2, 'The contractor is M/S MUNSHI INTERNATIONAL of Gazipur; the work is planned to finish by 25 November 2027.', 'name'],
    ['summary_bn', 2, 'কাজটি করছে গাজীপুরের M/S MUNSHI INTERNATIONAL; কাজ শেষ হওয়ার কথা ২৫ নভেম্বর ২০২৭।', 'name'],
  ] as const)('refuses %s.%s: %s', (field, i, text, rule) => {
    expect(check((a) => (field.startsWith('title') ? ((a as Record<string, unknown>)[field] = text) : ((a[field as 'summary_bn'])[i] = text)))).toContain(rule);
  });

  it('refuses carpeting and bricks on a road whose record says neither', () => {
    const road = structuredClone(SCHOOL);
    road.what.title = 'Maintenance of Rayed GC-Borobar Bazar road from Ch.00-1360m (Road ID No: 333364041) under Kapasia Upazila, Gazipur';
    road.stage = { key: 'completed', bn: 'কাজ শেষ', en: 'Completed' };
    const line = (s: string) => (a: Answer) => (a.summary_bn[0] = s);
    expect(check(line('গাজীপুরের কাপাসিয়া উপজেলায় রায়েদ জিসি-বড়বর বাজার সড়কের ০ থেকে ১৩৬০ মিটার পর্যন্ত কার্পেটিং করা হয়েছে।'), road)).toContain('claim');
    expect(check(line('গাজীপুরের কাপাসিয়া উপজেলায় রায়েদ জিসি-বড়বর বাজার সড়কের ০ থেকে ১৩৬০ মিটার পর্যন্ত ইট বিছানো হয়েছে।'), road)).toContain('claim');
    // a finished work's start is still not a fact the sheet has
    expect(check((a) => (a.summary_en[2] = 'The contractor is M/S MUNSHI INTERNATIONAL; the work began on 2 August 2026 and finished.'), road)).toContain('claim');
  });

  it('reads storeys, foundations and the record\'s ways of writing them', () => {
    const got = (t: string) => storeysIn(t).map((m) => `${m.n}${m.foundation ? 'f' : ''}`);
    expect(got('single storied academic building with 4-storied foundation')).toEqual(['1', '4f']);
    expect(got('Construction of 6 (Six) storied Municipal Building with 10 (Ten) Storied Foundation')).toEqual(['6', '10f']);
    expect(got('2 (Two) - Storied Rural Market Building (With 04 - Storied Foundation)')).toEqual(['2', '4f']);
    expect(got('CONSTRUCTION OF O5 STORIED TEACHERS DORMITORY')).toEqual(['5']);
    expect(got('৪ তলা ভিতসহ একতলা একাডেমিক ভবন')).toEqual(['4f', '1']);
    expect(got('ছয়তলা ভিতের ওপর একতলা অফিস ভবন; a foundation for four storeys')).toEqual(['4f', '6f', '1']);
    // an ordinal is a floor, not a number of storeys
    expect(got('Toilets at the 6th, 7th & 8th Floor')).toEqual([]);
  });
});
