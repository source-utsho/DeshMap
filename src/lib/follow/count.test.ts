import { describe, expect, it } from 'vitest';
import { FOLLOWER_COUNT_FROM, followerCountShown } from './count';

// A18 (docs/specs/network-1-pages-feed/SPEC.md §4): the count is shown only from 5 up.
describe('followerCountShown', () => {
  it('shows nothing below 5', () => {
    for (const n of [0, 1, 2, 3, 4]) expect(followerCountShown(n)).toBeNull();
  });

  it('shows the number from 5 up', () => {
    expect(FOLLOWER_COUNT_FROM).toBe(5);
    expect(followerCountShown(5)).toBe(5);
    expect(followerCountShown(6)).toBe(6);
    expect(followerCountShown(12_345)).toBe(12_345);
  });

  it('shows nothing for a number that is not a count', () => {
    for (const n of [-1, Number.NaN, 5.5, Number.POSITIVE_INFINITY]) expect(followerCountShown(n)).toBeNull();
  });
});
