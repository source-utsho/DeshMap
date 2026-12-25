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
  POSTS_ON_DELETE,
  SEND_LIMITS,
  SENDING_SERVICES,
  cookieFactsValid,
  cookiesListed,
  deliveryOf,
  sendingServices,
  setupFrom,
  signupSetup,
} from './facts';
import { contactKeys, sealDetail } from '../auth/contact';
import { dialogUrl, facebookIdentity } from '../auth/facebook';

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

// Network step 3 (card 1): what the foreign keys of migration 170 do when an account goes. No page
// says it yet (the lists above are unchanged): card 32 builds the member's choice, card 31 the words.
describe('deleting an account that posted', () => {
  const tables = [...source('db/migrations/170_posts.sql').matchAll(/create table app\.(\w+) \(([\s\S]*?)\n\);/g)];
  const treating = (rule: 'cascade' | 'set null') =>
    tables.filter(([, , columns]) => new RegExp(`references app\\.account \\(account_id\\) on delete ${rule}`).test(columns)).map(([, table]) => table);
  const TABLE_OF = { posts: 'post', photos: 'post_photo', comments: 'post_comment', likes: 'post_like', notices: 'member_notice' };

  it('lists every new table that names an account, as its foreign key treats it', () => {
    expect(POSTS_ON_DELETE.deleted.map((k) => TABLE_OF[k])).toEqual(treating('cascade'));
    expect(POSTS_ON_DELETE.unnamed.map((k) => TABLE_OF[k])).toEqual(treating('set null'));
    // No column names an account without a foreign key, and none has another rule.
    const naming = tables.filter(([, , columns]) => /^\s+\w*account\w*\s+text\b/m.test(columns)).map(([, table]) => table);
    expect(naming.sort()).toEqual([...treating('cascade'), ...treating('set null')].sort());
  });
});

