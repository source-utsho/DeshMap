// Fixtures for the AI-text tests: a real fact sheet (open tender T-1389645 on 9 Dec 2026, as
// buildFactSheet made it) and the answer the session demonstration wrote for it (docs/AI.md), plus
// a small gazetteer. Test code only.

import type { FactSheet } from './facts';
import type { Answer, Gazetteer } from './validate';

export const CANAL_SHEET: FactSheet = {
  v: 1,
  record_id: 'T-1389645',
  stage: { key: 'tender_open', bn: 'টেন্ডার খোলা', en: 'Tender open' },
  what: {
    title: 'Repair and Maintenance work of I3 main Irrigation canal of left dyke from km 1.500 to km 5.500 in between 160.00m during the FY 2026-2027',
    title_lang: 'en',
    description:
      'BNDR/OTM/W-01/2026-27 Repair and Maintenance work of I3 main Irrigation canal of left dyke from km 1.500 to km 5.500 in between 160.00m during the FY 2026-2027.',
    location_text: 'Bera, Pabna',
    type: { key: 'irrigation_embankment', bn: 'সেচ ও বাঁধ', en: 'Irrigation and embankment' },
    nature: { key: 'works', bn: 'নির্মাণ বা মেরামতের কাজ', en: 'Works (building or repair)' },
  },
  where: {
    precision: { level: 5, bn: 'এই জেলার কোথাও', en: 'Somewhere in this district' },
    places: [{ bn: 'পাবনা জেলা', en: 'Pabna District', in_bn: 'পাবনা জেলায়' }],
    division: { bn: 'রাজশাহী বিভাগ', en: 'Rajshahi Division' },
  },
  buyer: {
    organization: { en: 'Bangladesh Water Development Board (BWDB)', bn: 'বাংলাদেশ পানি উন্নয়ন বোর্ড' },
    office: 'Bera WD Division',
    funding: { as_published: 'Government', bn: 'সরকারি টাকা', en: 'government money' },
  },
  money: [
    {
      kind: 'estimate',
      label: { bn: 'আনুমানিক খরচ', en: 'Estimated cost' },
      taka: '800000',
      about: { bn: '৮ লাখ টাকা', en: 'Tk 8 lakh' },
      exact: { bn: '৮,০০,০০০ টাকা', en: 'Tk 8,00,000' },
    },
  ],
  dates: [
    { kind: 'tender_published', label: { bn: 'টেন্ডার প্রকাশ', en: 'Tender published' }, date: '2026-12-08', text: { bn: '৮ ডিসেম্বর ২০২৬', en: '8 December 2026' } },
    {
      kind: 'tender_closes',
      label: { bn: 'টেন্ডার জমার শেষ সময়', en: 'Tender closes' },
      date: '2026-12-21',
      text: { bn: '২১ ডিসেম্বর ২০২৬', en: '21 December 2026' },
      time: { bn: 'দুপুর ১২:০০', en: '12:00 pm' },
    },
    { kind: 'planned_start', label: { bn: 'কাজ শুরুর পরিকল্পিত তারিখ', en: 'Planned start' }, date: '2027-01-03', text: { bn: '৩ জানুয়ারি ২০২৭', en: '3 January 2027' } },
    {
      kind: 'planned_completion',
      label: { bn: 'কাজ শেষ হওয়ার পরিকল্পিত তারিখ', en: 'Planned completion' },
      date: '2027-03-31',
      text: { bn: '৩১ মার্চ ২০২৭', en: '31 March 2027' },
    },
  ],
  fiscal_year: { bn: '২০২৬-২৭', en: '2026-27' },
};

export const CANAL_ANSWER: Answer = {
  title_bn: 'বেড়ায় আই-৩ প্রধান সেচ খালের বাঁধ মেরামত',
  title_en: 'Repair of the I3 main irrigation canal dyke at Bera',
  summary_bn: [
    'পাবনার বেড়ায় আই-৩ প্রধান সেচ খালের বাম পাড়ের বাঁধে ১.৫ থেকে ৫.৫ কিলোমিটারের মধ্যে ১৬০ মিটার অংশ মেরামত ও রক্ষণাবেক্ষণ করা হবে।',
    'টাকা দিচ্ছে বাংলাদেশ পানি উন্নয়ন বোর্ড, সরকারি টাকায়; আনুমানিক খরচ প্রায় ৮ লাখ টাকা।',
    'ঠিকাদার এখনো ঠিক হয়নি; টেন্ডার জমা দেওয়া যাবে ২১ ডিসেম্বর ২০২৬, দুপুর ১২:০০ পর্যন্ত, আর কাজ শেষ হওয়ার কথা ৩১ মার্চ ২০২৭।',
  ],
  summary_en: [
    'A 160 m stretch of the left dyke of the I3 main irrigation canal, between km 1.5 and km 5.5, will be repaired and maintained at Bera, Pabna.',
    'The Bangladesh Water Development Board is paying with government money; the estimated cost is about Tk 8 lakh.',
    'No contractor has been chosen yet; tenders can be submitted until 12:00 pm on 21 December 2026, and the work is planned to finish by 31 March 2027.',
  ],
};

/** A few real places: Bera and Pabna (named in the sheet) and Gazipur, Sujanagar (not). */
export const SMALL_GAZETTEER: Gazetteer = new Map(
  (
    [
      ['বেড়া', ['bera']],
      ['পাবনা', ['pabna']],
      ['গাজীপুর', ['gazipur']],
      ['সুজানগর', ['sujanagar']],
      ['দোল্লাই নবাবপুর', ['dollai nowabab pur']],
    ] as const
  ).map(([bn, en]) => [bn.normalize('NFC'), [...en]]),
);
