'use client';

// "Delete account" at the foot of /me (network step 2, B19, B20; card C12 part b). Only this stub
// is in /me's first load: a heading, one line and the button. What happens, the confirmation and
// the request are DeleteAccountPanel, its own chunk with its own words, fetched on the tap (and
// already on pointer-down).
//
// After a deletion the panel reopens /me with #account-deleted on a fresh load: the page is then
// signed out and this stub, rendered signed out, says once that the account was deleted. Only when
// the panel's one-time flag is there too (a crafted link tells a visitor nothing); with storage
// unavailable it says only "if you had an account here, it has been deleted".

import { CircleCheck, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { partOr } from '@/components/ui/lazy-part';
import { deletedBack, doneLineFor, takeJustDeleted } from './delete-client';

const loadPanel = () => import('./DeleteAccountPanel');
const DeleteAccountPanel = dynamic(partOr(() => loadPanel().then((m) => m.DeleteAccountPanel)), { ssr: false });
const preloadPanel = () => void loadPanel().catch(() => {});

export interface DeleteAccountProps {
  /** A member is signed in on this browser (and the sign-up switch is on). */
  signedIn: boolean;
  blocked: boolean;
  /** Read on the server from the `join` words: delete.heading, delete.lead, delete.button, delete.done, delete.done.maybe. */
  words: { heading: string; lead: string; button: string; done: string; maybe: string };
}

export function DeleteAccount({ signedIn, blocked, words }: DeleteAccountProps) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<'done' | 'maybe' | null>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLParagraphElement>(null);

  // The fragment is read after hydration (the server never sees it) and removed, so a reload
  // says nothing again.
  useEffect(() => {
    if (signedIn) return;
    const { hash, pathname, search } = window.location;
    const shown = doneLineFor(hash, takeJustDeleted());
    if (deletedBack(hash)) history.replaceState(history.state, '', pathname + search);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (shown) setDone(shown);
  }, [signedIn]);

  useEffect(() => {
    if (!done) return;
    doneRef.current?.scrollIntoView({ block: 'center' });
    doneRef.current?.focus({ preventScroll: true });
  }, [done]);

  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => openRef.current?.focus());
  };

  if (!signedIn) {
    return done ? (
      <p
        ref={doneRef}
        tabIndex={-1}
        role="status"
        className="mt-8 flex scroll-mt-20 gap-3 rounded-card border border-line bg-surface p-4 text-body text-fg outline-none"
        data-testid="delete-done"
      >
        <CircleCheck aria-hidden className="mt-0.5 size-5 flex-none text-accent" />
        <span>{done === 'done' ? words.done : words.maybe}</span>
      </p>
    ) : null;
  }

  return (
    <section aria-labelledby="delete-h" className="mt-10 scroll-mt-20 border-t border-line pt-6" data-testid="delete-account">
      <h2 id="delete-h" className="text-title font-semibold text-fg">
        {words.heading}
      </h2>
      {open ? (
        <DeleteAccountPanel open blocked={blocked} onClose={close} />
      ) : (
        <>
          <p className="mt-1 text-small text-muted">{words.lead}</p>
          <Button
            ref={openRef}
            variant="outline"
            className="mt-4 min-h-11 px-4 text-small"
            icon={<Trash2 aria-hidden className="size-4 text-muted" />}
            onPointerDown={preloadPanel}
            onClick={() => setOpen(true)}
            data-testid="delete-open"
          >
            {words.button}
          </Button>
        </>
      )}
    </section>
  );
}
