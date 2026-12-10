import { describe, expect, it } from 'vitest';
import { publishedDetail } from './record-detail';

describe('publishedDetail', () => {
  it('leaves out the day the source first saw a cancellation (review round 6)', () => {
    expect(publishedDetail({ cancelled_at: '2026-08-12T17:55:32.457135+00:00', package: 'W-1' })).toEqual({ package: 'W-1' });
  });
  it('keeps everything else, and gives an empty object for none', () => {
    expect(publishedDetail({ lot: { lot_no: '1' } })).toEqual({ lot: { lot_no: '1' } });
    expect(publishedDetail(null)).toEqual({});
  });
});
