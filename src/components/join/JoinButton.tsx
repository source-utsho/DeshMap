'use client';

// The Join button (network step 2, B1, B2, B27). It sits in the feed, on /following and on /me, and
// costs almost nothing: the label comes from its host, and the sheet (its steps, its words, the
// passkey code) is one chunk fetched on pointer-down and shown on tap. An address that comes back
// with `#join=…` (Facebook's return, card C10b) opens the sheet at once; the fragment is removed so
// a reload does not open it again.

import { useEffect, useRef, useState } from 'react';
import { buttonClass, type ButtonVariant } from '@/components/ui/Button';
import { carriesIntent } from '@/lib/posts/intent';
import { JoinSheetLazy, preloadJoinSheet } from './JoinSheetLazy';

export function JoinButton({
  label,
  variant = 'primary',
  className,
  onJoined,
  besidePost = false,
}: {
  label: string;
  variant?: ButtonVariant;
  className?: string;
  /** The sheet closed signed in: the host takes its Join line away in that frame, not after the page's refresh (C17 item 2). */
  onJoined?: () => void;
  /** "Post", or another button that only a member can use (member-action.tsx), is on the same screen: an address that says what a visitor was about to do is for that one to read, `#join=…` with it. */
  besidePost?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  // null: closed; otherwise the `#join=` fragment the sheet opens with ("" for a tap).
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const { hash, pathname, search } = window.location;
    if (!hash.startsWith('#join=') || (besidePost && carriesIntent(search))) return;
    history.replaceState(history.state, '', pathname + search);
    // The address is read after hydration: the server never sees a fragment.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(hash);
  }, [besidePost]);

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
          onClose={(signedIn) => {
            setOpen(null);
            if (signedIn && onJoined) onJoined();
            else button.current?.focus();
          }}
        />
      )}
    </>
  );
}
