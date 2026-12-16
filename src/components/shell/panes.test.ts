import { describe, expect, it } from 'vitest';
import { besidePane, dragOffset, paneHref, paneIndex, paneOf, paneRest, settlePane, swipeAxis } from './panes';

describe('paneOf', () => {
  it('reads the two side panes and takes anything else as the map', () => {
    expect(paneOf('?pane=stories')).toBe('stories');
    expect(paneOf('pane=camera&place=U-1')).toBe('camera');
    expect(paneOf('?place=U-1')).toBe('map');
    expect(paneOf('?pane=map')).toBe('map');
    expect(paneOf('?pane=STORIES')).toBe('map');
    expect(paneOf(new URLSearchParams('pane=camera'))).toBe('camera');
  });
});

describe('paneHref', () => {
  it('keeps the map’s own choices and sets or removes the pane', () => {
    expect(paneHref('/?place=U-153&stage=tender_open', 'stories')).toBe('/?place=U-153&stage=tender_open&pane=stories');
    expect(paneHref('/?place=U-153&pane=stories', 'map')).toBe('/?place=U-153');
    expect(paneHref('/?pane=stories', 'camera')).toBe('/?pane=camera');
    expect(paneHref('/?pane=camera', 'map')).toBe('/');
    expect(paneHref('/', 'map')).toBe('/');
  });
  it('drops a hash and survives a bare path', () => {
    expect(paneHref('/?place=U-1#map', 'stories')).toBe('/?place=U-1&pane=stories');
    expect(paneHref('', 'stories')).toBe('/?pane=stories');
  });
});

describe('besidePane and paneIndex', () => {
  it('orders stories, map, camera', () => {
    expect(besidePane('map', -1)).toBe('stories');
    expect(besidePane('map', 1)).toBe('camera');
    expect(besidePane('stories', -1)).toBeNull();
    expect(besidePane('camera', 1)).toBeNull();
    expect(besidePane('stories', 1)).toBe('map');
    expect([paneIndex('stories'), paneIndex('map'), paneIndex('camera')]).toEqual([-1, 0, 1]);
  });
});

describe('swipeAxis', () => {
  it('waits for the slop, then needs clearly more across than down', () => {
    expect(swipeAxis(5, 3)).toBeNull();
    expect(swipeAxis(20, 4)).toBe('x');
    expect(swipeAxis(-20, 10)).toBe('x');
    expect(swipeAxis(12, 11)).toBe('y');
    expect(swipeAxis(2, -15)).toBe('y');
  });
});

describe('settlePane', () => {
  const W = 360;
  it('moves one pane past a quarter of the screen', () => {
    expect(settlePane('map', 100, W, 0)).toBe('stories');
    expect(settlePane('map', -100, W, 0)).toBe('camera');
    expect(settlePane('map', 80, W, 0)).toBe('map');
  });
  it('moves on a flick the same way, not a flick back', () => {
    expect(settlePane('map', 30, W, 600)).toBe('stories');
    expect(settlePane('map', 30, W, -600)).toBe('map');
  });
  it('never past the ends, never two at once', () => {
    expect(settlePane('stories', 300, W, 900)).toBe('stories');
    expect(settlePane('stories', -350, W, -900)).toBe('map');
    expect(settlePane('camera', -300, W, -900)).toBe('camera');
  });
});

describe('dragOffset', () => {
  const W = 360;
  it('starts at the pane’s rest and follows the finger', () => {
    expect(dragOffset('map', 0, W)).toBe(-W);
    expect(dragOffset('map', 100, W)).toBe(-W + 100);
    expect(dragOffset('stories', -50, W)).toBe(-50);
    expect(dragOffset('camera', 0, W)).toBe(-2 * W);
  });
  it('follows at a third past either end', () => {
    expect(dragOffset('stories', 90, W)).toBe(30);
    expect(dragOffset('camera', -90, W)).toBe(-2 * W - 30);
  });
});

describe('paneRest', () => {
  it('puts the stories pane’s edge one screen left per pane', () => {
    expect(paneRest('stories', 360)).toBe(0);
    expect(paneRest('map', 360)).toBe(-360);
    expect(paneRest('camera', 360)).toBe(-720);
  });
});
