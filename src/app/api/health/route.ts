// Uptime check. Exempt from the preview gate and says nothing about the system beyond "it answers".

export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
}
