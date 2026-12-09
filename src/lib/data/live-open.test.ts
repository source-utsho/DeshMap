import { describe, expect, it } from 'vitest';
import { withLiveOpenTenders } from './live-open';

const row = (key: string, n: number) => ({ key, n, nOverdue: 0, nCompletionUnpublished: 0, nPlanStale: 0, taka: null });

// Review round 4 (10 Dec 2026): /place/BD said 4,547 open tenders where the map said 4,546.
describe('withLiveOpenTenders', () => {
  it('takes the count of now and moves the tenders closed since the build', () => {
    const out = withLiveOpenTenders({ nTenderOpen: 4547 }, [row('completed', 9000), row('tender_open', 4547), row('tender_closed', 100)], 4546);
    expect(out.summary?.nTenderOpen).toBe(4546);
    expect(out.byStage.find((r) => r.key === 'tender_open')?.n).toBe(4546);
    expect(out.byStage.find((r) => r.key === 'tender_closed')?.n).toBe(101);
  });
  it('keeps what was built when the count of now is not known', () => {
    const rows = [row('tender_open', 7)];
    expect(withLiveOpenTenders({ nTenderOpen: 7 }, rows, null)).toEqual({ summary: { nTenderOpen: 7 }, byStage: rows });
  });
  it('drops a stage left with no works', () => {
    const out = withLiveOpenTenders({ nTenderOpen: 1 }, [row('tender_open', 1), row('completed', 3)], 0);
    expect(out.byStage.map((r) => r.key)).toEqual(['completed', 'tender_closed']);
  });
});
