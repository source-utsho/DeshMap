'use client';

// The photos of a post, in its sheet (docs/specs/network-3-posts, C3, C9 to C11, C17). Each can be taken
// away, have parts of it blurred on the phone before anything is sent, and, on a work's page, be marked
// before, during or after the work. "Add a photo" opens the camera's card (PostCamera.tsx).

import { Contrast, ImagePlus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { MAX_PHOTOS, PHOTO_TAGS } from '@/lib/contrib/rules';
import { formatCount } from '@/lib/format';
import type { PhotoLimits } from '@/lib/posts/types';
import { BlurEditorLazy, preloadBlurEditor } from './BlurEditorLazy';
import { blurPhoto } from './blur-photo';
import { Picture } from './Picture';
import type { DraftPhoto, DraftState, PostDraft } from './post-draft';
import { PostCameraLazy, preloadPostCamera } from './PostCameraLazy';

export interface PostPhotosProps {
  draft: PostDraft;
  photos: readonly DraftPhoto[];
  /** There were some, and they are gone. */
  gone: DraftState['photosGone'];
  /** The post is for a work: before, during or after it. */
  ofWork: boolean;
  limits: PhotoLimits;
  /** The post is on its way, or nobody is signed in, or it is not known who: nothing changes, and the camera is off. */
  still: boolean;
  /** The photo that the server does not take, by its name in the draft. */
  refused: string | null;
  stillIn: () => Promise<boolean>;
}

/** What gets the focus once the photos are drawn anew: the photo at this place, or the one before it; or "Add a photo". */
type Next = number | 'add';

export function PostPhotos({ draft, photos, gone, ofWork, limits, still, refused, stillIn }: PostPhotosProps) {
  const { t, lang } = useI18n();
  const id = useId();
  const root = useRef<HTMLElement>(null);
  const next = useRef<Next | null>(null);
  const [adding, setAdding] = useState(false);
  /** The photo in the blur editor, as it was when that opened. It can go meanwhile: another member has signed in. */
  const [blurring, setBlurring] = useState<{ photo: DraftPhoto; n: number } | null>(null);
  const full = photos.length >= MAX_PHOTOS;
  const closed = useCallback(() => {
    next.current = 'add';
    setAdding(false);
  }, []);

  useEffect(() => {
    const to = next.current;
    if (to === null) return;
    next.current = null;
    const rows = root.current!.querySelectorAll<HTMLElement>('[data-testid="photo-remove"]');
    const add = root.current!.querySelector<HTMLElement>('[data-testid="photo-add"]');
    (to === 'add' ? (add ?? rows[rows.length - 1]) : (rows[Math.min(to, rows.length - 1)] ?? add))?.focus();
  });

  const small = 'pressable tap inline-flex items-center gap-1.5 rounded-full px-2.5 text-small font-medium disabled:opacity-50';
  return (
    <section ref={root} aria-labelledby={photos.length > 0 ? id : undefined} className="flex flex-col gap-2.5" data-testid="post-photos">
      {photos.length > 0 && (
        <>
          <div className="flex items-end justify-between gap-3 text-small">
            <h3 id={id} className="font-semibold text-fg">
              {t('compose.photo.title')}
            </h3>
            <span className="num text-muted" data-testid="photo-count">
              {formatCount(photos.length, lang)}/{formatCount(MAX_PHOTOS, lang)}
            </span>
          </div>
          <ul className="flex flex-col gap-2.5">
            {photos.map((one, i) => {
              const { id: photo, picture, tag } = one;
              const n = i + 1;
              return (
                <li key={photo} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2" data-testid="photo-row">
                  <Picture
                    picture={picture}
                    alt={t('compose.photo.nth', { n })}
                    className={cn('h-full max-h-26 min-h-22 w-22 rounded-xl bg-surface-2 object-cover', photo === refused && 'outline-3 outline-st-overdue')}
                  />
                  <div className="flex min-w-0 flex-col gap-1">
                    {ofWork && (
                      <div role="group" aria-label={t('compose.photo.when', { n })} className="grid grid-cols-3 gap-0.5 rounded-full bg-surface-2 p-0.5">
                        {PHOTO_TAGS.map((when) => (
                          <button
                            key={when}
                            type="button"
                            disabled={still}
                            aria-pressed={tag === when}
                            // The same again takes the mark off.
                            onClick={() => draft.mark(photo, tag === when ? null : when)}
                            className={cn('pressable min-h-11 rounded-full px-1 text-center text-small font-medium', tag === when ? 'bg-surface text-fg shadow-[0_0_0_1.5px_var(--accent)]' : 'text-muted')}
                            data-testid={`photo-${when}`}
                          >
                            {t(`compose.photo.${when}`)}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap">
                      <button
                        type="button"
                        disabled={still}
                        aria-label={t('compose.photo.blur.nth', { n })}
                        aria-haspopup="dialog"
                        onPointerDown={preloadBlurEditor}
                        onClick={() => setBlurring({ photo: one, n })}
                        className={cn(small, 'text-accent')}
                        data-testid="photo-blur"
                      >
                        <Contrast aria-hidden className="size-4 flex-none" />
                        {t('compose.photo.blur')}
                      </button>
                      <button
                        type="button"
                        disabled={still}
                        aria-label={t('compose.photo.remove.nth', { n })}
                        onClick={() => {
                          next.current = i;
                          draft.remove(photo);
                        }}
                        className={cn(small, 'text-fg')}
                        data-testid="photo-remove"
                      >
                        <Trash2 aria-hidden className="size-4 flex-none text-muted" />
                        {t('compose.photo.remove')}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p role="status" className="text-small text-fg empty:absolute" data-testid="photos-gone">
        {gone ? t(`compose.photo.gone.${gone}`) : ''}
      </p>
      {!full && !adding && (
        <button type="button" disabled={still} onPointerDown={preloadPostCamera} onClick={() => setAdding(true)} className={buttonClass('outline', 'w-full')} data-testid="photo-add">
          <ImagePlus aria-hidden className="size-5" />
          {t('compose.photo.add')}
        </button>
      )}
      {adding && (
        <PostCameraLazy
          draft={draft}
          photos={photos}
          limits={limits}
          off={still}
          stillIn={stillIn}
          onClose={closed}
        />
      )}
      {blurring && (
        <BlurEditorLazy
          title={t('compose.photo.blur.nth', { n: blurring.n })}
          leave={photos.every((photo) => photo.id !== blurring.photo.id)}
          picture={blurring.photo.picture}
          {...(blurring.photo.photoId
            ? { mode: 'sent', onDone: (picture, marks) => draft.blurSent(blurring.photo.id, picture, (id, by) => blurPhoto({ id, by }, marks, lang)) }
            : { mode: 'phone', unheard: blurring.photo.unheard, onDone: (picture) => draft.blur(blurring.photo.id, picture) })}
          onClose={() => setBlurring(null)}
        />
      )}
    </section>
  );
}
