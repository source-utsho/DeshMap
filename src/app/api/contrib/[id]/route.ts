// DELETE /api/contrib/<id> — the author takes back an item no moderator has decided on yet.

import type { NextRequest } from 'next/server';
import { authorOf, currentViewer } from '@/lib/auth/viewer';
import { guardWrite } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { withdrawOwn } from '@/lib/contrib/store';
import { notFound } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.contribIp);
  if (refused) return refused;
  const { id } = await params;
  if (!/^[1-9]\d{0,15}$/.test(id)) return notFound();
  const viewer = await currentViewer();
  const done = await withdrawOwn(id, authorOf(viewer));
  return done ? new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } }) : notFound('No such item of yours is waiting.');
}
