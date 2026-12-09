import { describe, expect, it } from 'vitest';
import { TYPE_DATA_WORDS, TYPE_WORDS, wordMeaning } from './intent';
import { splitWords } from './query';

const meaning = (q: string, partial = false) => wordMeaning(splitWords(q, partial)[0]);

describe('wordMeaning', () => {
  it('reads a work type in English, Bangla and Bangla written in Latin letters', () => {
    for (const q of ['road', 'Roads', 'rasta', 'রাস্তা', 'সড়ক', 'মহাসড়ক']) expect(meaning(q).type, q).toBe('road');
    for (const q of ['school', 'স্কুল', 'বিদ্যালয়', 'মাদ্রাসা']) expect(meaning(q).type, q).toBe('building_education');
    expect(meaning('কালভার্ট').type).toBe('bridge_culvert');
    expect(meaning('masjid').type).toBe('religious_community');
  });

  it('reads Bangla stems with their endings, in either encoding of য়', () => {
    expect(meaning('রাস্তার').type).toBe('road');
    expect(meaning('রাস্তায়').type).toBe('road');
    expect(meaning('সড়কের').type).toBe('road');
    expect(meaning('বিদ্যাল\u09DFের').type).toBe('building_education');
    expect(meaning('বিদ্যাল\u09AF\u09BCের').type).toBe('building_education');
  });

  it('does not take a place name that begins with a stem for the type', () => {
    expect(meaning('ঘাটাইল').type).toBeUndefined(); // Ghatail upazila, not a ghat
    expect(meaning('হাটহাজারী').type).toBeUndefined(); // Hathazari, not a market
    expect(meaning('Kapasia').type).toBeUndefined();
  });

  it('completes a Latin type word being typed, from three letters', () => {
    expect(meaning('scho', true).type).toBe('building_education');
    expect(meaning('bri', true).type).toBe('bridge_culvert');
    expect(meaning('ro', true).type).toBeUndefined();
    // A finished word is not completed.
    expect(meaning('scho', false).type).toBeUndefined();
  });

  it('reads tiers and stages, which are not types', () => {
    expect(meaning('upazila')).toEqual({ tier: 'upazila' });
    expect(meaning('উপজেলা')).toEqual({ tier: 'upazila' });
    expect(meaning('ইউনিয়ন')).toEqual({ tier: 'union' });
    expect(meaning('জেলা')).toEqual({ tier: 'district' });
    expect(meaning('tender')).toEqual({ stage: 'tender_open' });
    expect(meaning('টেন্ডার')).toEqual({ stage: 'tender_open' });
    expect(meaning('চলমান')).toEqual({ stage: 'under_way' });
  });

  it('has the data’s words for every type it can read', () => {
    for (const type of Object.keys(TYPE_WORDS)) expect(TYPE_DATA_WORDS[type as keyof typeof TYPE_WORDS].length, type).toBeGreaterThan(0);
  });
});
