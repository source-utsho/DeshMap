import { describe, expect, it } from 'vitest';
import { cutChips, type ChipBox } from './chip-edge';

const chip = (id: string, x: number, y: number, over: Partial<ChipBox> = {}): ChipBox => ({ id, x, y, width: 70, height: 20, shift: 0, ...over });
const VIEW = { width: 360, height: 740 };

// Review round 4 (10 Dec 2026): "৬১টি কাজ" cut at the left edge read "১টি কাজ".
describe('cutChips', () => {
  it('hides a chip the edge of the map cuts, on any side', () => {
    const hidden = cutChips([chip('U-264', 20, 300), chip('right', 345, 300), chip('top', 180, 5), chip('whole', 180, 300)], VIEW, []);
    expect([...hidden].sort()).toEqual(['U-264', 'right', 'top']);
  });
  it('keeps a chip that just fits, or loses only the padding beside its words', () => {
    expect(cutChips([chip('a', 35, 300), chip('b', 325, 300)], VIEW, []).size).toBe(0);
    // "৯.৬ হাজার কাজ" on the phone's country view: its border 1 px past the edge, every letter there
    expect(cutChips([chip('DIV-2', 304, 439, { width: 114 })], VIEW, []).size).toBe(0);
    expect(cutChips([chip('c', 25, 300)], VIEW, []).size).toBe(1);
  });
  it('hides a chip under a control, wherever its step up or down may put it', () => {
    const legend = { left: 12, top: 600, right: 200, bottom: 660 };
    expect([...cutChips([chip('under', 100, 630), chip('near', 100, 580, { shift: 13 }), chip('clear', 100, 560)], VIEW, [legend])].sort()).toEqual(['near', 'under']);
  });
});

describe('atMostEvery', () => {
  it('runs at once, then at most once a period, and once after the last call', async () => {
    const { vi } = await import('vitest');
    vi.useFakeTimers();
    try {
      const { atMostEvery } = await import('./chip-edge');
      let n = 0;
      const tick = atMostEvery(150, () => n++);
      tick();
      expect(n).toBe(1);
      for (let i = 0; i < 10; i++) {
        vi.advanceTimersByTime(16);
        tick();
      }
      // 160 ms of frames: one more run at 150 ms
      expect(n).toBe(2);
      vi.advanceTimersByTime(1000);
      expect(n).toBe(3);
      vi.advanceTimersByTime(1000);
      expect(n).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
