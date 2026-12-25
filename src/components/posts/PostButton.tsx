'use client';

// "Post" (docs/specs/network-3-posts, C1, C2). The server says who is reading: a member's tap opens
// the post sheet, a visitor's the Join sheet, and the post sheet after it (member-action.ts). Both
// sheets are code of their own, fetched on pointer-down; the words come from the page.

import { LoaderCircle, PenLine } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { buttonClass, type ButtonVariant } from '@/components/ui/Button';
import type { PageRef } from '@/lib/posts/types';
import { focusBack, useMemberAction } from './member-action';
import { PostSheetLazy, preloadPostSheet } from './PostSheetLazy';

export interface PostButtonProps {
  /** The page the post is for. */
  page: PageRef;
  /** The member's name, told by the server; null for a visitor. */
  member: string | null;
  /** t('compose.post.button') and t('compose.lead.post'): not in the client's words. */
  label: string;
  lead: string;
  variant?: ButtonVariant;
  className?: string;
}

/** The button whose post sheet is open: a page can hold two buttons, and opens one sheet. */
let sheetOf: string | null = null;

function leaveSheet(id: string): void {
  if (sheetOf === id) sheetOf = null;
}

export function PostButton({ page, member, label, lead, variant = 'primary', className }: PostButtonProps) {
  const id = useId();
  // The name it was opened under: a sheet with words in it stays, whatever a refresh says of the reader.
  const [open, setOpen] = useState<string | null>(null);
  const { opener, busy, reach, tap, joinSheet } = useMemberAction({
    member: member !== null,
    intent: 'post',
    lead,
    run: () => {
      if (sheetOf !== null) return;
      sheetOf = id;
      setOpen(member);
    },
    preload: preloadPostSheet,
  });
  useEffect(() => () => leaveSheet(id), [id]);

  return (
    <>
      <button
        ref={opener}
        type="button"
        data-testid="post-button"
        aria-haspopup="dialog"
        aria-busy={busy || undefined}
        // A page that carries the member's name is not kept for reading offline: a phone is often shared (public/sw.js).
        data-dm-private={member === null ? undefined : ''}
        onPointerDown={reach}
        onClick={tap}
        className={buttonClass(variant, className)}
      >
        {busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : <PenLine aria-hidden className="size-5" />}
        {label}
      </button>
      {joinSheet}
      {open !== null && (
        <PostSheetLazy
          page={page}
          member={member ?? open}
          title={label}
          onClose={() => {
            leaveSheet(id);
            setOpen(null);
            focusBack(opener.current);
          }}
        />
      )}
    </>
  );
}
