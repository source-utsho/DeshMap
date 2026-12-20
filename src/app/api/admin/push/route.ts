// POST /api/admin/push — the moderators' daily queue alert switch in /admin (worker job queue-alert,
// src/lib/push/admin.ts). Moderators only, same origin. The browser's push subscription is the one
// follow alerts use (src/lib/push/client.ts); turning the alert off forgets only its row here.
//
//   { action: 'status', endpoint }          → { ok, on }
//   { action: 'on', subscription, lang }    → { ok, on: true }    503 while push is off
//   { action: 'off', endpoint }             → { ok, on: false }

import { z } from 'zod';
import { requireAdmin } from '@/lib/auth/guard';
import { refuse } from '@/lib/contrib/http';
import { sql } from '@/lib/db';
import { json, readJson } from '@/lib/http';
import { hasAdminPush, removeAdminPush, saveAdminPush } from '@/lib/push/admin';
import { vapidConfig } from '@/lib/push/config';
import { subscriptionSchema } from '@/lib/push/subscriptions';

export const dynamic = 'force-dynamic';

const endpointField = z.string().min(1).max(1024);

const adminPushBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('status'), endpoint: endpointField }),
  z.object({ action: z.literal('on'), subscription: subscriptionSchema, lang: z.enum(['bn', 'en']) }),
  z.object({ action: z.literal('off'), endpoint: endpointField }),
]);

export async function POST(request: Request): Promise<Response> {
  const { admin, response } = await requireAdmin(request);
  if (response) return response;
  const body = await readJson(request, adminPushBody, 8_192);
  if (!body.ok) return body.response;
  const input = body.data;
  if (input.action === 'status') return json({ ok: true, on: await hasAdminPush(sql, input.endpoint) });
  if (input.action === 'off') {
    await removeAdminPush(sql, input.endpoint);
    return json({ ok: true, on: false });
  }
  if (!vapidConfig()) return refuse(503, 'push_disabled');
  await saveAdminPush(sql, input.subscription, input.lang, admin.label);
  return json({ ok: true, on: true });
}
