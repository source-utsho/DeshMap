// The code engine in deshmap_test (src/test/db.ts): SPEC B9 (six digits, once, 10 minutes, 5 tries
// also in parallel, a new code ends the old, 60 seconds), B11 (3 in 15 minutes and 8 a day per
// address, the daily stop) and B10's "send never reads an account". The clock is passed in; days
// of the daily count are made up far in the past so no count of another session is touched. Every
// address is made up at random, under a contact key made at random.

import { randomBytes, randomInt } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { testDatabaseUrl, testSql } from '../../test/db';
import type { Sql } from '../db';
import { contactKeys, markOf } from './contact';
import { checkCode, notKnownToday, pruneLoginCodes, requestCode, stoppedWays, type CodeContext } from './code';

const db = testSql() as unknown as Sql;
// Its own client with room for parallel statements, for the parallel cases.
const wide = postgres(testDatabaseUrl(), { max: 12, onnotice: () => {} }) as unknown as Sql;
const contactKey = randomBytes(32).toString('hex');
const keys = contactKeys(contactKey);
const marks: string[] = [];
const days = new Set<string>();
let outbox: string;

const tag = () => randomBytes(6).toString('hex');
const email = () => `e2e-${tag()}@example.com`;
const mobile = () => `01${randomInt(3, 10)}${String(randomInt(0, 1e8)).padStart(8, '0')}`;

/** A made-up instant on a day of its own, long ago (the daily count's row is then this test's). */
function dayOf(): Date {
  const day = new Date(Date.UTC(2001, 0, 1) + randomInt(0, 7000) * 86_400_000 + 2 * 3600_000);
  days.add(new Date(day.getTime() + 6 * 3600_000).toISOString().slice(0, 10));
  return day;
}
const later = (t: Date, sec: number) => new Date(t.getTime() + sec * 1000);

function env(extra: Record<string, string> = {}): Record<string, string> {
  return {
    DESHMAP_CONTACT_KEY: contactKey,
    DESHMAP_PREVIEW_KEY: 'a preview key',
    DESHMAP_SMS_TRANSPORT: 'screen',
    DESHMAP_EMAIL_TRANSPORT: 'file',
    DESHMAP_OUTBOX_DIR: outbox,
    DESHMAP_ORIGIN: 'https://deshmap.example.org',
    ...extra,
  };
}
const ctx = (now: Date, extra: Partial<CodeContext> = {}): CodeContext => ({ db, now, env: env(), ...extra });
const track = (way: 'email' | 'mobile', normalised: string) => marks.push(markOf(way, normalised, keys));

/** A code by the screen sender (it hands the code back), for the cases about checking. */
async function codeFor(to: string, now: Date, c: Partial<CodeContext> = {}): Promise<string> {
  const r = await requestCode('mobile', to, ctx(now, c));
  if (!r.ok || !r.shown) throw new Error(`no code: ${JSON.stringify(r)}`);
  return r.shown;
}
const plus88 = (n: string) => `+88${n}`;

beforeAll(async () => {
  outbox = await mkdtemp(join(tmpdir(), 'deshmap-c2-outbox-'));
});

afterAll(async () => {
  await db`delete from app.login_code where mark = any(${marks})`;
  await db`delete from app.send_count where day = any(${[...days]}::date[])`;
  // Not-known counts of this file's made-up days, all long past (C15): nobody else's window.
  await db`delete from app.rate_limit where bucket = 'code:not_known' and window_start < now() - interval '2 days'`;
  await rm(outbox, { recursive: true, force: true });
  await wide.end({ timeout: 5 });
  await db.end({ timeout: 5 });
});

