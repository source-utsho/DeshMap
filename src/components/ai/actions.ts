'use server';

// A visitor opened a work page that has no plain explanation yet: put the work in the AI queue
// (app.ai_request; the worker explains these after the open tenders, docs/SPEC.md §13). Called once
// per page view from the visitor's browser (AiRequestBeacon), so crawlers and link prefetches do
// not count. Next.js checks that a Server Action comes from this site; the IP limit keeps one
// visitor from filling the queue.

import { headers } from 'next/headers';
import { explanationFor } from '@/lib/ai/explain';
import { recordRequest } from '@/lib/ai/store';
import { clientIp, ipKey } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { parseRecordId } from '@/lib/ids/record';

/** Per IP: generous for a person reading many works, small against a script. */
const LIMIT = { limit: 120, windowSec: 600 } as const;

export async function requestAiText(recordId: string): Promise<{ queued: boolean }> {
  const parsed = typeof recordId === 'string' ? parseRecordId(recordId) : null;
  if (!parsed) return { queued: false };
  try {
    const limit = await rateLimit({ bucket: 'ai:ip', key: ipKey(clientIp(new Headers(await headers()))), ...LIMIT });
    if (!limit.allowed) return { queued: false };
    const found = await explanationFor(parsed.id);
    if (!found || found.text) return { queued: false };
    await recordRequest(found.recordId);
    return { queued: true };
  } catch (err) {
    // Asking for a text must never trouble the page.
    console.error('ai request not recorded', err instanceof Error ? err.message : err);
    return { queued: false };
  }
}
