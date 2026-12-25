'use client';

// "Post" (docs/specs/network-3-posts, C1, C2). The server says who is reading: a member's tap opens
// the post sheet, a visitor's the Join sheet, and the post sheet after it (member-action.ts). Both
// sheets are code of their own, fetched on pointer-down; the words come from the page.

import { LoaderCircle, PenLine } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { buttonClass, type ButtonVariant } from '@/components/ui/Button';
import { FOLDS, Folding } from '@/components/ui/Folding';
import type { PhotoLimits } from '@/lib/posts/types';
import { focusBack, useMemberAction } from './member-action';
import type { PostDraft } from './post-draft';
import { PostSheetLazy, preloadPostSheet, type PostPage } from './PostSheetLazy';

export interface PostButtonProps {
  /** The page the post is for. Without one, as in the feed, the sheet asks for it first, and offers `near` before a search. */
  page?: PostPage;
  near?: readonly PostPage[];
  /** The member the page is drawn for, by their tag, or null for a visitor (drawnFor). Never the name: a page with a member's name in it could not be kept for reading offline (public/sw.js). The sheet asks for it. */
  member: string | null;
  /** photoLimits() of the server (src/lib/posts/settings.ts). */
  limits: PhotoLimits;
  /** t('compose.post.button') and t('compose.lead.post'): not in the client's words. */
  label: string;
  lead: string;
  variant?: ButtonVariant;
  className?: string;
  /** More stands beside it than a phone may have room for (Folding): soft, and its look is not to be changed. */
  folds?: boolean;
  /** Everybody can see the post from now on. */
  onPosted?: (id: string, page: PostPage) => void;
}

/** The button whose post sheet is open: a page can hold two buttons, and opens one sheet. */
let sheetOf: string | null = null;

function leaveSheet(id: string): void {
  if (sheetOf === id) sheetOf = null;
}

export function PostButton({ page, near, member, limits, label, lead, variant = 'primary', className, folds = false, onPosted }: PostButtonProps) {
  const id = useId();
  // A sheet with words in it stays open, whatever a refresh says of the reader.
  const [open, setOpen] = useState(false);
  // What is being written: kept while the page stays open, so that nothing is lost when the sheet closes.
  const [draft, setDraft] = useState<PostDraft>();
  const { opener, busy, reach, tap, signIn, joinSheet } = useMemberAction({
    member: member !== null,
    intent: 'post',
    lead,
    run: () => {
      if (sheetOf !== null) return;
      sheetOf = id;
      setOpen(true);
    },
    preload: () => preloadPostSheet(page),
  });
  useEffect(() => () => leaveSheet(id), [id]);

  const sign = busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : <PenLine aria-hidden className="size-5" />;
  return (
    <>
      <button
        ref={opener}
        type="button"
        data-testid="post-button"
        aria-haspopup="dialog"
        aria-busy={busy || undefined}
        onPointerDown={reach}
        onClick={tap}
        className={folds ? FOLDS : buttonClass(variant, className)}
      >
        {folds ? (
          <Folding sign={sign} words={label} />
        ) : (
          <>
            {sign}
            {label}
          </>
        )}
      </button>
      {joinSheet}
      {open && (
        <PostSheetLazy
          page={page}
          near={near}
          by={member}
          title={label}
          draft={draft}
          onDraft={setDraft}
          limits={limits}
          onPosted={onPosted}
          onSignIn={signIn}
          onClose={() => {
            leaveSheet(id);
            setOpen(false);
            focusBack(opener.current);
          }}
        />
      )}
    </>
  );
}
