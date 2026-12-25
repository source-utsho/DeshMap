import { describe, expect, it } from 'vitest';
import type { NowEventItem, NowFoldItem, NowPostItem } from '@/lib/data/now';
import type { WorkCardData } from '@/lib/data/types';
import type { PageKind } from '@/lib/posts/types';
import { followMark, followTargets } from './follow-mark';

// The "You follow" mark is decided on the device (PLAN §2c, A12): an item is marked when the work,
// its buying office, its firm or one of its places (union, upazila, district) is followed.

const card = (over: Partial<WorkCardData> = {}): WorkCardData => ({
  workId: '1048576',
  recordId: 'T-1048576',
  headlineBn: null,
  headlineEn: null,
  title: null,
  workType: 'road',
  stage: 'tender_open',
  valueTaka: null,
  valueKind: null,
  keyDate: null,
  place: null,
  precision: 3,
  firm: null,
  office: null,
  ...over,
});

const event = (over: Partial<NowEventItem> = {}): NowEventItem => ({
  type: 'event',
  key: 'e:1',
  event: 'tender',
  date: '2026-12-20',
  card: card(),
  officeId: '700001',
  firmId: '800001',
  placeIds: ['UN-9001', 'U-166', 'D-33'],
  ...over,
});

const fold = (over: Partial<NowFoldItem> = {}): NowFoldItem => ({
  type: 'fold',
  key: 'f:1',
  event: 'tender',
  date: '2026-12-20',
  officeId: '700001',
  officeName: 'An office',
  n: 7,
  open: 'sealed',
  ...over,
});

/** A post on a page; the office, firm and places are what the server gives with it. */
const post = (kind: PageKind, id: string, over: Partial<NowPostItem> = {}): NowPostItem => ({
  type: 'post',
  key: 'post:1',
  date: '2026-12-20',
  post: { page: { kind, id } } as NowPostItem['post'],
  officeId: null,
  firmId: null,
  placeIds: [],
  ...over,
});

describe('followMark', () => {
  it('marks nothing when nothing is followed', () => {
    expect(followMark(event(), [])).toBe(false);
    expect(followMark(fold(), [])).toBe(false);
  });

  it('marks the work followed, by its record id in any spelling the store keeps', () => {
    expect(followMark(event(), [{ kind: 'work', id: 'T-1048576' }])).toBe(true);
    expect(followMark(event(), [{ kind: 'work', id: 't-১০৪৮৫৭৬' }])).toBe(true);
    expect(followMark(event(), [{ kind: 'work', id: 'T-1048577' }])).toBe(false);
  });

  it('marks the buying office followed, on an event and on a fold', () => {
    expect(followMark(event(), [{ kind: 'office', id: '700001' }])).toBe(true);
    expect(followMark(fold(), [{ kind: 'office', id: '700001' }])).toBe(true);
    expect(followMark(fold(), [{ kind: 'office', id: '700002' }])).toBe(false);
    expect(followMark(event({ officeId: null }), [{ kind: 'office', id: '700001' }])).toBe(false);
  });

  it('marks the firm followed', () => {
    expect(followMark(event(), [{ kind: 'firm', id: '800001' }])).toBe(true);
    expect(followMark(event({ firmId: null }), [{ kind: 'firm', id: '800001' }])).toBe(false);
    // An office id is not a firm id even when the digits are the same.
    expect(followMark(event({ firmId: '700001' }), [{ kind: 'office', id: '800001' }])).toBe(false);
  });

  it('marks each place tier: union, upazila, district', () => {
    expect(followMark(event(), [{ kind: 'place', id: 'UN-9001' }])).toBe(true);
    expect(followMark(event(), [{ kind: 'place', id: 'U-166' }])).toBe(true);
    expect(followMark(event(), [{ kind: 'place', id: 'D-33' }])).toBe(true);
    expect(followMark(event(), [{ kind: 'place', id: 'U-167' }])).toBe(false);
    // A fold carries no places: only its office can mark it.
    expect(followMark(fold(), [{ kind: 'place', id: 'U-166' }])).toBe(false);
  });

  it('marks everything when the whole country is followed', () => {
    expect(followMark(event({ placeIds: [] }), [{ kind: 'place', id: 'BD' }])).toBe(true);
    expect(followMark(fold(), [{ kind: 'place', id: 'BD' }])).toBe(true);
  });

  it('marks a post on a work as the work’s events, and one on another page with that page or a place above it', () => {
    const onWork = post('work', 'T-1048576', { officeId: '700001', firmId: '800001', placeIds: ['UN-9001', 'U-166', 'D-33'] });
    for (const [kind, id] of [['work', 'T-1048576'], ['office', '700001'], ['firm', '800001'], ['place', 'U-166'], ['place', 'BD']] as const)
      expect(followMark(onWork, [{ kind, id }]), `${kind} ${id}`).toBe(true);
    expect(followMark(onWork, [{ kind: 'work', id: 'T-1048577' }])).toBe(false);
    expect(followMark(post('place', 'UN-9001', { placeIds: ['UN-9001', 'U-166', 'D-33', 'DIV-3'] }), [{ kind: 'place', id: 'DIV-3' }])).toBe(true);
    expect(followMark(post('place', 'U-166', { placeIds: ['U-166', 'D-33', 'DIV-3'] }), [{ kind: 'place', id: 'UN-9001' }])).toBe(false);
    expect(followMark(post('firm', '800001', { firmId: '800001' }), [{ kind: 'firm', id: '800001' }])).toBe(true);
    // An office and a firm of one number are two pages.
    expect(followMark(post('firm', '800001', { firmId: '800001' }), [{ kind: 'office', id: '800001' }])).toBe(false);
  });

  it('does not mark on a kind that is not followed but shares an id', () => {
    expect(followMark(event(), [{ kind: 'firm', id: '700001' }])).toBe(false);
    expect(followMark(event(), [{ kind: 'place', id: 'T-1048576' }])).toBe(false);
  });
});

describe('followTargets', () => {
  it('sends only kind and id, never when the item was followed', () => {
    const items = [
      { kind: 'place' as const, id: 'U-166', since: '2026-12-01T00:00:00Z' },
      { kind: 'office' as const, id: '700001', since: '2026-12-02T00:00:00Z' },
    ];
    expect(followTargets(items)).toEqual([
      { kind: 'place', id: 'U-166' },
      { kind: 'office', id: '700001' },
    ]);
  });
});
