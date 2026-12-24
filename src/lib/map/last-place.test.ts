import { describe, expect, it } from 'vitest';
import { activeFilterCount } from './home-view';
import { markRestored, readLastPlace, saveLastPlace, shouldRestore, startPlace, takeRestore, type LastPlace } from './last-place';

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

const kapasia: LastPlace = { placeId: 'U-166', tier: 'upazila', nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', bbox: [90.5, 24.0, 90.7, 24.2] };

describe('the last place, on the device', () => {
  it('is remembered and read back', () => {
    const store = memory();
    expect(readLastPlace(store)).toBeNull();
    saveLastPlace(kapasia, store);
    expect(readLastPlace(store)).toEqual(kapasia);
  });

  it('never holds a position, only the place', () => {
    const store = memory();
    saveLastPlace(kapasia, store);
    expect([...store.data.values()].join()).not.toMatch(/lat|lng|coord/i);
  });

  it('ignores what it cannot trust', () => {
    const store = memory();
    store.setItem('deshmap.lastPlace', '{not json');
    expect(readLastPlace(store)).toBeNull();
    store.setItem('deshmap.lastPlace', JSON.stringify({ placeId: '<script>', tier: 'upazila' }));
    expect(readLastPlace(store)).toBeNull();
    store.setItem('deshmap.lastPlace', JSON.stringify({ placeId: 'U-1', tier: 'galaxy' }));
    expect(readLastPlace(store)).toBeNull();
    store.setItem('deshmap.lastPlace', JSON.stringify({ placeId: 'U-1', tier: 'upazila', bbox: [1, 2] }));
    expect(readLastPlace(store)).toMatchObject({ placeId: 'U-1', bbox: null });
    store.setItem('deshmap.lastPlace', JSON.stringify({ placeId: 'CC-dhaka_north', tier: 'city_corporation' }));
    expect(readLastPlace(store)).toMatchObject({ placeId: 'CC-dhaka_north' });
  });

  it('survives storage that refuses', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readLastPlace(broken)).toBeNull();
    expect(() => saveLastPlace(kapasia, broken)).not.toThrow();
    expect(shouldRestore(new URLSearchParams(), broken)).toBe(false);
    expect(readLastPlace(null)).toBeNull();
  });

  it('is opened only on a bare map address, once per visit', () => {
    const visit = memory();
    expect(shouldRestore(new URLSearchParams('place=D-1'), visit)).toBe(false);
    expect(shouldRestore(new URLSearchParams('work=C-1'), visit)).toBe(false);
    expect(shouldRestore(new URLSearchParams('stage=completed'), visit)).toBe(true);
    markRestored(visit);
    expect(shouldRestore(new URLSearchParams(), visit)).toBe(false);
  });

  // Review round 3: offline, closing /?place=D-20 loads the bare map, which then reopened D-20.
  it('is not opened after a visit that arrived on a place, even when that place is closed', () => {
    const visit = memory();
    expect(takeRestore(new URLSearchParams('place=D-20'), visit)).toBe(false);
    expect(takeRestore(new URLSearchParams(), visit)).toBe(false);
    const fresh = memory();
    expect(takeRestore(new URLSearchParams(), fresh)).toBe(true);
    expect(takeRestore(new URLSearchParams(), fresh)).toBe(false);
  });
});

// Network step 2, B16: a signed-in member's area (or "here now" place), handed in by the server,
// is opened ahead of the place this device looked at last.
describe('the start place of a visit', () => {
  const area: LastPlace = { placeId: 'D-1', tier: 'district', nameBn: 'জেলা', nameEn: 'District', bbox: null };

  it('is the member\'s place when the server gives one, ahead of the device\'s last place', () => {
    expect(startPlace(area, kapasia)).toBe(area);
    expect(startPlace(area, null)).toBe(area);
  });

  it('is the device\'s last place otherwise, as before', () => {
    expect(startPlace(null, kapasia)).toBe(kapasia);
    expect(startPlace(undefined, kapasia)).toBe(kapasia);
    expect(startPlace(null, null)).toBeNull();
  });
});

describe('activeFilterCount', () => {
  it('counts each kind of filter once', () => {
    expect(activeFilterCount({})).toBe(0);
    expect(activeFilterCount({ stages: ['completed', 'planned'], workTypes: ['road'], fyFrom: '2024-25', fyTo: '2025-26', minTaka: 0 })).toBe(4);
    expect(activeFilterCount({ maxTaka: 5 })).toBe(1);
  });
});
