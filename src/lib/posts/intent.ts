// What a visitor was about to do when DeshMap asked them to join (docs/specs/network-3-posts, C1;
// PLAN §2 n): `?do=post`, `?do=like.<id>`, `?do=comment.<id>` or `?do=report.<id>`. It rides in the
// address because a Facebook sign-in leaves the page and comes back to it.
//
// Anybody can write such an address and share it, so an address never acts for a member. The tap
// keeps the same value in this tab too (sessionStorage), with its page and its time, and only an
// address that says what this tab holds goes on (arrivalOf). No server import: the buttons read this.

const PARAM = 'do';
/** The id of a post or a comment: 16 random bytes in base64url (src/lib/identity/token.ts). */
const INTENT = /^(?:post|(?:like|comment|report)\.[A-Za-z0-9_-]{22})$/;

export type Intent = 'post' | `like.${string}` | `comment.${string}` | `report.${string}`;

export function isIntent(value: unknown): value is Intent {
  return typeof value === 'string' && INTENT.test(value);
}

/* ───────────── in the address ───────────── */

/** True when the query has a `do` at all, whatever it says: then it has to go. */
export function carriesIntent(search: string): boolean {
  return new URLSearchParams(search).has(PARAM);
}

/** The one action the query names. Two, or any other words, are none. */
export function intentOf(search: string): Intent | null {
  const said = new URLSearchParams(search).getAll(PARAM);
  return said.length === 1 && isIntent(said[0]) ? said[0] : null;
}

/** The same query with this `do`, or with none. The rest of it stays as it was written. */
export function withIntent(search: string, intent: Intent | null): string {
  const parts = search
    .replace(/^\?/, '')
    .split('&')
    .filter((part) => part !== '' && !carriesIntent(`?${part}`));
  if (intent) parts.push(`${PARAM}=${intent}`);
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

/** The page a tap belongs to: its path, and on the map what is open there. */
export function pageOf({ pathname, search }: { pathname: string; search: string }): string {
  if (pathname !== '/') return pathname;
  const query = new URLSearchParams(search);
  const open = ['place', 'work'].filter((name) => query.get(name)).map((name) => `${name}=${query.get(name)}`);
  return open.length > 0 ? `/?${open.join('&')}` : '/';
}

/* ───────────── in this tab ───────────── */

const KEY = 'deshmap.do';
/** Long enough for a sign-in (a code and Facebook's answer live 10 minutes, the name step 15), and no longer. */
export const KEPT_MS = 30 * 60_000;

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** What this tab keeps until it is closed; null where the browser refuses it. */
export function tab(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** A visitor's own tap, on this page (`pageOf`). */
export function keepIntent(intent: Intent, page: string, now = Date.now(), store = tab()): void {
  try {
    store?.setItem(KEY, JSON.stringify({ do: intent, page, at: now }));
  } catch {
    // Not kept: joining in the sheet still goes on, a way back from Facebook does not.
  }
}

export function forgetIntent(store = tab()): void {
  try {
    store?.removeItem(KEY);
  } catch {
    // Nothing was kept either.
  }
}

/** What was tapped in this tab, on this page, not long ago; else null. */
export function keptIntent(page: string, now = Date.now(), store = tab()): Intent | null {
  try {
    const kept = JSON.parse(store?.getItem(KEY) ?? 'null') as { do?: unknown; page?: unknown; at?: unknown } | null;
    if (!kept || !isIntent(kept.do) || kept.page !== page || typeof kept.at !== 'number') return null;
    const age = now - kept.at;
    return age >= 0 && age <= KEPT_MS ? kept.do : null;
  } catch {
    return null;
  }
}

/* ───────────── when a page opens with it ───────────── */

export type Arrival =
  /** The reader is a member now: the action goes on. */
  | { act: 'run'; intent: Intent }
  /** Still a visitor: the Join sheet opens again, with the `#join=…` the address came back with ("" for none). */
  | { act: 'join'; intent: Intent; back: string }
  /** Not this tab's, and yet perhaps somebody in the middle of joining: only the server can say. */
  | { act: 'ask'; intent: Intent; back: string }
  | { act: 'nothing' };

const NOTHING: Arrival = { act: 'nothing' };

/** What an address that carries a `do` leads to. `kept`: keptIntent() of its page. */
export function arrivalOf({ search, hash, kept, member }: { search: string; hash: string; kept: Intent | null; member: boolean }): Arrival {
  const intent = intentOf(search);
  const back = hash.startsWith('#join=') ? hash : '';
  if (!intent) return NOTHING;

  if (intent !== kept) {
    // A shared link, an old one, or a browser that keeps nothing. One case is not to be lost: a new
    // account that Facebook's app sends back to a new tab must reach the name step, or it can never
    // be finished. Nothing is done for them after it.
    return !member && back === '#join=name' ? { act: 'ask', intent, back } : NOTHING;
  }
  if (!member) return { act: 'join', intent, back };
  if (back === '#join=done') return { act: 'run', intent };
  if (back) return NOTHING;
  // Loaded again in the middle: between the tap and now somebody signed in here, perhaps in another
  // tab, perhaps as somebody else. A sheet they still have to send may open; a like, which would be
  // given at once, waits for their next tap.
  return intent.startsWith('like.') ? NOTHING : { act: 'run', intent };
}
