import { describe, expect, it } from 'vitest';
import type { WorkCardData } from '../data/types';
import { pickVoice, speechChunks, spokenTaka, workSpeechText } from './speech';

const v = (lang: string, name = lang, extra: { localService?: boolean; default?: boolean } = {}) => ({ lang, name, ...extra });

describe('the voice that reads', () => {
  it('Bangla: a Bangladeshi voice first, then another Bangla one, else none (the button hides)', () => {
    expect(pickVoice([v('en-US'), v('bn-IN'), v('bn-BD')], 'bn')?.lang).toBe('bn-BD');
    expect(pickVoice([v('en-US'), v('bn_BD', 'Android')], 'bn')?.name).toBe('Android');
    expect(pickVoice([v('en-US'), v('bn-IN')], 'bn')?.lang).toBe('bn-IN');
    expect(pickVoice([v('en-US'), v('hi-IN'), v('as-IN')], 'bn')).toBeNull();
    expect(pickVoice([], 'bn')).toBeNull();
  });

  it('English: Bangladeshi or Indian English first, then British, then any', () => {
    expect(pickVoice([v('en-US'), v('en-GB'), v('en-IN')], 'en')?.lang).toBe('en-IN');
    expect(pickVoice([v('en-US'), v('en-GB')], 'en')?.lang).toBe('en-GB');
    expect(pickVoice([v('en-US'), v('bn-BD')], 'en')?.lang).toBe('en-US');
  });

  it('prefers a voice on the device to one that needs the network', () => {
    expect(pickVoice([v('bn-BD', 'Online'), v('bn-BD', 'Local', { localService: true })], 'bn')?.name).toBe('Local');
  });
});

describe('cutting text for the speech engine', () => {
  it('keeps short text whole and cuts at sentence ends', () => {
    expect(speechChunks('এক। দুই।')).toEqual(['এক। দুই।']);
    expect(speechChunks('এক। দুই।', 5)).toEqual(['এক।', 'দুই।']);
    expect(speechChunks('One. Two? Three!', 8)).toEqual(['One.', 'Two?', 'Three!']);
  });

  it('cuts a long sentence at commas, then between words, never inside one', () => {
    const long = `${'কাপাসিয়া উপজেলায় সড়কের কাজ, '.repeat(10)}শেষ।`;
    const chunks = speechChunks(long, 60);
    expect(chunks.every((c) => c.length <= 60)).toBe(true);
    expect(chunks.join(' ').replace(/\s+/g, ' ')).toBe(long.replace(/\s+/g, ' ').trim());
    const words = speechChunks('alpha beta gamma delta epsilon', 12);
    expect(words).toEqual(['alpha beta', 'gamma delta', 'epsilon']);
  });

  it('reads nothing for nothing', () => {
    expect(speechChunks('  ')).toEqual([]);
  });
});

describe('what a work page reads', () => {
  const work: WorkCardData = {
    workId: '1',
    recordId: 'C-1',
    headlineBn: 'কাপাসিয়া উপজেলায় সড়কের কাজ',
    headlineEn: 'Road work in Kapasia Upazila',
    title: 'Improvement of road',
    workType: 'road',
    stage: 'under_way',
    valueTaka: '23000000',
    valueKind: 'contract',
    keyDate: '2027-01-12',
    place: { placeId: 'U-166', tier: 'upazila', nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', slug: 'gazipur-kapasia' },
    precision: 4,
    firm: null,
    office: null,
  };

  it('money in words, not the taka sign', () => {
    expect(spokenTaka('23000000', 'bn')).toBe('২.৩ কোটি টাকা');
    expect(spokenTaka(23_000_000, 'en')).toBe('2.3 crore taka');
    expect(spokenTaka(null, 'bn')).toBeNull();
  });

  it('headline, stage, place with how sure, money, the date that matters', () => {
    const now = new Date('2026-12-09T06:00:00Z');
    expect(workSpeechText(work, 'bn', 'কাপাসিয়া উপজেলায় সড়কের কাজ', now)).toBe(
      'কাপাসিয়া উপজেলায় সড়কের কাজ। অবস্থা: কাজ চলছে। কাপাসিয়া উপজেলা, এই উপজেলার কোথাও। চুক্তির মূল্য: ২.৩ কোটি টাকা। শেষ হওয়ার কথা: ১২ জানুয়ারি ২০২৭।',
    );
    expect(workSpeechText({ ...work, place: null, precision: 6, valueTaka: null, keyDate: null }, 'en', 'Road work', now)).toBe(
      'Road work. Stage: Under way. Place not stated.',
    );
  });
});
