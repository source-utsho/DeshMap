// Unit tests for the isomorphic rules of the data layer (no database).

import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor } from './cursor';
import { feedUrl, parseFeedQuery } from './feed-source';
import { feedFiltersToParams, hasFilters, hasWorkFilters, normaliseFiscalYear, parseFeedFilters } from './filters';
import { keyDate } from './key-date';
import { combinedParts, DEFAULT_SECTIONS, feedClock, isFeedSectionKey, mainSections, sectionParts } from './sections';

describe('keyDate', () => {
  const d = { closesAt: '2027-01-12T05:00:00.000Z', stageAt: '2026-08-14', signedAt: '2026-10-02', plannedCompletion: '2027-06-30' };
  it('picks the date that matters at each stage', () => {
    expect(keyDate('tender_open', d)).toBe(d.closesAt);
    expect(keyDate('tender_closed', d)).toBe(d.closesAt);
    expect(keyDate('planned', d)).toBe(d.stageAt);
    expect(keyDate('under_way', d)).toBe(d.plannedCompletion);
    expect(keyDate('overdue', d)).toBe(d.plannedCompletion);
    expect(keyDate('completion_unpublished', d)).toBe(d.plannedCompletion);
    expect(keyDate('completed', d)).toBe(d.stageAt);
    expect(keyDate('cancelled', d)).toBe(d.stageAt);
  });
  it('gives no date rather than another one under the wrong label', () => {
    expect(keyDate('under_way', { ...d, plannedCompletion: null })).toBeNull();
    expect(keyDate('cancelled', { ...d, stageAt: null })).toBeNull();
  });
  it('gives an overdue work the date it was due, a later status end included (one date on a page)', () => {
    expect(keyDate('overdue', { ...d, overdueDue: '2026-06-28' })).toBe('2026-06-28');
    expect(keyDate('under_way', { ...d, overdueDue: '2026-06-28' })).toBe(d.plannedCompletion);
  });
  // Review round 2 (9 Dec 2026): C-911857's card said "was due 28 June 2026" where its page said "due 31 May 2027".
  it('gives a work under way the later end of a current status, as the page does', () => {
    expect(keyDate('under_way', { ...d, plannedCompletion: '2026-06-28', statusEnd: '2027-05-31' })).toBe('2027-05-31');
    expect(keyDate('under_way', { ...d, statusEnd: '2027-01-31' })).toBe(d.plannedCompletion);
    expect(keyDate('completion_unpublished', { ...d, statusEnd: '2027-12-31' })).toBe(d.plannedCompletion);
  });
});

describe('cursor', () => {
  it('round-trips', () => {
    for (const c of [
      { p: 0, d: '2026-12-09', w: '123' },
      { p: 3, d: null, w: '4409085938171862' },
      { p: 1, d: '2027-01-12T05:00:00.000Z', w: '0' },
    ]) {
      expect(decodeCursor(encodeCursor(c))).toEqual(c);
    }
    expect(encodeCursor({ p: 0, d: '2026-12-09', w: '1' })).toMatch(/^[A-Za-z0-9_-]+$/);
  });
  it('turns anything it did not write into "the first page"', () => {
    const bad = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    for (const text of ['', 'abc', '!!!', bad([0, 'x', '1']), bad([0, null, '-1']), bad([0, null, '1', 4]), bad([99, null, '1']), bad({ p: 0 }), 'x'.repeat(300), null, undefined]) {
      expect(decodeCursor(text as string)).toBeNull();
    }
  });
});

describe('filters', () => {
  it('reads the URL forgivingly and drops what it cannot read', () => {
    expect(parseFeedFilters(new URLSearchParams('stage=tender_open,under_way,nonsense&type=road&fy=2026-27&min=1000&max=x'))).toEqual({
      stages: ['tender_open', 'under_way'],
      workTypes: ['road'],
      fyFrom: '2026-27',
      fyTo: '2026-27',
      minTaka: 1000,
    });
    expect(parseFeedFilters({ fy: '2026-27..2023-24', min: '900', max: '100' })).toEqual({ fyFrom: '2023-24', fyTo: '2026-27', minTaka: 100, maxTaka: 900 });
    expect(parseFeedFilters({ stage: 'nothing', fy: '2026-28', min: '-5' })).toEqual({});
    expect(parseFeedFilters({ type: ['road,bridge_culvert', 'other'] })).toEqual({ workTypes: ['road', 'bridge_culvert'] });
  });
  it('writes them back in a fixed order', () => {
    const params = feedFiltersToParams({ workTypes: ['bridge_culvert', 'road'], stages: ['under_way', 'tender_open'], fyFrom: '2024-25', fyTo: '2026-27', minTaka: 5 });
    expect(params.toString()).toBe('stage=tender_open%2Cunder_way&type=road%2Cbridge_culvert&fy=2024-25..2026-27&min=5');
    expect(parseFeedFilters(params)).toEqual({ stages: ['tender_open', 'under_way'], workTypes: ['road', 'bridge_culvert'], fyFrom: '2024-25', fyTo: '2026-27', minTaka: 5 });
  });
  it('knows which filters need the work row', () => {
    expect(hasWorkFilters({ stages: ['planned'] })).toBe(false);
    expect(hasFilters({ stages: ['planned'] })).toBe(true);
    expect(hasWorkFilters({ minTaka: 0 })).toBe(true);
    expect(normaliseFiscalYear('2026-27')).toBe('2026-27');
    expect(normaliseFiscalYear('2099-01')).toBeNull();
  });
});

