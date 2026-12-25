'use client';

// A member blurs parts of a photo of their own (docs/specs/network-3-posts, C17, ruling 12), in the sheet
// of BlurEditorLazy.tsx. A finger drawn over the photo marks a part, a tap on a mark takes it away, and the
// photo shows each part blurred at once, as it will be: the same squares and cells as on the server
// (./blur-canvas.ts). Without a finger: "Add a part", then the arrow keys, plus and minus.
//
// Before a photo is in a post the new picture is made here, from what is on screen, and the clear one goes
// from memory with this sheet. Of a photo that the server has, in a post or since a first try to make one,
// the marks go there, and it destroys the clear picture.

import { LoaderCircle, Plus, Undo2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { SAID } from '@/components/join/join-client';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { Button, buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { useToast } from '@/components/ui/Toast';
import { compose as composeBn } from '@/lib/i18n/messages/bn/compose';
import { compose as composeEn } from '@/lib/i18n/messages/en/compose';
import { MAX_MARKS, type BlurRect } from '@/lib/posts/blur-cells';
import { drawBlurred, markBetween, middleMark, moved, readPicture, resized, type Size, type Spot } from './blur-canvas';
import type { BlurProblem } from './blur-photo';
import type { BlurPartProps } from './BlurEditorLazy';

const WORDS = { bn: { compose: composeBn }, en: { compose: composeEn } };

export function BlurEditor(props: BlurPartProps) {
  const { lang } = useI18n();
  return (
    <I18nProvider lang={lang} messages={WORDS[lang]}>
      <Editor {...props} />
    </I18nProvider>
  );
}

/** A finger that comes down and goes up within so many pixels has tapped. */
const TAP = 8;
/** White beside black: it is seen on every photo. */
const FRAME = 'absolute rounded-lg shadow-[inset_0_0_0_2px_#fff,inset_0_0_0_3.5px_rgb(0_0_0/0.7)]';

const place = ({ x, y, w, h }: BlurRect): CSSProperties => ({ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });

/** What becomes of the clear picture, above the button. Never better than it is: a try without an answer may have made it public. */
const FATE = { server: 'compose.blur.forGood', sent: 'compose.blur.wasSent', unheard: 'compose.blur.unheard', phone: 'compose.blur.onPhone' } as const;

/** The picture as it is on screen, as a new JPEG with nothing else in it; null when the phone makes none. */
const jpegOf = (canvas: HTMLCanvasElement) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));

