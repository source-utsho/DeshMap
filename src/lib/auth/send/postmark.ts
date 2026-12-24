// Email by Postmark (PLAN §2 g): one POST per code, plain text, no open or link tracking (a code
// email is not a newsletter, and tracking would rewrite nothing but still reports reads).
// Answers: 200 with a MessageID is sent; 422 with ErrorCode 406 (inactive recipient) or 300 (invalid
// email request) means Postmark will not send to this address, `refused`; no answer (or no whole
// body of a 200) within 10 seconds is `not_known`, as the email may still go; anything else, a
// refused connection included, is `failed`. A not-known send writes one log line, so a provider that
// always times out is seen in the journal; nothing here logs the address, the code or the token.

import type { Env, Sender, SendResult } from './index';

export const POSTMARK_URL = 'https://api.postmarkapp.com/email';
export const POSTMARK_TIMEOUT_MS = 10_000;
const REFUSED_CODES = new Set([300, 406]);

function settings(env: Env): { token: string; from: string } | null {
  const token = env.DESHMAP_POSTMARK_TOKEN?.trim();
  const from = env.DESHMAP_EMAIL_FROM?.trim();
  return token && from ? { token, from } : null;
}

function notKnown(): SendResult {
  console.warn('[postmark] send not_known: timeout');
  return { ok: false, why: 'not_known' };
}

export const postmarkSender: Sender = {
  transport: 'postmark',
  ways: ['email'],
  setUp: (env) => settings(env) !== null,
  async send(message, { env, fetch }) {
    const s = settings(env);
    if (!s || message.way !== 'email') return { ok: false, why: 'refused' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), POSTMARK_TIMEOUT_MS);
    try {
      const response = await fetch(POSTMARK_URL, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', 'x-postmark-server-token': s.token },
        body: JSON.stringify({ From: s.from, To: message.to, Subject: message.subject ?? '', TextBody: message.text, TrackOpens: false, TrackLinks: 'None' }),
        signal: controller.signal,
      });
      const answer = (await response.json().catch(() => null)) as { ErrorCode?: unknown; MessageID?: unknown } | null;
      if (controller.signal.aborted && response.ok) return notKnown();
      if (response.ok && answer?.ErrorCode === 0 && typeof answer.MessageID === 'string' && answer.MessageID) {
        return { ok: true, id: answer.MessageID };
      }
      if (response.status === 422 && typeof answer?.ErrorCode === 'number' && REFUSED_CODES.has(answer.ErrorCode)) {
        return { ok: false, why: 'refused' };
      }
      return { ok: false, why: 'failed' };
    } catch {
      return controller.signal.aborted ? notKnown() : { ok: false, why: 'failed' };
    } finally {
      clearTimeout(timer);
    }
  },
};
