// At "Sign out" this tab forgets who was reading (docs/specs/network-3-posts, C5): the words of a post that
// was not sent, which posts were the member's own, and which they liked, are nobody else's to see.
//
// Apart from the code that remembers these things, so that the account's page, which offers "Sign out",
// does not load it for that (e2e/net2-me-budget.spec.ts). Where it never came there is nothing to forget
// but what waits in the tab's storage. No server import.

import { tab, type Store } from './intent';

/** Where the words wait, in the tab's storage (kept-words.ts). */
export const WORDS_KEY = 'deshmap.words';

const ways = new Set<() => void>();

/** For what is remembered in memory: how to forget it. */
export function onForgetReader(forget: () => void): void {
  ways.add(forget);
}

export function forgetReader(store: Store | null = tab()): void {
  for (const forget of ways) forget();
  try {
    store?.removeItem(WORDS_KEY);
  } catch {
    // Nothing was kept either.
  }
}
