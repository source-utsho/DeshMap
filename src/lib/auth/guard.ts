// The checks in front of every moderation action: same origin, the console's IP limit, a live
// moderator session.

import 'server-only';
import { guardWrite, refuse } from '../contrib/http';
import { LIMITS } from '../contrib/limits';
import { currentAdmin, type Admin } from './admin';

export async function requireAdmin(request: Request): Promise<{ admin: Admin; response?: never } | { admin?: never; response: Response }> {
  const refused = await guardWrite(request, LIMITS.adminIp);
  if (refused) return { response: refused };
  const admin = await currentAdmin();
  if (!admin) return { response: refuse(401, 'signed_out') };
  return { admin };
}
