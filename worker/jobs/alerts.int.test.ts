// The alerts job end to end: follows and subscriptions in the test database (deshmap_test), the
// live pub for what is there now, and a push service of the test's own on 127.0.0.1 that opens
// each message with the subscription's keys — so what a phone would show is what is checked.
// VAPID keys are generated here, for this process only.

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { generateVAPIDKeys } from 'web-push';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql as pub } from '../../src/lib/db';
import { applyFollowOps } from '../../src/lib/follow/store';
import { createIdentity } from '../../src/lib/identity';
import type { PushMessage } from '../../src/lib/push/digest';
import { saveSubscription } from '../../src/lib/push/subscriptions';
import { decryptPush, makeTestSubscription, type TestSubscription } from '../../src/lib/push/testing';
import { testSql } from '../../src/test/db';
import { openTendersOf, recentContractsOf } from '../../src/lib/follow/watch';
import { runAlerts, STALE_AFTER_MS } from './alerts';

const app = testSql();
const keys = generateVAPIDKeys();
const vapid = { publicKey: keys.publicKey, privateKey: keys.privateKey, subject: 'https://deshmap.example' };

let server: Server;
let base = '';
/** What the push service received, by subscription path; `status` is what it answers next. */
const inbox = new Map<string, Buffer[]>();
let status = 201;
const identities: string[] = [];
let browser: TestSubscription;
let identityId = '';
let place = '';
let firm = '';
let work = '';

const HOUR = 3_600_000;
const start = new Date();
const at = (hours: number) => new Date(start.getTime() + hours * HOUR);

function received(sub: TestSubscription): PushMessage[] {
  const path = new URL(sub.subscription.endpoint).pathname;
  return (inbox.get(path) ?? []).map((body) => JSON.parse(decryptPush(body, sub)) as PushMessage);
}

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const list = inbox.get(req.url ?? '') ?? [];
      list.push(Buffer.concat(chunks));
      inbox.set(req.url ?? '', list);
      res.writeHead(status).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.DESHMAP_PUSH_TEST_HOSTS = base;

  // Something that is there now in pub: the upazila with the most open tenders, the firm with the
  // most recent contracts, a work under way.
  [{ place }] = await pub<{ place: string }[]>`
    select upazila_id as place from pub.work_place where stage = 'tender_open' and upazila_id like 'U-%'
     group by 1 order by count(distinct work_id) desc limit 1`;
  [{ firm }] = await pub<{ firm: string }[]>`
    select firm_id::text as firm from pub.record where kind = 'contract' and signed_at > current_date - 180 and firm_id is not null
     group by 1 order by count(*) desc limit 1`;
  [{ work }] = await pub<{ work: string }[]>`select anchor_record_id as work from pub.work where stage = 'under_way' and anchor_record_id like 'C-%' limit 1`;

  await app`delete from app.watch_target where (kind, target_id) in ((${'place'}, ${place}), (${'firm'}, ${firm}), (${'work'}, ${work}))`;
  identityId = (await createIdentity(app)).identityId;
  identities.push(identityId);
  browser = makeTestSubscription(`http://${base}/push/${identityId}`);
  await saveSubscription(app, identityId, browser.subscription, 'bn');
  await applyFollowOps(app, { identityId, accountId: null }, [
    { op: 'add', kind: 'place', id: place, at: start.toISOString() },
    { op: 'add', kind: 'firm', id: firm, at: start.toISOString() },
    { op: 'add', kind: 'work', id: work, at: start.toISOString() },
  ]);
  // Followed a while ago, so whatever the test makes new counts.
  await app`update app.follow set created_at = ${at(-48)} where identity_id = ${identityId}`;
});

afterAll(async () => {
  await app`delete from app.identity where identity_id = any(${identities}::text[])`;
  await app`delete from app.watch_target where (kind, target_id) in ((${'place'}, ${place}), (${'firm'}, ${firm}), (${'work'}, ${work}))`;
  await app`delete from app.follow_event where (kind, target_id) in ((${'place'}, ${place}), (${'firm'}, ${firm}), (${'work'}, ${work}))`;
  delete process.env.DESHMAP_PUSH_TEST_HOSTS;
  server.close();
  await app.end({ timeout: 5 });
  await pub.end({ timeout: 5 });
});

let newsMade = 0;

/**
 * Makes the run at `runAt` find news: one open tender and one contract (a different one each time,
 * still current then) forgotten as seen, and the work's stage remembered as "planned".
 */
async function makeNews(runAt: Date): Promise<void> {
  const n = newsMade++;
  const tenders = await openTendersOf(pub, { placeId: place, tier: 'upazila' }, runAt);
  const contracts = await recentContractsOf(pub, firm, runAt);
  const forget: [string, string, string][] = [
    ['place', place, tenders[n % tenders.length].itemId],
    ['firm', firm, contracts[n % contracts.length].itemId],
  ];
  for (const [kind, target, item] of forget) {
    await app`delete from app.watch_seen where kind = ${kind} and target_id = ${target} and item_id = ${item}`;
  }
  await app`update app.watch_target set stage = 'planned' where kind = 'work' and target_id = ${work}`;
}

