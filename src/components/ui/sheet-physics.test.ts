import { describe, expect, it } from 'vitest';
import { nextStopAfterDrag, springPosition } from './sheet-physics';

// A 740px-high phone: the sheet is 732px tall, peek shows 96px, half shows 385px.
const offsets = { peek: 636, half: 347, full: 0 };

describe('springPosition', () => {
  it('starts where it was released and ends on the target', () => {
    expect(springPosition(636, 347, 0, 0)).toEqual({ position: 636, settled: false });
    expect(springPosition(636, 347, 0, 2)).toEqual({ position: 347, settled: true });
    expect(springPosition(347, 347, 0, 0)).toEqual({ position: 347, settled: true });
  });
  it('is almost there after 300 ms (DESIGN "Motion": ~300 ms)', () => {
    const { position } = springPosition(636, 347, 0, 0.3);
    expect(Math.abs(position - 347)).toBeLessThan(0.02 * (636 - 347));
  });
  it('moves steadily towards the target without bouncing', () => {
    let previous = 636;
    for (let ms = 16; ms <= 600; ms += 16) {
      const { position } = springPosition(636, 347, 0, ms / 1000);
      expect(position).toBeLessThanOrEqual(previous);
      expect(position).toBeGreaterThanOrEqual(347);
      previous = position;
    }
  });
  it('never passes the target even after a hard flick', () => {
    for (let ms = 0; ms <= 600; ms += 8) {
      const { position } = springPosition(400, 0, -6000, ms / 1000);
      expect(position).toBeGreaterThanOrEqual(0);
    }
    expect(springPosition(400, 0, -6000, 0.6).settled).toBe(true);
    // Close to the target and moving fast, it simply arrives early instead of overshooting.
    for (let ms = 0; ms <= 300; ms += 4) expect(springPosition(100, 0, -4000, ms / 1000).position).toBeGreaterThanOrEqual(0);
    expect(springPosition(100, 0, -4000, 0.08)).toEqual({ position: 0, settled: true });
  });
});

describe('nextStopAfterDrag', () => {
  it('snaps to the nearest stop when released slowly', () => {
    expect(nextStopAfterDrag(600, 0, offsets, 'peek')).toBe('peek');
    expect(nextStopAfterDrag(450, 0, offsets, 'peek')).toBe('half');
    expect(nextStopAfterDrag(120, 0, offsets, 'half')).toBe('full');
    expect(nextStopAfterDrag(200, 0, offsets, 'full')).toBe('half');
  });
  it('lets a flick carry the sheet one stop from a short drag', () => {
    expect(nextStopAfterDrag(610, -900, offsets, 'peek')).toBe('half');
    expect(nextStopAfterDrag(330, -900, offsets, 'half')).toBe('full');
    expect(nextStopAfterDrag(20, 900, offsets, 'full')).toBe('half');
    expect(nextStopAfterDrag(360, 900, offsets, 'half')).toBe('peek');
  });
  it('lets a strong flick skip the middle stop', () => {
    expect(nextStopAfterDrag(560, -3200, offsets, 'peek')).toBe('full');
    expect(nextStopAfterDrag(80, 3500, offsets, 'full')).toBe('peek');
  });
  it('stays within the stops at either end', () => {
    expect(nextStopAfterDrag(-30, -2000, offsets, 'full')).toBe('full');
    expect(nextStopAfterDrag(660, 2000, offsets, 'peek')).toBe('peek');
  });
});
