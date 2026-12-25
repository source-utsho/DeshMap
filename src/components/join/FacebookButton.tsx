'use client';

// "Continue with Facebook" (B5, card C10b): one press asks POST /api/auth/facebook/start for
// Facebook's screen and goes there with a full-page navigation. No Facebook script, no popup, no
// window.opener: nothing is loaded from Facebook's servers until the person is on Facebook's own
// page. The "f" mark is drawn here, unchanged, from inline SVG. The way back is the callback's
// `#join=` fragment, which the join sheet reads (JoinSheet.tsx).
//
// Reusable: purpose "add" with returnTo "/me" is the "Add Facebook" of the account screen (C11b).

import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { facebookStartLine, type Line, post, returnCandidates } from './join-client';

const START = '/api/auth/facebook/start';

/** Facebook's "f" mark, its own blue and shape (Facebook's brand rules: never recoloured or redrawn). */
export function FacebookMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} focusable="false">
      <circle cx="12" cy="12" r="12" fill="#0866FF" />
      <path
        fill="#FFFFFF"
        d="M16.671 15.469 17.203 12h-3.328V9.749c0-.949.465-1.874 1.956-1.874h1.513V4.922s-1.374-.234-2.686-.234c-2.741 0-4.533 1.66-4.533 4.668V12H7.078v3.469h3.047v8.385a12.09 12.09 0 0 0 3.75 0v-8.385z"
      />
    </svg>
  );
}

export interface FacebookButtonProps {
  /** join: sign in or start an account; add: add Facebook to the signed-in account. */
  purpose: 'join' | 'add';
  /** The DeshMap screen to come back to (path and query, no fragment). Default: what the address bar says. */
  returnTo?: string;
  /** Default "Continue with Facebook". */
  label?: string;
  disabled?: boolean;
  /** A line to show for an answer that went wrong, or null to clear it. */
  onLine: (line: Line | null) => void;
  /** The start address is not there (404): Facebook is not set up after all. Hide the button. */
  onOff?: () => void;
  /** signed_out (401) on "add": the session ended in another tab. */
  onSignedOut?: () => void;
  className?: string;
}

export function FacebookButton({ purpose, returnTo, label, disabled = false, onLine, onOff, onSignedOut, className }: FacebookButtonProps) {
  const { t, lang } = useI18n();
  const [going, setGoing] = useState(false);
  // The same, at once: two presses before the screen draws the first as busy start once (C15 item 28).
  const started = useRef(false);
  const stop = () => {
    started.current = false;
    setGoing(false);
  };

  // Back from Facebook with the browser's back button: the page can come out of the back/forward
  // cache still "going". It is not.
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      started.current = false;
      setGoing(false);
    };
    window.addEventListener('pageshow', shown);
    return () => window.removeEventListener('pageshow', shown);
  }, []);

  async function go() {
    if (started.current) return;
    started.current = true;
    setGoing(true);
    onLine(null);
    const { pathname, search } = returnTo ? new URL(returnTo, window.location.origin) : window.location;
    for (const candidate of returnCandidates(pathname, search)) {
      const answer = await post<{ url: string }>(START, { purpose, returnTo: candidate });
      if (answer.ok && typeof answer.data.url === 'string') {
        // Kept "going" on purpose: the page is leaving.
        window.location.assign(answer.data.url);
        return;
      }
      if (!answer.ok && answer.problem.type === 'bad_return') continue;
      stop();
      if (!answer.ok && answer.status === 404) {
        onLine({ key: 'join.facebook.off' });
        onOff?.();
        return;
      }
      if (!answer.ok && answer.problem.type === 'signed_out' && onSignedOut) {
        onSignedOut();
        return;
      }
      onLine(facebookStartLine(answer.ok ? { type: 'bad_answer' } : answer.problem, lang));
      return;
    }
    stop();
    onLine({ key: 'join.facebook.retry' });
  }

  return (
    <button
      type="button"
      data-testid="join-facebook"
      disabled={disabled || going}
      aria-busy={going || undefined}
      onClick={go}
      className={cn(
        'pressable tap flex min-h-12 w-full items-center gap-3 rounded-full border border-line bg-surface px-5 text-left text-body font-medium text-fg hover:bg-surface-2',
        'disabled:pointer-events-none disabled:opacity-60',
        className,
      )}
    >
      {going ? <LoaderCircle aria-hidden className="dm-spinner size-5 flex-none text-accent" /> : <FacebookMark className="size-5 flex-none" />}
      <span className="min-w-0 flex-1 py-1.5">{label ?? t('join.way.facebook')}</span>
    </button>
  );
}
