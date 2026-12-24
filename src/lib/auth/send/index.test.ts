import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SENDERS, senderFor, signupLive, transportOf, waysSetUp, type Sender } from './index';
import { screenSender } from './screen';

// Which ways are set up on this server (PLAN §2 g, h; SPEC B1, B33): a way shows in the sheet only
// when the contact key exists and its sender's own conditions hold.
const key = () => randomBytes(32).toString('hex');
const base = () => ({ DESHMAP_CONTACT_KEY: key() });

describe('waysSetUp', () => {
  it('`screen` with the gate off is not set up, whatever the setting says', () => {
    expect(waysSetUp({ ...base(), DESHMAP_EMAIL_TRANSPORT: 'screen', DESHMAP_SMS_TRANSPORT: 'screen' })).toEqual([]);
    expect(waysSetUp({ ...base(), DESHMAP_SMS_TRANSPORT: 'screen', DESHMAP_PREVIEW_KEY: '' })).toEqual([]);
    expect(senderFor('mobile', { ...base(), DESHMAP_SMS_TRANSPORT: 'screen' })).toBeNull();
  });

  it('`screen` with the gate on is', () => {
    expect(waysSetUp({ ...base(), DESHMAP_SMS_TRANSPORT: 'screen', DESHMAP_PREVIEW_KEY: 'a preview key' })).toEqual(['mobile']);
    expect(senderFor('mobile', { ...base(), DESHMAP_SMS_TRANSPORT: 'screen', DESHMAP_PREVIEW_KEY: 'k' })?.transport).toBe('screen');
  });

  it('`file` without a folder is not', () => {
    expect(waysSetUp({ ...base(), DESHMAP_EMAIL_TRANSPORT: 'file' })).toEqual([]);
    expect(waysSetUp({ ...base(), DESHMAP_EMAIL_TRANSPORT: 'file', DESHMAP_OUTBOX_DIR: '' })).toEqual([]);
    expect(waysSetUp({ ...base(), DESHMAP_EMAIL_TRANSPORT: 'file', DESHMAP_OUTBOX_DIR: 'relative/dir' })).toEqual([]);
    expect(waysSetUp({ ...base(), DESHMAP_EMAIL_TRANSPORT: 'file', DESHMAP_OUTBOX_DIR: '/tmp/deshmap-outbox' })).toEqual(['email']);
  });

  it('no contact key: nothing is', () => {
    const all = {
      DESHMAP_EMAIL_TRANSPORT: 'file',
      DESHMAP_SMS_TRANSPORT: 'screen',
      DESHMAP_OUTBOX_DIR: '/tmp/deshmap-outbox',
      DESHMAP_PREVIEW_KEY: 'k',
      DESHMAP_FB_APP_ID: '1234',
      DESHMAP_FB_APP_SECRET: 'not-a-real-secret',
    };
    expect(waysSetUp(all)).toEqual([]);
    expect(waysSetUp({ ...all, DESHMAP_CONTACT_KEY: 'too short' })).toEqual([]);
    expect(waysSetUp({ ...all, DESHMAP_CONTACT_KEY: key() })).toEqual(['mobile', 'email', 'facebook']);
  });

  it('postmark needs its token and a sender address', () => {
    expect(waysSetUp({ ...base(), DESHMAP_EMAIL_TRANSPORT: 'postmark', DESHMAP_POSTMARK_TOKEN: 'x' })).toEqual([]);
    expect(waysSetUp({ ...base(), DESHMAP_EMAIL_TRANSPORT: 'postmark', DESHMAP_EMAIL_FROM: 'codes@example.com' })).toEqual([]);
    expect(waysSetUp({ ...base(), DESHMAP_EMAIL_TRANSPORT: 'postmark', DESHMAP_POSTMARK_TOKEN: 'x', DESHMAP_EMAIL_FROM: 'codes@example.com' })).toEqual(['email']);
  });

  it('a sender serves only its own ways, and an unknown transport is nothing', () => {
    expect(waysSetUp({ ...base(), DESHMAP_SMS_TRANSPORT: 'postmark', DESHMAP_POSTMARK_TOKEN: 'x', DESHMAP_EMAIL_FROM: 'codes@example.com' })).toEqual([]);
    expect(waysSetUp({ ...base(), DESHMAP_EMAIL_TRANSPORT: 'carrier-pigeon' })).toEqual([]);
    expect(transportOf('email', { DESHMAP_EMAIL_TRANSPORT: ' File ' })).toBe('file');
    expect(transportOf('mobile', {})).toBeUndefined();
  });

  it('facebook needs the app id and its secret', () => {
    expect(waysSetUp({ ...base(), DESHMAP_FB_APP_ID: '1234' })).toEqual([]);
    expect(waysSetUp({ ...base(), DESHMAP_FB_APP_ID: '1234', DESHMAP_FB_APP_SECRET: 'not-a-real-secret' })).toEqual(['facebook']);
  });
});

