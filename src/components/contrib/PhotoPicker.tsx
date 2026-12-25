'use client';

import { Camera, CircleAlert, CircleCheck, ImagePlus, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { fileImageType, fitForUpload, uploadPhoto } from '@/lib/contrib/client';
import { MAX_PHOTOS, PHOTO_TAGS, type PhotoTag } from '@/lib/contrib/rules';
import { ACCEPTED_IMAGE_TYPES } from '@/lib/contrib/sniff';

/** What can go wrong with one photo, in words without placeholders. */
export type UploadProblemKey =
  | 'contrib.photos.notImage'
  | 'contrib.photos.tooSmall'
  | 'contrib.photos.tooBig'
  | 'contrib.photos.unreadable'
  | 'contrib.photos.tooNarrow'
  | 'contrib.photos.busy'
  | 'contrib.error.rate_limited'
  | 'contrib.error.too_many_unsent'
  | 'contrib.page.blocked'
  | 'contrib.error.offline'
  | 'contrib.error.closed'
  | 'contrib.error.generic';

export interface PickedPhoto {
  key: string;
  preview: string;
  tag: PhotoTag;
  status: 'uploading' | 'ready' | 'failed';
  progress: number;
  mediaId: string | null;
  problem: UploadProblemKey | null;
  file: File;
}

export interface PhotoPickerProps {
  photos: PickedPhoto[];
  setPhotos: (update: (photos: PickedPhoto[]) => PickedPhoto[]) => void;
  defaultTag: PhotoTag;
  onError: (message: string) => void;
}

const ACCEPT = ACCEPTED_IMAGE_TYPES.join(',');

/** The words for an upload refused by the server (problem `type` of /api/media). */
export function uploadProblem(code: string): UploadProblemKey {
  if (code === 'not_an_image') return 'contrib.photos.notImage';
  if (code === 'too_small') return 'contrib.photos.tooSmall';
  if (code === 'too_big' || code === 'payload_too_large' || code === 'too_many_pixels') return 'contrib.photos.tooBig';
  if (code === 'unreadable') return 'contrib.photos.unreadable';
  if (code === 'too_narrow') return 'contrib.photos.tooNarrow';
  if (code === 'busy') return 'contrib.photos.busy';
  if (code === 'rate_limited') return 'contrib.error.rate_limited';
  if (code === 'too_many_unsent') return 'contrib.error.too_many_unsent';
  if (code === 'blocked') return 'contrib.page.blocked';
  if (code === 'offline') return 'contrib.error.offline';
  if (code === 'closed') return 'contrib.error.closed';
  return 'contrib.error.generic';
}

/**
 * Up to four photos, from the camera or the gallery. Each one starts uploading the moment it is
 * chosen (one request per photo, with its own progress and retry: a slow connection loses at
 * most one photo, never the set), shows a preview from the phone itself, and gets a before /
 * during / after tag, preset from the work's stage.
 */
export function PhotoPicker({ photos, setPhotos, defaultTag, onError }: PhotoPickerProps) {
  const { t } = useI18n();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  const previews = useRef(new Set<string>());

  useEffect(() => {
    const urls = previews.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  const update = (key: string, patch: Partial<PickedPhoto>) => setPhotos((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  // One upload at a time. Two at once would only share a slow connection; and the first request of
  // a new visitor is what gives the device its identity, so parallel first uploads would each get
  // a different one and the set could not be sent.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const upload = (key: string, file: File) => {
    update(key, { status: 'uploading', progress: 0, problem: null });
    queue.current = queue.current.then(async () => {
      let body: Blob;
      try {
        body = await fitForUpload(file);
      } catch {
        return update(key, { status: 'failed', problem: 'contrib.photos.unreadable' });
      }
      const result = await uploadPhoto(body, (progress) => update(key, { progress }));
      if (result.ok) update(key, { status: 'ready', progress: 100, mediaId: result.data.mediaId });
      else update(key, { status: 'failed', problem: uploadProblem(result.code) });
    });
  };

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_PHOTOS - photos.length;
    const chosen = [...files];
    if (chosen.length > room) onError(t('contrib.photos.max'));
    for (const file of chosen.slice(0, Math.max(0, room))) {
      if (!(await fileImageType(file))) {
        onError(t('contrib.photos.notImage'));
        continue;
      }
      const key = String(nextKey.current++);
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      setPhotos((list) => [...list, { key, preview, tag: defaultTag, status: 'uploading', progress: 0, mediaId: null, problem: null, file }]);
      void upload(key, file);
    }
  };

  const remove = (photo: PickedPhoto) => {
    URL.revokeObjectURL(photo.preview);
    previews.current.delete(photo.preview);
    setPhotos((list) => list.filter((p) => p.key !== photo.key));
  };

  const full = photos.length >= MAX_PHOTOS;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={full}
          onClick={() => camera.current?.click()}
          className="pressable flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl bg-accent px-3 py-3 text-body font-medium text-on-accent hover:brightness-110 disabled:opacity-50"
          data-testid="photo-take"
        >
          <Camera aria-hidden className="size-6" />
          {t('contrib.photos.take')}
        </button>
        <button
          type="button"
          disabled={full}
          onClick={() => gallery.current?.click()}
          className="pressable flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-surface px-3 py-3 text-body font-medium text-fg hover:bg-surface-2 disabled:opacity-50"
          data-testid="photo-pick"
        >
          <ImagePlus aria-hidden className="size-6" />
          {t('contrib.photos.pick')}
        </button>
        {/* The camera opens straight away on a phone; the gallery takes several at once. */}
        <input ref={camera} type="file" accept={ACCEPT} capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void add(e.currentTarget.files).finally(() => (e.target.value = ''))} />
        <input
          ref={gallery}
          type="file"
          accept={ACCEPT}
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          data-testid="photo-input"
          onChange={(e) => void add(e.currentTarget.files).finally(() => (e.target.value = ''))}
        />
      </div>

      {photos.length > 0 && (
        <ul className="flex flex-col gap-3" data-testid="picked-photos">
          {photos.map((p, i) => (
            <li key={p.key} className="flex gap-3 rounded-card border border-line bg-surface p-2.5" data-testid="picked-photo" data-status={p.status}>
              <div className="relative size-24 flex-none overflow-hidden rounded-xl bg-surface-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen file (blob: URL) */}
                <img src={p.preview} alt={t('contrib.photos.alt', { n: i + 1 })} className="size-full object-cover" />
                {p.status === 'uploading' && (
                  <span className="absolute inset-x-0 bottom-0 h-1.5 bg-black/30">
                    <span className="block h-full bg-accent transition-[width] duration-200" style={{ width: `${p.progress}%` }} />
                  </span>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex min-h-6 items-center gap-1.5 text-caption" aria-live="polite">
                    {p.status === 'uploading' && <span className="text-muted">{t('contrib.photos.uploading', { pct: p.progress })}</span>}
                    {p.status === 'ready' && (
                      <span className="inline-flex items-center gap-1 text-fg">
                        <CircleCheck aria-hidden className="size-4 text-accent" />
                        {t('contrib.photos.ready')}
                      </span>
                    )}
                    {p.status === 'failed' && (
                      <span className="inline-flex items-center gap-1 text-fg">
                        <CircleAlert aria-hidden className="size-4 text-st-overdue" />
                        {p.problem ? t(p.problem) : t('contrib.photos.failed')}
                      </span>
                    )}
                  </p>
                  <button type="button" onClick={() => remove(p)} aria-label={t('contrib.photos.remove')} title={t('contrib.photos.remove')} className="pressable -mt-1.5 -mr-1.5 flex size-11 flex-none items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg">
                    <X aria-hidden className="size-5" />
                  </button>
                </div>
                <fieldset>
                  <legend className="mb-1 text-caption text-muted">{t('contrib.photos.tag')}</legend>
                  <div className="grid grid-cols-3 gap-1 rounded-full bg-surface-2 p-1">
                    {PHOTO_TAGS.map((tag) => (
                      <label key={tag} className={cn('pressable flex h-9 cursor-pointer items-center justify-center rounded-full px-1 text-center text-caption leading-tight font-medium', p.tag === tag ? 'bg-surface text-fg shadow-[0_0_0_1px_var(--line)]' : 'text-muted hover:text-fg')}>
                        <input type="radio" name={`tag-${p.key}`} value={tag} checked={p.tag === tag} onChange={() => update(p.key, { tag })} className="sr-only" />
                        <span aria-hidden>{t(`contrib.tag.short.${tag}`)}</span>
                        <span className="sr-only">{t(`contrib.tag.${tag}`)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                {p.status === 'failed' && p.problem !== 'contrib.photos.notImage' && p.problem !== 'contrib.photos.tooSmall' && (
                  <button type="button" onClick={() => void upload(p.key, p.file)} className="pressable inline-flex h-9 items-center gap-1.5 self-start rounded-full px-3 text-small font-medium text-accent hover:bg-accent-soft">
                    <RotateCcw aria-hidden className="size-4" />
                    {t('contrib.photos.retry')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
