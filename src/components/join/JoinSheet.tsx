'use client';

// The join sheet (network step 2, B1–B6, B13, B14, B33; PLAN §2 k; card C6). One sheet for joining
// and signing in: nobody is asked which. It opens over the screen the person is on and, when it is
// done, refreshes that screen signed in (B2).
//
//   ways ──► address ──► code ──► (signed in: done)
//                                 └► name (a new account) ──► area ──► passkey offer ──► done
//   ways ──► passkey ──► done
//
// Its own chunk (JoinSheetLazy) brings both languages' `join` words, so nothing of it is in any
// page's first load (B27). Nothing it shows tells whether an address has an account before its code
// is right (B10): the address and code steps read the same for everyone.
//
// The browser's <dialog>: focus moves in on open and back to the Join button on close; Escape and
// the phone's back button close it (one history entry of its own, as SearchOverlay). On a phone it
// sits at the bottom and rises above the keyboard (visualViewport), so the field and its button
// stay in sight.

import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { ArrowLeft, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { useToast } from '@/components/ui/Toast';
import { flushFollows, followItem, serverFollows } from '@/lib/follow/client';
import { readFollowState, updateFollowState } from '@/lib/follow/device';
import { isFollowing, reconcile, startSync } from '@/lib/follow/state';
import { join as joinBn } from '@/lib/i18n/messages/bn/join';
import { join as joinEn } from '@/lib/i18n/messages/en/join';
import { AddressStep } from './AddressStep';
import { areaProblemLine, offerProblemLine, registrationProblem, type AreaChoice } from './area-client';
import { AreaStep } from './AreaStep';
import { CodeStep } from './CodeStep';
import {
  addressKey,
  backLine,
  backOf,
  keepShown,
  lineFor,
  looksLikeEmail,
  looksLikeMobile,
  passkeyLine,
  passkeyProblem,
  post,
  SAID,
  shownFor,
  whereOf,
  type KeptCodes,
  type Line,
  type Problem,
  type Way,
} from './join-client';
import { NameStep } from './NameStep';
import { useSay } from './parts';
import { PasskeyOffer, type ChosenArea } from './PasskeyOffer';
import { WaysStep, type WaysState } from './WaysStep';

const MARK = '__deshmapJoin';
/** The second tap of a double tap on the button that opened the sheet comes within this time. */
const DOUBLE_TAP_MS = 500;
/** The server lets a new code be asked for a minute after the last (handoff 80, `wait`). */
const RESEND_MS = 60_000;

type Step =
  | { at: 'ways' }
  | { at: 'address'; way: Way }
  | { at: 'code'; way: Way; shown?: string }
  | { at: 'name' }
  // A new account only (card C7): both can be passed by, and the account is made before either.
  | { at: 'area'; welcome: string }
  | { at: 'passkey'; welcome: string; area: ChosenArea | null };

export interface JoinSheetProps {
  /** The `#join=…` fragment the address came with ("" for a tap). Card C10b fills the Facebook ones. */
  back: string;
  open?: boolean;
  /** Why the person is asked to join, over the first step: what they tapped needs a name (network step 3, C1). */
  lead?: string;
  /**
   * Where the sheet's own history entry stands (path and query); default: the page's address. What was tapped
   * rides here for Facebook (`?do=…`, src/lib/posts/intent.ts), and goes when the sheet closes.
   */
  address?: string;
  /** `signedIn`: the sheet closed with the person signed in (joined, or back in), so its host can go at once (C17 item 2). */
  onClose: (signedIn?: boolean) => void;
}

export function JoinSheet(props: JoinSheetProps) {
  const { lang } = useI18n();
  return (
    <I18nProvider lang={lang} messages={{ join: lang === 'bn' ? joinBn : joinEn }}>
      <Sheet {...props} />
    </I18nProvider>
  );
}

function Sheet({ back, lead, address: own, onClose }: JoinSheetProps) {
  const { t, lang } = useI18n();
  const say = useSay();
  const toast = useToast();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const done = useRef<(() => void) | null>(null);
  const openedAt = useRef(0);
  // Preview codes shown in this sheet by address, so a send again inside the minute still shows one.
  // Memory only: gone when the sheet closes, never in storage.
  const keptCodes = useRef<KeptCodes>(new Map());

  // Back from Facebook's yes (#join=name) the name step opens only once the server says this browser
  // holds a join proof (readWays): a crafted or stale link opens the ways (C15 item 27).
  const [step, setStep] = useState<Step>({ at: 'ways' });
  const [ways, setWays] = useState<WaysState | null>(null);
  // The sheet renders only in the browser (ssr: false), so this is read once, at once.
  const [passkey] = useState(() => browserSupportsWebAuthn());
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  // Facebook's own line (back with a no, #join=refused, …, or the button's answer) sits under the
  // Facebook button, not under the passkey (C17 m4); it waits there on the ways step.
  const [facebookLine, setFacebookLine] = useState<Line | null>(() => backLine(backOf(back)));
  const [note, setNote] = useState<string | null>(null);
  const [other, setOther] = useState<Way | null>(null);
  const [address, setAddress] = useState<Record<Way, string>>({ mobile: '', email: '' });
  const [name, setName] = useState('');
  const [again, setAgain] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);

  // Signed out meanwhile on the area step (401): no passkey offer, and closing says so (C15 item 20).
  const signedOut = useRef(false);

  const close = useCallback(() => dialog.current?.close(), []);

  /**
   * The account's list onto this device now. With changes waiting, sending them brings the server's
   * list back; with none, it is asked for (C15 item 23: a sign-in on /following with nothing followed
   * here showed the account's list only on the next visit). It is taken only onto the list the
   * request left from, so a follow made meanwhile (the area's) is never undone by an older answer.
   */
  const pullFollows = useCallback(async () => {
    if (readFollowState().pending.length > 0) {
      await flushFollows();
      return;
    }
    const before = readFollowState();
    const server = await serverFollows();
    if (server?.account && readFollowState() === before) updateFollowState((state) => reconcile(state, server.items, 0, new Date()));
  }, []);

  /**
   * Signed in, this device's follows are kept with the account from now on (B7), as FollowingView
   * would start on its next visit: what was followed here goes up, and the account's list comes
   * down, so a follow or unfollow made right after joining reaches the server.
   */
  const shareFollows = useCallback(() => {
    updateFollowState((state) => startSync(state, new Date()));
    void pullFollows();
  }, [pullFollows]);

  /** Signed in: close, then refresh the screen under the sheet so it shows the member. */
  const finish = useCallback(
    (message: string) => {
      shareFollows();
      done.current = () => {
        toast(message, SAID);
        router.refresh();
      };
      close();
    },
    [close, router, shareFollows, toast],
  );

  /** `first`: the answer when the sheet opens, which decides a `#join=name` return. */
  const readWays = useCallback(
    async (first = false) => {
      const answer = await post<{ ways: string[]; stopped: string[]; signedIn: boolean; joining?: boolean }>('/api/auth/ways', undefined, 'GET');
      const named = first && backOf(back) === 'name';
      if (!answer.ok) {
        setWays({ ways: [], stopped: [] });
        setLine(lineFor('send', answer.problem, 'email', lang));
        return;
      }
      const found = { ways: answer.data.ways, stopped: answer.data.stopped };
      if (named && answer.data.joining === true) {
        setWays(found);
        setStep({ at: 'name' });
        return;
      }
      if (answer.data.signedIn) {
        // Signed in already, back from adding Facebook with a no (taken, too_many, …): say that, not "signed in".
        const said = backLine(backOf(back));
        return finish(said ? say(said) : t('join.done.signed.in'));
      }
      setWays(found);
      // #join=name with no proof behind it: a name form here could not work, so the ways, and start again.
      if (named) setFacebookLine({ key: 'join.facebook.retry' });
    },
    [back, finish, lang, say, t],
  );

  // Open as a modal, claim Escape (Panes reads an unclaimed one as "back to the map"), and take one
  // history entry so the phone's back button closes the sheet instead of leaving the screen.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    openedAt.current ||= performance.now();
    heading.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      d.close();
    };
    d.addEventListener('keydown', onKey);
    // `__NA` is the mark of Next's router. The page's own entry has none after a tap on a link within the
    // page (#record-…); without it the router would take the sheet's address for the page's.
    if (history.state?.[MARK] !== true) history.pushState({ ...history.state, __NA: true, [MARK]: true }, '', own);
    // An entry of the sheet's from before (the browser's Forward, a page loaded again): it is taken over.
    else if (own) history.replaceState(history.state, '', own);
    const onPop = () => {
      if (history.state?.[MARK] !== true) d.close();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      d.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onPop);
    };
  }, [own]);

  // The keyboard covers the bottom of the screen without resizing the page (Android Chrome's
  // default): lift the sheet by what the visible part lost.
  useEffect(() => {
    const view = window.visualViewport;
    const d = dialog.current;
    if (!view || !d) return;
    const fit = () => {
      const covered = Math.max(0, window.innerHeight - view.height - view.offsetTop);
      d.style.setProperty('--join-kb', `${Math.round(covered)}px`);
      d.style.setProperty('--join-vh', `${Math.round(view.height)}px`);
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => {
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
    };
  }, []);

  useEffect(() => {
    // #join=done needs no branch of its own: the ways answer says signedIn, and the sheet closes
    // with "signed in". A stale #join=done on a signed-out screen opens the ways instead of a false toast.
    // The state is set when the server answers, not in this effect's body.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void readWays(true);
    // Once, when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closed = () => {
    const after = done.current;
    done.current = null;
    // Our own history entry is still on top when the sheet was closed by X, Escape or the backdrop.
    if (history.state?.[MARK] === true) {
      if (after) window.addEventListener('popstate', after, { once: true });
      history.back();
    } else {
      after?.();
    }
    // Signed out meanwhile (another tab): the host keeps its Join button (C17 item 2).
    onClose(after !== null && !signedOut.current);
  };

  const go = (next: Step) => {
    setLine(null);
    setFacebookLine(null);
    setNote(null);
    setOther(null);
    setAgain(false);
    setStep(next);
  };

  const run = async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
    if (busy) return undefined;
    setBusy(true);
    try {
      return await work();
    } finally {
      setBusy(false);
    }
  };

  /** An answer that is not a line: the way is not set up after all, or is stopped for today. */
  const otherAnswer = (problem: Problem, way: Way): boolean => {
    if (problem.type === 'not_set_up') {
      void readWays();
      go({ at: 'ways' });
      return true;
    }
    if (problem.type === 'stopped') {
      setWays((w) => (w ? { ...w, stopped: [...new Set([...w.stopped, way])] } : w));
      const open = (problem.open ?? []).filter((w) => w !== way && ways?.ways.includes(w));
      setOther(open[0] ?? null);
      setLine({ key: open.length > 0 ? 'join.send.stopped' : 'join.way.stopped.all', values: { way: t(way === 'mobile' ? 'join.way.name.mobile' : 'join.way.name.email') } });
      return true;
    }
    return false;
  };

  const send = (way: Way, resend: boolean) =>
    run(async () => {
      const to = address[way].trim();
      if (!(way === 'mobile' ? looksLikeMobile(to) : looksLikeEmail(to))) {
        setLine({ key: way === 'mobile' ? 'join.mobile.invalid' : 'join.email.invalid' });
        return;
      }
      setLine(null);
      setNote(null);
      const answer = await post<{ ok: true; shown?: string }>('/api/auth/code/send', { way, to });
      if (answer.ok) {
        keepShown(keptCodes.current, addressKey(way, to), answer.data.shown, Date.now());
        setWaitUntil(Date.now() + RESEND_MS);
        if (resend) {
          setStep({ at: 'code', way, shown: answer.data.shown });
          setNote(t('join.code.resent'));
        } else go({ at: 'code', way, shown: answer.data.shown });
        return;
      }
      const { problem } = answer;
      if (problem.type === 'wait') {
        // A code went to this address within the minute: it is still good, so the code step is right.
        setWaitUntil(Date.now() + (problem.retryAfter ?? 60) * 1000);
        // The preview sender showed its code on the first send; it is shown again, not lost (C15 item 11).
        if (!resend) go({ at: 'code', way, shown: shownFor(keptCodes.current, addressKey(way, to), Date.now()) });
        setLine(lineFor('send', problem, way, lang));
        return;
      }
      if (otherAnswer(problem, way)) {
        if (resend) setStep({ at: 'address', way });
        return;
      }
      if (problem.type === 'failed') {
        const alt = (['mobile', 'email'] as const).find((w) => w !== way && ways?.ways.includes(w) && !ways.stopped.includes(w));
        setOther(alt ?? null);
      }
      setLine(lineFor('send', problem, way, lang));
    });

  /** False when the code was not taken, so the field is emptied for the next try. */
  const check = (way: Way, code: string) =>
    run(async () => {
      if (code.length !== 6) {
        setLine({ key: 'join.code.invalid' });
        return false;
      }
      setNote(null);
      const answer = await post<{ ok: true; next: 'signed_in' | 'name' }>('/api/auth/code/check', { way, to: address[way].trim(), code });
      if (answer.ok) {
        if (answer.data.next === 'name') go({ at: 'name' });
        else finish(t('join.done.signed.in'));
        return true;
      }
      if (!otherAnswer(answer.problem, way)) setLine(lineFor('check', answer.problem, way, lang));
      return false;
    });

  const finishName = () =>
    run(async () => {
      if (!name.trim()) {
        setLine({ key: 'join.name.empty' });
        return;
      }
      const answer = await post<{ ok: true; created: boolean; displayName: string }>('/api/auth/join/finish', { name: name.trim() });
      if (answer.ok) {
        if (!answer.data.created) return finish(t('join.done.signed.in'));
        const welcome = t('join.done.joined', { name: answer.data.displayName });
        // The account is made and signed in: closing the sheet from here on still shows the member.
        shareFollows();
        done.current = () => {
          toast(welcome, SAID);
          router.refresh();
        };
        go({ at: 'area', welcome });
        return;
      }
      if (answer.problem.type === 'no_proof') setAgain(true);
      setLine(lineFor('finish', answer.problem, 'email', lang));
    });

  /** Past the area (chosen or not): the passkey offer where a passkey can be made, else done. */
  const afterArea = (welcome: string, area: ChosenArea | null) => {
    // Signed out meanwhile: nothing more can be added to an account here; close with that line.
    if (signedOut.current) return close();
    if (passkey) go({ at: 'passkey', welcome, area });
    else finish(welcome);
  };

  const chooseArea = (welcome: string, place: AreaChoice) =>
    run(async () => {
      setLine(null);
      const answer = await post<{ ok: true; followed: boolean }>('/api/auth/area', { placeId: place.placeId });
      if (!answer.ok) {
        const problem = areaProblemLine(answer.problem, lang);
        if (answer.problem.type === 'signed_out') {
          // The session ended (another tab): closing from here says so instead of the welcome.
          signedOut.current = true;
          const said = say(problem);
          done.current = () => {
            toast(said, SAID);
            router.refresh();
          };
        }
        return setLine(problem);
      }
      if (signedOut.current) {
        // Signed in again meanwhile (another tab), and the area was taken: the welcome stands.
        signedOut.current = false;
        done.current = () => {
          toast(welcome, SAID);
          router.refresh();
        };
      }
      // The server follows the area with the account (B7); the device's list shows it at once too.
      let followed = answer.data.followed;
      if (followed) {
        followItem('place', place.placeId);
        // This device's list was full although the account's was not: bring it up to date from the
        // server before saying "you now follow it"; if it still cannot hold it, say the list is full (C15 item 22).
        if (!isFollowing(readFollowState(), 'place', place.placeId)) {
          await pullFollows();
          followed = isFollowing(readFollowState(), 'place', place.placeId);
        }
      }
      afterArea(welcome, { place, followed });
    });

  const addPasskey = (welcome: string) =>
    run(async () => {
      setLine(null);
      try {
        const options = await post<Parameters<typeof startRegistration>[0]['optionsJSON']>('/api/auth/register/options', {});
        if (!options.ok) return setLine(offerProblemLine(options.problem, lang));
        const response = await startRegistration({ optionsJSON: options.data });
        const verified = await post('/api/auth/register/verify', { response });
        if (verified.ok) return finish(welcome);
        setLine(offerProblemLine(verified.problem, lang));
      } catch (error) {
        const problem = registrationProblem(error);
        // This phone already has one for this account: nothing is missing, so the sheet is done.
        if (problem.type === 'already_registered') return finish(welcome);
        setLine(offerProblemLine(problem, lang));
      }
    });

  const signInWithPasskey = () =>
    run(async () => {
      setLine(null);
      setFacebookLine(null);
      try {
        const options = await post<Parameters<typeof startAuthentication>[0]['optionsJSON']>('/api/auth/login/options');
        if (!options.ok) return setLine(lineFor('passkey', options.problem, 'email', lang));
        const response = await startAuthentication({ optionsJSON: options.data });
        const verified = await post('/api/auth/login/verify', { response });
        if (verified.ok) return finish(t('join.done.signed.in'));
        setLine(passkeyLine(verified.problem, lang));
      } catch (error) {
        // A prompt that ended (no passkey here, or closed) gets one neutral line naming the code ways set up (C15 item 43).
        setLine(passkeyLine(passkeyProblem(error), lang, ways?.ways ?? []));
      }
    });

  const title =
    step.at === 'address'
      ? t(step.way === 'mobile' ? 'join.mobile.title' : 'join.email.title')
      : step.at === 'code'
        ? t('join.code.title')
        : step.at === 'name'
          ? t('join.name.title')
          : step.at === 'area'
            ? t('join.area.title')
            : step.at === 'passkey'
              ? t('join.offer.title')
              : t('join.title');
  const error = line ? say(line) : null;
  const canGoBack = step.at === 'address' || step.at === 'code';

  // A new step: its title is read out, and the focus goes to its field (autoFocus) or the heading.
  useEffect(() => {
    // The area step focuses its search only when no place is offered; the offer has no field.
    if (step.at === 'ways' || step.at === 'passkey') heading.current?.focus({ preventScroll: true });
  }, [step.at]);

  return (
    <dialog
      ref={dialog}
      onClose={closed}
      // The sheet is there before a double tap has ended: its second tap is not for what now lies under the finger.
      onClickCapture={(event) => {
        if (event.detail < 2 || event.timeStamp - openedAt.current > DOUBLE_TAP_MS) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      aria-labelledby="join-heading"
      aria-describedby={lead && step.at === 'ways' ? 'join-lead' : undefined}
      data-testid="join-sheet"
      data-step={step.at}
      className="m-0 h-[100dvh] max-h-none w-full max-w-none bg-transparent p-0 pb-[var(--join-kb,0px)] backdrop:bg-black/40 sm:pb-0"
    >
      <div className="pointer-events-none flex h-full items-end justify-center sm:items-center sm:p-6">
        <div
          className="pointer-events-auto flex max-h-[min(92dvh,calc(var(--join-vh,100dvh)-1rem))] w-full max-w-[28rem] animate-[dm-toast-in_260ms_var(--ease-settle)] flex-col overflow-hidden rounded-t-[1.25rem] bg-bg shadow-sheet sm:rounded-card"
          data-testid="join-panel"
        >
          <header className="flex flex-none items-center gap-1 py-1 pr-1 pl-1">
            {canGoBack ? (
              <button
                type="button"
                aria-label={t('join.back')}
                data-testid="join-back"
                onClick={() => go(step.at === 'code' ? { at: 'address', way: step.way } : { at: 'ways' })}
                className="pressable tap inline-flex items-center justify-center rounded-full text-fg hover:bg-surface-2"
              >
                <ArrowLeft aria-hidden className="size-5" />
              </button>
            ) : (
              <span aria-hidden className="w-3" />
            )}
            <h2 id="join-heading" ref={heading} tabIndex={-1} aria-live="polite" className="min-w-0 flex-1 text-title font-bold text-fg outline-none" data-testid="join-title">
              {title}
            </h2>
            <button
              type="button"
              aria-label={t('join.close')}
              data-testid="join-close"
              onClick={close}
              className="pressable tap inline-flex items-center justify-center rounded-full text-fg hover:bg-surface-2"
            >
              <X aria-hidden className="size-5" />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
            {step.at === 'ways' && lead && (
              <p id="join-lead" className="mb-4 text-body font-medium text-fg" data-testid="join-lead">
                {lead}
              </p>
            )}
            {step.at === 'ways' && (
              <WaysStep
                state={ways}
                passkey={passkey}
                busy={busy}
                error={error}
                facebookError={facebookLine ? say(facebookLine) : null}
                returnTo={own}
                onWay={(way) => go({ at: 'address', way })}
                onPasskey={signInWithPasskey}
                onLine={(next) => {
                  setLine(null);
                  setFacebookLine(next);
                }}
                onFacebookOff={() => setWays((w) => (w ? { ...w, ways: w.ways.filter((x) => x !== 'facebook') } : w))}
              />
            )}
            {step.at === 'address' && (
              <AddressStep
                key={step.way}
                way={step.way}
                value={address[step.way]}
                busy={busy}
                error={error}
                other={other}
                onChange={(value) => setAddress((a) => ({ ...a, [step.way]: value }))}
                onSend={() => send(step.way, false)}
                onOther={(way) => go({ at: 'address', way })}
              />
            )}
            {step.at === 'code' && (
              <CodeStep
                way={step.way}
                where={whereOf(step.way, address[step.way], lang)}
                shown={step.shown}
                busy={busy}
                error={error}
                note={note}
                waitUntil={waitUntil}
                onCheck={(code) => check(step.way, code)}
                onResend={() => send(step.way, true)}
                onChange={() => go({ at: 'address', way: step.way })}
              />
            )}
            {step.at === 'name' && (
              <NameStep
                value={name}
                busy={busy}
                error={error}
                again={again}
                onChange={setName}
                onFinish={finishName}
                onStartAgain={() => go({ at: 'ways' })}
              />
            )}
            {step.at === 'area' && (
              <AreaStep
                busy={busy}
                error={error}
                onChoose={(place) => chooseArea(step.welcome, place)}
                onPlaced={(area) => afterArea(step.welcome, area)}
                onSkip={() => afterArea(step.welcome, null)}
              />
            )}
            {step.at === 'passkey' && (
              <PasskeyOffer area={step.area} busy={busy} error={error} onAdd={() => addPasskey(step.welcome)} onSkip={() => finish(step.welcome)} />
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
