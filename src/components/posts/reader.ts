// Under whose name a member's words will stand (docs/specs/network-3-posts, C4, C31), for the sheet of a
// post and the box of a comment. No page holds the name: both ask for it as they open (./my-name.ts), so
// somebody who has been signed out meanwhile learns it before writing, not after.

import { useCallback, useEffect, useRef, useState } from 'react';
import { takeName } from './my-name';

/** Being asked, known, nobody's any more, or not to be had. `member`: the tag that tells them from another of the same name, for what is sent (WRITTEN_BY). */
export type Reader = { at: 'asked' | 'signedOut' | 'failed' } | { at: 'known'; name: string; member: string };

async function readName(): Promise<Reader> {
  try {
    const answer = await takeName();
    if (answer.status === 401) return { at: 'signedOut' };
    const said = answer.ok ? ((await answer.json()) as { displayName?: unknown; member?: unknown } | null) : null;
    return typeof said?.displayName === 'string' && typeof said.member === 'string' ? { at: 'known', name: said.displayName, member: said.member } : { at: 'failed' };
  } catch {
    return { at: 'failed' };
  }
}

/**
 * Asked at once, again when the page is drawn for a visitor or a member (`signedIn`), and whenever the
 * reader comes back to this tab: in another one somebody may have signed out, or in. A name that was
 * known is then unknown until the answer is there, and nothing may be sent without one: it would go
 * under a name that the reader has not seen. `look` asks once more. Only the last answer counts.
 */
export function useReader(onKnown: (member: string) => void, signedIn?: boolean): { reader: Reader; look: () => Promise<Reader> } {
  const [reader, setReader] = useState<Reader>({ at: 'asked' });
  const looks = useRef(0);
  const known = useRef(onKnown);
  useEffect(() => {
    known.current = onKnown;
  });

  const look = useCallback(async () => {
    const nth = ++looks.current;
    const who = await readName();
    if (nth === looks.current) {
      setReader(who);
      if (who.at === 'known') known.current(who.member);
    }
    return who;
  }, []);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      setReader((reader) => (reader.at === 'known' ? { at: 'asked' } : reader));
      void look();
    };
    void look();
    document.addEventListener('visibilitychange', back);
    return () => {
      looks.current += 1;
      document.removeEventListener('visibilitychange', back);
    };
  }, [look, signedIn]);

  return { reader, look };
}
