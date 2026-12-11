import { afterEach, describe, expect, it, vi } from 'vitest';
import { cameFromMap, forgetCameFromMap, parseQueue, setStoryGoingTo, setStoryQueue, storyGoingTo, storyQueue, subscribeQueue } from './queue';

function fakeSession(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('story queue', () => {
  it('keeps the list in this visit’s storage and marks the story as opened in the app', () => {
    vi.stubGlobal('window', { sessionStorage: fakeSession() });
    forgetCameFromMap();
    expect(cameFromMap()).toBe(false);
    setStoryQueue(['C-1', 'C-2']);
    expect(storyQueue()).toEqual(['C-1', 'C-2']);
    expect(cameFromMap()).toBe(true);
    forgetCameFromMap();
    expect(cameFromMap()).toBe(false);
  });
  it('survives no storage and junk', () => {
    vi.stubGlobal('window', {
      get sessionStorage(): Storage {
        throw new Error('blocked');
      },
    });
    setStoryQueue(['C-1']);
    expect(storyQueue()).toEqual([]);
    expect(parseQueue('{"a":1}')).toEqual([]);
    expect(parseQueue('not json')).toEqual([]);
    expect(parseQueue('["a",2,"b"]')).toEqual(['a', 'b']);
  });
});

describe('story queue changes and the work on its way', () => {
  it('tells subscribers when the list is replaced (a pin’s story gets its place’s list later)', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', { sessionStorage: fakeSession(), addEventListener: target.addEventListener.bind(target), removeEventListener: target.removeEventListener.bind(target), dispatchEvent: target.dispatchEvent.bind(target) });
    const seen: string[][] = [];
    const stop = subscribeQueue(() => seen.push(storyQueue()));
    setStoryQueue(['C-1']);
    setStoryQueue(['C-1', 'C-2', 'C-3']);
    stop();
    setStoryQueue(['C-9']);
    expect(seen).toEqual([['C-1'], ['C-1', 'C-2', 'C-3']]);
  });
  it('remembers the work a swipe asked for until it arrives', () => {
    setStoryGoingTo('C-2');
    expect(storyGoingTo()).toBe('C-2');
    setStoryGoingTo(null);
    expect(storyGoingTo()).toBeNull();
  });
});
