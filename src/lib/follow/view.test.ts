import { describe, expect, it } from 'vitest';
import type { WorkCardData } from '../data/types';
import type { UpdatesResponse } from './api';
import { FRESH_MS } from './news';
import { EMPTY_STATE, type DeviceState } from './state';
import { newsCount, ordered, updatesRequest, visit } from './view';

const NOW = new Date('2026-12-09T06:00:00.000Z');
const card = (workId: string, recordId: string): WorkCardData => ({
  workId,
  recordId,
  headlineBn: 'ক',
  headlineEn: 'k',
  title: null,
  workType: 'road',
  stage: 'tender_open',
  valueTaka: null,
  valueKind: null,
  keyDate: null,
  place: null,
  precision: 6,
  firm: null,
  office: null,
});
const KAPASIA = { placeId: 'U-166', tier: 'upazila' as const, nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', slug: 'gazipur-kapasia' };

const state: DeviceState = {
  ...EMPTY_STATE,
  items: [
    { kind: 'work', id: 'T-9', since: '2026-12-01T00:00:00.000Z' },
    { kind: 'place', id: 'U-166', since: '2026-12-01T00:00:00.000Z' },
    { kind: 'firm', id: '7', since: '2026-12-01T00:00:00.000Z' },
    { kind: 'place', id: 'U-1', since: '2026-12-02T00:00:00.000Z' },
  ],
  seen: {
    'work:T-9': { at: '2026-12-08T00:00:00.000Z', stage: 'tender_open' },
    'place:U-166': { at: '2026-12-08T00:00:00.000Z', ids: ['T-1', 'T-2'], fresh: ['T-2'], freshUntil: new Date(NOW.getTime() + 600_000).toISOString() },
  },
};

describe('asking what is new', () => {
  it('sends each item with what was seen of it; a work needs only its id', () => {
    expect(updatesRequest(state, NOW)).toEqual([
      { kind: 'work', id: 'T-9', since: '2026-12-01T00:00:00.000Z' },
      // T-2 was new at the last visit and is still marked: asked for again, so its card returns.
      { kind: 'place', id: 'U-166', since: '2026-12-01T00:00:00.000Z', seen: ['T-1'] },
      { kind: 'firm', id: '7', since: '2026-12-01T00:00:00.000Z', seen: null },
      { kind: 'place', id: 'U-1', since: '2026-12-02T00:00:00.000Z', seen: null },
    ]);
  });
});

describe('a visit', () => {
  const answer: UpdatesResponse = {
    at: NOW.toISOString(),
    items: [
      { kind: 'work', id: 'T-9', found: true, card: { ...card('9', 'C-90'), stage: 'under_way' }, stage: 'under_way', stageAt: '2026-12-05' },
      { kind: 'place', id: 'U-166', found: true, place: KAPASIA, openTenders: 3, openCapped: false, ids: ['T-3', 'T-2', 'T-1'], newIds: ['T-3', 'T-2'], news: [{ itemId: 'T-3', card: card('3', 'T-3') }, { itemId: 'T-2', card: card('2', 'T-2') }] },
      { kind: 'firm', id: '7', found: true, firm: { firmId: '7', name: 'Firm', nContracts: 4 }, ids: ['C-1'], newIds: [], news: [] },
      { kind: 'place', id: 'U-1', found: false },
    ],
  };

  it('shows what is new and remembers what was shown', () => {
    const { items, seen } = visit(state, answer, NOW);
    expect(items.map((i) => [i.kind, i.id, newsCount(i)])).toEqual([
      ['work', 'T-9', 1],
      ['place', 'U-166', 2],
      ['firm', '7', 0],
      ['place', 'U-1', 0],
    ]);
    expect(items[0]).toMatchObject({ stageNews: { from: 'tender_open', to: 'under_way' } });
    expect(seen['work:T-9']).toMatchObject({ stage: 'under_way', freshStage: { from: 'tender_open', to: 'under_way' } });
    expect(seen['place:U-166']).toMatchObject({ ids: ['T-3', 'T-2', 'T-1'], fresh: ['T-3', 'T-2'] });
    // T-2's mark keeps its first deadline; it does not start again.
    expect(seen['place:U-166'].freshUntil).toBe(state.seen['place:U-166'].freshUntil);
    expect(seen['firm:7']).toEqual({ at: NOW.toISOString(), ids: ['C-1'] });
    expect(seen['place:U-1']).toBeUndefined();
  });

  it('a reload soon after shows the same news; an hour later it is old', () => {
    const first = visit(state, answer, NOW);
    const again: DeviceState = { ...state, seen: first.seen };
    const soon = new Date(NOW.getTime() + 60_000);
    expect(updatesRequest(again, soon)[1]).toMatchObject({ seen: ['T-1'] });
    const later = new Date(NOW.getTime() + 2 * FRESH_MS);
    expect(updatesRequest(again, later)[1]).toMatchObject({ seen: ['T-3', 'T-2', 'T-1'] });
    const reload = visit(again, { ...answer, items: [{ ...answer.items[0] }] }, soon);
    expect(reload.items[0]).toMatchObject({ stageNews: { from: 'tender_open', to: 'under_way' } });
  });

  it('puts the items with news first, then keeps the device’s order', () => {
    const { items } = visit(state, answer, NOW);
    expect(ordered(items, 'place').map((i) => i.id)).toEqual(['U-166', 'U-1']);
    const quiet = items.map((i) => (i.kind === 'place' && i.found ? { ...i, newCount: 0 } : i));
    expect(ordered([...quiet].reverse(), 'place').map((i) => i.id)).toEqual(['U-1', 'U-166']);
  });
});

describe('a followed office (network step 1)', () => {
  const office: DeviceState = { ...EMPTY_STATE, items: [{ kind: 'office', id: '42', since: '2026-12-01T00:00:00.000Z' }], seen: { 'office:42': { at: '2026-12-08T00:00:00.000Z', ids: ['signed:1'] } } };

  it('is asked about with what was seen, shown with its new tenders and contracts, and remembered', () => {
    expect(updatesRequest(office, NOW)).toEqual([{ kind: 'office', id: '42', since: '2026-12-01T00:00:00.000Z', seen: ['signed:1'] }]);
    const { items, seen } = visit(
      office,
      {
        at: NOW.toISOString(),
        items: [
          {
            kind: 'office',
            id: '42',
            found: true,
            office: { officeId: '42', name: 'Office', nWorks: 9 },
            ids: ['tender:3', 'signed:2', 'signed:1'],
            newIds: ['tender:3', 'signed:2'],
            newTenders: 1,
            newContracts: 1,
            news: [{ itemId: 'tender:3', card: card('3', 'T-3') }, { itemId: 'signed:2', card: card('2', 'C-2') }],
          },
        ],
      },
      NOW,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'office', found: true, newTenders: 1, newContracts: 1 });
    expect(newsCount(items[0])).toBe(2);
    expect(ordered(items, 'office').map((i) => i.id)).toEqual(['42']);
    expect(seen['office:42']).toMatchObject({ ids: ['tender:3', 'signed:2', 'signed:1'], fresh: ['tender:3', 'signed:2'] });
  });
});
