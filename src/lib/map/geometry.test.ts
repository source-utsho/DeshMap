import { describe, expect, it } from 'vitest';
import { geometryBBox, unionBBox } from './geometry';

describe('geometryBBox', () => {
  it('boxes a point, a line and a multi-line', () => {
    expect(geometryBBox({ coordinates: [90.4, 23.8] })).toEqual([90.4, 23.8, 90.4, 23.8]);
    expect(
      geometryBBox({
        coordinates: [
          [90, 23],
          [91, 24],
        ],
      }),
    ).toEqual([90, 23, 91, 24]);
    expect(
      geometryBBox({
        coordinates: [
          [
            [90, 23],
            [90.5, 23.2],
          ],
          [[89.5, 24]],
        ],
      }),
    ).toEqual([89.5, 23, 90.5, 24]);
  });

  it('has nothing for nothing', () => {
    expect(geometryBBox(null)).toBeNull();
    expect(geometryBBox({ coordinates: [] })).toBeNull();
    expect(unionBBox([null])).toBeNull();
  });

  it('joins boxes', () => {
    expect(unionBBox([[0, 0, 1, 1], null, [2, -1, 3, 0.5]])).toEqual([0, -1, 3, 1]);
  });
});
