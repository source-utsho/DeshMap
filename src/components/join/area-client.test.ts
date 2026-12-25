import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PlaceResult, SearchResponse } from '@/lib/search/types';
import { CATALOG } from '@/lib/i18n/messages';
import { AREA_CHOICE_TIERS, areaLine, areaOfferKey, areaProblemLine, hereKey, areaResults, enterChoice, isAreaChoice, offeredPlace, offerProblemLine, registrationProblem } from './area-client';

const place = (placeId: string, tier: PlaceResult['tier'], extra: Partial<PlaceResult> = {}): PlaceResult => ({
  placeId,
  tier,
  nameBn: 'কাপাসিয়া',
  nameEn: 'Kapasia',
  slug: 'x',
  matched: null,
  parent: null,
  district: null,
  nWorks: null,
  nTenderOpen: null,
  ...extra,
});

const response = (places: PlaceResult[], suggestions: PlaceResult[] = []): SearchResponse => ({ places, suggestions }) as unknown as SearchResponse;

describe('isAreaChoice', () => {
  it('takes what the server takes as an area (B15) and nothing wider', () => {
    for (const tier of ['district', 'upazila', 'union', 'city_corporation', 'pourashava']) expect(isAreaChoice(tier), tier).toBe(true);
    for (const tier of ['division', 'national', '', 'ward', undefined]) expect(isAreaChoice(tier), String(tier)).toBe(false);
  });
  it('is the same list as the server’s AREA_TIERS', () => {
    // area.ts is server-only and opens the database on import, so its list is read as text.
    const source = readFileSync(new URL('../../lib/auth/area.ts', import.meta.url), 'utf8');
    const list = /export const AREA_TIERS = \[([^\]]+)\]/.exec(source)?.[1] ?? '';
    const server = [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(server.length).toBeGreaterThan(0);
    expect([...AREA_CHOICE_TIERS].sort()).toEqual(server.sort());
  });
});

