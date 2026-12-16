import { describe, expect, it } from 'vitest';
import { dragScrollTop, edgeSwipe, flingStep, headlineTransition, heldAxis, neighbours, releaseVelocity, stepStory, storyIdOf, storyPath, storySwipe, tapZone } from './story-nav';

describe('tapZone', () => {
  it('left third back, the rest on', () => {
    expect(tapZone(10, 360)).toBe('prev');
    expect(tapZone(119, 360)).toBe('prev');
    expect(tapZone(120, 360)).toBe('next');
    expect(tapZone(350, 360)).toBe('next');
    expect(tapZone(0, 0)).toBe('next');
  });
});

describe('stepStory', () => {
  const both = { prev: true, next: true };
  const none = { prev: false, next: false };
  it('moves through the parts', () => {
    expect(stepStory(0, 5, 'next', both)).toEqual({ part: 1 });
    expect(stepStory(3, 5, 'prev', both)).toEqual({ part: 2 });
  });
  it('past the last part opens the next work, past the first the previous one', () => {
    expect(stepStory(4, 5, 'next', both)).toEqual({ work: 'next' });
    expect(stepStory(0, 5, 'prev', both)).toEqual({ work: 'prev' });
  });
  it('stays when there is no work on that side', () => {
    expect(stepStory(4, 5, 'next', none)).toEqual({ stay: true });
    expect(stepStory(0, 5, 'prev', none)).toEqual({ stay: true });
    expect(stepStory(0, 1, 'next', { prev: false, next: true })).toEqual({ work: 'next' });
  });
});

describe('storySwipe', () => {
  it('reads short movements as taps', () => {
    expect(storySwipe(10, 20)).toBeNull();
  });
  it('sideways is another work, down closes, up opens the page', () => {
    expect(storySwipe(-120, 10)).toBe('nextWork');
    expect(storySwipe(120, -10)).toBe('prevWork');
    expect(storySwipe(5, 140)).toBe('close');
    expect(storySwipe(-8, -140)).toBe('page');
  });
  it('a slanted movement is nothing', () => {
    expect(storySwipe(80, 70)).toBeNull();
  });
});

describe('neighbours', () => {
  it('finds the works on either side', () => {
    expect(neighbours(['a', 'b', 'c'], 'b')).toEqual({ prev: 'a', next: 'c' });
    expect(neighbours(['a', 'b', 'c'], 'a')).toEqual({ prev: null, next: 'b' });
    expect(neighbours(['a', 'b', 'c'], 'c')).toEqual({ prev: 'b', next: null });
    expect(neighbours(['a'], 'x')).toEqual({ prev: null, next: null });
  });
});

describe('storyPath and storyIdOf', () => {
  it('round-trips a record id', () => {
    expect(storyPath('C-520801')).toBe('/s/C-520801');
    expect(storyIdOf('/s/C-520801')).toBe('C-520801');
    expect(storyIdOf(storyPath('WC-1/2'))).toBe('WC-1/2');
    expect(storyIdOf('/w/C-1')).toBeNull();
    expect(storyIdOf('/s/%E0%A4')).toBeNull();
  });
});

describe('headlineTransition', () => {
  it('gives one CSS-safe name per work', () => {
    expect(headlineTransition('C-520801')).toBe('story-h-C-520801');
    expect(headlineTransition('WC-1/2 x')).toBe('story-h-WC-1_2_x');
  });
});

describe('edgeSwipe (a part that scrolls)', () => {
  const top = { atTop: true, atBottom: false, scrolled: false };
  const foot = { atTop: false, atBottom: true, scrolled: false };
  it('pulled down at its top closes, pushed up at its foot opens the page', () => {
    expect(edgeSwipe(4, 200, top)).toBe('close');
    expect(edgeSwipe(-4, -200, foot)).toBe('page');
  });
  it('anywhere else the movement was a scroll', () => {
    expect(edgeSwipe(4, -200, top)).toBeNull();
    expect(edgeSwipe(4, 200, foot)).toBeNull();
    expect(edgeSwipe(4, 200, { atTop: false, atBottom: false, scrolled: false })).toBeNull();
    expect(edgeSwipe(4, 200, { ...top, scrolled: true })).toBeNull();
    expect(edgeSwipe(-4, -200, { ...foot, scrolled: true })).toBeNull();
  });
  it('short, slanted or sideways movements are not', () => {
    expect(edgeSwipe(2, 30, top)).toBeNull();
    expect(edgeSwipe(150, 160, top)).toBeNull();
    expect(edgeSwipe(-200, 5, top)).toBeNull();
    // A part short enough to be at its top and its foot at once.
    expect(edgeSwipe(0, 120, { atTop: true, atBottom: true, scrolled: false })).toBe('close');
  });
});

describe('a part scrolled by the story (a push that began during a view transition)', () => {
  it('heldAxis: no direction within the slop, then the larger axis', () => {
    expect(heldAxis(3, 4)).toBeNull();
    expect(heldAxis(2, -12)).toBe('y');
    expect(heldAxis(-15, 6)).toBe('x');
  });
  it('dragScrollTop: the content follows the finger, within the part', () => {
    expect(dragScrollTop(100, -60, 500)).toBe(160);
    expect(dragScrollTop(100, 60, 500)).toBe(40);
    expect(dragScrollTop(10, 60, 500)).toBe(0);
    expect(dragScrollTop(480, -60, 500)).toBe(500);
    expect(dragScrollTop(0, -60, -3)).toBe(0);
  });
  it('releaseVelocity: from the last 100 ms of moves; none after a rest', () => {
    const moves = [
      { t: 0, y: 500 },
      { t: 50, y: 450 },
      { t: 100, y: 400 },
      { t: 150, y: 300 },
    ];
    // the last 100 ms: 450 → 300 over 100 ms, a push up = 1.5 px/ms down the part
    expect(releaseVelocity(moves, 150)).toBeCloseTo(1.5);
    expect(releaseVelocity(moves, 240)).toBe(0);
    expect(releaseVelocity([{ t: 0, y: 1 }], 0)).toBe(0);
  });
  it('flingStep: goes on, slows, and stops', () => {
    const a = flingStep(2, 16);
    expect(a.by).toBe(32);
    expect(a.v).toBeLessThan(2);
    expect(a.v).toBeGreaterThan(1.9);
    expect(flingStep(0.02, 16).v).toBe(0);
    // a clock that went back moves nothing (a frame that began before the finger was lifted)
    expect(flingStep(1.5, -200)).toEqual({ by: 0, v: 1.5 });
    expect(flingStep(1.5, Number.NaN)).toEqual({ by: 0, v: 1.5 });
    let v = 3;
    let total = 0;
    for (let i = 0; i < 1000 && v; i++) {
      const s = flingStep(v, 16);
      total += s.by;
      v = s.v;
    }
    expect(v).toBe(0);
    expect(total).toBeGreaterThan(500);
    expect(total).toBeLessThan(2000);
  });
});
