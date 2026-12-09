'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { mediaPath } from '@/lib/contrib/paths';
import type { PhotoTag } from '@/lib/contrib/rules';
import { formatDate } from '@/lib/format';

export interface GalleryPhoto {
  mediaId: string;
  tag: PhotoTag;
  width: number;
  height: number;
  thumbWidth: number;
  thumbHeight: number;
  capturedAt: string | null;
}

/**
 * Approved photos of a work: a grid of small copies (480 px), each opening the full one (1,600 px)
 * in a dialog with its tag and the day it was taken. The dialog is the browser's own <dialog>:
 * Escape closes it, focus returns to the photo that opened it.
 */
export function PhotoGallery({ photos }: { photos: GalleryPhoto[] }) {
  const { lang, t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open !== null && !d.open) d.showModal();
    if (open === null && d.open) d.close();
  }, [open]);

  const show = (i: number) => setOpen((i + photos.length) % photos.length);
  const current = open === null ? null : photos[open];

  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="citizen-photos">
        {photos.map((p, i) => (
          <li key={p.mediaId}>
            <button
              type="button"
              onClick={(e) => {
                opener.current = e.currentTarget;
                setOpen(i);
              }}
              className="group relative block w-full overflow-hidden rounded-xl bg-surface-2 focus-visible:outline-2"
              aria-label={`${t('contrib.media.open')}: ${t('contrib.media.photoAlt', { tag: t(`contrib.tag.${p.tag}`), n: i + 1 })}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- already a sized WebP served with a year's cache */}
              <img
                src={mediaPath(p.mediaId, 'thumb')}
                alt=""
                width={p.thumbWidth}
                height={p.thumbHeight}
                loading="lazy"
                decoding="async"
                className="aspect-[4/3] w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
              <span className="absolute bottom-1.5 left-1.5 rounded-full bg-fg/80 px-2 py-0.5 text-caption font-medium text-bg">{t(`contrib.tag.${p.tag}`)}</span>
            </button>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        onClose={() => {
          setOpen(null);
          opener.current?.focus();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(null);
        }}
        aria-label={current ? t('contrib.media.photoAlt', { tag: t(`contrib.tag.${current.tag}`), n: (open ?? 0) + 1 }) : undefined}
        className="m-auto max-h-[100dvh] w-full max-w-4xl bg-transparent p-0 backdrop:bg-black/80"
        data-testid="photo-dialog"
      >
        {current && (
          <figure className="relative flex max-h-[100dvh] flex-col">
            {/* eslint-disable-next-line @next/next/no-img-element -- the stored 1,600 px WebP */}
            <img
              src={mediaPath(current.mediaId)}
              alt={t('contrib.media.photoAlt', { tag: t(`contrib.tag.${current.tag}`), n: (open ?? 0) + 1 })}
              width={current.width}
              height={current.height}
              className="max-h-[calc(100dvh-4.5rem)] w-full object-contain"
            />
            <figcaption className="flex min-h-[4.5rem] items-center justify-between gap-2 px-2 text-small text-white">
              <span>
                <span className="font-medium">{t(`contrib.tag.${current.tag}`)}</span>
                {current.capturedAt && <span className="text-white/75"> · {t('contrib.media.taken', { date: formatDate(current.capturedAt, lang) })}</span>}
              </span>
              <span className="flex gap-1">
                {photos.length > 1 && (
                  <>
                    <DialogButton label={t('contrib.media.prev')} onClick={() => show((open ?? 0) - 1)}>
                      <ChevronLeft aria-hidden className="size-5" />
                    </DialogButton>
                    <DialogButton label={t('contrib.media.next')} onClick={() => show((open ?? 0) + 1)}>
                      <ChevronRight aria-hidden className="size-5" />
                    </DialogButton>
                  </>
                )}
                <DialogButton label={t('contrib.media.close')} onClick={() => setOpen(null)} autoFocus>
                  <X aria-hidden className="size-5" />
                </DialogButton>
              </span>
            </figcaption>
          </figure>
        )}
      </dialog>
    </>
  );
}

function DialogButton({ label, onClick, children, autoFocus }: { label: string; onClick: () => void; children: React.ReactNode; autoFocus?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      autoFocus={autoFocus}
      className={cn('pressable flex size-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20')}
    >
      {children}
    </button>
  );
}
