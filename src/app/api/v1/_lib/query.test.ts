import { describe, expect, it } from 'vitest';
import { decodeApiCursor, encodeApiCursor, filtersToParams, isoFromPg, parseApiFilters, parseLimit } from './query';

const q = (s: string) => new URLSearchParams(s);

describe('parseLimit', () => {
  it('takes the default, a whole number in range, and nothing else', () => {
    expect(parseLimit(q(''), 20, 100)).toEqual({ ok: true, value: 20 });
    expect(parseLimit(q('limit=100'), 20, 100)).toEqual({ ok: true, value: 100 });
    for (const bad of ['0', '101', '-1', '2.5', 'ten', '99999']) expect(parseLimit(q(`limit=${bad}`), 20, 100).ok, bad).toBe(false);
  });
});

describe('cursors', () => {
  it('round-trip, and only for the list they came from', () => {
    const text = encodeApiCursor({ k: 'p:abc', s: 2, c: 'WzAsbnVsbCwiMCJd' });
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeApiCursor(text, 'p:abc')).toEqual({ ok: true, value: { k: 'p:abc', s: 2, c: 'WzAsbnVsbCwiMCJd' } });
    expect(decodeApiCursor(text, 'p:other').ok).toBe(false);
  });

  it('no cursor is the first page; a broken one is refused', () => {
    expect(decodeApiCursor(null, 'x')).toEqual({ ok: true, value: null });
    expect(decodeApiCursor('', 'x')).toEqual({ ok: true, value: null });
    for (const bad of ['abc', '!!', 'x'.repeat(500), encodeApiCursor({ k: 'x', s: 99, c: null }), Buffer.from('[1,2]').toString('base64url')]) {
      expect(decodeApiCursor(bad, 'x').ok, bad.slice(0, 20)).toBe(false);
    }
  });
});

describe('parseApiFilters', () => {
  it('reads every filter of the map’s URL', () => {
    expect(parseApiFilters(q('stage=tender_open,under_way&type=road&fy=2023-24..2025-26&min=100000&max=5000000'))).toEqual({
      ok: true,
      value: { stages: ['tender_open', 'under_way'], workTypes: ['road'], fyFrom: '2023-24', fyTo: '2025-26', minTaka: 100000, maxTaka: 5000000 },
    });
    expect(parseApiFilters(q('fy=2025-26'))).toEqual({ ok: true, value: { fyFrom: '2025-26', fyTo: '2025-26' } });
    expect(parseApiFilters(q('fy=2025-26..2023-24'))).toMatchObject({ value: { fyFrom: '2023-24', fyTo: '2025-26' } });
    expect(parseApiFilters(q(''))).toEqual({ ok: true, value: {} });
  });

  it('refuses what it does not know, naming what it does', () => {
    const stage = parseApiFilters(q('stage=ongoing'));
    expect(stage).toMatchObject({ ok: false });
    expect(!stage.ok && stage.detail).toContain('under_way');
    expect(parseApiFilters(q('type=roads')).ok).toBe(false);
    expect(parseApiFilters(q('fy=2025')).ok).toBe(false);
    expect(parseApiFilters(q('fy=2025-27')).ok).toBe(false);
    expect(parseApiFilters(q('min=ten')).ok).toBe(false);
    expect(parseApiFilters(q('min=500&max=100')).ok).toBe(false);
  });

  it('writes filters back in a fixed order, so equal filters give equal links', () => {
    const a = parseApiFilters(q('type=road&stage=under_way,tender_open'));
    const b = parseApiFilters(q('stage=tender_open,under_way&type=road'));
    expect(a.ok && b.ok && filtersToParams(a.value).toString()).toBe(b.ok && filtersToParams(b.value).toString());
  });
});

describe('isoFromPg', () => {
  it('reads timestamps as Postgres prints them', () => {
    expect(isoFromPg('2026-12-09 02:57:34.335212+00')).toBe('2026-12-09T02:57:34.335Z');
    expect(isoFromPg('2026-12-09 08:57:34+06')).toBe('2026-12-09T02:57:34.000Z');
    expect(isoFromPg('2026-12-09T02:57:34.335Z')).toBe('2026-12-09T02:57:34.335Z');
    expect(isoFromPg('unknown')).toBeNull();
    expect(isoFromPg(null)).toBeNull();
  });
});