describe('the mobile way and the site address', () => {
  // The text's last line is "@<host> #<code>": without a real site address it would read
  // "@localhost", which no phone fills in. Only `file` and `screen` (nothing really sent) go on.
  const carrier: Sender = { transport: 'carrier', ways: ['mobile'], setUp: () => true, send: async () => ({ ok: true, id: 'x' }) };
  const all = SENDERS as Sender[];
  beforeAll(() => void all.push(carrier));
  afterAll(() => void all.splice(all.indexOf(carrier), 1));
  const sms = (origin?: string) => ({ ...base(), DESHMAP_SMS_TRANSPORT: 'carrier', ...(origin === undefined ? {} : { DESHMAP_ORIGIN: origin }) });

  it('is not set up for a real sender without a valid site address', () => {
    expect(senderFor('mobile', sms())).toBeNull();
    expect(senderFor('mobile', sms(''))).toBeNull();
    expect(senderFor('mobile', sms('not an address'))).toBeNull();
    expect(senderFor('mobile', sms('mailto:codes@example.com'))).toBeNull();
    expect(waysSetUp(sms())).toEqual([]);
  });

  it('is set up for a real sender with one', () => {
    expect(senderFor('mobile', sms('https://deshmap.example.org'))?.transport).toBe('carrier');
    expect(waysSetUp(sms('https://deshmap.example.org'))).toEqual(['mobile']);
  });

  it('`file` and `screen` need none', () => {
    expect(senderFor('mobile', { ...base(), DESHMAP_SMS_TRANSPORT: 'screen', DESHMAP_PREVIEW_KEY: 'k' })?.transport).toBe('screen');
    expect(senderFor('mobile', { ...base(), DESHMAP_SMS_TRANSPORT: 'file', DESHMAP_OUTBOX_DIR: '/tmp/deshmap-outbox', DESHMAP_ORIGIN: '' })?.transport).toBe('file');
  });

  it('the email way needs none', () => {
    expect(waysSetUp({ ...base(), DESHMAP_EMAIL_TRANSPORT: 'postmark', DESHMAP_POSTMARK_TOKEN: 'x', DESHMAP_EMAIL_FROM: 'codes@example.com' })).toEqual(['email']);
  });
});

describe('signupLive', () => {
  const ways = { ...base(), DESHMAP_SMS_TRANSPORT: 'screen', DESHMAP_PREVIEW_KEY: 'k' };
  it('is the switch and at least one way', () => {
    expect(signupLive(ways)).toBe(false);
    expect(signupLive({ ...ways, DESHMAP_NET_SIGNUP: 'off' })).toBe(false);
    expect(signupLive({ ...base(), DESHMAP_NET_SIGNUP: 'on' })).toBe(false);
    expect(signupLive({ ...ways, DESHMAP_NET_SIGNUP: 'on' })).toBe(true);
  });
});

describe('the screen sender', () => {
  const message = { way: 'mobile' as const, to: '+8801700000000', text: 'DeshMap code', code: '123456' };
  it('hands the code back only while the gate is on', async () => {
    const now = new Date();
    expect(await screenSender.send(message, { env: { DESHMAP_PREVIEW_KEY: 'k' }, now, fetch })).toEqual({ ok: true, id: 'screen', shown: '123456' });
    expect(await screenSender.send(message, { env: {}, now, fetch })).toEqual({ ok: false, why: 'refused' });
  });
});
