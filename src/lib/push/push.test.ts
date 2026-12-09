import { generateVAPIDKeys } from 'web-push';
import { describe, expect, it } from 'vitest';
import { pushSubject, vapidConfig } from './config';
import { buildDigest, testMessage, type AlertEvent, type DigestTarget } from './digest';
import { isAllowedPushEndpoint } from './endpoint';
import { sendPush } from './send';
import { decryptPush, makeTestSubscription } from './testing';

// Throwaway keys for this test process only.
const KEYS = generateVAPIDKeys();
const VAPID = { publicKey: KEYS.publicKey, privateKey: KEYS.privateKey, subject: 'https://deshmap.example' };

describe('push endpoints', () => {
  it('sends only to the push services browsers use, over https', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc:def',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAAA',
      'https://web.push.apple.com/QGx',
      'https://wns2-par02p.notify.windows.com/w/?token=AwY',
      'https://fcm.googleapis.com:443/fcm/send/x',
    ]) {
      expect(isAllowedPushEndpoint(ok, ''), ok).toBe(true);
    }
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/x', // not https
      'https://fcm.googleapis.com:8443/fcm/send/x',
      'https://evil.example/fcm.googleapis.com',
      'https://fcm.googleapis.com.evil.example/x',
      'https://push.apple.com.evil.example/x',
      'https://notpush.apple.com.evil/x',
      'https://user:pw@fcm.googleapis.com/x',
      'https://127.0.0.1/x',
      'https://localhost/x',
      'https://169.254.169.254/latest/meta-data',
      'file:///etc/passwd',
      'not a url',
      42,
      `https://fcm.googleapis.com/${'x'.repeat(1100)}`,
    ]) {
      expect(isAllowedPushEndpoint(bad, ''), String(bad)).toBe(false);
    }
  });

  it('lets a test run its own push service, only at the address it names', () => {
    expect(isAllowedPushEndpoint('http://127.0.0.1:43210/push/1', '127.0.0.1:43210')).toBe(true);
    expect(isAllowedPushEndpoint('http://127.0.0.1:43211/push/1', '127.0.0.1:43210')).toBe(false);
    expect(isAllowedPushEndpoint('http://127.0.0.1/push/1', '127.0.0.1:43210')).toBe(false);
  });
});

describe('VAPID settings', () => {
  it('push is off without both keys, or with keys that are not a P-256 pair', () => {
    expect(vapidConfig({})).toBeNull();
    expect(vapidConfig({ VAPID_PUBLIC_KEY: KEYS.publicKey })).toBeNull();
    expect(vapidConfig({ VAPID_PUBLIC_KEY: 'short', VAPID_PRIVATE_KEY: KEYS.privateKey })).toBeNull();
    expect(vapidConfig({ VAPID_PUBLIC_KEY: KEYS.publicKey, VAPID_PRIVATE_KEY: KEYS.privateKey })).toMatchObject({ publicKey: KEYS.publicKey });
  });

  it('names a contact the push services accept', () => {
    expect(pushSubject({ VAPID_SUBJECT: 'mailto:team@example.org' })).toBe('mailto:team@example.org');
    expect(pushSubject({ VAPID_SUBJECT: 'nonsense', DESHMAP_ORIGIN: 'https://deshmap.example/x' })).toBe('https://deshmap.example');
    expect(pushSubject({ DESHMAP_ORIGIN: 'http://127.0.0.1:3220' })).toMatch(/^mailto:/);
  });
});

