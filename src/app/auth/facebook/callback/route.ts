// GET /auth/facebook/callback — where Facebook sends the browser back (network step 2, B5, B20,
// B22; PLAN §2 j). Outside /api/: the gate refuses every read of /api/ that comes from another
// site, and this one always does. Facebook matches this address exactly, so nothing rides on it
// but what Facebook adds (code and state, or error).
//
// The flow cookie (dm_join, written by /api/auth/facebook/start) must be there and carry the same
// state; the state is good for one return. Then the code is traded for a token, the token is
// checked with debug_token (our app, valid, a person's) and dropped, and only the app-scoped id is
// kept, as a mark and a locked copy (B22). Every outcome is a 303 back to the screen the start
// named, with one word in the fragment for that screen (part b) to show one plain line:
//
//   #join=name      a new person: the join proof is set, the screen asks for a name (C4 finishes)
//   #join=done      signed in (join), or Facebook added to the account (add)
//   #join=no        the person said no on Facebook's screen
//   #join=retry     anything else went wrong (state, Facebook, a changed account): start again
//   #join=refused   this Facebook account may not be used here (told only after Facebook's yes, B20)
//   #join=taken     add: it belongs to another DeshMap account
//   #join=too_many  add: the account has all the ways it may have
//   #join=limited   too many tries from this network or device: wait a while
//
// With no readable flow cookie (opened in another browser, such as Facebook's own in-app one, or
// too late) there is no screen to go back to: a short page in Bangla and English says what happened
// and links to the map. Facebook's own words are never shown, kept or logged.

import type { NextRequest } from 'next/server';
import { CALLBACK_PATH, facebookConfig, facebookIdentity, readFlow, stateMatches, type FacebookFlow } from '@/lib/auth/facebook';
import { contactKeys, sealDetail } from '@/lib/auth/contact';
import { finishSignIn } from '@/lib/auth/finish';
import { clearJoinProof, JOIN_COOKIE, setJoinProof } from '@/lib/auth/join-proof';
import { waysSetUp } from '@/lib/auth/send';
import { currentAccount } from '@/lib/auth/session';
import { accountByMark, addWay, isRefusedMark } from '@/lib/auth/ways';
import { limitByIp, limitByKey } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { notFound, siteOrigin } from '@/lib/http';
import { translator } from '@/lib/i18n/messages';
import { sessionKey } from '@/lib/identity/token';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

type Outcome = 'name' | 'done' | 'no' | 'retry' | 'refused' | 'taken' | 'too_many' | 'limited';

// The site's referrer policy (strict-origin-when-cross-origin, next.config) already keeps the code
// out of any other site's Referer; the 303 leaves this address before anything is loaded from it.
const HEADERS = { 'cache-control': 'no-store' };

function back(request: NextRequest, flow: FacebookFlow, outcome: Outcome): Response {
  return new Response(null, { status: 303, headers: { ...HEADERS, location: `${siteOrigin(request)}${flow.returnTo}#join=${outcome}` } });
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page for a return with no flow to go back to: our words only, in both languages. */
function retryPage(): Response {
  const part = (lang: 'bn' | 'en') => {
    const t = translator(lang);
    return `<section lang="${lang}"><h1>${escape(t('contrib.facebook.retry.title'))}</h1><p>${escape(t('contrib.facebook.retry.body'))}</p>
<p><a href="/?pane=stories#join=retry">${escape(t('contrib.facebook.retry.link'))}</a></p></section>`;
  };
  const html = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>DeshMap</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0 auto;max-width:36rem;padding:16px;color:#1a1a1a;background:#fff}
h1{font-size:1.25rem;margin:1.5rem 0 .5rem}a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:8px;background:#0b6e4f;color:#fff;text-decoration:none}
@media (prefers-color-scheme:dark){body{color:#eee;background:#111}}</style></head>
<body>${part('bn')}${part('en')}</body></html>`;
  return new Response(html, { status: 400, headers: { ...HEADERS, 'content-type': 'text/html; charset=utf-8' } });
}

export async function GET(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  const config = facebookConfig();
  if (!config || !waysSetUp().includes('facebook')) return notFound();

  // A missing or unreadable cookie is left as it is: it may be a code sign-in's proof, and this
  // address can be opened from anywhere.
  const flow = readFlow(request.cookies.get(JOIN_COOKIE)?.value, { key: sessionKey(), now: new Date() });
  if (!flow) return retryPage();

  // The state first, and the flow left alone when it does not match: a forged or stale link (which
  // any site can make the browser open) must not end the person's own sign-in on Facebook's screen.
  const query = request.nextUrl.searchParams;
  if (!stateMatches(query.get('state'), flow.state)) return back(request, flow, 'retry');
  // This is the flow's own return: it is used up whatever happens next.
  await clearJoinProof();
  if (await limitByIp(request, LIMITS.authIp)) return back(request, flow, 'limited');
  // One return per state: a copied callback, cookie and all, is refused before Facebook is asked.
  if (await limitByKey(flow.state, LIMITS.facebookState)) return back(request, flow, 'retry');
  const error = query.get('error');
  if (error) return back(request, flow, error === 'access_denied' ? 'no' : 'retry');
  const code = query.get('code');
  if (!code) return back(request, flow, 'retry');

  const redirectUri = siteOrigin(request) + CALLBACK_PATH;
  const identity = await facebookIdentity(code, { config, redirectUri });
  if (!identity.ok) return back(request, flow, 'retry');
  // Facebook's yes proves the way itself (C16 A1: the way made from it says so).
  const sealed = { ...sealDetail('facebook', identity.userId, contactKeys()), provedBy: 'facebook' };

  if (flow.purpose === 'add') {
    const account = await currentAccount();
    if (!account || account.accountId !== flow.accountId) return back(request, flow, 'retry');
    const added = await addWay(account.accountId, sealed);
    if (added.ok || added.reason === 'already_added') return back(request, flow, 'done');
    const outcome: Record<typeof added.reason, Outcome> = { way_taken: 'taken', refused: 'refused', blocked: 'refused', too_many: 'too_many', not_found: 'retry' };
    return back(request, flow, outcome[added.reason]);
  }

  // In the order of /api/auth/code/check (C4): a refused id first, then a member, then a new person.
  if (await isRefusedMark('facebook', sealed.mark)) return back(request, flow, 'refused');
  const member = await accountByMark('facebook', sealed.mark);
  if (member) {
    if (member.blocked) return back(request, flow, 'refused');
    const refused = await finishSignIn(member.accountId, { wayId: member.wayId });
    return back(request, flow, refused ? 'limited' : 'done');
  }
  // A new person: the screen asks for a name, then join/finish (C4) makes the account from this proof.
  await setJoinProof(sealed);
  return back(request, flow, 'name');
}
