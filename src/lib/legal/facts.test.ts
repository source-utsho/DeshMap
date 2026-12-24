import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SENDERS } from '../auth/send';
import { themeCookie } from '../theme';
import {
  CODE_FACTS,
  COOKIES,
  KEPT,
  LOCAL_TRANSPORTS,
  MAP_SQUARE_KM,
  ON_DELETE,
  SEND_LIMITS,
  SENDING_SERVICES,
  cookieFactsValid,
  cookiesListed,
  sendingServices,
} from './facts';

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

// Network step 2 (card C13): what /privacy and /terms say about signing up, held to the code.
describe('sign-in codes', () => {
  it('are the code engine’s numbers', () => {
    expect(CODE_FACTS).toEqual({ digits: 6, validSec: 600, tries: 5, keptAfterEndSec: DAY });
    // pruneLoginCodes deletes a code a day after it ends.
    expect(source('src/lib/auth/code.ts')).toMatch(/delete from app\.login_code where expires_at < \$\{new Date\(now\.getTime\(\) - 86_400_000\)\}/);
  });

  it('name every company that carries a code, by the sender that calls it', () => {
    for (const sender of SENDERS) {
      if (LOCAL_TRANSPORTS.includes(sender.transport)) continue;
      const named = SENDING_SERVICES[sender.transport];
      expect(named, `sender ${sender.transport} is not named on /privacy`).toBeDefined();
      expect(sender.ways).toEqual([named.way]);
    }
    // Every company named is a sender of the code; alphasms is card C5's, in flight while C13 is built.
    const transports = new Set(SENDERS.map((s) => s.transport));
    const c5Merged = existsSync(new URL('../auth/send/alphasms.ts', import.meta.url));
    for (const t of Object.keys(SENDING_SERVICES)) if (t !== 'alphasms' || c5Merged) expect(transports.has(t), t).toBe(true);
    expect(sendingServices('email')).toEqual(['Postmark']);
    expect(sendingServices('mobile')).toEqual(['Alpha SMS']);
  });

  it('local senders send nothing out of the server', () => {
    expect(LOCAL_TRANSPORTS).toEqual(['file', 'screen']);
    for (const t of LOCAL_TRANSPORTS) {
      const sender = SENDERS.find((s) => s.transport === t);
      expect(sender, t).toBeDefined();
      expect(source(`src/lib/auth/send/${t}.ts`)).not.toMatch(/fetch\(/);
    }
  });
});

describe('deleting an account', () => {
  const del = source('src/lib/auth/delete.ts');
  const migrations = ['100_accounts', '161_signup'].map((m) => source(`db/migrations/${m}.sql`)).join('\n');
  const cascades = (table: string) => new RegExp(`create table app\\.${table} \\([^;]*references app\\.account \\(account_id\\) on delete cascade`).test(migrations);

  it('removes what /privacy says it removes', () => {
    expect(ON_DELETE.deleted).toEqual(['account', 'ways', 'passkeys', 'position', 'follows', 'sessions', 'codes']);
    expect(del).toMatch(/delete from app\.account where account_id/);
    for (const table of ['account_way', 'passkey', 'session', 'member_position']) expect(cascades(table), table).toBe(true);
    expect(del).toMatch(/delete from app\.follow where account_id/);
    expect(del).toMatch(/delete from app\.login_code/);
  });

  it('withdraws what is waiting', () => {
    expect(ON_DELETE.withdrawn).toEqual(['waiting']);
    expect(del).toMatch(/withdrawOwn\(/);
  });

  it('leaves what /privacy says stays', () => {
    expect(ON_DELETE.stays).toEqual(['approved', 'decisions', 'device', 'corrections', 'alerts', 'refused', 'backups']);
    // Approved items and the log move to a new identity; they are not deleted.
    expect(del).toMatch(/update app\.contribution set identity_id = \$\{detachedTo\}, account_id = null/);
    expect(del).toMatch(/update app\.moderation_log set account_id = null/);
    expect(del).not.toMatch(/delete from app\.(contribution|moderation_log|media)\b/);
    // What belongs to the device is not touched.
    expect(del).not.toMatch(/app\.(correction_request|push_subscription|push_log)\b/);
    expect(del).not.toMatch(/update app\.identity\b/);
    expect(del).not.toMatch(/delete from app\.identity\b/);
    // A blocked account's marks (never its details) are kept to refuse it again.
    expect(del).toMatch(/insert into app\.refused_mark \(way, mark, key_version, reason\)/);
    // Backups are not rewritten: what was in them stays until they age out.
    expect(KEPT.backupSec).toBe(14 * DAY);
  });
});

describe('Facebook sign-in', () => {
  // Card C10 builds it; until it is merged there is nothing to hold the words to.
  const path = new URL('../auth/facebook.ts', import.meta.url);
  it.skipIf(!existsSync(path))('asks Facebook for no email and reads no profile', () => {
    const fb = readFileSync(path, 'utf8');
    expect(fb).not.toMatch(/scope[^\n]*email/);
    expect(fb).not.toMatch(/fields=|\/me\b/);
    expect(fb).toMatch(/debug_token/);
  });
});