describe('a code (B9)', () => {
  it('has six digits and signs in once', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    const code = await codeFor(to, now);
    expect(code).toMatch(/^\d{6}$/);
    const first = await checkCode('mobile', to, code, ctx(later(now, 5)));
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.sealed.way).toBe('mobile');
      expect(first.sealed.mark).toBe(markOf('mobile', plus88(to), keys));
      expect(first.sealed.masked).toBe(`01•••••••${to.slice(-2)}`);
    }
    expect(await checkCode('mobile', to, code, ctx(later(now, 6)))).toEqual({ ok: false, why: 'code_gone' });
  });

  it('is the same address however the number is written', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    const code = await codeFor(`+88 ${to.slice(0, 5)}-${to.slice(5)}`, now);
    expect((await checkCode('mobile', `88${to}`, code, ctx(later(now, 1)))).ok).toBe(true);
  });

  it('stops working after 10 minutes', async () => {
    const a = mobile();
    const b = mobile();
    track('mobile', plus88(a));
    track('mobile', plus88(b));
    const now = dayOf();
    const codeA = await codeFor(a, now);
    const codeB = await codeFor(b, now);
    expect(await checkCode('mobile', a, codeA, ctx(later(now, 601)))).toEqual({ ok: false, why: 'code_gone' });
    expect((await checkCode('mobile', b, codeB, ctx(later(now, 599)))).ok).toBe(true);
  });

  it('stops working after 5 wrong tries', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    const code = await codeFor(to, now);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let left = 4; left >= 0; left--) {
      expect(await checkCode('mobile', to, wrong, ctx(later(now, 10)))).toEqual({ ok: false, why: 'wrong_code', triesLeft: left });
    }
    expect(await checkCode('mobile', to, code, ctx(later(now, 11)))).toEqual({ ok: false, why: 'code_gone' });
  });

  it('a right code on the fifth try still works', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    const code = await codeFor(to, now);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) await checkCode('mobile', to, wrong, ctx(later(now, 10)));
    expect((await checkCode('mobile', to, code, ctx(later(now, 11)))).ok).toBe(true);
  });

  it('5 wrong tries hold when the guesses come in parallel', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    const code = await codeFor(to, now);
    const guesses = Array.from({ length: 12 }, (_, i) => String((Number(code) + 1 + i) % 1e6).padStart(6, '0'));
    const results = await Promise.all(guesses.map((g) => checkCode('mobile', to, g, { db: wide, now: later(now, 10), env: env() })));
    expect(results.filter((r) => !r.ok && r.why === 'wrong_code')).toHaveLength(5);
    expect(results.filter((r) => !r.ok && r.why === 'code_gone')).toHaveLength(7);
    expect(await checkCode('mobile', to, code, ctx(later(now, 11)))).toEqual({ ok: false, why: 'code_gone' });
  });

  it('a right code sent in parallel works once', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    const code = await codeFor(to, now);
    const results = await Promise.all(Array.from({ length: 6 }, () => checkCode('mobile', to, code, { db: wide, now: later(now, 10), env: env() })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it('asking for a new code ends the old one', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    const old = await codeFor(to, now);
    let fresh = await codeFor(to, later(now, 61));
    // One in a million: the new code happens to be the old one.
    if (fresh === old) fresh = await codeFor(to, later(now, 122));
    expect(await checkCode('mobile', to, old, ctx(later(now, 130)))).toMatchObject({ ok: false, why: 'wrong_code' });
    expect((await checkCode('mobile', to, fresh, ctx(later(now, 131)))).ok).toBe(true);
  });

  it('a new code can be asked for after 60 seconds', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    await codeFor(to, now);
    expect(await requestCode('mobile', to, ctx(later(now, 30)))).toEqual({ ok: false, why: 'wait', retryAfterSec: 30 });
    expect(await requestCode('mobile', to, ctx(later(now, 59)))).toEqual({ ok: false, why: 'wait', retryAfterSec: 1 });
    expect((await requestCode('mobile', to, ctx(later(now, 60)))).ok).toBe(true);
  });

  it('a wait leaves the code that was sent working', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    const code = await codeFor(to, now);
    await requestCode('mobile', to, ctx(later(now, 10)));
    expect((await checkCode('mobile', to, code, ctx(later(now, 11)))).ok).toBe(true);
  });

  it('a code typed wrongly in shape is not a try', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    const code = await codeFor(to, now);
    for (let i = 0; i < 6; i++) expect(await checkCode('mobile', to, '12', ctx(later(now, 5)))).toEqual({ ok: false, why: 'invalid' });
    expect((await checkCode('mobile', to, code, ctx(later(now, 6)))).ok).toBe(true);
  });

  it('an address that is not one gets no code', async () => {
    expect(await requestCode('mobile', '+447700900123', ctx(dayOf()))).toEqual({ ok: false, why: 'invalid' });
    expect(await requestCode('email', 'not an address', ctx(dayOf()))).toEqual({ ok: false, why: 'invalid' });
    expect(await checkCode('email', 'nope', '123456', ctx(dayOf()))).toEqual({ ok: false, why: 'invalid' });
  });
});

