import { describe, expect, it } from 'vitest';
import { afterVisit, FRESH_MS, newIds, seenForRequest, shownStageNews, stageNews } from './news';

const FOLLOWED = '2026-12-05T06:00:00.000Z'; // 5 Dec, noon in Dhaka

describe('new tenders and contracts', () => {
  const current = [
    { id: 'T-3', at: '2026-12-08T04:00:00.000Z' },
    { id: 'T-2', at: '2026-12-01T04:00:00.000Z' },
    { id: 'T-1', at: null },
  ];

  it('after a visit: whatever was not shown then, however old its date (DeshMap may learn of it late)', () => {
    expect(newIds(current, ['T-3'], FOLLOWED)).toEqual(['T-2', 'T-1']);
    expect(newIds(current, ['T-1', 'T-2', 'T-3'], FOLLOWED)).toEqual([]);
    expect(newIds(current, [], FOLLOWED)).toEqual(['T-3', 'T-2', 'T-1']);
  });

  it('never looked since following: only what is dated after the follow', () => {
    expect(newIds(current, null, FOLLOWED)).toEqual(['T-3']);
    expect(newIds(current, undefined, 'not a date')).toEqual([]);
  });

  it('reads a contract’s signing day as a Dhaka date: the day of following itself is not news', () => {
    const contracts = [
      { id: 'C-2', at: '2026-12-06' },
      { id: 'C-1', at: '2026-12-05' },
    ];
    expect(newIds(contracts, null, FOLLOWED)).toEqual(['C-2']);
  });
});

describe('stage changes', () => {
  it('compares with the stage shown last time', () => {
    expect(stageNews('tender_open', 'under_way', '2026-12-07', FOLLOWED)).toEqual({ from: 'tender_open', to: 'under_way' });
    expect(stageNews('under_way', 'under_way', '2026-12-07', FOLLOWED)).toBeNull();
    expect(stageNews('under_way', 'overdue', null, FOLLOWED)).toEqual({ from: 'under_way', to: 'overdue' });
  });

  it('never looked: a change only if the work reached its stage after the day it was followed', () => {
    expect(stageNews(null, 'under_way', '2026-12-06', FOLLOWED)).toEqual({ from: null, to: 'under_way' });
    expect(stageNews(undefined, 'under_way', '2026-12-05', FOLLOWED)).toBeNull();
    expect(stageNews(undefined, 'under_way', null, FOLLOWED)).toBeNull();
  });
});

describe('what the device keeps after a visit', () => {
  const now = new Date('2026-12-09T10:00:00.000Z');

  it('remembers what it showed; what was new stays marked for an hour', () => {
    const seen = afterVisit(undefined, now, { ids: ['T-3', 'T-2'], newIds: ['T-3'] });
    expect(seen).toEqual({ at: now.toISOString(), ids: ['T-3', 'T-2'], fresh: ['T-3'], freshUntil: new Date(now.getTime() + FRESH_MS).toISOString() });
    // A reload ten minutes later asks again for T-3 as if unseen, so its card comes back.
    const later = new Date(now.getTime() + 10 * 60_000);
    expect(seenForRequest(seen, later)).toEqual(['T-2']);
    // Two hours later the mark is gone.
    expect(seenForRequest(seen, new Date(now.getTime() + 2 * FRESH_MS))).toEqual(['T-3', 'T-2']);
    expect(seenForRequest(undefined, now)).toBeNull();
  });

  it('keeps the first deadline when the same news is found again', () => {
    const first = afterVisit(undefined, now, { ids: ['T-3'], newIds: ['T-3'] });
    const reload = afterVisit(first, new Date(now.getTime() + 20 * 60_000), { ids: ['T-3'], newIds: ['T-3'] });
    expect(reload.freshUntil).toBe(first.freshUntil);
  });

  it('keeps a work’s stage change marked through a reload, and drops it once the stage moves on', () => {
    const first = afterVisit(undefined, now, { stage: 'under_way', stageNews: { from: 'tender_open', to: 'under_way' } });
    expect(first).toMatchObject({ stage: 'under_way', freshStage: { from: 'tender_open', to: 'under_way' } });
    const t = new Date(now.getTime() + 5 * 60_000);
    // The reload finds no change (the device saved the new stage) but still shows the earlier one.
    expect(shownStageNews(first, stageNews(first.stage, 'under_way', null, FOLLOWED), t)).toEqual({ from: 'tender_open', to: 'under_way' });
    const again = afterVisit(first, t, { stage: 'under_way', stageNews: null });
    expect(again.freshStage).toEqual({ from: 'tender_open', to: 'under_way' });
    expect(afterVisit(first, t, { stage: 'completed', stageNews: null }).freshStage).toBeUndefined();
    expect(shownStageNews(first, null, new Date(now.getTime() + 2 * FRESH_MS))).toBeNull();
  });
});
