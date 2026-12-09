import { describe, expect, it } from 'vitest';
import type { Debarment } from '@/lib/data/firms';
import { debarmentStatus, inForce, isFirmMatch, orderEntries } from './debarment';

const entry = (over: Partial<Debarment>): Debarment => ({
  from: '2025-03-18',
  to: '2030-03-17',
  inForce: true,
  match: 'name_and_district',
  reason: null,
  debarredBy: null,
  firmAsListed: null,
  addressAsListed: null,
  firmsWithThisName: 4,
  sourceUrl: null,
  ...over,
});

const TODAY = '2026-12-09';

describe('inForce', () => {
  it('reads the dates against today, not the night the data was built', () => {
    expect(inForce(entry({ from: '2026-11-25', to: '2026-12-08', inForce: true }), TODAY)).toBe(false);
    expect(inForce(entry({ from: '2026-12-09', to: '2026-12-09', inForce: false }), TODAY)).toBe(true);
    expect(inForce(entry({ from: null, to: null, inForce: true }), TODAY)).toBe(true);
  });
});

describe('debarmentStatus', () => {
  it('says debarred only for a match that can stand for this firm', () => {
    expect(debarmentStatus([entry({})], TODAY)).toBe('debarred');
    expect(debarmentStatus([entry({ match: 'name_only', firmsWithThisName: 1 })], TODAY)).toBe('debarred');
    expect(debarmentStatus([entry({ match: 'name_only', firmsWithThisName: 3 })], TODAY)).toBe('name_in_force');
  });

  it('separates a past listing from none at all', () => {
    expect(debarmentStatus([entry({ from: '2023-05-23', to: '2024-05-22', inForce: false })], TODAY)).toBe('past');
    expect(debarmentStatus([], TODAY)).toBe('none');
  });

  it('a firm match in force wins over a name-only one', () => {
    expect(debarmentStatus([entry({ match: 'name_only', firmsWithThisName: 3 }), entry({})], TODAY)).toBe('debarred');
    expect(isFirmMatch({ match: 'name_only', firmsWithThisName: null })).toBe(false);
  });
});

describe('orderEntries', () => {
  it('puts what is in force first, then the latest', () => {
    const old = entry({ from: '2023-05-23', to: '2024-05-22' });
    const nameOnly = entry({ from: '2026-01-01', to: '2027-01-01', match: 'name_only' });
    const current = entry({ from: '2025-03-18', to: '2030-03-17' });
    const older = entry({ from: '2019-01-01', to: '2020-01-01' });
    expect(orderEntries([older, old, nameOnly, current], TODAY)).toEqual([current, nameOnly, old, older]);
  });
});