describe('sections', () => {
  const clock = feedClock(new Date('2026-12-09T05:00:00Z'));
  it('reads the clock in Dhaka and the fiscal year from July', () => {
    expect(clock).toEqual({ today: '2026-12-09', fiscalYear: '2026-27', fyStart: '2026-07-01', fyEnd: '2027-06-30' });
    expect(feedClock(new Date('2026-06-30T18:30:00Z')).today).toBe('2026-07-01');
    expect(feedClock(new Date('2026-06-30T18:30:00Z')).fiscalYear).toBe('2026-27');
  });
  it('shows the five sections of docs/SPEC.md §2 by default, in order', () => {
    expect(mainSections({})).toEqual(['tender_open', 'under_way', 'overdue', 'planned_this_year', 'finished_recently']);
    expect(DEFAULT_SECTIONS).toHaveLength(5);
  });
  it('shows one section per chosen stage, and a chosen year replaces "this year"', () => {
    expect(mainSections({ stages: ['completed', 'tender_closed', 'planned'] })).toEqual(['planned', 'tender_closed', 'completed']);
    expect(mainSections({ fyFrom: '2024-25', fyTo: '2024-25' })).toContain('planned');
    expect(mainSections({ fyFrom: '2024-25', fyTo: '2024-25' })).not.toContain('planned_this_year');
  });
  it('reads open tenders soonest first from today and plans within this fiscal year', () => {
    expect(sectionParts('tender_open', clock)).toEqual([{ stage: 'tender_open', order: 'asc', from: '2026-12-09' }]);
    expect(sectionParts('planned_this_year', clock)).toEqual([{ stage: 'planned', order: 'asc', from: '2026-07-01', to: '2027-06-30' }]);
    expect(sectionParts('finished_recently', clock)).toEqual([{ stage: 'completed', order: 'desc' }]);
    expect(sectionParts('completion_unpublished', clock)).toEqual([{ stage: 'completion_unpublished', order: 'desc' }]);
    for (const key of DEFAULT_SECTIONS) for (const part of sectionParts(key, clock)) if (part.order === 'asc') expect(part.from).toBeTruthy();
    expect(combinedParts({}, clock).map((p) => p.stage)).toEqual(['tender_open', 'under_way', 'overdue', 'planned', 'completed']);
    expect(isFeedSectionKey('also_district')).toBe(true);
    expect(isFeedSectionKey('bogus')).toBe(false);
  });
});

describe('feed URLs', () => {
  it('round-trip a place section with filters, a firm and an office', () => {
    const place = feedUrl({ kind: 'place', placeId: 'U-166', section: 'under_way', filters: { workTypes: ['road'] } }, 'abc', 10);
    expect(place).toBe('/api/feed?place=U-166&section=under_way&type=road&cursor=abc&limit=10');
    const q = parseFeedQuery(new URL(place, 'http://x').searchParams);
    expect(q.ok && q.query).toEqual({ source: { kind: 'place', placeId: 'U-166', section: 'under_way', filters: { workTypes: ['road'] } }, cursor: 'abc', limit: 10 });
    const firm = parseFeedQuery(new URL(feedUrl({ kind: 'firm', firmId: '1016613' }, null), 'http://x').searchParams);
    expect(firm.ok && firm.query).toEqual({ source: { kind: 'firm', firmId: '1016613' }, cursor: null, limit: 20 });
    expect(parseFeedQuery(new URLSearchParams('office=42')).ok).toBe(true);
  });
  it('refuses what is not a feed query', () => {
    for (const bad of ['', 'place=U-166', 'place=U-166&section=nope', 'firm=1&office=2', 'firm=abc', 'place=x;drop&section=under_way', 'firm=1&limit=500', 'firm=1&limit=21', 'firm=1&cursor=a/b', `firm=1&cursor=${'a'.repeat(241)}`]) {
      expect(parseFeedQuery(new URLSearchParams(bad)).ok, bad).toBe(false);
    }
  });
});