describe('per address (B11)', () => {
  it('3 codes in 15 minutes', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    // At the start of a quarter hour of a made-up day, so the four asks share one window.
    const now = dayOf();
    for (let i = 0; i < 3; i++) expect((await requestCode('mobile', to, ctx(later(now, i * 61)))).ok).toBe(true);
    const fourth = await requestCode('mobile', to, ctx(later(now, 3 * 61)));
    expect(fourth).toMatchObject({ ok: false, why: 'limited' });
    if (!fourth.ok && fourth.why === 'limited') expect(fourth.retryAfterSec).toBe(900 - 3 * 61);
  });

  it('8 codes a day', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    // Each in its own quarter hour: only the daily count can refuse.
    for (let i = 0; i < 8; i++) expect((await requestCode('mobile', to, ctx(later(now, i * 901)))).ok, `code ${i + 1}`).toBe(true);
    expect(await requestCode('mobile', to, ctx(later(now, 8 * 901)))).toMatchObject({ ok: false, why: 'limited' });
  });

  it('a limited ask ends no code', async () => {
    const to = mobile();
    track('mobile', plus88(to));
    const now = dayOf();
    await codeFor(to, now);
    await codeFor(to, later(now, 61));
    const third = await codeFor(to, later(now, 122));
    expect(await requestCode('mobile', to, ctx(later(now, 183)))).toMatchObject({ ok: false, why: 'limited' });
    expect((await checkCode('mobile', to, third, ctx(later(now, 184)))).ok).toBe(true);
  });
});

describe('the daily stop (B11)', () => {
  it('stops the way at its number and names the ways still open', async () => {
    const now = dayOf();
    const small = { db, now, env: env({ DESHMAP_EMAIL_DAILY_MAX: '2' }) };
    for (let i = 0; i < 2; i++) {
      const to = email();
      track('email', to);
      expect(await requestCode('email', to, small)).toEqual({ ok: true });
    }
    const to = email();
    track('email', to);
    expect(await requestCode('email', to, small)).toEqual({ ok: false, why: 'stopped', open: ['mobile'] });
    expect(await stoppedWays(small)).toEqual(['email']);
    // The stop made no code.
    expect(await checkCode('email', to, '123456', small)).toEqual({ ok: false, why: 'code_gone' });
    // The other way still sends.
    const number = mobile();
    track('mobile', plus88(number));
    expect((await requestCode('mobile', number, small)).ok).toBe(true);
  });

  it('is 5,000 texts and 20,000 emails when no setting is given', async () => {
    const now = dayOf();
    const day = new Date(now.getTime() + 6 * 3600_000).toISOString().slice(0, 10);
    await db`insert into app.send_count (day, way, transport, sent) values (${day}, 'mobile', 'screen', 4999), (${day}, 'email', 'file', 19999)`;
    const c = { db, now, env: env() };
    const [m1, m2, e1, e2] = [mobile(), mobile(), email(), email()];
    track('mobile', plus88(m1));
    track('mobile', plus88(m2));
    track('email', e1);
    track('email', e2);
    expect((await requestCode('mobile', m1, c)).ok).toBe(true);
    expect(await requestCode('mobile', m2, c)).toMatchObject({ ok: false, why: 'stopped' });
    expect(await requestCode('email', e1, c)).toEqual({ ok: true });
    expect(await requestCode('email', e2, c)).toEqual({ ok: false, why: 'stopped', open: [] });
    const [row] = await db<{ sent: number }[]>`select sent from app.send_count where day = ${day} and way = 'mobile' and transport = 'screen'`;
    expect(row.sent).toBe(5000);
  });

  it('counts each sender apart, on the day in Dhaka', async () => {
    // 20:00 UTC is 02:00 the next day in Dhaka.
    const base = dayOf();
    const now = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), 20));
    const dhaka = new Date(now.getTime() + 6 * 3600_000).toISOString().slice(0, 10);
    days.add(dhaka);
    const to = email();
    track('email', to);
    expect((await requestCode('email', to, { db, now, env: env() })).ok).toBe(true);
    const rows = await db<{ transport: string; sent: number }[]>`select transport, sent from app.send_count where day = ${dhaka} and way = 'email'`;
    expect(rows).toEqual([{ transport: 'file', sent: 1 }]);
  });
});

