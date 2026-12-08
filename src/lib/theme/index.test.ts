import { describe, expect, it } from 'vitest';
import { parseThemeChoice, resolveTheme, themeCookie } from './index';

describe('theme', () => {
  it('treats anything but light/dark as "follow the device"', () => {
    expect(parseThemeChoice('dark')).toBe('dark');
    expect(parseThemeChoice('light')).toBe('light');
    expect(parseThemeChoice('blue')).toBe('auto');
    expect(parseThemeChoice(undefined)).toBe('auto');
  });
  it('follows the device only when nothing is pinned', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
  it('stores a pinned theme for a year and forgets "auto"', () => {
    expect(themeCookie('dark')).toBe('theme=dark; path=/; samesite=lax; max-age=31536000');
    expect(themeCookie('auto')).toBe('theme=; path=/; samesite=lax; max-age=0');
  });
});