describe('Facebook sign-in', () => {
  // /privacy#facebook says: only public_profile is asked for; no name, picture, friends or email is
  // read or kept; the token is used once and dropped; only the app-scoped id is kept, as a keyed mark
  // and a locked copy. Each claim is held to the code here.
  // The code without its comments, which name what is not asked for.
  const code = (path: string) => source(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const fb = code('src/lib/auth/facebook.ts');
  const callback = code('src/app/auth/facebook/callback/route.ts');
  const config = { appId: '912345678901234', appSecret: 'made-up-secret', dialogBase: 'https://www.facebook.com', graphBase: 'https://graph.facebook.com' };

  it('asks Facebook for public_profile only: no email, no other permission', () => {
    const url = new URL(dialogUrl(config, { redirectUri: 'https://example.org/auth/facebook/callback', state: 's' }));
    expect(url.searchParams.getAll('scope')).toEqual(['public_profile']);
    expect(fb.match(/'scope'/g)).toHaveLength(1);
    expect(fb).not.toMatch(/email|user_friends|user_photos/);
  });

  it('reads no profile: the only Graph calls are the code exchange and debug_token', () => {
    const calls = [...fb.matchAll(/\$\{config\.graphBase\}\/\$\{GRAPH_VERSION\}\/([a-z_/]+)/g)].map((m) => m[1]);
    expect(calls).toEqual(['oauth/access_token', 'debug_token']);
    expect(fb).not.toMatch(/fields=|['"`/]me\b|picture|friends/);
    for (const file of [fb, callback]) expect(file).not.toMatch(/\bname\b.*identity|identity\.(name|picture|email)/);
  });

  it('uses the token once and keeps it nowhere', async () => {
    // facebookIdentity answers the id only; the token never leaves the function.
    const token = 'EAAmadeuptoken123';
    const fetch = (async (input: string | URL) => {
      const u = new URL(String(input));
      const body = u.pathname.endsWith('/oauth/access_token') ? { access_token: token } : { data: { app_id: config.appId, is_valid: true, type: 'USER', user_id: '10987654321' } };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof globalThis.fetch;
    const got = await facebookIdentity('madeupcode123', { config, redirectUri: 'https://example.org/auth/facebook/callback', fetch });
    expect(got).toEqual({ ok: true, userId: '10987654321' });
    expect(JSON.stringify(got)).not.toContain(token);
    // No table has a column for an access token: the only token columns are hashes of DeshMap's own.
    const migrations = readdirSync(new URL('../../../db/migrations/', import.meta.url)).filter((f) => f.endsWith('.sql'));
    const tokenColumns = migrations.flatMap((f) => [...source(`db/migrations/${f}`).matchAll(/^\s+(\w*token\w*)\s+(?:text|bytea|jsonb?)\b/gim)].map((m) => m[1]));
    expect(new Set(tokenColumns)).toEqual(new Set(['token_hash']));
  });

  it('keeps only the app-scoped id, as a keyed mark and a locked copy, with no shortened form', () => {
    // The callback seals the id it got and nothing else; that is what addWay and the join proof receive.
    expect(callback).toMatch(/sealDetail\('facebook', identity\.userId, contactKeys\(\)\)/);
    expect(callback.match(/sealDetail\(/g)).toHaveLength(1);
    expect(callback).toMatch(/addWay\(account\.accountId, sealed\)/);
    expect(callback).toMatch(/setJoinProof\(sealed\)/);
    const keys = contactKeys('ab'.repeat(32));
    const sealed = sealDetail('facebook', '10987654321', keys);
    expect(Object.keys(sealed).sort()).toEqual(['locked', 'mark', 'masked', 'way']);
    expect(sealed.masked).toBeNull();
    expect(sealed.mark).not.toContain('10987654321');
    expect(sealed.locked.toString('latin1')).not.toContain('10987654321');
    // What account_way stores of a way: the mark, the locked copy and the shortened form (none here),
    // and the word for what proved it (C16 A1: a sender's name or facebook, nothing of the person).
    expect(source('src/lib/auth/ways.ts')).toMatch(/insert into app\.account_way \(account_id, way, mark, locked, masked, last_used_at, proved_by\)/);
  });
});

describe('how a code reaches a person, as /privacy states it', () => {
  it('names a company only for a sender that sends out, by the sender’s own word', () => {
    for (const sender of SENDERS) {
      const d = deliveryOf(sender.transport);
      if (LOCAL_TRANSPORTS.includes(sender.transport)) expect(d).toEqual({ kind: sender.transport });
      else expect(d).toEqual({ kind: 'service', name: SENDING_SERVICES[sender.transport].name });
    }
    expect(deliveryOf('nosuchsender')).toBeNull();
    expect(deliveryOf(undefined)).toBeNull();
  });

  it('follows the ways set up: a way not set up is not offered', () => {
    expect(setupFrom(['mobile', 'email', 'facebook'], { email: 'postmark', mobile: 'screen' })).toEqual({ email: { kind: 'service', name: 'Postmark' }, mobile: { kind: 'screen' }, facebook: true });
    expect(setupFrom(['mobile'], { email: 'postmark', mobile: 'alphasms' })).toEqual({ email: null, mobile: { kind: 'service', name: 'Alpha SMS' }, facebook: false });
  });

  it('reads this server’s settings through the senders', () => {
    const base = { DESHMAP_CONTACT_KEY: 'cd'.repeat(32) };
    expect(signupSetup(base)).toEqual({ email: null, mobile: null, facebook: false });
    const env = { ...base, DESHMAP_EMAIL_TRANSPORT: 'postmark', DESHMAP_POSTMARK_TOKEN: 'made-up', DESHMAP_EMAIL_FROM: 'codes@example.org', DESHMAP_SMS_TRANSPORT: 'screen', DESHMAP_PREVIEW_KEY: 'made-up' };
    expect(signupSetup(env)).toEqual({ email: { kind: 'service', name: 'Postmark' }, mobile: { kind: 'screen' }, facebook: false });
    expect(signupSetup({ ...env, DESHMAP_FB_APP_ID: '912345678901234', DESHMAP_FB_APP_SECRET: 'made-up-secret' }).facebook).toBe(true);
    // Settings Facebook would not take (an app id that is not digits): not offered, so not named.
    expect(signupSetup({ ...env, DESHMAP_FB_APP_ID: 'not-an-id', DESHMAP_FB_APP_SECRET: 'made-up-secret' }).facebook).toBe(false);
    // Postmark named but not set up (no token): not offered, so not named.
    expect(signupSetup({ ...env, DESHMAP_POSTMARK_TOKEN: '' }).email).toBeNull();
  });
});
