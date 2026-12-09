import { afterEach, describe, expect, it, vi } from 'vitest';
import { StyleSetups } from './style-setups';

const map = { id: 'map' };

describe('StyleSetups', () => {
  afterEach(() => vi.restoreAllMocks());

  it('runs a setup added before the first style load once, when the style loads', () => {
    const after = vi.fn();
    const setups = new StyleSetups(map, after);
    const setup = vi.fn();
    setups.add(setup);
    expect(setup).not.toHaveBeenCalled();
    setups.styleLoaded();
    expect(setup).toHaveBeenCalledTimes(1);
    expect(setup).toHaveBeenCalledWith(map);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('runs a setup added after the style loaded straight away', () => {
    const setups = new StyleSetups(map);
    setups.styleLoaded();
    const setup = vi.fn();
    setups.add(setup);
    expect(setup).toHaveBeenCalledTimes(1);
  });

  it('holds a setup added during a restyle until the new style has loaded, then runs it once', () => {
    const setups = new StyleSetups(map);
    setups.styleLoaded();
    setups.styleChanging();
    expect(setups.isReady).toBe(false);
    const setup = vi.fn();
    setups.add(setup);
    expect(setup).not.toHaveBeenCalled();
    setups.styleLoaded();
    expect(setup).toHaveBeenCalledTimes(1);
  });

  it('runs every setup again after each restyle, and stops running a removed one', () => {
    const after = vi.fn();
    const setups = new StyleSetups(map, after);
    const kept = vi.fn();
    const removed = vi.fn();
    setups.add(kept);
    const stop = setups.add(removed);
    setups.styleLoaded();
    stop();
    setups.styleChanging();
    setups.styleLoaded();
    expect(kept).toHaveBeenCalledTimes(2);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(2);
  });

  it('is ready again without re-running anything when a restyle left the old style in place', () => {
    const setups = new StyleSetups(map);
    const setup = vi.fn();
    setups.add(setup);
    setups.styleLoaded();
    setups.styleChanging();
    setups.resume();
    expect(setups.isReady).toBe(true);
    expect(setup).toHaveBeenCalledTimes(1);
    const late = vi.fn();
    setups.add(late);
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('keeps going when one setup throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const setups = new StyleSetups(map);
    const second = vi.fn();
    setups.add(() => {
      throw new Error('broken layer');
    });
    setups.add(second);
    setups.styleLoaded();
    expect(second).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});
