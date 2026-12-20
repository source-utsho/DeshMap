import { describe, expect, it } from 'vitest';
import { translator } from '@/lib/i18n/messages';
import { BLANK, composeLetter, dhakaToday, labelled, letterFileName, wantedItems, type ComposeInput, type LetterFacts } from './letter';

const FACTS: LetterFacts = {
  recordId: 'C-520801',
  title: 'Construction of Additional Classroom',
  office: 'Executive Engineer, LGED, Gazipur',
  officeAddress: 'LGED Bhaban, Gazipur',
  post: 'Executive Engineer',
  tenderId: '449328',
  contractNo: null,
  packageNo: 'GAZ/2019/01',
  value: { kind: 'contract', taka: 6_280_000 },
  dates: [
    { key: 'signed', date: '2019-05-02' },
    { key: 'completion', date: '2019-12-31' },
  ],
  hasContract: true,
};

const NOBODY = { name: '', address: '', more: '', way: 'photocopy' as const };

function letter(over: Partial<ComposeInput> = {}): string {
  const lang = over.lang ?? 'en';
  return composeLetter({ kind: 'enquiry', facts: FACTS, entries: NOBODY, today: '2026-12-20', origin: 'https://deshmap.example', lang, t: translator(lang), ...over });
}

describe('labelled', () => {
  it('writes a missing value as a dotted line to fill in by hand', () => {
    expect(labelled('Name', '')).toBe(`Name: ${BLANK}`);
    expect(labelled('Name', '   ')).toBe(`Name: ${BLANK}`);
    expect(labelled('Name', null)).toBe(`Name: ${BLANK}`);
  });
  it('puts the lines of an address under its label, indented', () => {
    expect(labelled('Address', 'Village A\n\n  Union B ', '  ')).toBe('  Address: Village A\n      Union B');
  });
});

describe('composeLetter: the question to the office', () => {
  it('carries the work’s published facts and the link to its page', () => {
    const text = letter();
    expect(text).toContain('Date: 20 December 2026');
    expect(text).toContain('Executive Engineer\nExecutive Engineer, LGED, Gazipur\nLGED Bhaban, Gazipur');
    expect(text).toContain('Subject: A question about the government work "Construction of Additional Classroom"');
    expect(text).toContain('Tender ID: 449328');
    expect(text).toContain('Package number: GAZ/2019/01');
    expect(text).toContain('Value: Tk 62.8 lakh (Contract value)');
    expect(text).toContain('Contract signed: 2 May 2019');
    expect(text).toContain('Planned completion: 31 December 2019');
    expect(text).toContain('Details (online): https://deshmap.example/w/C-520801?lang=en');
  });

  it('leaves a dotted line for what the records do not say, and never names an officer', () => {
    const text = letter({ facts: { ...FACTS, post: null, office: null, officeAddress: null, contractNo: null, packageNo: null, value: null, dates: [] } });
    expect(text).toContain(`Contract number: ${BLANK}`);
    expect(text).toContain(`Value: ${BLANK}`);
    expect(text).toContain(`To\nThe head of office\n${BLANK}\n${BLANK}`);
    expect(text).not.toContain('Package number');
    expect(text).not.toContain('Planned completion');
  });

  it('writes in the visitor’s own name, address and question; blank lines when there are none', () => {
    const empty = letter();
    expect(empty).toContain(`My question:\n${BLANK}\n${BLANK}`);
    expect(empty).toContain(`Name: ${BLANK}`);
    const typed = letter({ entries: { ...NOBODY, name: 'A Citizen', address: 'House 1\nRoad 2', more: 'Why has work stopped?' } });
    expect(typed).toContain('Name: A Citizen');
    expect(typed).toContain('Address: House 1\n    Road 2');
    expect(typed).toContain('My question:\nWhy has work stopped?');
  });

  it('asks, and accuses no one', () => {
    const text = letter();
    expect(text).toContain('Please let me know how the work stands now');
    expect(text).not.toMatch(/corrupt|fraud|theft|irregular|accuse/i);
  });

  it('is Bangla, with Bangla digits and dates, by default', () => {
    const text = letter({ lang: 'bn' });
    expect(text).toContain('তারিখ: ২০ ডিসেম্বর ২০২৬');
    expect(text).toContain('বিষয়: সরকারি কাজ "Construction of Additional Classroom" সম্পর্কে জানতে চাই');
    expect(text).toContain('টেন্ডার আইডি: 449328');
    expect(text).toContain('চুক্তি সই: ২ মে ২০১৯');
    expect(text).toContain('বিস্তারিত (অনলাইনে): https://deshmap.example/w/C-520801');
    expect(text).not.toContain('?lang=en');
  });

  it('gives an amount printed in another currency as printed, never converted', () => {
    expect(letter({ facts: { ...FACTS, value: { kind: 'contract', amount: 1250000, currency: 'USD' } } })).toContain('Value: US$ 12,50,000 (Contract value)');
  });

  it('gives the path alone before the page knows its origin', () => {
    expect(letter({ origin: '' })).toContain('Details (online): /w/C-520801?lang=en');
  });
});

