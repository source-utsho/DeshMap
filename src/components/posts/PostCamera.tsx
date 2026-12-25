'use client';

// The camera of the post sheet (docs/specs/network-3-posts, C9 to C11). First a card in the sheet, under
// the words: what a photo needs and what goes with it, before the phone is asked for anything; and when
// there is no camera, why. The words box above it stays as it is. Then, with a good position, a sheet of
// its own with the live picture: the shutter works while the newest position is good, and one line says
// what it waits for. What is on and off, and when, is post-cam.ts. Nothing is sent from here.

import { Camera, Eye, LoaderCircle, MapPin } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { grabFrame } from '@/components/camera/shutter';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { MAX_PHOTOS } from '@/lib/contrib/rules';
import { formatCount, formatNumber } from '@/lib/format';
import type { Translator } from '@/lib/i18n';
import type { Lang } from '@/lib/i18n/lang';
import type { PhotoLimits } from '@/lib/posts/types';
import { waitsFor, type TimedPosition } from './photo-fix';
import { PhotoDialog, useFrame } from './PhotoDialog';
import { PostCam, type CamState } from './post-cam';
import type { PostCameraProps } from './PostCameraLazy';
import { Picture } from './Picture';

/** "± 5.4 km". How far off a position may be is never made to look better than it is. */
function roughly(metres: number, lang: Lang, t: Translator): string {
  if (metres < 1000) return t('compose.camera.m', { n: formatNumber(Math.ceil(metres / 10) * 10, lang) });
  return t('compose.camera.km', { n: formatNumber(Math.ceil(metres / 100) / 10, lang, { maxDecimals: 1 }) });
}
const sizes = (position: TimedPosition | null, limits: PhotoLimits, lang: Lang, t: Translator) => ({
  distance: roughly(position?.accuracy ?? 0, lang, t),
  limit: roughly(limits.maxAccuracyM, lang, t),
});

/** Where the phone is with the position and the camera, in one line. */
function underWay({ at, position }: CamState, now: number, limits: PhotoLimits, lang: Lang, t: Translator): string {
  if (at === 'off') return '';
  if (at === 'camera') return t('compose.camera.starting');
  const wait = waitsFor(position, now, limits);
  if (wait === 'rough') return t('compose.camera.wait.rough', sizes(position, limits, lang, t));
  if (at === 'position') return t('compose.camera.looking');
  if (wait === 'old') return t('compose.camera.wait.old', { n: limits.maxAgeSec });
  return wait === 'outside' ? t('compose.camera.wait.outside') : '';
}

export function PostCamera({ draft, photos, limits, off, stillIn, onClose }: PostCameraProps) {
  const { t, lang } = useI18n();
  const id = useId();
  const [cam] = useState(() => new PostCam(limits, stillIn));
  const state = useSyncExternalStore(cam.subscribe, cam.get, cam.get);
  const now = useNow(state.at !== 'off');
  /** The camera's own sheet stands until it has closed, also when the camera went off by itself. */
  const [view, setView] = useState(false);
  if (state.shown && !view) setView(true);
  const byMember = useRef(false);
  useEffect(() => () => cam.stop(), [cam]);
  // The camera's sheet closes first, with its history entry.
  useEffect(() => {
    if (!off) return;
    cam.stop();
    if (!view) onClose();
  }, [off, view, cam, onClose]);

  const { trouble } = state;
  const busy = state.at !== 'off';
  const card = useRef<HTMLDivElement>(null);
  // The line that says why has pushed "Try again" out of sight.
  useEffect(() => {
    if (trouble) card.current?.scrollIntoView({ block: 'nearest' });
  }, [trouble]);
  return (
    <div ref={card} className="flex scroll-mb-2 flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3" data-testid="cam-card">
      <ul id={id} className="flex flex-col gap-2 text-small text-fg">
        <li className="flex gap-2">
          <MapPin aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
          <span data-testid="cam-rule">{t('compose.camera.rule')}</span>
        </li>
        <li className="flex gap-2">
          <Eye aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
          <span data-testid="cam-sent">{t('compose.camera.sent')}</span>
        </li>
        <li className="flex gap-2">
          <Camera aria-hidden className="mt-0.5 size-4 flex-none text-muted" />
          <span data-testid="cam-live">{t('compose.camera.live')}</span>
        </li>
      </ul>
      <p role="alert" className="text-small font-medium text-st-overdue empty:absolute" data-testid="cam-trouble">
        {trouble ? t(`compose.camera.no.${trouble}`, sizes(state.position, limits, lang, t)) : ''}
      </p>
      <p role="status" className="text-small text-fg empty:absolute" data-testid="cam-status">
        {view ? '' : underWay(state, now, limits, lang, t)}
      </p>
      <OpenButton describedBy={id} busy={busy} label={trouble ? t('common.action.retry') : t('compose.camera.open')} onOpen={() => cam.open()} />
      {view && (
        <PhotoDialog
          name="cam"
          title={t('compose.camera.title')}
          leave={!state.shown}
          onShut={() => {
            byMember.current = cam.get().shown;
            if (byMember.current) cam.stop();
          }}
          onClose={() => {
            setView(false);
            if (byMember.current) onClose();
          }}
        >
          <Live cam={cam} state={state} now={now} draft={draft} photos={photos} limits={limits} />
        </PhotoDialog>
      )}
    </div>
  );
}

