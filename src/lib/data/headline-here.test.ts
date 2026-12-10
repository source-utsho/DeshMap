import { describe, expect, it } from 'vitest';
import { headlineHere } from './headline-here';

const gazipur = { tier: 'district' as const, nameBn: 'গাজীপুর', nameEn: 'Gazipur' };
const kapasia = { tier: 'upazila' as const, nameBn: 'কাপাসিয়া', nameEn: 'Kapasia' };

describe('headlineHere', () => {
  it('names the reader\'s place first inside its own feed (review round 5)', () => {
    expect(
      headlineHere({ headlineBn: 'চট্টগ্রাম ও আরও ১১টি জেলায় খাদ্য ও ত্রাণ সামগ্রী', headlineEn: 'Food and relief supplies in Chattogram and 11 other districts' }, gazipur),
    ).toEqual({ headlineBn: 'গাজীপুরসহ ১২টি জেলায় খাদ্য ও ত্রাণ সামগ্রী', headlineEn: 'Food and relief supplies in Gazipur and 11 other districts' });
    expect(headlineHere({ headlineBn: 'কালীগঞ্জ ও আরও ১টি উপজেলায় রাস্তার কাজ', headlineEn: 'Road work in Kaliganj and 1 other upazila' }, kapasia)).toEqual({
      headlineBn: 'কাপাসিয়াসহ ২টি উপজেলায় রাস্তার কাজ',
      headlineEn: 'Road work in Kapasia and 1 other upazila',
    });
  });

  it('leaves a headline of another tier, of one place, or already naming the place', () => {
    const upazilas = { headlineBn: 'কালীগঞ্জ ও আরও ২টি উপজেলায় রাস্তার কাজ', headlineEn: 'Road work in Kaliganj and 2 other upazilas' };
    expect(headlineHere(upazilas, gazipur)).toEqual(upazilas);
    const one = { headlineBn: 'কাপাসিয়া উপজেলায় রাস্তার কাজ', headlineEn: 'Road work in Kapasia Upazila' };
    expect(headlineHere(one, kapasia)).toEqual(one);
    const first = { headlineBn: 'গাজীপুর ও আরও ১১টি জেলায় খাদ্য ও ত্রাণ সামগ্রী', headlineEn: 'Food and relief supplies in Gazipur and 11 other districts' };
    expect(headlineHere(first, gazipur)).toEqual(first);
    expect(headlineHere({ headlineBn: null, headlineEn: null }, gazipur)).toEqual({ headlineBn: null, headlineEn: null });
    expect(headlineHere(first, { tier: 'division', nameBn: 'ঢাকা', nameEn: 'Dhaka' })).toEqual(first);
    // several places of several tiers (review round 6: "… and 3 other places") stay as built
    const mixed = { headlineBn: 'চান্দাইকোনা ও আরও ৩টি জায়গায় সরকারি কেনাকাটা', headlineEn: 'Government purchase in Chandaikona and 3 other places' };
    expect(headlineHere(mixed, gazipur)).toEqual(mixed);
  });
});
