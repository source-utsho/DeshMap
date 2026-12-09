// Sends one Web Push message (RFC 8030), encrypted for the browser (RFC 8291) and signed with
// DeshMap's VAPID key (RFC 8292). web-push builds the request; it is sent here with fetch so that
// redirects are refused (a push service never redirects) and the endpoint rule is applied again
// right before the request leaves.

import { createHash } from 'node:crypto';
import { generateRequestDetails } from 'web-push';
import type { VapidConfig } from './config';
import type { PushMessage } from './digest';
import { isAllowedPushEndpoint } from './endpoint';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export type SendOutcome =
  /** The push service took the message (201, sometimes 200/202). */
  | { ok: true; status: number }
  /** `gone`: the subscription no longer exists (404, 410) and should be forgotten. */
  | { ok: false; status: number | null; gone: boolean; error: string };

export interface SendOptions {
  /** Seconds the push service keeps the message for a phone that is off. Default one day: a digest older than that is stale. */
  ttl?: number;
  /** For tests: a fetch of their own. */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function sendPush(target: PushTarget, message: PushMessage, vapid: VapidConfig, options: SendOptions = {}): Promise<SendOutcome> {
  if (!isAllowedPushEndpoint(target.endpoint)) return { ok: false, status: null, gone: true, error: 'endpoint not allowed' };
  let details: ReturnType<typeof generateRequestDetails>;
  try {
    details = generateRequestDetails({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, JSON.stringify(message), {
      vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
      TTL: options.ttl ?? 86_400,
      urgency: 'normal',
      // Lets the push service drop an older undelivered digest of the same item (≤ 32 URL-safe characters).
      topic: createHash('sha256').update(message.tag).digest('base64url').slice(0, 32),
    });
  } catch (error) {
    // Keys the browser sent that cannot be encrypted for: the subscription is useless.
    return { ok: false, status: null, gone: true, error: error instanceof Error ? error.message : String(error) };
  }
  const headers = new Headers();
  for (const [name, value] of Object.entries(details.headers)) headers.set(name, String(value));
  try {
    const response = await (options.fetchImpl ?? fetch)(details.endpoint, {
      method: details.method,
      headers,
      body: details.body ? new Uint8Array(details.body) : null,
      redirect: 'error',
      signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
    });
    await response.body?.cancel().catch(() => {});
    if (response.status >= 200 && response.status < 300) return { ok: true, status: response.status };
    return { ok: false, status: response.status, gone: response.status === 404 || response.status === 410, error: `push service answered ${response.status}` };
  } catch (error) {
    return { ok: false, status: null, gone: false, error: error instanceof Error ? error.message : String(error) };
  }
}
