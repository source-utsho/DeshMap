import { describe, expect, it } from 'vitest';
import {
  distanceToPath,
  isPlaceKey,
  nearestSites,
  photoYesVotes,
  pinHereBlocked,
  placeKey,
  shouldAsk,
  siteOutcome,
  tallyVotes,
  type SiteVote,
} from './confirm';

describe('placeKey', () => {
  it('keys a typed pin by its micro-degrees', () => {
    expect(placeKey({ precision: 1, point: [90.123456, 23.765432] })).toBe('typed:90123456:23765432');
    // 6-decimal values that are not exact in binary still give the build's number
    expect(placeKey({ precision: 1, point: [90.123455, 23.000001] })).toBe('typed:90123455:23000001');
  });
  it('prefers a citizen pin, then a gazetteer feature', () => {
    expect(placeKey({ precision: 1, point: [90, 23], citizenId: '42' })).toBe('citizen:42');
    expect(placeKey({ precision: 1, point: [90, 23], featureId: 'lged_edu:9f00a1' })).toBe('lged_edu:9f00a1');
  });
  it('keys roads and stretches', () => {
    expect(placeKey({ precision: 2, roadCode: '152334057' })).toBe('road:152334057');
    expect(placeKey({ precision: 2, roadCode: '152334057', stretch: [1100, 2099] })).toBe('stretch:152334057:1100-2099');
  });
  it('gives no key to areas or to lines without a road', () => {
    expect(placeKey({ precision: 3, point: [90, 23] })).toBeNull();
    expect(placeKey({ precision: 2 })).toBeNull();
    expect(placeKey({ precision: 1, point: null })).toBeNull();
    expect(placeKey({ precision: 2, roadCode: 'bad code' })).toBeNull();
  });
  it('accepts its own keys as keys', () => {
    for (const k of ['typed:90123456:23765432', 'citizen:42', 'road:152334057', 'stretch:1:0-10', 'osm:w123']) expect(isPlaceKey(k)).toBe(true);
    for (const k of ['', 'x', 'no key', 'Typed:1', 42, null]) expect(isPlaceKey(k)).toBe(false);
  });
});

describe('siteOutcome', () => {
  it('follows the rule of method 8', () => {
    expect(siteOutcome(0, 0)).toBe('open');
    expect(siteOutcome(1, 0)).toBe('open');
    expect(siteOutcome(2, 0)).toBe('confirmed');
    expect(siteOutcome(5, 1)).toBe('review');
    expect(siteOutcome(0, 1)).toBe('review');
    expect(siteOutcome(9, 2)).toBe('disputed');
  });
});

describe('tallyVotes', () => {
  let id = 0;
  const v = (person: string, answer: SiteVote['answer'], at: string, via: SiteVote['via'] = 'answer', key = 'typed:1:2'): SiteVote => ({
    placeKey: key,
    person,
    answer,
    via,
    at,
    contributionId: String(++id),
  });

  it('counts two people saying yes as confirmed, one person twice as one', () => {
    expect(tallyVotes([v('i:a', 'yes', '2026-12-01'), v('i:a', 'yes', '2026-12-02')]).get('typed:1:2')).toMatchObject({ yes: 1, outcome: 'open' });
    expect(tallyVotes([v('i:a', 'yes', '2026-12-01'), v('a:b', 'yes', '2026-12-02')]).get('typed:1:2')).toMatchObject({ yes: 2, outcome: 'confirmed' });
  });
  it('takes a person’s latest answer', () => {
    const t = tallyVotes([v('i:a', 'yes', '2026-12-01'), v('i:a', 'no', '2026-12-03'), v('i:b', 'yes', '2026-12-02')]).get('typed:1:2');
    expect(t).toMatchObject({ yes: 1, no: 1, outcome: 'review' });
  });
  it('lets an explicit answer win over the same person’s photo', () => {
    const t = tallyVotes([v('i:a', 'no', '2026-12-01'), v('i:a', 'yes', '2026-12-05', 'photo'), v('i:b', 'yes', '2026-12-02')]).get('typed:1:2');
    expect(t).toMatchObject({ yes: 1, no: 1, outcome: 'review' });
  });
  it('counts a photo as a yes', () => {
    const t = tallyVotes([v('i:a', 'yes', '2026-12-01', 'photo'), v('i:b', 'yes', '2026-12-02')]).get('typed:1:2');
    expect(t).toMatchObject({ yes: 2, outcome: 'confirmed' });
  });
  it('hides the pin on two people’s no, whatever the yeses', () => {
    const t = tallyVotes([v('i:a', 'no', '1'), v('i:b', 'no', '2'), v('i:c', 'yes', '3'), v('i:d', 'yes', '4'), v('i:e', 'yes', '5')]).get('typed:1:2');
    expect(t?.outcome).toBe('disputed');
  });
  it('lets not sure change nothing', () => {
    const t = tallyVotes([v('i:a', 'not_sure', '1'), v('i:b', 'yes', '2'), v('i:c', 'yes', '3')]).get('typed:1:2');
    expect(t).toMatchObject({ yes: 2, notSure: 1, outcome: 'confirmed' });
  });
  it('keeps sites apart', () => {
    const t = tallyVotes([v('i:a', 'yes', '1', 'answer', 'k:1'), v('i:b', 'yes', '2', 'answer', 'k:2')]);
    expect(t.get('k:1')?.outcome).toBe('open');
    expect(t.get('k:2')?.outcome).toBe('open');
  });
});

