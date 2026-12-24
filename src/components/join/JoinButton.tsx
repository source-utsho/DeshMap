'use client';

// The Join button (network step 2, B1, B2, B27). It sits in the feed, on /following and on /me, and
// costs almost nothing: the label comes from its host, and the sheet (its steps, its words, the
// passkey code) is one chunk fetched on pointer-down and shown on tap. An address that comes back
// with `#join=…` (Facebook's return, card C10b) opens the sheet at once; the fragment is removed so
// a reload does not open it again.

import { useEffect, useRef, useState } from 'react';
import { buttonClass, type ButtonVariant } from '@/components/ui/Button';
import { JoinSheetLazy, preloadJoinSheet } from './JoinSheetLazy';

export function JoinButton({ label, variant = 'primary', className }: { label: string; variant?: ButtonVariant; className?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  // null: closed; otherwise the `#join=` fragment the sheet opens with ("" for a tap).
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const { hash, pathname, search } = window.location;
    if (!hash.startsWith('#join=')) return;
    history.replaceState(history.state, '', pathname + search);
    // The address is read after hydration: the server never sees a fragment.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(hash);
  }, []);

  return (
    <>
      <button
        ref={button}
        type="button"
        data-testid="join-button"
        aria-haspopup="dialog"
        onPointerDown={preloadJoinSheet}
        onClick={() => setOpen('')}
        className={buttonClass(variant, className)}
      >
        {label}
      </button>
      {open !== null && (
        <JoinSheetLazy
          open
          back={open}
          onClose={() => {
            setOpen(null);
            button.current?.focus();
          }}
        />
      )}
    </>
  );
}