describe('the senders', () => {
  it('a way that is not set up makes no code: `screen` with the gate off', async () => {
    const to = mobile();
    const now = dayOf();
    const off = { db, now, env: env({ DESHMAP_PREVIEW_KEY: '' }) };
    expect(await requestCode('mobile', to, off)).toEqual({ ok: false, why: 'not_set_up' });
    const [row] = await db`select 1 from app.login_code where way = 'mobile' and mark = ${markOf('mobile', plus88(to), keys)}`;
    expect(row).toBeUndefined();
  });

  it('`file` writes the email the person reads the code from', async () => {
    const to = email();
    track('email', to);
    const now = dayOf();
    expect(await requestCode('email', to, ctx(now))).toEqual({ ok: true });
    const { readdir, readFile } = await import('node:fs/promises');
    const files = await readdir(outbox);
    const messages = await Promise.all(files.map(async (f) => JSON.parse(await readFile(join(outbox, f), 'utf8'))));
    const mine = messages.find((m) => m.to === to);
    expect(mine.way).toBe('email');
    const code = /\b(\d{6})\b/.exec(mine.text)![1];
    expect((await checkCode('email', to.toUpperCase(), code, ctx(later(now, 3)))).ok).toBe(true);
  });

  it('a send that fails leaves no code, so asking again needs no wait', async () => {
    const to = email();
    track('email', to);
    const now = dayOf();
    const failing = (async () => new Response('{}', { status: 500 })) as typeof fetch;
    const pm = env({ DESHMAP_EMAIL_TRANSPORT: 'postmark', DESHMAP_POSTMARK_TOKEN: 'test-token-not-real', DESHMAP_EMAIL_FROM: 'codes@example.com' });
    expect(await requestCode('email', to, { db, now, env: pm, fetch: failing })).toEqual({ ok: false, why: 'failed' });
    const [row] = await db`select 1 from app.login_code where way = 'email' and mark = ${markOf('email', to, keys)}`;
    expect(row).toBeUndefined();
    const ok = (async () => new Response('{"ErrorCode":0,"MessageID":"m-1"}', { status: 200 })) as typeof fetch;
    expect(await requestCode('email', to, { db, now: later(now, 1), env: pm, fetch: ok })).toEqual({ ok: true });
  });

  // A failed or refused send changes nothing: the code sent before keeps working, and neither the
  // address's counts nor the day's count are used up.
  const failing = (async () => new Response('{}', { status: 500 })) as typeof fetch;
  const pmEnv = (extra: Record<string, string> = {}) =>
    env({ DESHMAP_EMAIL_TRANSPORT: 'postmark', DESHMAP_POSTMARK_TOKEN: 'test-token-not-real', DESHMAP_EMAIL_FROM: 'codes@example.com', ...extra });
  const codeInOutbox = async (to: string) => {
    const { readdir, readFile } = await import('node:fs/promises');
    const messages = await Promise.all((await readdir(outbox)).map(async (f) => JSON.parse(await readFile(join(outbox, f), 'utf8'))));
    const mine = messages.filter((m) => m.to === to);
    return /\b(\d{6})\b/.exec(mine.at(-1).text)![1];
  };

  it('a send that fails leaves the code sent before working', async () => {
    const to = email();
    track('email', to);
    const now = dayOf();
    expect(await requestCode('email', to, ctx(now))).toEqual({ ok: true });
    const code = await codeInOutbox(to);
    const wrong = code === '000000' ? '111111' : '000000';
    expect(await checkCode('email', to, wrong, ctx(later(now, 5)))).toEqual({ ok: false, why: 'wrong_code', triesLeft: 4 });
    expect(await requestCode('email', to, { db, now: later(now, 61), env: pmEnv(), fetch: failing })).toEqual({ ok: false, why: 'failed' });
    // The old code, with the try it had used.
    expect(await checkCode('email', to, wrong, ctx(later(now, 62)))).toEqual({ ok: false, why: 'wrong_code', triesLeft: 3 });
    expect((await checkCode('email', to, code, ctx(later(now, 63)))).ok).toBe(true);
  });

  it('a send that fails keeps the wait of the code sent before', async () => {
    const to = email();
    track('email', to);
    const now = dayOf();
    expect(await requestCode('email', to, ctx(now))).toEqual({ ok: true });
    expect(await requestCode('email', to, { db, now: later(now, 61), env: pmEnv(), fetch: failing })).toEqual({ ok: false, why: 'failed' });
    // Asking again right away is not a wait: the failed ask made no code.
    expect(await requestCode('email', to, ctx(later(now, 62)))).toEqual({ ok: true });
  });

  it('a send that fails uses up none of the address\'s counts', async () => {
    const to = email();
    track('email', to);
    const now = dayOf();
    // Four failures in one quarter hour: counted, they would leave no room for three codes.
    for (let i = 0; i < 4; i++) expect(await requestCode('email', to, { db, now: later(now, i), env: pmEnv(), fetch: failing })).toEqual({ ok: false, why: 'failed' });
    for (let i = 0; i < 3; i++) expect(await requestCode('email', to, ctx(later(now, 10 + i * 61))), `code ${i + 1}`).toEqual({ ok: true });
    expect(await requestCode('email', to, ctx(later(now, 10 + 3 * 61)))).toMatchObject({ ok: false, why: 'limited' });
    // And none of the day's eight: five more, each in its own quarter hour, then the stop.
    for (let i = 1; i <= 5; i++) expect(await requestCode('email', to, ctx(later(now, i * 901))), `code ${i + 3}`).toEqual({ ok: true });
    expect(await requestCode('email', to, ctx(later(now, 6 * 901)))).toMatchObject({ ok: false, why: 'limited' });
  });

  it('a send that fails is not counted in the day\'s count', async () => {
    const now = dayOf();
    const day = new Date(now.getTime() + 6 * 3600_000).toISOString().slice(0, 10);
    const count = async () =>
      (await db<{ sent: number }[]>`select sent from app.send_count where day = ${day} and way = 'email' and transport = 'postmark'`).map((r) => Number(r.sent));
    const first = email();
    track('email', first);
    expect(await requestCode('email', first, { db, now, env: pmEnv(), fetch: failing })).toEqual({ ok: false, why: 'failed' });
    expect(await count()).toEqual([0]);
    await db`update app.send_count set sent = 7 where day = ${day} and way = 'email' and transport = 'postmark'`;
    const second = email();
    track('email', second);
    expect(await requestCode('email', second, { db, now, env: pmEnv(), fetch: failing })).toEqual({ ok: false, why: 'failed' });
    expect(await count()).toEqual([7]);
    // At the last one left, a failure leaves it for the next ask.
    const small = pmEnv({ DESHMAP_EMAIL_DAILY_MAX: '8' });
    const third = email();
    track('email', third);
    expect(await requestCode('email', third, { db, now, env: small, fetch: failing })).toEqual({ ok: false, why: 'failed' });
    const ok = (async () => new Response('{"ErrorCode":0,"MessageID":"m-2"}', { status: 200 })) as typeof fetch;
    expect(await requestCode('email', third, { db, now: later(now, 1), env: small, fetch: ok })).toEqual({ ok: true });
    expect(await count()).toEqual([8]);
  });

  it('a refused send (the folder is open to others) changes nothing either', async () => {
    const { chmod, mkdtemp: temp } = await import('node:fs/promises');
    const open = await temp(join(tmpdir(), 'deshmap-c2-open-'));
    await chmod(open, 0o755);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const to = email();
      track('email', to);
      const now = dayOf();
      expect(await requestCode('email', to, ctx(now))).toEqual({ ok: true });
      const code = await codeInOutbox(to);
      expect(await requestCode('email', to, { db, now: later(now, 61), env: env({ DESHMAP_OUTBOX_DIR: open }) })).toEqual({ ok: false, why: 'failed' });
      expect((await checkCode('email', to, code, ctx(later(now, 62)))).ok).toBe(true);
    } finally {
      warn.mockRestore();
      await rm(open, { recursive: true, force: true });
    }
  });
});

