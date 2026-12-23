import { describe, expect, it } from 'vitest';
import { noOfficeBar, noOfficeOk, noOfficeText } from './no-office';

// counts of the build of 23 Dec 2026 (live pub with etl.fill_tender_office applied)
const today = { works: 208_686, noOffice: 874, oldWorks: 179_459, oldNoOffice: 174 };

describe('noOfficeOk', () => {
  it('passes the counts of 23 Dec 2026', () => {
    expect(noOfficeOk(today)).toBe(true);
  });
  it('growth alone does not fail it: twice the works, twice the lag', () => {
    expect(noOfficeOk({ works: 417_372, noOffice: 1_748, oldWorks: 358_918, oldNoOffice: 348 })).toBe(true);
  });
  it('fails when the fill rule is lost (every tender-only work without an office)', () => {
    expect(noOfficeOk({ ...today, noOffice: 2_693 })).toBe(false);
  });
  it('fails on a broken office join', () => {
    expect(noOfficeOk({ ...today, noOffice: 208_686, oldNoOffice: 179_459 })).toBe(false);
  });
  it('fails when old works lose their office although the overall share is low', () => {
    expect(noOfficeOk({ ...today, noOffice: 1_200, oldNoOffice: 500 })).toBe(false);
  });
  it('the bars themselves pass, one more fails', () => {
    expect(noOfficeOk({ works: 10_000, noOffice: 75, oldWorks: 4_000, oldNoOffice: 10 })).toBe(true);
    expect(noOfficeOk({ works: 10_000, noOffice: 76, oldWorks: 4_000, oldNoOffice: 10 })).toBe(false);
    expect(noOfficeOk({ works: 10_000, noOffice: 75, oldWorks: 4_000, oldNoOffice: 11 })).toBe(false);
  });
  it('no tender works at all is a failure', () => {
    expect(noOfficeOk({ works: 0, noOffice: 0, oldWorks: 0, oldNoOffice: 0 })).toBe(false);
  });
  it('no old works yet: only the overall share counts', () => {
    expect(noOfficeOk({ works: 1_000, noOffice: 5, oldWorks: 0, oldNoOffice: 0 })).toBe(true);
  });
});

describe('noOfficeText', () => {
  it('says both shares', () => {
    expect(noOfficeText(today)).toBe('874 of 208,686 (0.42%); older than 90 days 174 of 179,459 (0.10%)');
    expect(noOfficeBar).toBe('≤ 0.75%; older than 90 days ≤ 0.25%');
  });
});
