'use client';

// Back from Facebook already signed in (card C10b): the callback sends a member to the screen they
// started from with `#join=done`, and a signed-in screen has no Join button to read it. This says
// "signed in" once and removes the fragment, so a reload does not say it again. Every other `#join=`
// value is removed too, silently (C15 item 26): a signed-in screen has no sheet to show it, and a
// stale fragment must not wait in the address for a later sign-out. Tiny on purpose: it sits in the
// feed's chunk and imports nothing of the sheet.

import { useEffect } from 'react';
import { useToast } from '@/components/ui/Toast';
import { carriesIntent } from '@/lib/posts/intent';

/** `besidePost`: as at JoinButton. An address that says what the reader was about to do goes on by itself, and says nothing here. */
export function JoinReturn({ done, besidePost = false }: { done: string; besidePost?: boolean }) {
  const toast = useToast();
  useEffect(() => {
    const { hash, pathname, search } = window.location;
    if (!hash.startsWith('#join=') || (besidePost && carriesIntent(search))) return;
    history.replaceState(history.state, '', pathname + search);
    if (hash === '#join=done') toast(done, { duration: 6000 });
  }, [done, toast, besidePost]);
  return null;
}
