// The moderators' side of /corrections: the queue of new requests (oldest first, index
// correction_request_queue) and a decision on one, written with its log entry in one transaction
// (app.moderation_log, action 'correction': db/migrations/141_correction_review.sql). The author
// sees the status on /corrections; the note stays with the moderators.

import 'server-only';
import type { Sql } from '@/lib/db';
import { logAction } from '@/lib/contrib/store';
import type { IndicatorCode } from '@/lib/i18n/glossary';
import type { Role, Topic } from './request';

export const REVIEW_STATUSES = ['accepted', 'rejected', 'done'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface QueuedRequest {
  id: string;
  createdAt: string;
  identityId: string;
  recordId: string | null;
  indicator: IndicatorCode | null;
  topic: Topic;
  role: Role;
  message: string;
  lang: 'bn' | 'en';
}

/** New requests, oldest first; `after` (a request id) pages on. */
export async function correctionQueue(db: Sql, options: { after?: string | null; limit?: number } = {}): Promise<QueuedRequest[]> {
  const rows = await db<{ id: string; created_at: Date; identity_id: string; record_id: string | null; indicator: IndicatorCode | null; topic: Topic; role: Role; message: string; lang: 'bn' | 'en' }[]>`
    select request_id::text as id, created_at, identity_id, record_id, indicator, topic, role, message, lang
      from app.correction_request
     where status = 'new' ${options.after ? db`and request_id > ${options.after}` : db``}
     order by created_at, request_id
     limit ${options.limit ?? 20}`;
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at.toISOString(),
    identityId: r.identity_id,
    recordId: r.record_id,
    indicator: r.indicator,
    topic: r.topic,
    role: r.role,
    message: r.message,
    lang: r.lang,
  }));
}

export async function countNewCorrections(db: Sql): Promise<number> {
  const [row] = await db<{ n: number }[]>`select count(*)::int as n from app.correction_request where status = 'new'`;
  return row.n;
}

/**
 * A moderator's decision on a new request. 'conflict' when it was decided already (another
 * moderator, another tab); 'not_found' when there is no such request.
 */
export async function reviewCorrection(
  db: Sql,
  input: { requestId: string; status: ReviewStatus; note: string | null; actor: string },
): Promise<'ok' | 'conflict' | 'not_found'> {
  const outcome = await db.begin(async (txRaw) => {
    const tx = txRaw as unknown as Sql;
    const [row] = await tx<{ status: string; record_id: string | null; identity_id: string }[]>`
      select status, record_id, identity_id from app.correction_request where request_id = ${input.requestId} for update`;
    if (!row) return 'not_found' as const;
    if (row.status !== 'new') return 'conflict' as const;
    await tx`update app.correction_request
                set status = ${input.status}, reviewed_at = now(), review_note = ${input.note}
              where request_id = ${input.requestId}`;
    await logAction(
      {
        actor: input.actor,
        action: 'correction',
        identityId: row.identity_id,
        reason: input.note,
        detail: { request_id: Number(input.requestId), status: input.status, record_id: row.record_id },
      },
      tx,
    );
    return 'ok' as const;
  });
  return outcome;
}
