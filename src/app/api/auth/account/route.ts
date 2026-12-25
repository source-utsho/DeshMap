// PATCH /api/auth/account — changes the signed-in account's display name. While sign-up is on
// (network step 2) the name is the public name and a name that claims to be DeshMap or its
// moderator is refused (SPEC B13, `name_reserved`); with the switch off the rule is as before.
//
// GET /api/auth/account — a member's own name, for the post sheet and the box of a comment (network step
// 3, C4, C5), and the tag by which these tell them from another member (memberTag): what is written or
// photographed goes with it (WRITTEN_BY). No page holds the name, because the phone keeps the pages it has
// seen; the tag says nothing, and a page with "Post" holds it. 401 for a visitor. While posts are off it
// does not exist. Like every read of /api/, only DeshMap's own pages may ask (src/proxy.ts).

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { renameAccount } from '@/lib/auth/accounts';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { checkDisplayName, checkPublicName } from '@/lib/contrib/rules';
import { json, notFound, readJson } from '@/lib/http';
import { postsLive } from '@/lib/posts/live';
import { memberTag } from '@/lib/posts/mark';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

const Body = z.object({ displayName: z.string().max(400) });

export async function GET(): Promise<Response> {
  if (!postsLive()) return notFound();
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  return json({ displayName: account.displayName, member: memberTag(account.accountId) }, { cache: 'private, no-store' });
}

export async function PATCH(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  const body = await readJson(request, Body, 2_048);
  if (!body.ok) return body.response;
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  const name = netSignup() ? checkPublicName(body.data.displayName) : checkDisplayName(body.data.displayName);
  if (!name.ok) return refuse(422, `name_${name.reason}`);
  await renameAccount(account.accountId, name.text);
  return json({ ok: true, displayName: name.text });
}
