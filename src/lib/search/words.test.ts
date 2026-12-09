import { describe, expect, it } from 'vitest';
import type { WorkCardData } from '../data/types';
import { translator } from '../i18n/messages';
import type { IntentResult, PlaceResult } from './types';
import { bnTypeOf, intentText, placeLine, workMeta } from './words';

const bn = translator('bn');
const en = translator('en');

const kapasia = { placeId: 'U-166', tier: 'upazila' as const, nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', slug: 'gazipur-kapasia' };
const country = { placeId: 'BD', tier: 'national' as const, nameBn: 'বাংলাদেশ', nameEn: 'Bangladesh', slug: 'bangladesh' };
const intent = (over: Partial<IntentResult>): IntentResult => ({ place: kapasia, type: null, stage: null, n: null, href: '/place/gazipur-kapasia', ...over });

describe('intentText', () => {
  it('says what list a shortcut opens, in Bangla grammar', () => {
    expect(intentText(intent({ type: 'road' }), 'bn', bn)).toBe('কাপাসিয়া উপজেলায় রাস্তার কাজ');
    expect(intentText(intent({ type: 'bridge_culvert' }), 'bn', bn)).toBe('কাপাসিয়া উপজেলায় সেতু ও কালভার্টের কাজ');
    expect(intentText(intent({ type: 'electricity' }), 'bn', bn)).toBe('কাপাসিয়া উপজেলায় বিদ্যুতের কাজ');
    expect(intentText(intent({ stage: 'tender_open' }), 'bn', bn)).toBe('কাপাসিয়া উপজেলায় খোলা টেন্ডার');
    expect(intentText(intent({ type: 'road', stage: 'tender_open' }), 'bn', bn)).toBe('কাপাসিয়া উপজেলায় রাস্তার খোলা টেন্ডার');
    expect(intentText(intent({ place: country, type: 'building_education' }), 'bn', bn)).toBe('বাংলাদেশে স্কুল-কলেজের ভবনের কাজ');
  });

  it('and in English, the type word capitalised only where it starts the sentence', () => {
    expect(intentText(intent({ type: 'road' }), 'en', en)).toBe('Road works in Kapasia Upazila');
    expect(intentText(intent({ type: 'road', stage: 'tender_open' }), 'en', en)).toBe('Open road tenders in Kapasia Upazila');
    expect(intentText(intent({ type: 'road', stage: 'under_way' }), 'en', en)).toBe('Road works under way in Kapasia Upazila');
    expect(intentText(intent({ stage: 'completed', place: country }), 'en', en)).toBe('Completed works in Bangladesh');
  });

  it('bnTypeOf puts a type label in the "of" form', () => {
    expect(bnTypeOf('রাস্তা')).toBe('রাস্তার');
    expect(bnTypeOf('বিদ্যুৎ')).toBe('বিদ্যুতের');
    expect(bnTypeOf('হাট-বাজার ও ঘাট')).toBe('হাট-বাজার ও ঘাটের');
  });
});

describe('placeLine', () => {
  const union: PlaceResult = {
    placeId: 'UN-3483',
    tier: 'union',
    nameBn: 'কাপাসিয়া',
    nameEn: 'Kapasia',
    slug: 'gazipur-kapasia-kapasia',
    matched: null,
    parent: { tier: 'upazila', nameBn: 'কাপাসিয়া', nameEn: 'Kapasia' },
    district: { nameBn: 'গাজীপুর', nameEn: 'Gazipur' },
    nWorks: 3012,
    nTenderOpen: 1,
  };

  it('says where a place lies and how busy it is', () => {
    expect(placeLine(union, 'bn', bn)).toBe('কাপাসিয়া উপজেলা, গাজীপুর · ৩,০১২টি কাজ · ১টি খোলা টেন্ডার');
    expect(placeLine(union, 'en', en)).toBe('Kapasia Upazila, Gazipur · 3,012 works · 1 open tender');
  });

  it('leaves out what is not known, and a division’s parent (the country)', () => {
    expect(placeLine({ ...union, district: null, nWorks: null, nTenderOpen: 0 }, 'en', en)).toBe('Kapasia Upazila');
    expect(placeLine({ ...union, tier: 'division', parent: null, district: null, nWorks: 5, nTenderOpen: null }, 'en', en)).toBe('5 works');
  });
});

describe('workMeta', () => {
  it('gives stage, value and place in one line', () => {
    const work = { stage: 'tender_open', valueTaka: '6530000', place: kapasia } as unknown as WorkCardData;
    expect(workMeta(work, 'bn')).toBe('টেন্ডার খোলা · ৳ ৬৫.৩ লাখ · কাপাসিয়া উপজেলা');
    expect(workMeta({ ...work, valueTaka: null, place: null }, 'en')).toBe('Tender open');
  });
});
