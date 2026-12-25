import { describe, expect, it } from 'vitest';
import { defaultReach, nowUrl, reachOptions } from './client';

describe('reachOptions (A8)', () => {
  it('offers the union only when the map is on one, never a reach narrower than the place', () => {
    expect(reachOptions('union')).toEqual(['union', 'upazila', 'district', 'country']);
    expect(reachOptions('pourashava')).toEqual(['union', 'upazila', 'district', 'country']);
    expect(reachOptions('upazila')).toEqual(['upazila', 'district', 'country']);
    expect(reachOptions('city_corporation')).toEqual(['upazila', 'district', 'country']);
    expect(reachOptions('district')).toEqual(['district', 'country']);
    expect(reachOptions('division')).toEqual(['district', 'country']);
    expect(reachOptions('national')).toEqual(['country']);
    expect(reachOptions(null)).toEqual(['country']);
  });

  it('starts at the upazila wherever the row has it', () => {
    expect(defaultReach(reachOptions('union'))).toBe('upazila');
    expect(defaultReach(reachOptions('upazila'))).toBe('upazila');
    expect(defaultReach(reachOptions('district'))).toBe('district');
    expect(defaultReach(reachOptions(null))).toBe('country');
  });
});

describe('nowUrl', () => {
  it('is the same address for the same query, older and cursor only when set', () => {
    expect(nowUrl({ place: 'U-166', reach: 'upazila' })).toBe('/api/now?place=U-166&reach=upazila');
    expect(nowUrl({ place: 'U-166', reach: 'district', older: true, cursor: 'abc' })).toBe('/api/now?place=U-166&reach=district&older=1&cursor=abc');
  });

  it('asks for people’s posts alone only with their chip on (step 3, C25)', () => {
    expect(nowUrl({ place: 'U-166', reach: 'upazila', posts: true })).toBe('/api/now?place=U-166&reach=upazila&posts=1');
    expect(nowUrl({ place: 'U-166', reach: 'upazila', posts: false })).toBe('/api/now?place=U-166&reach=upazila');
  });
});
