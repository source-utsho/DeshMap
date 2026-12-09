import { describe, expect, it } from 'vitest';
import { bnInflect, placeName, placeShortName } from './place-name';

describe('bnInflect', () => {
  it('adds -র / -য় after a vowel and -এর / -এ after a consonant', () => {
    expect(bnInflect('জেলা', 'of')).toBe('জেলার');
    expect(bnInflect('জেলা', 'in')).toBe('জেলায়');
    expect(bnInflect('বিভাগ', 'of')).toBe('বিভাগের');
    expect(bnInflect('বিভাগ', 'in')).toBe('বিভাগে');
    expect(bnInflect('ইউনিয়ন', 'of')).toBe('ইউনিয়নের');
    expect(bnInflect('ইউনিয়ন', 'in')).toBe('ইউনিয়নে');
    expect(bnInflect('বাংলাদেশ', 'in')).toBe('বাংলাদেশে');
    expect(bnInflect('সিটি', 'of')).toBe('সিটির');
  });
  it('leaves the plain form alone', () => {
    expect(bnInflect('জেলা', 'plain')).toBe('জেলা');
  });
  it('joins a Latin name with a hyphen instead of a Bangla letter', () => {
    expect(bnInflect('Ramrail', 'of')).toBe('Ramrail-এর');
    expect(bnInflect('Ramrail', 'in')).toBe('Ramrail-এ');
  });
});

describe('placeName', () => {
  const kapasia = { tier: 'upazila' as const, nameBn: 'কাপাসিয়া', nameEn: 'Kapasia' };
  it('adds the tier word where the name has none', () => {
    expect(placeName(kapasia, 'bn')).toBe('কাপাসিয়া উপজেলা');
    expect(placeName(kapasia, 'bn', 'of')).toBe('কাপাসিয়া উপজেলার');
    expect(placeName(kapasia, 'bn', 'in')).toBe('কাপাসিয়া উপজেলায়');
    expect(placeName(kapasia, 'en', 'in')).toBe('Kapasia Upazila');
    expect(placeName({ tier: 'division', nameBn: 'ঢাকা', nameEn: 'Dhaka' }, 'bn', 'in')).toBe('ঢাকা বিভাগে');
    expect(placeName({ tier: 'union', nameBn: 'টোক', nameEn: 'Toke' }, 'bn', 'of')).toBe('টোক ইউনিয়নের');
  });
  it('does not repeat the tier word that city corporations and pourashavas carry', () => {
    const cc = { tier: 'city_corporation' as const, nameBn: 'ঢাকা উত্তর সিটি কর্পোরেশন', nameEn: 'Dhaka North City Corporation' };
    expect(placeName(cc, 'bn', 'in')).toBe('ঢাকা উত্তর সিটি কর্পোরেশনে');
    expect(placeName(cc, 'en')).toBe('Dhaka North City Corporation');
    const ps = { tier: 'pourashava' as const, nameBn: 'আমতলী পৌরসভা', nameEn: 'Amtali Paurashava' };
    expect(placeName(ps, 'bn', 'of')).toBe('আমতলী পৌরসভার');
  });
  it('names the country without a tier', () => {
    const bd = { tier: 'national' as const, nameBn: 'বাংলাদেশ', nameEn: 'Bangladesh' };
    expect(placeName(bd, 'bn', 'of')).toBe('বাংলাদেশের');
    expect(placeName(bd, 'en')).toBe('Bangladesh');
  });
  it('gives the bare name for labels', () => {
    expect(placeShortName(kapasia, 'bn')).toBe('কাপাসিয়া');
    expect(placeShortName(kapasia, 'en')).toBe('Kapasia');
  });
});

// Review round 4 (10 Dec 2026): 30 unions' names already end in "Union".
describe('placeName with the tier word already in the name', () => {
  it('does not add it twice', () => {
    expect(placeName({ tier: 'union', nameBn: 'দেওয়ানগঞ্জ', nameEn: 'Dewanganj Union' }, 'en')).toBe('Dewanganj Union');
    expect(placeName({ tier: 'union', nameBn: 'কসবা ইউনিয়ন', nameEn: 'Kasba Union' }, 'bn', 'in')).toBe('কসবা ইউনিয়নে');
    expect(placeName({ tier: 'union', nameBn: 'রায়েদ', nameEn: 'Raeyd' }, 'en')).toBe('Raeyd Union');
  });
});
