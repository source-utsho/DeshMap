// GET /api/auth/ways — what the join sheet offers (network step 2, B1, B11; PLAN §4): the ways set
// up on this server in the sheet's order (mobile, email, facebook), the code ways at today's daily
// stop, whether this browser is signed in, and whether it holds a join proof (`joining`: a right code
// or Facebook's yes for a new person, waiting for the name; the sheet opens its name step only then,
// C15 item 27). No account data. Behind DESHMAP_NET_SIGNUP: off, the
// address does not exist. Like every read of /api/, only DeshMap's own pages may read it (src/proxy.ts).

import { stoppedWays } from '@/lib/auth/code';
import { readJoinCookie } from '@/lib/auth/join-proof';
import { waysSetUp } from '@/lib/auth/send';
import { currentAccount } from '@/lib/auth/session';
import { json, notFound } from '@/lib/http';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  if (!netSignup()) return notFound();
  const ways = waysSetUp();
  const [stopped, account, proof] = await Promise.all([ways.length ? stoppedWays() : Promise.resolve([]), currentAccount(), readJoinCookie()]);
  return json({ ways, stopped: stopped.filter((w) => ways.includes(w)), signedIn: account !== null, joining: proof !== null });
}
