import { describe, expect, it, vi } from 'vitest';

// toCard is pure; the module also reads the database, which a unit test does not reach.
vi.mock('../db', () => ({ sql: () => Promise.resolve([]) }));

const { toCard } = await import('./card');
type CardRow = import('./card').CardRow;

const row = (over: Partial<CardRow>): CardRow => ({
  work_id: '1', anchor_record_id: 'T-1387950', headline_bn: null, headline_en: null, title_en: 'x', title_bn: null, work_type: 'road',
  stage: 'tender_open', overdue: false, status_published: false, feed_stage: null, value_taka: null, value_kind: null,
  closes_at: new Date('2026-12-09T11:45:00Z'), stage_at: null, signed_at: null, planned_completion: null, best_precision: 4,
  row_precision: null, firm_id: null, firm_name: null, office_id: null, office_name: null, place_id: null, place_tier: null,
  place_name_bn: null, place_name_en: null, place_slug: null, ...over,
});

// Review round 4 (10 Dec 2026): "Tender open" beside "Closed 9 December 2026 · yesterday".
describe('toCard', () => {
  it('shows a tender past its closing day as closed, before the hourly refresh says so', () => {
    expect(toCard(row({}), '2026-12-10').stage).toBe('tender_closed');
    expect(toCard(row({ feed_stage: 'tender_open' }), '2026-12-10').stage).toBe('tender_closed');
    expect(toCard(row({}), '2026-12-09').stage).toBe('tender_open');
  });
});
