import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canAttachPosition, isAreaPlaceId, isOpenReportId, isRoadCode, OPEN_POSITION_MAX_ACCURACY_METRES, openReportAccess, openReportLeaves, openReportPath, openReportWhere } from './open-report';
import { CONTRIBUTION_KINDS } from './rules';

const UNION = { placeId: 'UN-3483', tier: 'union' };

describe('openReportWhere', () => {
  it('always gives the place, and the road when one is kept', () => {
    expect(openReportWhere(UNION, { code: '152703068' })).toEqual({ placeId: 'UN-3483', roadCode: '152703068' });
    expect(openReportWhere(UNION, null)).toEqual({ placeId: 'UN-3483', roadCode: null });
    expect(openReportWhere({ placeId: 'PS-12', tier: 'pourashava' }, null)?.placeId).toBe('PS-12');
    expect(openReportWhere({ placeId: 'CC-dhaka_north', tier: 'city_corporation' }, null)?.placeId).toBe('CC-dhaka_north');
  });

  it('cannot be sent without a union, pourashava or city corporation: it would be listed nowhere', () => {
    expect(openReportWhere(null, { code: '152703068' })).toBeNull();
    expect(openReportWhere({ placeId: 'U-166', tier: 'upazila' }, null)).toBeNull();
    expect(openReportWhere({ placeId: 'D-1', tier: 'district' }, { code: '1' })).toBeNull();
    // a tier and an id that disagree are not trusted either
    expect(openReportWhere({ placeId: 'U-166', tier: 'union' }, null)).toBeNull();
  });

  it('drops a road code that is not one', () => {
    expect(openReportWhere(UNION, { code: "1'; drop" })?.roadCode).toBeNull();
  });
});

describe('openReportLeaves', () => {
  it('sends the photo, what it shows and the place; the position stays unless turned on', () => {
    expect(openReportLeaves({ road: false, position: false, photoPlace: 'none' })).toEqual({ sent: ['photo', 'shows', 'place'], kept: ['position'] });
  });

  it('names the road when there is one, and the position only when the person attached it', () => {
    expect(openReportLeaves({ road: true, position: true, photoPlace: 'none' })).toEqual({ sent: ['photo', 'shows', 'road', 'place', 'position'], kept: [] });
  });

  it('says the place stored in the photo stays, unless its own switch sends it', () => {
    expect(openReportLeaves({ road: true, position: false, photoPlace: 'removed' }).kept).toEqual(['position', 'photoPlace']);
    expect(openReportLeaves({ road: true, position: false, photoPlace: 'kept' }).sent).toContain('photoPlace');
    expect(openReportLeaves({ road: true, position: false, photoPlace: 'none' }).kept).not.toContain('photoPlace');
  });
});

describe('canAttachPosition', () => {
  it('offers the exact position only on a fix of ± 1 km or better', () => {
    expect(canAttachPosition({ accuracy: 8 })).toBe(true);
    expect(canAttachPosition({ accuracy: OPEN_POSITION_MAX_ACCURACY_METRES })).toBe(true);
    expect(canAttachPosition({ accuracy: OPEN_POSITION_MAX_ACCURACY_METRES + 1 })).toBe(false);
    expect(canAttachPosition({ accuracy: Number.NaN })).toBe(false);
    expect(canAttachPosition({ accuracy: -1 })).toBe(false);
    expect(canAttachPosition(null)).toBe(false);
  });
});

describe('openReportAccess', () => {
  it('is public once approved, and otherwise only for its author and moderators', () => {
    expect(openReportAccess({ status: 'approved', isAuthor: false, isAdmin: false })).toBe('public');
    expect(openReportAccess({ status: 'pending', isAuthor: false, isAdmin: false })).toBe('none');
    expect(openReportAccess({ status: 'pending', isAuthor: true, isAdmin: false })).toBe('private');
    expect(openReportAccess({ status: 'pending', isAuthor: false, isAdmin: true })).toBe('private');
    expect(openReportAccess({ status: 'rejected', isAuthor: false, isAdmin: false })).toBe('none');
    expect(openReportAccess({ status: 'removed', isAuthor: true, isAdmin: false })).toBe('private');
    expect(openReportAccess({ status: 'withdrawn', isAuthor: true, isAdmin: false })).toBe('none');
  });
});

describe('ids', () => {
  it('takes only a positive whole number as a report id', () => {
    expect(isOpenReportId('42')).toBe(true);
    expect(isOpenReportId('0')).toBe(false);
    expect(isOpenReportId('4a')).toBe(false);
    expect(isOpenReportId('12345678901234567')).toBe(false);
  });
  it('accepts unions, pourashavas and city corporations only', () => {
    expect(['UN-1771', 'PS-12', 'CC-barishal'].every(isAreaPlaceId)).toBe(true);
    expect(['U-166', 'D-1', 'BD', 'UN-', 'UN-1 2', 7].some(isAreaPlaceId)).toBe(false);
  });

  it('accepts LGED road codes', () => {
    expect(isRoadCode('110060001')).toBe(true);
    expect(isRoadCode('')).toBe(false);
    expect(isRoadCode('a'.repeat(41))).toBe(false);
  });

  it('has its own page', () => {
    expect(openReportPath('42')).toBe('/open-report/42');
  });
});

describe('the database (migration 144)', () => {
  const sql = readFileSync(join(process.cwd(), 'db/migrations/144_open_reports.sql'), 'utf8');

  it('accepts every kind the code knows', () => {
    const list = /contribution_kind_check check \(kind in \(([^)]*)\)\)/.exec(sql)?.[1] ?? '';
    expect(list.split(',').map((s) => s.trim().replace(/'/g, ''))).toEqual([...CONTRIBUTION_KINDS]);
  });

  it('checks the same ids as the code', () => {
    expect(sql).toContain(`place_id ~ '^(UN|PS|CC)-[A-Za-z0-9_-]{1,60}$'`);
    expect(sql).toContain(`road_code ~ '^[A-Za-z0-9_-]{1,40}$'`);
  });
});