const KAPASIA: DigestTarget = { kind: 'place', targetId: 'U-166', tier: 'upazila', nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', path: '/place/gazipur-kapasia?stage=tender_open' };
const tender = (id: string, closesAt: string | null, bn = 'কাপাসিয়া উপজেলায় সড়কের কাজ', en = 'Road work in Kapasia upazila'): AlertEvent => ({
  event: 'new_tender',
  itemId: id,
  detail: { headlineBn: bn, headlineEn: en, closesAt },
});

describe('digests', () => {
  it('new tenders in a place: how many, the newest with its closing day, in plain Bangla', () => {
    const one = buildDigest(KAPASIA, [tender('T-1', '2027-01-12T05:00:00.000Z')], 'bn')!;
    expect(one).toEqual({
      title: 'কাপাসিয়া উপজেলায় ১টি নতুন টেন্ডার',
      body: 'কাপাসিয়া উপজেলায় সড়কের কাজ · বন্ধ হবে ১২ জানুয়ারি ২০২৭',
      url: '/place/gazipur-kapasia?stage=tender_open',
      tag: 'place:U-166',
      lang: 'bn',
    });
    const three = buildDigest(KAPASIA, [tender('T-1', null), tender('T-2', null), tender('T-3', '2027-01-12T05:00:00.000Z', 'কাপাসিয়া উপজেলায় সেতুর কাজ', 'Bridge work in Kapasia upazila')], 'en')!;
    expect(three.title).toBe('3 new tenders in Kapasia Upazila');
    expect(three.body).toBe('Bridge work in Kapasia upazila · closes 12 January 2027\n+ 2 more');
    expect(buildDigest(KAPASIA, [tender('T-1', null)], 'en')!.title).toBe('1 new tender in Kapasia Upazila');
  });

  it('a firm’s new contracts', () => {
    const firm: DigestTarget = { kind: 'firm', targetId: '1040383', nameBn: 'Muhammad Aminul Haque (Pvt.) Ltd.', nameEn: 'Muhammad Aminul Haque (Pvt.) Ltd.', path: '/firm/1040383' };
    const events: AlertEvent[] = [
      { event: 'new_contract', itemId: 'C-1', detail: { headlineBn: 'ক', headlineEn: 'Road work in Sylhet district' } },
      { event: 'new_contract', itemId: 'C-2', detail: { headlineBn: 'খ', headlineEn: 'Bridge work in Sunamganj district' } },
    ];
    expect(buildDigest(firm, events, 'en')).toMatchObject({ title: 'Muhammad Aminul Haque (Pvt.) Ltd.: 2 new contracts', body: 'Bridge work in Sunamganj district\n+ 1 more', url: '/firm/1040383' });
    expect(buildDigest(firm, events, 'bn')!.title).toBe('Muhammad Aminul Haque (Pvt.) Ltd.: ২টি নতুন চুক্তি');
  });

  it('a work’s stage: where it stands now against the last digest, and a tap opens it at its current address', () => {
    const work: DigestTarget = { kind: 'work', targetId: 'T-77', nameBn: 'পুরোনো শিরোনাম', nameEn: 'Old headline', path: '/w/T-77' };
    const events: AlertEvent[] = [
      { event: 'stage_change', itemId: 'T-77', detail: { from: 'tender_open', to: 'tender_closed', recordId: 'T-77' } },
      { event: 'stage_change', itemId: 'C-90', detail: { from: 'tender_closed', to: 'under_way', recordId: 'C-90', headlineBn: 'কাপাসিয়া উপজেলায় সড়কের কাজ', headlineEn: 'Road work in Kapasia upazila' } },
    ];
    expect(buildDigest(work, events, 'bn')).toMatchObject({ title: 'কাপাসিয়া উপজেলায় সড়কের কাজ', body: 'এখন: কাজ চলছে · আগে: টেন্ডার খোলা', url: '/w/C-90', tag: 'work:T-77' });
    expect(buildDigest(work, [events[0]], 'en')).toMatchObject({ title: 'Old headline', body: 'Now: Tender closed · was: Tender open' });
    // Back where it started, or no stage at all: nothing to say.
    expect(buildDigest(work, [{ event: 'stage_change', itemId: 'T-77', detail: { from: 'under_way', to: 'overdue' } }, { event: 'stage_change', itemId: 'T-77', detail: { from: 'overdue', to: 'under_way' } }], 'en')).toBeNull();
    expect(buildDigest(work, [{ event: 'stage_change', itemId: 'T-77', detail: { from: null, to: 'nonsense' } }], 'en')).toBeNull();
    expect(buildDigest(work, [{ event: 'stage_change', itemId: 'T-77', detail: { from: null, to: 'completed' } }], 'en')!.body).toBe('Now: Completed');
  });

  it('says nothing about events of another kind, and keeps long text short', () => {
    expect(buildDigest(KAPASIA, [{ event: 'new_contract', itemId: 'C-1', detail: {} }], 'bn')).toBeNull();
    const long = buildDigest(KAPASIA, [tender('T-1', null, 'ক'.repeat(500), 'x'.repeat(500))], 'en')!;
    expect(long.body.length).toBeLessThanOrEqual(300);
    expect(long.body.endsWith('…')).toBe(true);
    expect(testMessage('bn').title).toBe('দেশম্যাপ: পরীক্ষামূলক নোটিফিকেশন');
  });
});

describe('sending', () => {
  it('encrypts for the browser, signs with VAPID, and the browser can read it', async () => {
    const browser = makeTestSubscription('https://fcm.googleapis.com/fcm/send/test-token');
    let seen: { url: string; init: RequestInit } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(null, { status: 201 });
    }) as unknown as typeof fetch;
    const message = buildDigest(KAPASIA, [tender('T-1', '2027-01-12T05:00:00.000Z')], 'bn')!;
    const outcome = await sendPush({ endpoint: browser.subscription.endpoint, ...browser.subscription.keys }, message, VAPID, { fetchImpl });
    expect(outcome).toEqual({ ok: true, status: 201 });
    const { url, init } = seen!;
    expect(url).toBe(browser.subscription.endpoint);
    expect(init.redirect).toBe('error');
    const headers = new Headers(init.headers);
    expect(headers.get('content-encoding')).toBe('aes128gcm');
    expect(headers.get('ttl')).toBe('86400');
    expect(headers.get('authorization')).toMatch(new RegExp(`^vapid t=.+, k=${KEYS.publicKey}$`));
    expect(headers.get('topic')).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(JSON.parse(decryptPush(init.body as Uint8Array, browser))).toEqual(message);
  });

  it('tells a subscription that is gone from a failure worth trying again', async () => {
    const browser = makeTestSubscription('https://fcm.googleapis.com/fcm/send/t');
    const target = { endpoint: browser.subscription.endpoint, ...browser.subscription.keys };
    const answer = (status: number) => (async () => new Response('x', { status })) as unknown as typeof fetch;
    expect(await sendPush(target, testMessage('en'), VAPID, { fetchImpl: answer(410) })).toMatchObject({ ok: false, gone: true, status: 410 });
    expect(await sendPush(target, testMessage('en'), VAPID, { fetchImpl: answer(404) })).toMatchObject({ ok: false, gone: true });
    expect(await sendPush(target, testMessage('en'), VAPID, { fetchImpl: answer(503) })).toMatchObject({ ok: false, gone: false, status: 503 });
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    expect(await sendPush(target, testMessage('en'), VAPID, { fetchImpl: down })).toMatchObject({ ok: false, gone: false, status: null });
    // An address that is not a push service is never contacted.
    let called = false;
    const spy = (async () => {
      called = true;
      return new Response(null, { status: 201 });
    }) as unknown as typeof fetch;
    expect(await sendPush({ ...target, endpoint: 'https://169.254.169.254/x' }, testMessage('en'), VAPID, { fetchImpl: spy })).toMatchObject({ ok: false, gone: true });
    expect(called).toBe(false);
  });
});