function Editor(props: BlurPartProps) {
  const { picture, mode, close, hold } = props;
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const keys = useId();
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const add = useRef<HTMLButtonElement>(null);

  const [clear, setClear] = useState<ImageData | null>(null);
  const [missing, setMissing] = useState(false);
  const [tries, setTries] = useState(0);
  const [marks, setMarks] = useState<readonly BlurRect[]>([]);
  const [draft, setDraft] = useState<BlurRect | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<BlurProblem | null>(null);
  const full = marks.length >= MAX_MARKS;

  useEffect(() => {
    let live = true;
    readPicture(picture).then(
      (pixels) => live && setClear(pixels),
      () => live && setMissing(true),
    );
    return () => {
      live = false;
    };
  }, [picture, tries]);

  useLayoutEffect(() => {
    if (canvas.current && clear) drawBlurred(canvas.current, clear, marks);
  }, [clear, marks]);

  /* ───────────── the marks ───────────── */

  /** The mark that gets the focus once it is drawn: the new one, or the one after a mark that went. */
  const focus = useRef<number | null>(null);
  useEffect(() => {
    if (focus.current === null) return;
    const all = area.current?.querySelectorAll<HTMLElement>('button') ?? [];
    (all[Math.min(focus.current, all.length - 1)] ?? add.current)?.focus({ preventScroll: true });
    focus.current = null;
  }, [marks]);

  const change = (next: readonly BlurRect[]) => {
    setProblem(null);
    setMarks(next);
  };
  const put = (mark: BlurRect | null) => {
    if (mark && !full) change([...marks, mark]);
  };
  const remove = (i: number) => {
    if (busy) return;
    focus.current = i;
    change(marks.filter((_, n) => n !== i));
  };

  const size = (): Size => area.current!.getBoundingClientRect();
  const spot = (event: MouseEvent | PointerEvent): Spot => {
    const { left, top } = area.current!.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };

  const press = useRef<{ id: number; from: Spot; drawn: boolean } | null>(null);
  /** The click that ends a drag asks for nothing. */
  const swallow = useRef(false);
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (busy || press.current || !event.isPrimary || event.button > 0) return;
    press.current = { id: event.pointerId, from: spot(event), drawn: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const now = press.current;
    if (!clear || now?.id !== event.pointerId) return;
    const to = spot(event);
    if (!now.drawn) {
      if (Math.hypot(to.x - now.from.x, to.y - now.from.y) < TAP) return;
      now.drawn = true;
      // Only now: until here it may be a tap on a mark, which is that button's own.
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (!full) setDraft(markBetween(now.from, to, size(), clear));
  };
  const onPointerEnd = (event: PointerEvent<HTMLElement>) => {
    const now = press.current;
    if (!clear || now?.id !== event.pointerId) return;
    press.current = null;
    setDraft(null);
    if (!now.drawn) return;
    swallow.current = true;
    setTimeout(() => (swallow.current = false), 0);
    if (event.type === 'pointerup') put(markBetween(now.from, spot(event), size(), clear));
  };
  const onTap = (event: MouseEvent<HTMLElement>) => {
    if (swallow.current || busy || !clear || event.target !== event.currentTarget) return;
    put(markBetween(spot(event), spot(event), size(), clear));
  };

  const onKey = (event: KeyboardEvent, i: number) => {
    if (!clear || busy || event.ctrlKey || event.metaKey || event.altKey) return;
    const mark = marks[i]!;
    const next = {
      ArrowLeft: () => moved(mark, -1, 0, clear),
      ArrowRight: () => moved(mark, 1, 0, clear),
      ArrowUp: () => moved(mark, 0, -1, clear),
      ArrowDown: () => moved(mark, 0, 1, clear),
      '+': () => resized(mark, 1, size(), clear),
      '=': () => resized(mark, 1, size(), clear),
      '-': () => resized(mark, -1, size(), clear),
    }[event.key];
    if (next) change(marks.map((other, n) => (n === i ? next() : other)));
    else if (event.key === 'Delete' || event.key === 'Backspace') remove(i);
    else return;
    event.preventDefault();
  };

  const addOne = () => {
    if (!clear || busy || full) return;
    focus.current = marks.length;
    put(middleMark(size(), clear, marks));
  };

  /* ───────────── "Done", and "Blur these parts" ───────────── */

  /** The phone's Back closes the sheet also while the server works. */
  const here = useRef(true);
  /** What is on the page behind may be another picture by now, or gone: it is asked for again on closing. Not so under the post sheet, which shows the phone's own. */
  const stale = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      if (stale.current) router.refresh();
    };
  }, [router]);

  const act = async (): Promise<BlurProblem | null> => {
    if (props.mode === 'server') return props.onDone(marks);
    const blurred = canvas.current && (await jpegOf(canvas.current));
    if (!blurred) return { key: 'failed' };
    if (props.mode === 'sent') return props.onDone(blurred, marks);
    props.onDone(blurred);
    return null;
  };

  const finish = async () => {
    if (busy || marks.length === 0) return;
    setBusy(true);
    hold(true);
    setProblem(null);
    const answer = await act();
    if (mode === 'server' && (answer?.key === 'gone' || answer?.key === 'network')) stale.current = true;
    if (!answer) close();
    if (mode === 'server' && (!answer || !here.current)) toast(t(answer ? 'compose.blur.late' : 'compose.blur.done'), SAID);
    if (!answer || !here.current) return;
    setProblem(answer);
    setBusy(false);
    hold(false);
  };
  const retry = problem && problem.key !== 'gone' && problem.key !== 'blocked';

  return (
    <>
      {/* A box to measure by: the photo is as large as fits in it, in its own shape. */}
      <div className="grid min-h-48 flex-1 place-items-center bg-surface-2 [container-type:size]">
        {clear ? (
          <div
            ref={area}
            role="group"
            aria-label={t('compose.blur.photo')}
            className="relative cursor-crosshair touch-none select-none"
            style={{ width: `min(100cqw, calc(100cqh * ${clear.width / clear.height}))`, aspectRatio: `${clear.width} / ${clear.height}` }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onClick={onTap}
            data-testid="blur-photo"
          >
            <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
            {marks.map((mark, i) => (
              <button
                // The place in the list: the focus stays there when a mark goes, on the next one.
                key={i}
                type="button"
                aria-label={t('compose.blur.mark', { n: i + 1 })}
                aria-describedby={keys}
                className={cn(FRAME, 'focus-visible:outline-3')}
                // A small mark in a large one lies over it, so that both can be tapped.
                style={{ ...place(mark), zIndex: marks.filter((other) => other.w * other.h > mark.w * mark.h).length }}
                onClick={() => swallow.current || remove(i)}
                onKeyDown={(event) => onKey(event, i)}
                data-testid="blur-mark"
              >
                <X aria-hidden className="absolute top-1.5 right-1.5 size-5 rounded-full bg-black/70 p-0.5 text-white" />
              </button>
            ))}
            {draft && <span aria-hidden className={cn(FRAME, 'pointer-events-none z-50 bg-black/25')} style={place(draft)} data-testid="blur-draft" />}
          </div>
        ) : (
          !missing && <LoaderCircle aria-hidden className="dm-spinner size-6 text-muted" />
        )}
      </div>
      <p id={keys} hidden>
        {t('compose.blur.keys')}
      </p>

      <div className="flex flex-none flex-col gap-3 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
        <div role="alert" className="empty:absolute" data-testid="blur-missing">
          {missing && (
            <>
              <p className="text-body text-fg">{t('compose.blur.missing')}</p>
              <Button
                variant="soft"
                className="mt-2 w-full"
                onClick={() => {
                  setMissing(false);
                  setTries(tries + 1);
                }}
              >
                {t('common.action.retry')}
              </Button>
            </>
          )}
        </div>
        {!missing && <p className="text-small text-fg">{t('compose.blur.hint')}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            className="px-3! aria-disabled:opacity-50"
            icon={<Undo2 aria-hidden className="size-5" />}
            aria-disabled={busy || marks.length === 0 || undefined}
            onClick={() => busy || change(marks.slice(0, -1))}
            data-repeat
            data-testid="blur-undo"
          >
            {t('compose.blur.undo')}
          </Button>
          <Button
            ref={add}
            variant="outline"
            className="px-3! aria-disabled:opacity-50"
            icon={<Plus aria-hidden className="size-5" />}
            aria-disabled={busy || full || !clear || undefined}
            onClick={addOne}
            data-testid="blur-add"
          >
            {t('compose.blur.add')}
          </Button>
        </div>
        {/* Its line is kept free, so that the photo does not move with the first mark. */}
        <p role="status" className="-my-1 min-h-6 text-small text-muted" data-testid="blur-count">
          {marks.length > 0 && `${t('compose.blur.count', { n: marks.length })}${full ? ` ${t('compose.blur.full')}` : ''}`}
        </p>
        <div>
          <p className="mb-2 text-small text-muted" data-testid="blur-clear">
            {t(FATE[props.mode === 'phone' && props.unheard ? 'unheard' : mode])}
          </p>
          <div role="alert" className="text-small text-fg empty:absolute" data-testid="blur-problem">
            {problem && (
              <p className="mb-2 rounded-xl bg-surface-2 px-3 py-2">
                {problem.key === 'limit' ? t('compose.blur.limit', { time: problem.time }) : t(`compose.blur.${problem.key === 'another' ? 'gone' : problem.key}`)}
              </p>
            )}
            {/* In a tab of its own: the marks stay here. */}
            {problem?.key === 'signedOut' && (
              <a href="/me" target="_blank" rel="noopener" className={buttonClass('soft', 'mb-2 w-full no-underline')}>
                {t('compose.blur.signIn')}
              </a>
            )}
          </div>
          <Button
            className="w-full"
            disabled={marks.length === 0}
            aria-disabled={busy || undefined}
            icon={busy ? <LoaderCircle aria-hidden className="dm-spinner size-5" /> : undefined}
            onClick={() => void finish()}
            data-testid="blur-yes"
          >
            {t(busy ? 'compose.blur.busy' : retry ? 'common.action.retry' : mode === 'phone' ? 'compose.blur.use' : 'compose.blur.yes')}
          </Button>
        </div>
      </div>
    </>
  );
}
