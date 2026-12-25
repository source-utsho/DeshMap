// The moderators' queue alert in the database (writes go only to deshmap_test, src/test/db.ts): the
// switch keeps one row per browser, and a send reaches each browser once, forgets a gone one and
// counts failures. The push service is faked: no message leaves the machine.

import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { createIdentity } from '../identity';
import { hasAdminPush, removeAdminPush, saveAdminPush, sendQueueAlert } from './admin';
import type { PushMessage } from './digest';
import type { PushTarget, SendOutcome } from './send';

const db = testSql();
const vapid = { publicKey: 'test-public', privateKey: 'test-private', subject: 'https://deshmap.example' };
const ENDPOINT = 'https://push.example/test-admin-';

function sub(n: number) {
  return { endpoint: `${ENDPOINT}${n}`, keys: { p256dh: `B${n}`.padEnd(87, "x"), auth: `a${n}`.padEnd(22, "y") } };
}

afterAll(async () => {
  await db`delete from app.admin_push where endpoint like ${ENDPOINT + '%'}`;
  await db.end({ timeout: 5 });
});

describe('the admin alert switch', () => {
  it('keeps one row per browser and forgets it when switched off', async () => {
    await saveAdminPush(db, sub(1), 'bn', 'test');
    await saveAdminPush(db, sub(1), 'en', 'test');
    expect(await hasAdminPush(db, sub(1).endpoint)).toBe(true);
    const [row] = await db<{ n: number; lang: string }[]>`select count(*)::int as n, max(lang) as lang from app.admin_push where endpoint = ${sub(1).endpoint}`;
    expect(row).toEqual({ n: 1, lang: 'en' });
    expect(await removeAdminPush(db, sub(1).endpoint)).toBe(true);
    expect(await hasAdminPush(db, sub(1).endpoint)).toBe(false);
    expect(await removeAdminPush(db, sub(1).endpoint)).toBe(false);
  });
});

describe('the queue alert', () => {
  it('reaches each switched-on browser, forgets a gone one and counts failures', async () => {
    // Inside a transaction that is rolled back: this test sees only its own browsers and waiting item.
    const rollback = new Error('rollback');
    let outcome: { report: Awaited<ReturnType<typeof sendQueueAlert>>; sent: { endpoint: string; message: PushMessage }[]; rows: { endpoint: string; failures: number; sent: boolean }[]; empty: Awaited<ReturnType<typeof sendQueueAlert>> } | null = null;
    await db
      .begin(async (tx) => {
        await tx`delete from app.admin_push`;
        await tx`delete from app.contribution where status = 'pending'`;
        const sent: { endpoint: string; message: PushMessage }[] = [];
        const send = async (target: PushTarget, message: PushMessage): Promise<SendOutcome> => {
          sent.push({ endpoint: target.endpoint, message });
          if (target.endpoint.endsWith('-3')) return { ok: false, status: 410, gone: true, error: 'gone' };
          if (target.endpoint.endsWith('-4')) return { ok: false, status: 500, gone: false, error: 'server' };
          return { ok: true, status: 201 };
        };
        await saveAdminPush(tx, sub(2), 'en', 'test');
        await saveAdminPush(tx, sub(3), 'bn', 'test');
        await saveAdminPush(tx, sub(4), 'bn', 'test');

        const empty = await sendQueueAlert({ db: tx, vapid, send });
        expect(sent).toEqual([]);

        const { identityId } = await createIdentity(tx as unknown as Sql);
        await tx`
          insert into app.contribution (kind, identity_id, record_id, status, category, body)
          values ('report', ${identityId}, 'T-9000000201', 'pending', 'stopped', 'test')`;
        const report = await sendQueueAlert({ db: tx, vapid, send });
        const rows = await tx<{ endpoint: string; failures: number; sent: boolean }[]>`
          select endpoint, failures, last_sent_at is not null as sent from app.admin_push order by endpoint`;
        outcome = { report, sent, rows, empty };
        throw rollback;
      })
      .catch((e: unknown) => {
        if (e !== rollback) throw e;
      });

    expect(outcome).not.toBeNull();
    const { report, sent, rows, empty } = outcome!;
    expect(empty).toEqual({ waiting: 0, sent: 0, failed: 0, gone: 0 });
    expect(report).toEqual({ waiting: 1, sent: 1, failed: 1, gone: 1 });
    // In whatever order the database gives them.
    expect(sent.map((s) => s.endpoint).sort()).toEqual([sub(2).endpoint, sub(3).endpoint, sub(4).endpoint]);
    expect(sent[0].message.url).toBe('/admin');
    expect(rows).toEqual([
      { endpoint: sub(2).endpoint, failures: 0, sent: true },
      { endpoint: sub(4).endpoint, failures: 1, sent: false },
    ]);
  });
});
