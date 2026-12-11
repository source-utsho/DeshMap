import { describe, expect, it } from 'vitest';
import {
  addCounts,
  countRows,
  dayNumber,
  emptyCounts,
  emptyStageRows,
  fiscalYearStartOf,
  NO_DAY,
  perPersonOf,
  rowFilter,
  takaOf,
  workTypeIndex,
  type PlaceTree,
  type StageRows,
} from './counting';

// Places: 0 BD, 1 division, 2 district, 3 upazila A, 4 upazila B, 5 union A1, 6 union A2, 7 district 2
const tree: PlaceTree = { size: 8, divisionOf: Int16Array.from([-1, -1, 1, -1, -1, -1, -1, 1]), national: 0 };

interface Row {
  work: number;
  district?: number;
  upazila?: number;
  union?: number;
  day?: string | null;
  type?: string;
  fy?: string | null;
  value?: number | null;
  settled?: boolean;
}

function rows(list: Row[]): StageRows {
  const r = emptyStageRows(list.length);
  list.forEach((row, i) => {
    r.work[i] = row.work;
    r.district[i] = row.district ?? -1;
    r.upazila[i] = row.upazila ?? -1;
    r.union[i] = row.union ?? -1;
    r.sortDay[i] = row.day ? dayNumber(row.day) : NO_DAY;
    r.type[i] = workTypeIndex(row.type ?? 'road');
    r.fy[i] = fiscalYearStartOf(row.fy === undefined ? '2026-27' : row.fy);
    r.value[i] = row.value === undefined ? 100 : row.value === null ? Number.NaN : row.value;
    r.settled[i] = row.settled ? 1 : 0;
  });
  return r;
}

const all = rowFilter({});

describe('countRows', () => {
  it('counts the works with no site left to find (exact or a purchase) apart, once per place like the works themselves', () => {
    const counts = countRows(
      rows([
        { work: 1, district: 2, upazila: 3, union: 5, settled: true },
        { work: 1, district: 2, upazila: 3, union: 6, settled: true },
        { work: 2, district: 2, upazila: 3, union: 5 },
      ]),
      tree,
      all,
      emptyCounts(8),
    );
    expect(Array.from(counts.n)).toEqual([2, 2, 2, 2, 0, 2, 1, 0]);
    expect(Array.from(counts.settled)).toEqual([1, 1, 1, 1, 0, 1, 1, 0]);
    const both = addCounts(counts, counts);
    expect(both.settled[5]).toBe(2);
  });

  it('counts a work once in each place it is in, and in every ancestor', () => {
    const counts = countRows(rows([{ work: 1, district: 2, upazila: 3, union: 5 }]), tree, all, emptyCounts(8));
    expect(Array.from(counts.n)).toEqual([1, 1, 1, 1, 0, 1, 0, 0]);
  });

  it('counts a work in two unions of one upazila once in the upazila (as the feed lists it once)', () => {
    const counts = countRows(
      rows([
        { work: 1, district: 2, upazila: 3, union: 5 },
        { work: 1, district: 2, upazila: 3, union: 6 },
      ]),
      tree,
      all,
      emptyCounts(8),
    );
    expect(Array.from(counts.n)).toEqual([1, 1, 1, 1, 0, 1, 1, 0]);
    // Values are not split: the whole value in each place.
    expect(counts.taka[5]).toBe(100);
    expect(counts.taka[6]).toBe(100);
    expect(counts.taka[3]).toBe(100);
  });

  it('counts a work in two districts of one division once in the division', () => {
    const counts = countRows(
      rows([
        { work: 1, district: 2 },
        { work: 1, district: 7 },
      ]),
      tree,
      all,
      emptyCounts(8),
    );
    expect(counts.n[1]).toBe(1);
    expect(counts.n[2]).toBe(1);
    expect(counts.n[7]).toBe(1);
  });

  it('counts an unplaced work only in the country', () => {
    const counts = countRows(rows([{ work: 9 }]), tree, all, emptyCounts(8));
    expect(Array.from(counts.n)).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('keeps "no value published" apart from zero', () => {
    const counts = countRows(rows([{ work: 1, district: 2, upazila: 4, value: null }]), tree, all, emptyCounts(8));
    expect(counts.n[4]).toBe(1);
    expect(takaOf(counts, 4)).toBeNull();
    expect(takaOf(counts, 3)).toBe(0); // no works there at all: zero
  });
});

describe('rowFilter: the feed’s conditions', () => {
  const data = rows([
    { work: 1, district: 2, day: '2026-12-08', type: 'road', fy: '2025-26', value: 50_000 },
    { work: 2, district: 2, day: '2026-12-09', type: 'bridge_culvert', fy: '2026-27', value: 2_000_000 },
    { work: 3, district: 2, day: null, type: 'road', fy: null, value: null },
    { work: 4, district: 2, day: '2027-01-10', type: 'road', fy: '2026-27', value: 10_000_000 },
  ]);
  const ids = (keep: (r: StageRows, i: number) => boolean) => [0, 1, 2, 3].filter((i) => keep(data, i)).map((i) => data.work[i]);

  it('keeps an open tender from the day it closes on, not before', () => {
    expect(ids(rowFilter({}, { fromDay: dayNumber('2026-12-09') }))).toEqual([2, 4]);
  });

  it('filters by type, fiscal year and value as the SQL does (a missing value is in no range)', () => {
    expect(ids(rowFilter({ workTypes: ['road'] }))).toEqual([1, 3, 4]);
    expect(ids(rowFilter({ fyFrom: '2026-27', fyTo: '2026-27' }))).toEqual([2, 4]);
    expect(ids(rowFilter({ fyFrom: '2020-21', fyTo: '2025-26' }))).toEqual([1]);
    expect(ids(rowFilter({ minTaka: 1_000_000 }))).toEqual([2, 4]);
    expect(ids(rowFilter({ maxTaka: 2_000_000 }))).toEqual([1, 2]);
    expect(ids(rowFilter({ minTaka: 0 }))).toEqual([1, 2, 4]);
  });
});

describe('derived values', () => {
  it('adds stages together and gives taka per person only where the population is known', () => {
    const a = countRows(rows([{ work: 1, district: 2, value: 300 }]), tree, all, emptyCounts(8));
    const b = countRows(rows([{ work: 2, district: 2, value: 700 }]), tree, all, emptyCounts(8));
    const sum = addCounts(a, b);
    expect(sum.n[2]).toBe(2);
    expect(sum.taka[2]).toBe(1000);
    expect(perPersonOf(sum, 2, 10)).toBe(100);
    expect(perPersonOf(sum, 2, null)).toBeNull();
    expect(perPersonOf(sum, 2, 0)).toBeNull();
  });

  it('reads fiscal years and days', () => {
    expect(fiscalYearStartOf('2026-27')).toBe(2026);
    expect(fiscalYearStartOf('2026')).toBe(-1);
    expect(fiscalYearStartOf(null)).toBe(-1);
    expect(dayNumber('1970-01-02')).toBe(1);
    expect(workTypeIndex('road')).toBe(0);
    expect(workTypeIndex('nonsense')).toBe(255);
  });
});