/** It gets the focus as the card opens: what it does is told by the lines above it. */
function OpenButton({ describedBy, busy, label, onOpen }: { describedBy: string; busy: boolean; label: string; onOpen: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  return (
    <button
      ref={button}
      type="button"
      aria-describedby={describedBy}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      onClick={busy ? undefined : onOpen}
      className={buttonClass('primary', 'w-full aria-disabled:opacity-60')}
      data-testid="cam-open"
    >
      {busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : <Camera aria-hidden className="size-5" />}
      {label}
    </button>
  );
}

interface LiveProps extends Pick<PostCameraProps, 'draft' | 'photos' | 'limits'> {
  cam: PostCam;
  state: CamState;
  now: number;
}

function Live({ cam, state, now, draft, photos, limits }: LiveProps) {
  const { t, lang } = useI18n();
  const { close } = useFrame();
  const video = useRef<HTMLVideoElement>(null);
  const [taking, setTaking] = useState(false);
  /** The picture of which something is to be seen already. */
  const [seen, setSeen] = useState<MediaStream | null>(null);
  const { picture } = state;

  useEffect(() => {
    const screen = video.current;
    if (!screen) return;
    screen.srcObject = picture;
    if (picture) void screen.play().catch(() => {});
    return () => {
      screen.srcObject = null;
    };
  }, [picture]);

  const full = photos.length >= MAX_PHOTOS;
  const live = state.at === 'on' && seen === picture;
  const ready = live && !full && !taking && waitsFor(state.position, now, limits) === null;
  const line = full
    ? t('compose.camera.full', { n: photos.length })
    : underWay(live || state.at === 'position' ? state : { ...state, at: 'camera' }, now, limits, lang, t) || (photos.length > 0 ? t('compose.camera.taken', { n: photos.length, total: MAX_PHOTOS }) : t('compose.camera.ready', { n: MAX_PHOTOS }));

  const take = async () => {
    // As it is at this moment: the screen may be a second behind.
    const { position } = cam.get();
    const takenAt = Date.now();
    if (!ready || !position || waitsFor(position, takenAt, limits) !== null) return;
    setTaking(true);
    const shot = await grabFrame(video.current!);
    setTaking(false);
    if (shot) draft.add({ picture: shot, position, takenAt });
  };

  const last = photos.at(-1);
  return (
    <>
      <div className="relative min-h-40 flex-1 bg-black">
        <video
          ref={video}
          playsInline
          muted
          aria-label={t('compose.camera.picture')}
          onLoadedData={() => setSeen(picture)}
          className="absolute inset-0 size-full object-contain"
          data-testid="cam-video"
        />
      </div>
      <div className="flex flex-none flex-col gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
        {/* As high as its longest line, so that the shutter does not move under the finger. */}
        <p role="status" className="flex min-h-[4.125rem] items-center justify-center text-center text-small text-fg" data-testid="cam-line">
          {line}
        </p>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="flex min-w-0 items-center gap-2">
            {last && <Picture key={last.id} picture={last.picture} alt={t('compose.photo.nth', { n: photos.length })} className="size-14 flex-none rounded-xl object-cover" />}
            <span aria-hidden className="num text-small text-muted" data-testid="cam-count">
              {formatCount(photos.length, lang)}/{formatCount(MAX_PHOTOS, lang)}
            </span>
          </div>
          <button
            type="button"
            aria-label={t('compose.camera.shutter')}
            aria-disabled={!ready || undefined}
            aria-busy={taking || undefined}
            onClick={() => void take()}
            className="pressable size-18 rounded-full border-4 border-accent bg-surface p-1 aria-disabled:opacity-35"
            data-testid="cam-shutter"
          >
            <span aria-hidden className="block size-full rounded-full bg-accent" />
          </button>
          <button type="button" onClick={close} className={buttonClass(full ? 'primary' : 'soft', 'justify-self-end')} data-testid="cam-done">
            {t('compose.camera.done')}
          </button>
        </div>
      </div>
    </>
  );
}

/** The phone's time, each second while `on`: a position gets old by itself. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [on]);
  return now;
}
