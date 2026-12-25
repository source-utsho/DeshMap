'use client';

// The shutter of the camera view while people's posts are on (docs/specs/network-3-posts, C1, C10, C11,
// C15): a member's photo, with the position and the time of its moment, and then the post sheet, which asks
// which work it is of (../capture/WhichWork.tsx). A visitor's tap opens the Join sheet, and takes no photo:
// on the way to Facebook the page is left, and a picture in memory would be gone. So does the tap of a
// member who was signed out meanwhile: who is signed in is asked each time the camera comes on.
//
// The view itself stays open to everybody, with no position. The shutter alone waits for one, and a line
// over it says what it waits for. What was taken stays in the draft while the pane is there: "Finish your
// post" leads back to it, and the next photo joins it.

import { LoaderCircle } from 'lucide-react';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { ComposeWords } from '@/components/posts/ComposeWords';
import { waitLine } from '@/components/posts/cam-line';
import { FinishButton } from '@/components/posts/FinishButton';
import { focusBack, useMemberAction } from '@/components/posts/member-action';
import { waitsFor } from '@/components/posts/photo-fix';
import { PostDraft } from '@/components/posts/post-draft';
import { PostSheetLazy, preloadPostSheet } from '@/components/posts/PostSheetLazy';
import { useReader, type Reader } from '@/components/posts/reader';
import { useNow } from '@/components/posts/use-now';
import { MAX_PHOTOS } from '@/lib/contrib/rules';
import type { CameraReturnProps, PostShutterProps } from './PostShutterLazy';
import { grabFrame } from './shutter';

export function PostShutter(props: PostShutterProps) {
  return (
    <ComposeWords>
      <Shutter {...props} />
    </ComposeWords>
  );
}

const PHOTO_FIRST = {};
/** This holds the draft itself. */
const heldHere = () => {};
const preload = () => preloadPostSheet(undefined, true);

/** Whether they are signed in still, and are the same one: asked before the sheet asks for a name. */
function WhoIsIn({ draft, onHeard }: { draft: PostDraft; onHeard: (at: Reader['at']) => void }) {
  const { reader } = useReader((by) => draft.readBy(by));
  useEffect(() => onHeard(reader.at), [reader.at, onHeard]);
  return null;
}