describe('offeredPlace', () => {
  it('offers the map’s place when it can be an area', () => {
    const last = { placeId: 'U-166', tier: 'upazila' as const, nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', bbox: null };
    expect(offeredPlace(last)).toEqual({ placeId: 'U-166', tier: 'upazila', nameBn: 'কাপাসিয়া', nameEn: 'Kapasia' });
  });
  it('offers nothing for a division, the whole country, a nameless place or none', () => {
    expect(offeredPlace({ placeId: 'V-3', tier: 'division', nameBn: 'ঢাকা', nameEn: 'Dhaka', bbox: null })).toBeNull();
    expect(offeredPlace({ placeId: 'BD', tier: 'national', nameBn: 'বাংলাদেশ', nameEn: 'Bangladesh', bbox: null })).toBeNull();
    expect(offeredPlace({ placeId: 'U-166', tier: 'upazila', nameBn: '', nameEn: '', bbox: null })).toBeNull();
    expect(offeredPlace(null)).toBeNull();
  });
});

describe('areaResults', () => {
  it('keeps only places that can be an area, suggestions after places, each once', () => {
    const got = areaResults(
      response([place('V-3', 'division'), place('UN-3489', 'union'), place('PS-1', 'pourashava')], [place('UN-3489', 'union'), place('D-1', 'district'), place('BD', 'national')]),
    );
    expect(got.map((p) => p.placeId)).toEqual(['UN-3489', 'PS-1', 'D-1']);
  });
  it('is empty for no answer', () => {
    expect(areaResults(null)).toEqual([]);
    expect(areaResults(response([]))).toEqual([]);
  });
  it('shows at most eight', () => {
    expect(areaResults(response(Array.from({ length: 12 }, (_, i) => place(`UN-${i + 1}`, 'union')))).length).toBe(8);
  });
});

describe('areaLine', () => {
  it('says where a union lies, with its district', () => {
    const toke = place('UN-3489', 'union', { parent: { tier: 'upazila', nameBn: 'কাপাসিয়া', nameEn: 'Kapasia' }, district: { nameBn: 'গাজীপুর', nameEn: 'Gazipur' } });
    expect(areaLine(toke, 'bn')).toBe('কাপাসিয়া উপজেলা, গাজীপুর');
    expect(areaLine(toke, 'en')).toBe('Kapasia Upazila, Gazipur');
  });
  it('is empty when there is no parent (the name already carries the tier word)', () => {
    expect(areaLine(place('D-1', 'district'), 'en')).toBe('');
  });
});

describe('areaProblemLine', () => {
  it('says what went wrong with the area in plain words', () => {
    expect(areaProblemLine({ type: 'not_a_place' }, 'bn')).toEqual({ key: 'join.area.not.place' });
    expect(areaProblemLine({ type: 'blocked' }, 'bn')).toEqual({ key: 'join.area.blocked' });
    expect(areaProblemLine({ type: 'signed_out' }, 'en')).toEqual({ key: 'join.area.signed.out' });
  });
  it('reads the answers every step can get as the sheet does', () => {
    expect(areaProblemLine({ type: 'offline' }, 'bn')).toEqual({ key: 'join.offline' });
    expect(areaProblemLine({ type: 'rate_limited', retryAfter: 120 }, 'en').key).toBe('join.rate.limited');
    expect(areaProblemLine({ type: 'http_500' }, 'en')).toEqual({ key: 'join.try.again' });
  });
});

describe('offerProblemLine and registrationProblem', () => {
  it('closing the phone’s prompt is a cancel, said kindly; anything else is a try again', () => {
    const named = (name: string) => Object.assign(new Error('x'), { name });
    expect(registrationProblem(named('NotAllowedError'))).toEqual({ type: 'cancelled' });
    expect(registrationProblem(named('AbortError'))).toEqual({ type: 'cancelled' });
    expect(registrationProblem(named('InvalidStateError'))).toEqual({ type: 'already_registered' });
    expect(registrationProblem('odd')).toEqual({ type: 'try_again' });
    expect(offerProblemLine({ type: 'cancelled' }, 'bn')).toEqual({ key: 'join.offer.cancelled' });
    expect(offerProblemLine({ type: 'network' }, 'bn')).toEqual({ key: 'join.network' });
    expect(offerProblemLine({ type: 'try_again' }, 'en')).toEqual({ key: 'join.try.again' });
  });
});

describe('the words', () => {
  it('every line these give exists in both languages', () => {
    const problems = ['not_a_place', 'blocked', 'signed_out', 'offline', 'network', 'rate_limited', 'refused', 'http_500', 'cancelled', 'try_again'];
    const keys = new Set(problems.flatMap((type) => [areaProblemLine({ type }, 'bn').key, offerProblemLine({ type }, 'bn').key]));
    for (const key of keys) {
      const k = key.replace(/^join\./, '');
      expect(CATALOG.bn.join, key).toHaveProperty([k]);
      expect(CATALOG.en.join, key).toHaveProperty([k]);
    }
    for (const k of ['area.title', 'area.helper', 'offer.title', 'offer.area', 'offer.area.full']) {
      expect(CATALOG.bn.join, k).toHaveProperty([k]);
      expect(CATALOG.en.join, k).toHaveProperty([k]);
    }
    expect(CATALOG.bn.join['area.helper']).toBe('DeshMap খুললে এই এলাকার মানচিত্র ও ফিড আগে আসবে।'); // SPEC §5
    expect(CATALOG.en.join['area.helper']).toBe('DeshMap will open on this area’s map and feed.');
  });

  it('say the signed-out and full-list lines in the review’s words (C15 item 19; the one word list of C17 item 6)', () => {
    expect(CATALOG.bn.join['area.signed.out']).toBe('আপনি বেরিয়ে গেছেন। আবার ঢুকে এলাকা বেছে নিন।');
    expect(CATALOG.en.join['area.signed.out']).toBe('You are signed out. Sign in again to choose an area.');
    expect(CATALOG.bn.join['offer.area.full']).toBe('আপনার এলাকা {place}। অনুসরণের তালিকা পূর্ণ, তাই এটি অনুসরণ করা হয়নি।');
    expect(CATALOG.en.join['offer.area.full']).toBe('Your area is {place}. Your list of follows is full, so it was not followed.');
  });
});

describe('enterChoice (C15 item 21)', () => {
  const toke = place('UN-3489', 'union');
  it('takes the first result only when the list answers the text now in the box', () => {
    expect(enterChoice({ status: 'done' }, [toke, place('U-166', 'upazila')])).toBe(toke);
    // A newer request is running (the list on screen is the last text's), or it failed: Enter does nothing.
    expect(enterChoice({ status: 'loading' }, [toke])).toBeNull();
    expect(enterChoice({ status: 'error' }, [toke])).toBeNull();
    expect(enterChoice({ status: 'idle' }, [toke])).toBeNull();
    expect(enterChoice({ status: 'done' }, [])).toBeNull();
  });
});

describe('areaOfferKey and hereKey (C18 item 2)', () => {
  it('a chosen area says "your area"; where the member is now says "here now" in the switch’s own words', () => {
    expect(areaOfferKey({ followed: true })).toBe('join.offer.area');
    expect(areaOfferKey({ followed: false })).toBe('join.offer.area.full');
    expect(areaOfferKey({ followed: true, here: true })).toBe('join.here.place');
    expect(areaOfferKey({ followed: false, here: true })).toBe('join.here.place.full');
    expect(areaOfferKey({ followed: null, here: true })).toBe('join.here.now');
    expect(hereKey(true)).toBe('join.here.place');
    for (const lang of ['bn', 'en'] as const) {
      for (const k of ['place', 'place.full', 'now'] as const) {
        expect(CATALOG[lang].join[`here.${k}`], `${lang} here.${k}`).toBe(CATALOG[lang].contrib[`position.here.${k}`]);
      }
      expect(CATALOG[lang].join['here.place']).not.toContain(lang === 'bn' ? 'আপনার এলাকা' : 'Your area');
    }
  });

  it('the offered place is a button with a verb (C18 item 3)', () => {
    expect(CATALOG.bn.join['area.offered.choose']).toBe('{place} বেছে নিন');
    expect(CATALOG.en.join['area.offered.choose']).toBe('Choose {place}');
  });
});
