'use client';

// /capture while people's posts are on (docs/specs/network-3-posts, C1, C9, C15): a visitor joins first;
// then the post camera stands on the page itself, and after "Done" the post sheet opens with the photos in
// it. For the work of the address ("Help find" → "Add a photo"), or it asks which work they are of.

import { Camera, LoaderCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { ComposeWords } from '@/components/posts/ComposeWords';
import { FinishButton } from '@/components/posts/FinishButton';
import { focusBack, useMemberAction } from '@/components/posts/member-action';
import { PostCameraLazy } from '@/components/posts/PostCameraLazy';
import { PostDraft, type DraftPhoto } from '@/components/posts/post-draft';
import { PostSheetLazy, preloadPostSheet } from '@/components/posts/PostSheetLazy';
import { useReader } from '@/components/posts/reader';
import { buttonClass } from '@/components/ui/Button';
import type { PhotoLimits } from '@/lib/posts/types';
import type { ChosenWork } from './which-work';

export interface PhotoPostProps {
  /** The work of the address: nobody is asked which. */
  work: ChosenWork | null;
  /** The reader is signed in, says the server. */
  member: boolean;
  limits: PhotoLimits;
  /** t('compose.post.button') and t('compose.lead.post'). */
  label: string;
  lead: string;
}

export function PhotoPost(props: PhotoPostProps) {
  return (
    <ComposeWords>
      <PhotoFirst {...props} />
    </ComposeWords>
  );
}

const heldHere = () => {};

function PhotoFirst({ work, member, limits, label, lead }: PhotoPostProps) {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const [draft] = useState(() => new PostDraft());
  const { photos, words } = useSyncExternalStore(draft.subscribe, draft.get, draft.get);
  const begun = photos.length > 0 || words.trim() !== '';
  const [open, setOpen] = useState(false);
  /** A camera card of its own for each time: the last one has done its work. */
  const [card, setCard] = useState(0);
  const { opener, busy, reach, tap, signIn, joinSheet } = useMemberAction({
    member,
    intent: 'post',
    lead,
    // The camera's card is there once the page is drawn for a member. Photos taken before are still here.
    run: () => void (begun && setOpen(true)),
  });
  const done = useCallback(() => {
    setCard((n) => n + 1);
    if (draft.get().photos.length > 0) setOpen(true);
  }, [draft]);
  const closed = useRef(false);
  useEffect(() => {
    if (!closed.current) return;
    closed.current = false;
    focusBack(root.current?.querySelector<HTMLElement>('[data-testid="shot-finish"], [data-testid="cam-open"]') ?? null);
  });

  return (
    <div ref={root} className="mt-4 flex flex-col gap-4" data-testid="photo-post">
      {work && (
        <p className="text-small text-muted" data-testid="photo-post-for">
          {t('compose.sheet.page')} <span className="line-clamp-2 text-body font-medium text-fg">{work.page.name}</span>
        </p>
      )}
      {begun && !open && <FinishButton photos={photos} onClick={() => setOpen(true)} />}
      {member ? (
        <MemberCamera key={card} draft={draft} photos={photos} limits={limits} onDone={done} onSignIn={signIn} />
      ) : (
        <button ref={opener} type="button" onPointerDown={reach} onClick={tap} aria-haspopup="dialog" aria-busy={busy || undefined} className={buttonClass('primary', 'w-full')} data-testid="photo-post-take">
          {busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : <Camera aria-hidden className="size-5" />}
          {t('compose.camera.shutter')}
        </button>
      )}
      {joinSheet}
      {open && (
        <PostSheetLazy
          title={label}
          photoFirst={{ work }}
          draft={draft}
          onDraft={heldHere}
          limits={limits}
          onSignIn={signIn}
          onClose={() => {
            closed.current = true;
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function MemberCamera({ draft, photos, limits, onDone, onSignIn }: { draft: PostDraft; photos: readonly DraftPhoto[]; limits: PhotoLimits; onDone: () => void; onSignIn: () => void }) {
  const { t } = useI18n();
  // What is taken here is theirs, before the sheet has asked for a name.
  const { reader, look } = useReader((by) => draft.readBy(by));
  const stillIn = useCallback(async () => (await look()).at !== 'signedOut', [look]);
  useEffect(() => preloadPostSheet(undefined, true), []);
  if (reader.at === 'signedOut') {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3" data-testid="photo-post-signed-out">
        <p role="alert" className="text-body text-fg">
          {t('compose.sheet.signedOut')}
        </p>
        <button type="button" onClick={onSignIn} className={buttonClass('primary', 'w-full')}>
          {t('compose.sheet.signIn')}
        </button>
      </div>
    );
  }
  return <PostCameraLazy draft={draft} photos={photos} limits={limits} off={false} stillIn={stillIn} onClose={onDone} />;
}
