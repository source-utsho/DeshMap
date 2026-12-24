// The console's sign-up counts in deshmap_test (SPEC B23). Days are made up far in the past and the
// transport words are this test's own, so no count of another session is read as this test's or
// touched; totals over every day are asserted only as at least what this test made.

import { randomBytes, randomInt } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { rateLimit } from '../http/rate-limit';
import { MADE_BY, signupCounts } from './counts';

const db = testSql() as unknown as Sql;
const accounts: string[] = [];
const letters = () => Array.from({ length: 8 }, () => String.fromCharCode(97 + randomInt(0, 26))).join('');
const sms = `zz${letters()}`;
const mail = `zz${letters()}`;
// Noon in Dhaka on a made-up day, and 23:00 in Dhaka the day before. From 2011 on: Dhaka kept
// summer time in 2009, which moves the day's edge by an hour.
const day = new Date(Date.UTC(2011, 0, 1) + randomInt(0, 4000) * 86_400_000 + 6 * 3600_000);
const dayIso = new Date(day.getTime() + 6 * 3600_000).toISOString().slice(0, 10);
const before = new Date(day.getTime() - 13 * 3600_000);
const beforeIso = new Date(before.getTime() + 6 * 3600_000).toISOString().slice(0, 10);
const env = (extra: Record<string, string> = {}) => ({ DESHMAP_SMS_TRANSPORT: sms, DESHMAP_EMAIL_TRANSPORT: mail, ...extra });

async function account(madeBy: string, at: Date): Promise<void> {
  const id = randomBytes(16).toString('base64url');
  accounts.push(id);
  await db`
    insert into app.account (account_id, display_name, webauthn_user_id, made_by, created_at)
    values (${id}, ${`e2e counts ${randomBytes(3).toString('hex')}`}, ${randomBytes(32).toString('base64url')}, ${madeBy}, ${at})`;
}

async function sent(d: string, way: string, transport: string, n: number): Promise<void> {
  await db`insert into app.send_count (day, way, transport, sent) values (${d}::date, ${way}, ${transport}, ${n})`;
}

afterAll(async () => {
  await db`delete from app.send_count where transport in (${sms}, ${mail})`;
  await db`delete from app.rate_limit where bucket = 'code:not_known' and window_start < now() - interval '2 days'`;
  if (accounts.length) await db`delete from app.account where account_id in ${db(accounts)}`;
});

describe('signupCounts', () => {
  it('counts accounts by the way they were made, today in Dhaka and in all', async () => {
    const was = await signupCounts({ db, now: day, env: env() });
    await account('email', day);
    await account('email', day);
    await account('mobile', day);
    await account('facebook', before);
    const c = await signupCounts({ db, now: day, env: env() });
    expect(Object.keys(c.accounts)).toEqual([...MADE_BY]);
    expect(c.accounts.email.today).toBe(was.accounts.email.today + 2);
    expect(c.accounts.mobile.today).toBe(was.accounts.mobile.today + 1);
    expect(c.accounts.facebook.today).toBe(was.accounts.facebook.today);
    expect(c.accounts.facebook.total).toBeGreaterThanOrEqual(was.accounts.facebook.total + 1);
    expect(c.accounts.email.total).toBeGreaterThanOrEqual(was.accounts.email.total + 2);
  });

  it('counts codes by way and sender, today and in all, against each daily stop', async () => {
    await sent(dayIso, 'mobile', sms, 4);
    await sent(beforeIso, 'mobile', sms, 7);
    await sent(dayIso, 'email', mail, 2);
    const c = await signupCounts({ db, now: day, env: env({ DESHMAP_SMS_DAILY_MAX: '4' }) });
    expect(c.sends.find((s) => s.transport === sms)).toEqual({ way: 'mobile', transport: sms, kind: 'real', today: 4, total: 11 });
    expect(c.sends.find((s) => s.transport === mail)).toEqual({ way: 'email', transport: mail, kind: 'real', today: 2, total: 2 });
    expect(c.stops).toEqual([
      { way: 'mobile', transport: sms, sentToday: 4, max: 4, stopped: true },
      { way: 'email', transport: mail, sentToday: 2, max: 20000, stopped: false },
    ]);
    expect(c.preview).toEqual([]);
    expect(c.troubles).toEqual([]);
  });

  it('marks the preview sender, and a way with no sender, without counting it as stopped', async () => {
    const c = await signupCounts({ db, now: day, env: { DESHMAP_SMS_TRANSPORT: 'screen' } });
    expect(c.preview).toEqual(['mobile']);
    expect(c.stops.find((s) => s.way === 'email')).toEqual({ way: 'email', transport: null, sentToday: 0, max: 20000, stopped: false });
  });

  // C15: the not-known sends of the way's sender today, and the text sender's balance when it is
  // alphasms (a fake fetch; the real service is never called). The count is written as code.ts
  // writes it: bucket code:not_known, the instant moved 6 hours on so the window is the Dhaka day.
  it('shows today’s sends whose outcome was not known, and the text sender’s balance line first', async () => {
    const rule = { bucket: 'code:not_known', limit: Number.MAX_SAFE_INTEGER, windowSec: 86_400 };
    const ahead = new Date(day.getTime() + 6 * 3600_000);
    for (let i = 0; i < 3; i++) await rateLimit({ ...rule, key: `email:${mail}` }, db, ahead);
    const c = await signupCounts({ db, now: day, env: env() });
    expect(c.troubles).toEqual([{ way: 'email', transport: mail, reason: 'not_known', count: 3 }]);
    expect((await signupCounts({ db, now: new Date(day.getTime() + 86_400_000), env: env() })).troubles).toEqual([]);

    await rateLimit({ ...rule, key: 'mobile:alphasms' }, db, ahead);
    const calls: string[] = [];
    const fetch = (async (url: string | URL | Request) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ error: 0, data: { balance: '50.00' } }), { status: 200 });
    }) as typeof globalThis.fetch;
    const alpha = await signupCounts({ db, now: day, env: env({ DESHMAP_SMS_TRANSPORT: 'alphasms', DESHMAP_ALPHASMS_KEY: 'test-key-not-real' }), fetch });
    expect(alpha.troubles).toEqual([
      { way: 'mobile', transport: 'alphasms', reason: 'balance_low', balance: 50, min: 200 },
      { way: 'mobile', transport: 'alphasms', reason: 'not_known', count: 1 },
      { way: 'email', transport: mail, reason: 'not_known', count: 3 },
    ]);
    expect(calls).toHaveLength(1);
  });

  it('returns numbers only: no address, number, mark or position anywhere in the answer', async () => {
    const c = await signupCounts({ db, now: day, env: env() });
    const text = JSON.stringify(c);
    expect(text).not.toMatch(/@|\d{11}|mark|lat|lng/);
  });
});