describe('a send whose outcome is not known (C4 fix)', () => {
  const pmEnv = (extra: Record<string, string> = {}) =>
    env({ DESHMAP_EMAIL_TRANSPORT: 'postmark', DESHMAP_POSTMARK_TOKEN: 'test-token-not-real', DESHMAP_EMAIL_FROM: 'codes@example.com', ...extra });
  const alphaEnv = () => env({ DESHMAP_SMS_TRANSPORT: 'alphasms', DESHMAP_ALPHASMS_KEY: 'test-key-not-real' });
  const countOf = async (day: string, way: string, transport: string) =>
    (await db<{ sent: number }[]>`select sent from app.send_count where day = ${day} and way = ${way} and transport = ${transport}`).map((r) => Number(r.sent));
  const dhakaDay = (now: Date) => new Date(now.getTime() + 6 * 3600_000).toISOString().slice(0, 10);
  /** A fetch that never answers (the sender's own limit ends it) and keeps the code the message carried. */
  function hanging(read: (init: RequestInit) => string) {
    const seen: string[] = [];
    const fn = ((_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        seen.push(/\b(\d{6})\b/.exec(read(init ?? {}))![1]);
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as typeof fetch;
    return { fn, seen };
  }

  it('Alpha SMS taking the text (error 0) with no request_id keeps it, counted as not known (C15)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const now = dayOf();
      const number = mobile();
      track('mobile', plus88(number));
      const noId = (async () => new Response(JSON.stringify({ error: 0, msg: 'Success' }), { status: 200 })) as typeof fetch;
      expect(await requestCode('mobile', number, { db, now, env: alphaEnv(), fetch: noId })).toEqual({ ok: true });
      expect(await countOf(dhakaDay(now), 'mobile', 'alphasms')).toEqual([1]);
      expect(await notKnownToday('mobile', 'alphasms', { db, now })).toBe(1);
      // A Dhaka day of its own: the next day starts at none.
      expect(await notKnownToday('mobile', 'alphasms', { db, now: later(now, 86_400) })).toBe(0);
      const [row] = await db`select 1 from app.login_code where way = 'mobile' and mark = ${markOf('mobile', plus88(number), keys)}`;
      expect(row).toBeDefined();
    } finally {
      warn.mockRestore();
    }
  });

  it('failed (a refused connection) is undone: no code, no count', async () => {
    const to = email();
    track('email', to);
    const now = dayOf();
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    expect(await requestCode('email', to, { db, now, env: pmEnv(), fetch: down })).toEqual({ ok: false, why: 'failed' });
    const [row] = await db`select 1 from app.login_code where way = 'email' and mark = ${markOf('email', to, keys)}`;
    expect(row).toBeUndefined();
    expect(await countOf(dhakaDay(now), 'email', 'postmark')).toEqual([0]);
    expect(await notKnownToday('email', 'postmark', { db, now })).toBe(0);
  });

  it('no answer in time keeps the code and the counts, and the code checks out (Postmark and Alpha SMS)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const now = dayOf();
      const day = dhakaDay(now);
      const to = email();
      const number = mobile();
      track('email', to);
      track('mobile', plus88(number));
      const pm = hanging((init) => JSON.parse(String(init.body)).TextBody);
      const sms = hanging((init) => new URLSearchParams(String(init.body)).get('msg') ?? '');
      // Both in parallel: each waits for its sender's own limit (10 s, 8 s).
      const [byEmail, byText] = await Promise.all([
        requestCode('email', to, { db, now, env: pmEnv(), fetch: pm.fn }),
        requestCode('mobile', number, { db, now, env: alphaEnv(), fetch: sms.fn }),
      ]);
      // Answered as a sent code.
      expect(byEmail).toEqual({ ok: true });
      expect(byText).toEqual({ ok: true });
      // Counted: the day's count, and the 60 seconds of the address.
      expect(await countOf(day, 'email', 'postmark')).toEqual([1]);
      expect(await countOf(day, 'mobile', 'alphasms')).toEqual([1]);
      // And counted as not known, for the console's sender-trouble line (C15).
      expect(await notKnownToday('email', 'postmark', { db, now: later(now, 1) })).toBe(1);
      expect(await notKnownToday('mobile', 'alphasms', { db, now: later(now, 1) })).toBe(1);
      expect(await requestCode('email', to, { db, now: later(now, 20), env: pmEnv(), fetch: pm.fn })).toMatchObject({ ok: false, why: 'wait' });
      // The code the message carried works.
      expect(pm.seen).toHaveLength(1);
      expect(sms.seen).toHaveLength(1);
      // Checked on the same server, whose senders they are (a code is bound to its sender, C16 A1).
      expect(await checkCode('email', to, pm.seen[0], { db, now: later(now, 21), env: pmEnv() })).toMatchObject({ ok: true, transport: 'postmark' });
      expect(await checkCode('mobile', number, sms.seen[0], { db, now: later(now, 21), env: alphaEnv() })).toMatchObject({ ok: true, transport: 'alphasms' });
    } finally {
      warn.mockRestore();
    }
  }, 20_000);
});

