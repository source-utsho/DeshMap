import { describe, expect, it } from 'vitest';
import { edgeSwipe, headlineTransition, neighbours, stepStory, storyIdOf, storyPath, storySwipe, tapZone } from './story-nav';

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
