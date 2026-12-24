import { describe, expect, it } from 'vitest';
import { codeMessage } from './message';
import { POSTMARK_URL, postmarkSender } from './postmark';

// Postmark is proved against a fake fetch only: nothing here reaches the real service.
const token = 'test-token-not-real';
const env = { DESHMAP_POSTMARK_TOKEN: token, DESHMAP_EMAIL_FROM: 'DeshMap <codes@example.com>' };
const message = codeMessage('email', 'e2e-pm@example.com', '654321', env);

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fn, calls };
}

describe('the postmark sender', () => {
  it('is set up with its token and a sender address only', () => {
    expect(postmarkSender.ways).toEqual(['email']);
    expect(postmarkSender.setUp(env)).toBe(true);
    expect(postmarkSender.setUp({ DESHMAP_POSTMARK_TOKEN: token })).toBe(false);
    expect(postmarkSender.setUp({ DESHMAP_EMAIL_FROM: 'codes@example.com' })).toBe(false);
  });

  it('sends one POST with the token header, plain text and no tracking', async () => {
    const fake = fakeFetch(200, { To: 'e2e-pm@example.com', MessageID: 'b7bc2f4a-0000', ErrorCode: 0, Message: 'OK' });
    const result = await postmarkSender.send(message, { env, now: new Date(), fetch: fake.fn });
    expect(result).toEqual({ ok: true, id: 'b7bc2f4a-0000' });
    expect(fake.calls).toHaveLength(1);
    const { url, init } = fake.calls[0];
    expect(url).toBe(POSTMARK_URL);
    expect(url).toBe('https://api.postmarkapp.com/email');
    expect(init.method).toBe('POST');
    const headers = new Headers(init.headers);
    expect(headers.get('x-postmark-server-token')).toBe(token);
    expect(headers.get('content-type')).toBe('application/json');
    expect(headers.get('accept')).toBe('application/json');
    expect(JSON.parse(String(init.body))).toEqual({
      From: 'DeshMap <codes@example.com>',
      To: 'e2e-pm@example.com',
      Subject: message.subject,
      TextBody: message.text,
      TrackOpens: false,
      TrackLinks: 'None',
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('an address Postmark will not send to is refused; anything else failed', async () => {
    expect(await postmarkSender.send(message, { env, now: new Date(), fetch: fakeFetch(422, { ErrorCode: 406, Message: 'Inactive recipient' }).fn })).toEqual({ ok: false, why: 'refused' });
    expect(await postmarkSender.send(message, { env, now: new Date(), fetch: fakeFetch(422, { ErrorCode: 300, Message: 'Invalid' }).fn })).toEqual({ ok: false, why: 'refused' });
    expect(await postmarkSender.send(message, { env, now: new Date(), fetch: fakeFetch(401, { ErrorCode: 10, Message: 'Bad token' }).fn })).toEqual({ ok: false, why: 'failed' });
    expect(await postmarkSender.send(message, { env, now: new Date(), fetch: fakeFetch(500, 'oops').fn })).toEqual({ ok: false, why: 'failed' });
    expect(await postmarkSender.send(message, { env, now: new Date(), fetch: fakeFetch(200, { ErrorCode: 0 }).fn })).toEqual({ ok: false, why: 'failed' });
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    expect(await postmarkSender.send(message, { env, now: new Date(), fetch: down })).toEqual({ ok: false, why: 'failed' });
  });

  it('sends nothing without its settings', async () => {
    const fake = fakeFetch(200, { MessageID: 'x', ErrorCode: 0 });
    expect(await postmarkSender.send(message, { env: {}, now: new Date(), fetch: fake.fn })).toEqual({ ok: false, why: 'refused' });
    expect(fake.calls).toHaveLength(0);
  });
});