describe('undoing a failed send (C4 fix)', () => {
  const pmEnv = () => env({ DESHMAP_EMAIL_TRANSPORT: 'postmark', DESHMAP_POSTMARK_TOKEN: 'test-token-not-real', DESHMAP_EMAIL_FROM: 'codes@example.com' });
  /** A failing fetch held until released, so a newer code can be asked for while it hangs. */
  function held() {
    let release!: () => void;
    let called!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const reached = new Promise<void>((r) => (called = r));
    const fn = (async () => {
      called();
      await gate;
      return new Response('{}', { status: 500 });
    }) as typeof fetch;
    return { fn, release, reached };
  }
  /** The code of the one email to this address in the outbox, which is then emptied of it. */
  const takeCode = async (to: string) => {
    const { readdir, readFile, rm: remove } = await import('node:fs/promises');
    const mine: string[] = [];
    for (const f of await readdir(outbox)) {
      const m = JSON.parse(await readFile(join(outbox, f), 'utf8'));
      if (m.to !== to) continue;
      mine.push(/\b(\d{6})\b/.exec(m.text)![1]);
      await remove(join(outbox, f));
    }
    expect(mine).toHaveLength(1);
    return mine[0];
  };

  for (const before of [false, true]) {
    it(`never removes or overwrites a newer code for the address (${before ? 'a code before it' : 'no code before it'})`, async () => {
      const to = email();
      track('email', to);
      const t0 = dayOf();
      let old: string | undefined;
      if (before) {
        expect(await requestCode('email', to, ctx(t0))).toEqual({ ok: true });
        old = await takeCode(to);
      }
      const t1 = later(t0, 61);
      const slow = held();
      const failing = requestCode('email', to, { db, now: t1, env: pmEnv(), fetch: slow.fn });
      await slow.reached;
      // A newer code, asked for once the 60 seconds of the failing one have passed.
      expect(await requestCode('email', to, ctx(later(t1, 61)))).toEqual({ ok: true });
      const newer = await takeCode(to);
      slow.release();
      expect(await failing).toEqual({ ok: false, why: 'failed' });
      // The newer code is there and works; the one before it does not come back.
      if (old && old !== newer) expect(await checkCode('email', to, old, ctx(later(t1, 62)))).toEqual({ ok: false, why: 'wrong_code', triesLeft: 4 });
      expect((await checkCode('email', to, newer, ctx(later(t1, 63)))).ok).toBe(true);
    });
  }
});

