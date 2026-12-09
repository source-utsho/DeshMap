// Uptime check. Exempt from the preview gate and says nothing about the system beyond "it answers"
// and "its database answers" (deploy/deploy.sh waits for both; review round 1, 9 Dec 2026: with the
// database down a deploy still said DEPLOY OK).

import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

const DB_TIMEOUT_MS = 2000;

export async function GET(): Promise<Response> {
  let db = false;
  try {
    db = await Promise.race([
      sql`select 1 as one`.then((rows) => rows[0]?.one === 1),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), DB_TIMEOUT_MS)),
    ]);
  } catch {
    db = false;
  }
  return Response.json({ ok: db, db }, { status: db ? 200 : 503, headers: { 'cache-control': 'no-store' } });
}