describe('alerts after a refresh', () => {
  it('the first look only remembers: nothing old is news', async () => {
    const r = await runAlerts({ app, pub, vapid, now: at(0) });
    expect(r).toMatchObject({ baselined: 3, events: 0, digests: 0 });
    expect(r.targets).toBeGreaterThanOrEqual(3);
    const [{ n }] = await app<{ n: number }[]>`select count(*)::int as n from app.watch_seen where kind = 'place' and target_id = ${place}`;
    expect(n).toBeGreaterThan(0);
  });

  it('then: one digest per item, in Bangla, that the phone can open', async () => {
    await makeNews(at(1));
    const r = await runAlerts({ app, pub, vapid, now: at(1) });
    expect(r).toMatchObject({ events: 3, digests: 3, sent: 3, failed: 0 });
    const messages = received(browser);
    expect(messages).toHaveLength(3);
    const byTag = new Map(messages.map((m) => [m.tag, m]));
    expect(byTag.get(`place:${place}`)!.title).toMatch(/উপজেলায় ১টি নতুন টেন্ডার$/);
    expect(byTag.get(`place:${place}`)!.url).toMatch(/\?stage=tender_open$/);
    expect(byTag.get(`firm:${firm}`)!.title).toMatch(/: ১টি নতুন চুক্তি$/);
    expect(byTag.get(`work:${work}`)!.body).toMatch(/^এখন: .+ · আগে: পরিকল্পনা/);
    for (const m of messages) expect(m.lang).toBe('bn');
    const log = await app<{ status: string; n_events: number; sent_day: string }[]>`
      select status, n_events, sent_day::text as sent_day from app.push_log where identity_id = ${identityId}`;
    expect(log.map((l) => l.status)).toEqual(['sent', 'sent', 'sent']);
  });

  it('more news the same day waits: at most one digest per item in 24 hours, and then it tells all of it', async () => {
    await makeNews(at(3));
    const soon = await runAlerts({ app, pub, vapid, now: at(3) });
    expect(soon).toMatchObject({ events: 3, digests: 0, waiting: 3 });
    expect(received(browser)).toHaveLength(3);

    // A second digest for the same item and Dhaka day cannot even be recorded.
    const [last] = await app<{ sent_day: string }[]>`select sent_day::text as sent_day from app.push_log where identity_id = ${identityId} limit 1`;
    await expect(
      app`insert into app.push_log (identity_id, kind, target_id, last_event_id, n_events, sent_day, status)
          values (${identityId}, 'place', ${place}, 1, 1, ${last.sent_day}::date, 'sent')`,
    ).rejects.toThrow(/push_log_one_a_day/);

    await makeNews(at(26));
    const nextDay = await runAlerts({ app, pub, vapid, now: at(26) });
    expect(nextDay).toMatchObject({ digests: 3, sent: 3 });
    const latest = received(browser).slice(3);
    const placeDigest = latest.find((m) => m.tag === `place:${place}`)!;
    // Two runs' worth of news in one digest.
    expect(placeDigest.title).toMatch(/উপজেলায় ২টি নতুন টেন্ডার$/);
    expect(placeDigest.body).toMatch(/\nআরও ১টি$/);
  });

  it('a subscription the push service says is gone is forgotten', async () => {
    status = 410;
    await makeNews(at(52));
    const r = await runAlerts({ app, pub, vapid, now: at(52) });
    // The first digest learns it is gone; the other two then have nowhere to go and are not tried.
    expect(r).toMatchObject({ digests: 1, gone: 1, sent: 0 });
    status = 201;
    const [{ n }] = await app<{ n: number }[]>`select count(*)::int as n from app.push_subscription where identity_id = ${identityId}`;
    expect(n).toBe(0);
  });

  it('after a long gap a target is looked at afresh, and nobody with alerts means nothing is watched', async () => {
    await saveSubscription(app, identityId, browser.subscription, 'bn');
    await makeNews(at(60));
    const late = await runAlerts({ app, pub, vapid, now: new Date(at(52).getTime() + STALE_AFTER_MS + HOUR) });
    expect(late).toMatchObject({ baselined: 3, events: 0 });
    await app`delete from app.push_subscription where identity_id = ${identityId}`;
    await runAlerts({ app, pub, vapid, now: at(400) });
    const [{ n }] = await app<{ n: number }[]>`
      select count(*)::int as n from app.watch_target where (kind, target_id) in ((${'place'}, ${place}), (${'firm'}, ${firm}), (${'work'}, ${work}))`;
    expect(n).toBe(0);
  });
});
