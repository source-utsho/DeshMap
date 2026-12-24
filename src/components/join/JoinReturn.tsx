'use client';

// Back from Facebook already signed in (card C10b): the callback sends a member to the screen they
// started from with `#join=done`, and a signed-in screen has no Join button to read it. This says
// "signed in" once and removes the fragment, so a reload does not say it again. Any other `#join=`
// value is left alone: only a signed-out screen's Join button (JoinButton.tsx) has a sheet to show it.

import { useEffect } from 'react';
import { useToast } from '@/components/ui/Toast';

export function JoinReturn({ done }: { done: string }) {
  const toast = useToast();
  useEffect(() => {
    const { hash, pathname, search } = window.location;
    if (hash !== '#join=done') return;
    history.replaceState(history.state, '', pathname + search);
    toast(done);
  }, [done, toast]);
  return null;
}