describe('composeLetter: the information request (form "Ka")', () => {
  const rti = (over: Partial<ComposeInput> = {}) => letter({ kind: 'rti', ...over });

  it('follows the form’s items in order', () => {
    const text = rti();
    expect(text.startsWith('Form "Ka"\nApplication for information\n[See rule 3 of the Right to Information (Obtaining Information) Rules, 2009]')).toBe(true);
    const items = [...text.matchAll(/^(\d)\. /gm)].map((m) => m[1]);
    expect(items).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(text).toContain(`${BLANK} (name and designation)\nDesignated officer\nExecutive Engineer, LGED, Gazipur`);
    expect(text).toContain(`Father’s name: ${BLANK}`);
    expect(text).toContain('3. How the information should be given (printed / photocopy / written / e-mail / fax / CD or another way): Photocopy');
    expect(text).toContain('6. Name and address of the authority giving the information: Executive Engineer, LGED, Gazipur\n    LGED Bhaban, Gazipur');
    expect(text).toContain('7. Date of application: 20 December 2026');
    expect(text).toContain('rule 8 of the Right to Information (Obtaining Information) Rules, 2009');
  });

  it('fills the applicant and the receiver from what was typed, the rest by hand', () => {
    const text = rti({ entries: { name: 'A Citizen', address: 'House 1', more: 'The site diary', way: 'email' } });
    expect(text).toContain('1. Applicant’s name: A Citizen');
    expect(text).toContain('    Present address: House 1');
    expect(text).toContain('4. Name and address of the person receiving the information: A Citizen\n    House 1');
    expect(text).toContain('    Other: The site diary');
    expect(text).toContain('fax / CD or another way): E-mail');
    expect(text).toContain(`5. Name and address of a helper, where applicable: ${BLANK}`);
  });

  it('asks for a contract’s papers when there is one, else the estimate and the timetable', () => {
    expect(rti()).toContain('(1) A copy of the contract and its bill of quantities');
    expect(rti()).toContain('(2) The bills paid to the contractor so far');
    const planned = rti({ facts: { ...FACTS, hasContract: false } });
    expect(planned).toContain('(1) The approved estimate of the work');
    expect(planned).not.toContain('bills paid');
  });

  it('numbers the form in Bangla digits', () => {
    const text = rti({ lang: 'bn' });
    expect(text).toContain('ফরম "ক"');
    expect(text).toContain('১। আবেদনকারীর নাম: ');
    expect(text).toContain('৭। আবেদনের তারিখ: ২০ ডিসেম্বর ২০২৬');
    expect(text).toContain('(১) চুক্তিপত্র');
  });
});

describe('wantedItems', () => {
  it('depends only on whether a contract was signed', () => {
    expect(wantedItems({ hasContract: true })).toEqual(['contract', 'payments', 'inspection', 'schedule']);
    expect(wantedItems({ hasContract: false })).toEqual(['estimate', 'plan']);
  });
});

describe('letterFileName', () => {
  it('is ASCII and names the kind and the record', () => {
    expect(letterFileName('rti', 'C-520801')).toBe('deshmap-rti-C-520801.txt');
    expect(letterFileName('enquiry', 'G-ab/12 3')).toBe('deshmap-enquiry-G-ab_12_3.txt');
  });
});

describe('dhakaToday', () => {
  it('is the calendar date in Dhaka, not in UTC', () => {
    expect(dhakaToday(new Date('2026-12-19T19:30:00Z'))).toBe('2026-12-20');
    expect(dhakaToday(new Date('2026-12-19T17:00:00Z'))).toBe('2026-12-19');
  });
});