function Shutter({ posts, on, video, position, trouble, label, hint, before, after, onHold, onAgain }: PostShutterProps) {
  const { t, lang } = useI18n();
  const id = useId();
  const { member, limits } = posts;
  const [draft] = useState(() => new PostDraft(member));
  useEffect(() => draft.drawnFor(member), [draft, member]);
  const { photos, words, sending, known } = useSyncExternalStore(draft.subscribe, draft.get, draft.get);
  const begun = photos.length > 0 || words.trim() !== '';
  const [open, setOpen] = useState(false);
  const [taking, setTaking] = useState(false);
  const [joined, setJoined] = useState(false);
  const [heard, setHeard] = useState<Reader['at']>('asked');
  /** Asked once more. */
  const [turn, setTurn] = useState(0);
  /** A member, said the page; nobody, says the server now. */
  const out = heard === 'signedOut';
  /** Somebody else than the page was drawn for, and nobody can say who (DraftState.known). */
  const nameless = !known && heard === 'failed';
  const { opener, busy, reach, tap, signIn, joinSheet } = useMemberAction({
    member: member !== null,
    intent: 'post',
    lead: posts.lead,
    // Signed in just now. No photo is taken by itself; what was taken before is still here.
    run: () => (begun ? setOpen(true) : setJoined(true)),
    preload,
  });

  const held = open || joinSheet !== null;
  useEffect(() => {
    onHold(held);
    return () => onHold(false);
  }, [held, onHold]);

  const now = useNow(on);
  const full = photos.length >= MAX_PHOTOS;
  const wait = waitsFor(position, now, limits);
  const ready = on && !taking && !busy && (!member || out || (known && !full && !sending && !trouble && wait === null));
  const why = (): string => {
    if (!on || !member) return '';
    if (out) return t('compose.sheet.signedOut');
    if (sending) return t('compose.sheet.sending');
    if (full) return t('compose.camera.full', { n: photos.length });
    if (nameless) return t('compose.sheet.nameless');
    if (trouble) return t(trouble === 'denied' ? 'compose.camera.no.refused' : 'compose.camera.no.nowhere');
    return waitLine(wait, position, limits, lang, t) || (joined ? t('compose.shot.joined') : '');
  };
  const line = why();

  const take = async () => {
    const takenAt = Date.now(); // The screen may be a second behind.
    const screen = video.current;
    if (!screen || !position || waitsFor(position, takenAt, limits) !== null) return;
    setTaking(true);
    const picture = await grabFrame(screen).catch(() => null);
    setTaking(false);
    if (!picture || !draft.add({ picture, position, takenAt })) return;
    setJoined(false);
    setOpen(true);
  };

  return (
    <>
      {member && on && <WhoIsIn key={turn} draft={draft} onHeard={setHeard} />}
      <div className={line ? 'flex flex-col gap-2 rounded-card border border-line bg-surface p-2.5 shadow-[var(--float-shadow)]' : 'absolute'}>
        <p id={`${id}-line`} role="status" className="text-small text-fg" data-testid="shot-line">
          {line}
        </p>
        {(out || nameless || trouble) && member && on && (
          <button type="button" onClick={out ? signIn : nameless ? () => setTurn((n) => n + 1) : onAgain} className="pressable min-h-11 self-start rounded-full border border-line px-4 text-small font-medium text-fg" data-testid={out ? 'shot-sign-in' : 'shot-again'}>
            {t(out ? 'compose.sheet.signIn' : 'common.action.retry')}
          </button>
        )}
      </div>
      {begun && !open && <FinishButton photos={photos} onClick={() => setOpen(true)} />}
      <div className="flex items-center justify-between">
        {before}
        {/* The one primary action. It keeps the focus while it waits, which a disabled button would lose. */}
        <button
          ref={opener}
          type="button"
          onPointerDown={reach}
          onClick={ready ? () => void (!member ? tap() : out ? signIn() : take()) : undefined}
          aria-disabled={!ready || undefined}
          aria-busy={taking || busy || undefined}
          aria-label={label}
          aria-describedby={hint ? `${id}-line ${id}-hint` : `${id}-line`}
          title={hint ?? undefined}
          className="pressable flex size-16 items-center justify-center rounded-full border-4 border-white bg-black/70 shadow-[var(--float-shadow)] aria-disabled:border-white/60 aria-disabled:bg-black/50"
          data-testid="camera-shutter"
        >
          {busy ? <LoaderCircle aria-hidden className="dm-spinner size-6 text-white" /> : <span className={`size-11 rounded-full ${ready ? 'bg-white' : 'bg-white/40'}`} />}
          {hint && (
            <span id={`${id}-hint`} className="sr-only" data-testid="camera-shutter-hint">
              {hint}
            </span>
          )}
        </button>
        {after}
      </div>
      {joinSheet}
      {open && (
        <PostSheetLazy
          title={posts.label}
          photoFirst={PHOTO_FIRST}
          draft={draft}
          onDraft={heldHere}
          limits={limits}
          onSignIn={signIn}
          onClose={() => {
            setOpen(false);
            focusBack(opener.current);
          }}
        />
      )}
    </>
  );
}

/** On the pane's start card: whoever tapped the shutter and signed in on Facebook comes back here, for the page was loaded anew. */
export function CameraReturn(props: CameraReturnProps) {
  return (
    <ComposeWords>
      <Return {...props} />
    </ComposeWords>
  );
}

function Return({ posts, onJoined }: CameraReturnProps) {
  const { t } = useI18n();
  const [joined, setJoined] = useState(false);
  const { joinSheet } = useMemberAction({
    member: posts.member !== null,
    intent: 'post',
    lead: posts.lead,
    run: () => {
      setJoined(true);
      onJoined();
    },
  });
  return (
    <>
      <p role="status" className="text-small font-medium text-fg empty:absolute" data-testid="shot-joined">
        {joined ? t('compose.shot.joined') : ''}
      </p>
      {joinSheet}
    </>
  );
}
