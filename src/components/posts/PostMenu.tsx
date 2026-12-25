'use client';

// What opens under a post's "⋯" (docs/specs/network-3-posts, C7, C17, C21, C28): "Share" for everybody
// and, for its author, "Blur part of a photo" and "Delete", each with a second step. It hangs from the
// button like the share menu: Escape, a press outside and the focus going on behind it close it. Later
// cards add their rows here.

import { Blend, LoaderCircle, Share2, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { sharedAddress } from '@/components/share/links';
import { phoneShare, SHARE_ROW, ShareWays } from '@/components/share/ShareWays';
import { Button, buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { postPath, postPhotoPath } from '@/lib/posts/paths';
import type { PostItem, PostPhotoView } from '@/lib/posts/types';
import { blurPhoto } from './blur-photo';
import { BlurEditorLazy, preloadBlurEditor } from './BlurEditorLazy';
import { deletePost, type DeleteProblem } from './list';

export interface PostMenuProps {
  /** Always true while it is shown: partOr's stand-in tries again while it is. */
  open: boolean;
  id: string;
  post: PostItem;
  /** The button it hangs from. */
  opener: RefObject<HTMLButtonElement | null>;
  onClose: (refocus?: boolean) => void;
  onGone: (id: string, how: 'deleted' | 'gone') => void;
}

/** The rows; the ways to share, where the phone has no share sheet; the question before a post is deleted; which of several photos to blur. */
type Step = 'rows' | 'ways' | 'delete' | 'photo';

export function PostMenu({ id, post, opener, onClose, onGone }: PostMenuProps) {
  const { lang, t } = useI18n();
  const panel = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>('rows');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<DeleteProblem | null>(null);
  /** The photo in the blur editor, a sheet of its own in the menu's place. */
  const [blurring, setBlurring] = useState<PostPhotoView | null>(null);
  const ownPhotos = post.mine ? post.photos : [];
  // The page's own name, never the member's words: a preview in a chat cannot be taken back.
  const title = lang === 'bn' ? post.page.titleBn : post.page.titleEn;

  // Each step starts at its first control; the question at "Keep it".
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });
  }, [step]);
  // All of it comes into view, a line about what went wrong too.
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest' }); // new browsers answer a promise: never returned from here
  }, [step, problem]);

  // While a post is being deleted the menu stays: the answer belongs in it. The blur editor closes itself.
  useEffect(() => {
    if (blurring) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); // Panes reads an unclaimed Escape as "back to the map"
      if (!busy) onClose();
    };
    const onPointer = (event: PointerEvent) => {
      if (busy) return;
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !opener.current?.contains(target)) onClose(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [busy, blurring, onClose, opener]);

  const url = () => sharedAddress(window.location.origin, postPath(post.id), lang);
  const share = async () => {
    if (await phoneShare({ title, text: t('share.text', { title }), url: url() })) onClose();
    else setStep('ways');
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const answer = await deletePost(post.id, lang);
    if (typeof answer === 'string') return onGone(post.id, answer);
    setProblem(answer);
    setBusy(false);
  };

  if (blurring) {
    return <BlurEditorLazy mode="server" title={t('posts.blur')} picture={postPhotoPath(blurring, 'full')} onDone={(marks) => blurPhoto(blurring, marks, lang)} onClose={onClose} />;
  }

  return (
    <div
      ref={panel}
      id={id}
      role="group"
      onBlur={(event) => {
        const to = event.relatedTarget;
        if (to && !busy && !event.currentTarget.contains(to) && to !== opener.current) onClose(false);
      }}
      aria-label={t(({ rows: 'posts.menu', ways: 'share.menu.label', delete: 'posts.delete.title', photo: 'posts.blur.which' } as const)[step])}
      className="absolute top-full right-0 z-10 w-68 scroll-my-3 rounded-card border border-line bg-surface p-2 text-left shadow-float"
      data-testid="post-menu"
      data-step={step}
    >
      {step === 'rows' && (
        <>
          {/* Of a post that waits or is hidden its address tells others nothing: it is not sent round. */}
          {post.state === 'public' && (
            <button type="button" className={SHARE_ROW} onClick={() => void share()} data-testid="post-share">
              <Share2 aria-hidden className="size-5 flex-none text-accent" />
              {t('share.button')}
            </button>
          )}
          {ownPhotos.length > 0 && (
            <button type="button" className={SHARE_ROW} onPointerDown={preloadBlurEditor} onClick={() => (ownPhotos.length > 1 ? setStep('photo') : setBlurring(ownPhotos[0]!))} data-testid="post-blur">
              <Blend aria-hidden className="size-5 flex-none text-accent" />
              {t('posts.blur')}
            </button>
          )}
          {post.mine && (
            <button type="button" className={cn(SHARE_ROW, 'text-st-overdue')} onClick={() => setStep('delete')} data-testid="post-delete">
              <Trash2 aria-hidden className="size-5 flex-none" />
              {t('posts.delete')}
            </button>
          )}
        </>
      )}

      {step === 'photo' && (
        <div className="p-2">
          <h4 className="text-body font-semibold text-fg">{t('posts.blur.which')}</h4>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {ownPhotos.map((photo, i) => (
              <li key={photo.id}>
                <button type="button" aria-label={t('posts.blur.photo', { n: i + 1, total: ownPhotos.length })} onClick={() => setBlurring(photo)} className="pressable block w-full overflow-hidden rounded-xl bg-surface-2" data-testid="post-blur-photo">
                  {/* eslint-disable-next-line @next/next/no-img-element -- already a sized WebP; the photo's address checks who may see it */}
                  <img src={postPhotoPath(photo, 'thumb')} alt="" className="aspect-square w-full object-cover" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === 'ways' && <ShareWays title={title} url={url()} onDone={onClose} />}

      {step === 'delete' && (
        <div className="flex flex-col p-2">
          <h4 className="text-body font-semibold text-fg">{t('posts.delete.title')}</h4>
          <p className="mt-1 text-small text-muted">{t('posts.delete.what')}</p>
          <div className="mt-3 flex flex-col gap-2">
            <Button onClick={() => busy || onClose()} aria-disabled={busy || undefined} data-testid="post-delete-keep">
              {t('posts.delete.keep')}
            </Button>
            {/* The dangerous answer looks like one: the red outline of "Delete account". */}
            <Button
              variant="outline"
              className="border-st-overdue! text-st-overdue!"
              icon={busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : undefined}
              onClick={() => void remove()}
              aria-disabled={busy || undefined}
              data-testid="post-delete-yes"
            >
              {t('posts.delete.yes')}
            </Button>
          </div>
          <div role="alert" className="text-small text-fg empty:absolute" data-testid="post-delete-problem">
            {problem && <p className="mt-3">{problem.key === 'limit' ? t('posts.delete.limit', { time: problem.time }) : t(`posts.delete.${problem.key}`)}</p>}
            {problem?.key === 'signedOut' && (
              <Link href="/me" className={buttonClass('soft', 'mt-2 w-full no-underline')}>
                {t('posts.delete.signIn')}
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
