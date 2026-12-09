import { describe, expect, it } from 'vitest';
import { isMapUrl, mapReturnHref, markMapReturn, readSheetPosition, rememberMapUrl, saveSheetPosition, takeMapReturn } from './map-return';

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

describe('back to the map', () => {
  it('goes to the page’s own place first', () => {
    const store = memory();
    rememberMapUrl('/?place=U-1', store);
    expect(mapReturnHref('D-20', store, null)).toBe('/?place=D-20');
  });

  it('else to the map as it was left in this visit, else the last place, else the country', () => {
    const store = memory();
    expect(mapReturnHref(null, store, null)).toBe('/');
    expect(mapReturnHref(null, store, 'U-166')).toBe('/?place=U-166');
    rememberMapUrl('/?place=U-166&stage=tender_open', store);
    expect(mapReturnHref(null, store, 'U-9')).toBe('/?place=U-166&stage=tender_open');
  });

  it('never leads off the map', () => {
    const store = memory();
    for (const bad of ['https://evil.example/', '//evil.example/?x', '/w/C-1', 'javascript:alert(1)']) {
      rememberMapUrl(bad, store);
      expect(mapReturnHref(null, store, null)).toBe('/');
    }
    store.setItem('deshmap.mapUrl', '//evil.example');
    expect(mapReturnHref(null, store, null)).toBe('/');
    expect(mapReturnHref('<script>', store, null)).toBe('/');
    expect(isMapUrl('/?place=U-1')).toBe(true);
  });
});

describe('where the sheet stood', () => {
  it('is kept per map address and read back', () => {
    const store = memory();
    expect(readSheetPosition('/?place=U-166', store)).toBeNull();
    saveSheetPosition('/?place=U-166', { stop: 'full', scrollTop: 2209.4 }, store);
    saveSheetPosition('/?place=U-1', { stop: 'half', scrollTop: 0 }, store);
    expect(readSheetPosition('/?place=U-166', store)).toEqual({ stop: 'full', scrollTop: 2209 });
    saveSheetPosition('/?place=U-166', { stop: 'half', scrollTop: 10 }, store);
    expect(readSheetPosition('/?place=U-166', store)).toEqual({ stop: 'half', scrollTop: 10 });
  });

  it('keeps at most twenty addresses and ignores what it cannot trust', () => {
    const store = memory();
    for (let i = 0; i < 30; i++) saveSheetPosition(`/?place=U-${i}`, { stop: 'full', scrollTop: i }, store);
    expect(JSON.parse(store.getItem('deshmap.sheetPositions')!)).toHaveLength(20);
    expect(readSheetPosition('/?place=U-29', store)?.scrollTop).toBe(29);
    expect(readSheetPosition('/?place=U-0', store)).toBeNull();
    store.setItem('deshmap.sheetPositions', '{oops');
    expect(readSheetPosition('/?place=U-29', store)).toBeNull();
    store.setItem('deshmap.sheetPositions', JSON.stringify([['/?place=U-1', { stop: 'sideways', scrollTop: 5 }]]));
    expect(readSheetPosition('/?place=U-1', store)).toBeNull();
  });
});

describe('a return to the map', () => {
  it('counts once, and only soon after the press', () => {
    const store = memory();
    expect(takeMapReturn(1000, store)).toBe(false);
    markMapReturn(1000, store);
    expect(takeMapReturn(2000, store)).toBe(true);
    expect(takeMapReturn(2001, store)).toBe(false);
    markMapReturn(1000, store);
    expect(takeMapReturn(60_000, store)).toBe(false);
  });
});