describe('no enumeration (B10)', () => {
  it('sending a code never reads an account or its ways', async () => {
    const queries: string[] = [];
    const watched = postgres(testDatabaseUrl(), { max: 2, onnotice: () => {}, debug: (_c, query) => void queries.push(query) }) as unknown as Sql;
    try {
      const to = email();
      track('email', to);
      expect(await requestCode('email', to, { db: watched, now: dayOf(), env: env() })).toEqual({ ok: true });
    } finally {
      await watched.end({ timeout: 5 });
    }
    expect(queries.length).toBeGreaterThan(0);
    for (const q of queries) expect(q).not.toMatch(/app\.account\b|account_way|refused_mark/);
  });
});

describe('nothing logs a code (B28)', () => {
  it('while asking for and checking codes', async () => {
    const seen: string[] = [];
    const record = (...args: unknown[]) => void seen.push(args.map(String).join(' '));
    const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map((level) => vi.spyOn(console, level).mockImplementation(record));
    try {
      const to = mobile();
      track('mobile', plus88(to));
      const now = dayOf();
      const code = await codeFor(to, now);
      await checkCode('mobile', to, '000000', ctx(later(now, 1)));
      await checkCode('mobile', to, code, ctx(later(now, 2)));
      expect(seen.join('\n')).not.toContain(code);
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });
});

describe('housekeeping', () => {
  it('deletes codes a day past their end, and no others', async () => {
    const old = mobile();
    const fresh = mobile();
    track('mobile', plus88(old));
    track('mobile', plus88(fresh));
    const now = dayOf();
    await codeFor(old, now);
    await codeFor(fresh, later(now, 3600));
    // A day and a bit after the first code ended, less than a day after the second.
    const removed = await pruneLoginCodes(db, later(now, 600 + 86_400 + 60));
    expect(removed).toBeGreaterThanOrEqual(1);
    const left = await db<{ mark: string }[]>`select mark from app.login_code where mark = any(${[markOf('mobile', plus88(old), keys), markOf('mobile', plus88(fresh), keys)]})`;
    expect(left.map((r) => r.mark)).toEqual([markOf('mobile', plus88(fresh), keys)]);
  });
});
