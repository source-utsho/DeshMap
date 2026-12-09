import { describe, expect, it } from 'vitest';
import { lotNo, lotUnit } from './lot-words';

// Review round 4 (10 Dec 2026): "লট Single:" and "পরিমাণ ২ Place" on Bangla pages.
describe('lotNo', () => {
  it('reads the ways the source numbers a lot', () => {
    expect(lotNo('Single', 0)).toEqual({ kind: 'single' });
    expect(lotNo('single lot.', 0)).toEqual({ kind: 'single' });
    expect(lotNo('01.', 0)).toEqual({ kind: 'number', n: '1' });
    expect(lotNo('1.00', 0)).toEqual({ kind: 'number', n: '1' });
    expect(lotNo('Lot-02', 0)).toEqual({ kind: 'number', n: '2' });
    expect(lotNo('N/A', 2)).toEqual({ kind: 'number', n: '3' });
    expect(lotNo(null, 0)).toEqual({ kind: 'number', n: '1' });
    expect(lotNo('WD-01', 0)).toEqual({ kind: 'raw', text: 'WD-01' });
  });
});

describe('lotUnit', () => {
  it('puts known units in Bangla and marks the rest as published', () => {
    expect(lotUnit('Place', 'bn')).toEqual({ text: 'জায়গা', asPublished: false });
    expect(lotUnit('Nos.', 'bn')).toEqual({ text: 'টি', asPublished: false });
    expect(lotUnit('LS', 'bn')).toEqual({ text: 'থোক', asPublished: false });
    expect(lotUnit('etc', 'bn')).toEqual({ text: 'etc', asPublished: true });
    expect(lotUnit('Place', 'en')).toEqual({ text: 'Place', asPublished: false });
    expect(lotUnit('', 'bn')).toBeNull();
  });
});
