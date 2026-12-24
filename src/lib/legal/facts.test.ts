import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { themeCookie } from '../theme';
import { COOKIES, KEPT, MAP_SQUARE_KM, SEND_LIMITS, cookieFactsValid, cookiesListed } from './facts';

// /privacy states these numbers as rules. Where the enforcing code does not export them, the test
// reads that code, so changing a rule there fails here until the page is updated with it.
const source = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const DAY = 86_400;
/** The app's own code (no tests), as paths from the repository root. */
const appFiles = () =>
  (readdirSync(new URL('../../', import.meta.url), { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => `src/${f}`)
    .sort();

describe('the cookies /privacy lists', () => {
  it('are each listed once, with a name and a lifetime', () => {
    expect(cookieFactsValid()).toBe(true);
    expect(cookieFactsValid([...COOKIES, COOKIES[0]])).toBe(false);
    expect(cookieFactsValid([{ key: 'lang', name: 'lang', maxAgeSec: 0 }])).toBe(false);
  });

  it('are every cookie the code sets', () => {
    expect(COOKIES.map((c) => c.name)).toEqual(['dm_preview', 'lang', 'theme', 'dm_id', 'dm_session', 'dm_webauthn', 'dm_admin']);
    // Every cookie the app sets, found in its code: a new one fails here until the page lists it.
    const files = appFiles();
    const named = new Set(files.flatMap((f) => [...source(f).matchAll(/\.set\(\s*([A-Z_]+_COOKIE)\b/g)].map((m) => m[1])));
    expect([...named].sort()).toEqual(['ADMIN_COOKIE', 'CHALLENGE_COOKIE', 'IDENTITY_COOKIE', 'JOIN_COOKIE', 'LANG_COOKIE', 'PREVIEW_COOKIE', 'SESSION_COOKIE']);
    expect(files.filter((f) => /document\.cookie\s*=/.test(source(f)))).toEqual(['src/lib/theme/client.ts']);
  });

  it('list the sign-up proof only while sign-up is on (network step 2)', () => {
    expect(cookiesListed(false)).toBe(COOKIES);
    expect(cookiesListed(true).map((c) => c.name)).toEqual(['dm_preview', 'lang', 'theme', 'dm_id', 'dm_session', 'dm_webauthn', 'dm_join', 'dm_admin']);
    expect(cookiesListed(true).find((c) => c.key === 'join')?.maxAgeSec).toBe(15 * 60);
    expect(cookieFactsValid(cookiesListed(true))).toBe(true);
  });

  it('keep the lifetimes the code gives them', () => {
    expect(source('src/proxy.ts')).toMatch(/const YEAR = 60 \* 60 \* 24 \* 365;/);
    expect(source('src/proxy.ts')).toMatch(/LANG_COOKIE, lang, \{[^}]*maxAge: YEAR/);
    expect(COOKIES.find((c) => c.key === 'lang')?.maxAgeSec).toBe(365 * DAY);
    expect(themeCookie('dark')).toContain(`max-age=${365 * DAY}`);
    expect(COOKIES.find((c) => c.key === 'theme')?.maxAgeSec).toBe(365 * DAY);
    expect(COOKIES.find((c) => c.key === 'identity')?.maxAgeSec).toBe(400 * DAY);
    expect(COOKIES.find((c) => c.key === 'session')?.maxAgeSec).toBe(180 * DAY);
  });
});

describe('how long things are kept', () => {
  it('matches the housekeeping that deletes them', () => {
    const store = source('src/lib/contrib/store.ts');
    expect(store).toMatch(/contribution_id is null and created_at < \$\{now\}::timestamptz - interval '1 day'/);
    expect(KEPT.unsentUploadSec).toBe(DAY);
    expect(store.match(/< \$\{now\}::timestamptz - interval '30 days'/g)).toHaveLength(2);
    expect(KEPT.decidedFilesSec).toBe(30 * DAY);
    expect(source('src/lib/identity/index.ts')).toMatch(/last_seen_at < now\(\) - interval '30 days'/);
    expect(KEPT.idleIdentitySec).toBe(30 * DAY);
    expect(source('deploy/backup.sh')).toMatch(/^KEEP_DAYS=14$/m);
    expect(KEPT.backupSec).toBe(14 * DAY);
  });

  it('the longest rate count is a day', () => {
    // Every rate limit in the app; a count is deleted once its window ends (pruneRateLimits).
    const windows = appFiles().flatMap((f) => [...source(f).matchAll(/windowSec: ([\d_]+)/g)].map((m) => Number(m[1].replace(/_/g, ''))));
    expect(windows.length).toBeGreaterThan(20);
    expect(Math.max(...windows)).toBe(KEPT.rateCountSec);
  });
});

describe('what a device may send', () => {
  it('is the contribution limits', () => {
    expect(SEND_LIMITS).toEqual({ perHour: 12, perDay: 40, waiting: 20 });
  });

  it('the map squares are zoom-12 tiles, about 9 km wide in Bangladesh', () => {
    expect(source('src/components/capture/near.ts')).toMatch(/NEAR_ZOOM = 12\b/);
    const km = (40_075.017 / 2 ** 12) * Math.cos((23.7 * Math.PI) / 180);
    expect(Math.round(km)).toBe(MAP_SQUARE_KM);
  });
});
