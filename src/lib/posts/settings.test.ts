import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { photoLimits, postSettings, type PostSettings } from './settings';

/** Each number, its setting and what it is when nobody has set it (SPEC C8, C10, C11, C35, C38, C45; PLAN §2 o). */
const SETTINGS: [keyof PostSettings, string, number][] = [
  ['postsPerDay', 'DESHMAP_POSTS_PER_DAY', 20],
  ['postsPerHour', 'DESHMAP_POSTS_PER_HOUR', 6],
  ['commentsPerDay', 'DESHMAP_COMMENTS_PER_DAY', 100],
  ['reportsPerDay', 'DESHMAP_REPORTS_PER_DAY', 20],
  ['reportsToHide', 'DESHMAP_REPORTS_TO_HIDE', 2],
  ['asksPerDeviceDay', 'DESHMAP_ASKS_PER_DEVICE_DAY', 5],
  ['photoMaxAccuracyM', 'DESHMAP_PHOTO_MAX_ACCURACY_M', 5000],
  ['photoMaxAgeSec', 'DESHMAP_PHOTO_MAX_AGE_SEC', 60],
];
const DEFAULTS = Object.fromEntries(SETTINGS.map(([key, , value]) => [key, value]));

describe('postSettings', () => {
  it('has the starting numbers of the spec when nothing is set', () => {
    expect(postSettings({})).toEqual(DEFAULTS);
  });

  it.each(SETTINGS)('%s: a whole number in %s wins, and changes nothing else', (key, name) => {
    expect(postSettings({ [name]: '7' })).toEqual({ ...DEFAULTS, [key]: 7 });
    expect(postSettings({ [name]: ' 12 ' })).toEqual({ ...DEFAULTS, [key]: 12 });
    expect(postSettings({ [name]: '1' })).toEqual({ ...DEFAULTS, [key]: 1 });
  });

  it.each(SETTINGS)('%s: anything else in %s falls back to the default', (_key, name) => {
    for (const value of ['0', '-1', 'abc', '2.5', '', ' ', '1e3', '7 a day', '০৭', '9'.repeat(30), undefined]) {
      expect(postSettings({ [name]: value }), String(value)).toEqual(DEFAULTS);
    }
  });

  it('answers for the settings passed in, and for the process’s own only when none are', () => {
    const before = process.env.DESHMAP_POSTS_PER_DAY;
    try {
      process.env.DESHMAP_POSTS_PER_DAY = '3';
      expect(postSettings().postsPerDay).toBe(3);
      expect(postSettings({}).postsPerDay).toBe(20);
    } finally {
      if (before === undefined) delete process.env.DESHMAP_POSTS_PER_DAY;
      else process.env.DESHMAP_POSTS_PER_DAY = before;
    }
  });

  it('each setting is named in .env.example with its default', () => {
    const example = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8');
    for (const [, name, value] of SETTINGS) expect(example, name).toMatch(new RegExp(`^# ${name}=${value}\\b`, 'm'));
    expect(example).toMatch(/^DESHMAP_NET_POSTS=off\b/m);
  });
});

describe('photoLimits', () => {
  it('hands the phone the two numbers that the server checks a photo by', () => {
    expect(photoLimits({})).toEqual({ maxAccuracyM: 5000, maxAgeSec: 60 });
    expect(photoLimits({ DESHMAP_PHOTO_MAX_ACCURACY_M: '800', DESHMAP_PHOTO_MAX_AGE_SEC: '30' })).toEqual({ maxAccuracyM: 800, maxAgeSec: 30 });
  });
});