describe('on the phone', () => {
  const pin = { kind: 'pin' as const, at: [90.4, 23.8] as [number, number] };
  // about 0.0027° of latitude is 300 m
  const at = (dLat: number, accuracy = 10) => ({ lng: 90.4, lat: 23.8 + dLat, accuracy });

  it('asks near the site, or when it does not know where it is', () => {
    expect(shouldAsk(null, pin)).toBe(true);
    expect(shouldAsk(at(0.001), pin)).toBe(true);
    expect(shouldAsk(at(0.01), pin)).toBe(false);
    // a rough fix widens the distance, but at most by 100 m
    expect(shouldAsk(at(0.0035, 90), pin)).toBe(true);
    expect(shouldAsk(at(0.0045, 2000), pin)).toBe(false);
  });
  it('measures to a line by its nearest point', () => {
    const line = { kind: 'line' as const, path: [[[90.39, 23.8], [90.41, 23.8]] as [number, number][]] };
    expect(shouldAsk(at(0.002), line)).toBe(true);
    expect(distanceToPath([90.4, 23.801], [[90.39, 23.8], [90.41, 23.8]])).toBeCloseTo(110.6, 0);
    expect(distanceToPath([90.4, 23.801], [])).toBe(Infinity);
  });
  it('offers "Pin it here" only with a good fix', () => {
    expect(pinHereBlocked(null)).toBe('no_position');
    expect(pinHereBlocked(at(0, 12))).toBeNull();
    expect(pinHereBlocked(at(0, 50))).toBeNull();
    expect(pinHereBlocked(at(0, 51))).toBe('too_rough');
    expect(pinHereBlocked(at(0, Number.NaN))).toBe('too_rough');
  });
  it('counts a photo within 300 m of a pin as a yes for that pin', () => {
    const pins = [
      { placeKey: 'a', at: [90.4, 23.8] as [number, number] },
      { placeKey: 'b', at: [90.5, 23.8] as [number, number] },
    ];
    expect(photoYesVotes([[90.4, 23.801]], pins)).toEqual([{ placeKey: 'a', distanceM: 111 }]);
    expect(photoYesVotes([[90.4, 23.81]], pins)).toEqual([]);
    expect(photoYesVotes([], pins)).toEqual([]);
  });
  it('lists works with a site within 300 m, nearest first', () => {
    const works = [
      { id: 'far', sites: [{ shape: { kind: 'pin' as const, at: [90.4, 23.81] as [number, number] } }] },
      { id: 'near', sites: [{ shape: pin }] },
      { id: 'mid', sites: [{ shape: { kind: 'pin' as const, at: [90.4, 23.802] as [number, number] } }] },
    ];
    expect(nearestSites([90.4, 23.8], works).map((w) => w.id)).toEqual(['near', 'mid']);
  });
});
