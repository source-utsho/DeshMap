import { describe, expect, it } from 'vitest';
import { filterQuery, homeHref, parseHomeParams } from './home-url';
import { mapStages, NOW_STAGES, parseMetric } from './metric';

describe('the map route address', () => {
  it('reads a place, a work, the filters and the metric', () => {
    const state = parseHomeParams(new URLSearchParams('place=U-166&work=c-123&stage=tender_open,completed&type=road&fy=2024-25..2026-27&min=100000&metric=taka'));
    expect(state).toEqual({
      place: 'U-166',
      work: 'C-123',
      filters: { stages: ['tender_open', 'completed'], workTypes: ['road'], fyFrom: '2024-25', fyTo: '2026-27', minTaka: 100000 },
      metric: 'taka',
    });
  });

  it('drops what it cannot read', () => {
    expect(parseHomeParams({ place: 'not a place!', work: 'X-1', metric: 'votes' })).toEqual({ place: null, work: null, filters: {}, metric: 'works' });
    // A slug is for /place pages; the map selects by id.
    expect(parseHomeParams({ place: 'gazipur-kapasia' }).place).toBeNull();
  });

  it('writes equal states as equal addresses, leaving defaults out', () => {
    expect(homeHref({})).toBe('/');
    expect(homeHref({ place: 'BD', metric: 'works' })).toBe('/');
    expect(homeHref({ place: 'U-166' })).toBe('/?place=U-166');
    expect(homeHref({ place: 'U-166', work: 'C-1', filters: { workTypes: ['road'], stages: ['completed', 'tender_open'] }, metric: 'per_person' })).toBe(
      '/?place=U-166&work=C-1&stage=tender_open%2Ccompleted&type=road&metric=per_person',
    );
  });

  it('round-trips', () => {
    const href = homeHref({ place: 'UN-4200', filters: { fyFrom: '2025-26', fyTo: '2025-26', maxTaka: 5_000_000 }, metric: 'taka' });
    const back = parseHomeParams(new URLSearchParams(href.slice(2)));
    expect(homeHref(back)).toBe(href);
  });

  it('gives the filter part alone for tile addresses', () => {
    expect(filterQuery({})).toBe('');
    expect(filterQuery({ stages: ['overdue'], minTaka: 0 })).toBe('stage=overdue&min=0');
  });
});

describe('what the map counts', () => {
  it('counts the works going on now unless stages are chosen', () => {
    expect(mapStages({})).toEqual(['tender_open', 'under_way', 'overdue']);
    expect(mapStages({ stages: [] })).toBe(NOW_STAGES);
    expect(mapStages({ stages: ['completed'] })).toEqual(['completed']);
  });

  it('shades by the number of works unless told otherwise', () => {
    expect(parseMetric(null)).toBe('works');
    expect(parseMetric('per_person')).toBe('per_person');
    expect(parseMetric('PER_PERSON')).toBe('works');
  });
});
