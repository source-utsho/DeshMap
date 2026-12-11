// A correction request or a reply to an indicator: what the /corrections form accepts, and how it
// is stored (app.correction_request, db/migrations/140_correction_request.sql). The rules are pure
// and tested (request.test.ts); storing is tested against the test database (request.int.test.ts).

import { z } from 'zod';
import type { Sql } from '@/lib/db';
import { INDICATOR_CODES } from '@/lib/i18n/glossary';
import { parseRecordId } from '@/lib/ids/record';

export const TOPICS = ['place', 'type_or_headline', 'money_or_dates', 'firm_or_office', 'records_joined', 'indicator', 'other'] as const;
export type Topic = (typeof TOPICS)[number];
export const ROLES = ['resident', 'official', 'firm', 'journalist', 'other'] as const;
export type Role = (typeof ROLES)[number];

export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 1000;

const optionalText = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined));

export const RequestSchema = z.object({
  record: optionalText,
  indicator: optionalText,
  topic: z.enum(TOPICS),
  role: z.enum(ROLES),
  message: z
    .string()
    .transform((v) => v.normalize('NFC').replace(/\r\n?/g, '\n').trim())
    .pipe(z.string().min(MESSAGE_MIN).max(MESSAGE_MAX)),
  lang: z.enum(['bn', 'en']),
});

export type RequestError = 'message_short' | 'message_long' | 'record' | 'invalid';

export interface CorrectionRequest {
  recordId: string | null;
  indicator: (typeof INDICATOR_CODES)[number] | null;
  topic: Topic;
  role: Role;
  message: string;
  lang: 'bn' | 'en';
}

/** Reads the form: a request ready to store, or what is wrong with it. */
export function parseRequest(form: Record<string, unknown>): { ok: true; request: CorrectionRequest } | { ok: false; error: RequestError } {
  const parsed = RequestSchema.safeParse(form);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue?.path[0] === 'message') return { ok: false, error: issue.code === 'too_big' ? 'message_long' : 'message_short' };
    return { ok: false, error: 'invalid' };
  }
  const { record, indicator, topic, role, message, lang } = parsed.data;
  let recordId: string | null = null;
  if (record) {
    // A record id in any spelling (t-449328, Bangla digits …), or a bare e-GP tender number.
    const id = parseRecordId(record) ?? (/^\d{4,9}$/.test(record) ? parseRecordId(`T-${record}`) : null);
    if (!id) return { ok: false, error: 'record' };
    recordId = id.id;
  }
  const code = indicator && (INDICATOR_CODES as readonly string[]).includes(indicator) ? (indicator as CorrectionRequest['indicator']) : null;
  return { ok: true, request: { recordId, indicator: code, topic: code && topic === 'other' ? 'indicator' : topic, role, message, lang } };
}

export async function storeRequest(db: Sql, identityId: string, r: CorrectionRequest): Promise<string> {
  const [row] = await db<{ id: string }[]>`
    insert into app.correction_request (identity_id, record_id, indicator, topic, role, message, lang)
    values (${identityId}, ${r.recordId}, ${r.indicator}, ${r.topic}, ${r.role}, ${r.message}, ${r.lang})
    returning request_id::text as id`;
  return row.id;
}

export interface OwnRequest {
  id: string;
  createdAt: string;
  recordId: string | null;
  topic: Topic;
  status: 'new' | 'accepted' | 'rejected' | 'done';
}

/** The requests a device sent, newest first: an author sees their own (and nobody else does). */
export async function ownRequests(db: Sql, identityId: string, limit = 10): Promise<OwnRequest[]> {
  const rows = await db<{ id: string; created_at: Date; record_id: string | null; topic: Topic; status: OwnRequest['status'] }[]>`
    select request_id::text as id, created_at, record_id, topic, status from app.correction_request
     where identity_id = ${identityId} order by created_at desc limit ${limit}`;
  return rows.map((r) => ({ id: r.id, createdAt: r.created_at.toISOString(), recordId: r.record_id, topic: r.topic, status: r.status }));
}
