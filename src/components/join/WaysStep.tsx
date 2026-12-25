'use client';

// The first step (B1): the ways set up on this server, in the spec's order (mobile number, email,
// Facebook), then "Sign in with a passkey" as today, then the promise. A way that is not set up is
// not drawn; a way stopped for the day is drawn shut with one line naming the others.

import { KeyRound, Lock, Mail, Smartphone } from 'lucide-react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { FacebookButton } from './FacebookButton';
import { waysWords, type Line, type Way } from './join-client';
import { ErrorLine } from './parts';

export interface WaysState {
  ways: readonly string[];
  stopped: readonly string[];
}

const ICONS = { mobile: Smartphone, email: Mail } as const;

export function WaysStep({
  state,
  passkey,
  busy,
  error,
  facebookError,
  returnTo,
  onWay,
  onPasskey,
  onLine,
  onFacebookOff,
}: {
  /** null while GET /api/auth/ways is on its way. */
  state: WaysState | null;
  /** This browser can use a passkey. */
  passkey: boolean;
  busy: boolean;
  error: string | null;
  /** Facebook's line: under its button (C17 m4). */
  facebookError: string | null;
  /** Where Facebook brings the person back to, when the sheet was given an address of its own: a refresh of the page under it can take that out of the address bar. */
  returnTo?: string;
  onWay: (way: Way) => void;
  onPasskey: () => void;
  /** The line under the ways, set by the Facebook button (card C10b). */
  onLine: (line: Line | null) => void;
  /** The start address answered 404: Facebook is not set up after all. */
  onFacebookOff: () => void;
}) {
  const { t } = useI18n();
  const codeWays = (['mobile', 'email'] as const).filter((w) => state?.ways.includes(w));
  const open = codeWays.filter((w) => !state?.stopped.includes(w));
  const stopped = codeWays.filter((w) => state?.stopped.includes(w));
  const facebook = state?.ways.includes('facebook') ?? false;
  // The words name only the ways really set up (C15 item 14). While the answer is on its way they
  // name the two code ways, as before; with no way at all there is nothing to promise.
  const words = waysWords(state?.ways ?? ['mobile', 'email']);

  return (
    <div className="flex flex-col gap-4" data-testid="join-ways">
      {words.under && (
        <div className="flex flex-col gap-1">
          <p className="text-body text-muted" data-testid="join-under">
            {t(words.under)}
          </p>
          <p className="text-small text-muted" data-testid="join-returning">
            {t(words.returning)}
          </p>
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        {state === null ? (
          <>
            <span aria-hidden className="dm-skeleton block h-12 rounded-full" />
            <span aria-hidden className="dm-skeleton block h-12 rounded-full" />
          </>
        ) : (
          codeWays.map((way) => {
            const Icon = ICONS[way];
            const shut = stopped.includes(way);
            return (
              <button
                key={way}
                type="button"
                data-testid={`join-way-${way}`}
                data-stopped={shut || undefined}
                disabled={shut || busy}
                onClick={() => onWay(way)}
                className={cn(
                  'pressable tap flex min-h-12 w-full items-center gap-3 rounded-full border border-line bg-surface px-5 text-left text-body font-medium text-fg hover:bg-surface-2',
                  'disabled:pointer-events-none',
                  shut && 'text-muted',
                )}
              >
                <Icon aria-hidden className="size-5 flex-none text-accent" />
                {/* "Closed today" sits under the label: beside it, a long label wrapped on a 360 px phone. */}
                <span className="flex min-w-0 flex-1 flex-col py-1.5">
                  <span>{t(way === 'mobile' ? 'join.way.mobile' : 'join.way.email')}</span>
                  {shut && <span className="text-caption font-normal">{t('join.way.stopped')}</span>}
                </span>
              </button>
            );
          })
        )}
        {facebook && <FacebookButton purpose="join" returnTo={returnTo} disabled={busy} onLine={onLine} onOff={onFacebookOff} />}
        <ErrorLine text={facebookError} />
      </div>

      {state !== null && codeWays.length === 0 && !facebook && <p className="text-small text-muted">{t('join.way.none')}</p>}
      {stopped.length > 0 && (
        <p className="text-small text-muted" data-testid="join-stopped">
          {open.length > 0
            ? stopped.map((w) => t('join.way.stopped.line', { way: t(w === 'mobile' ? 'join.way.name.mobile' : 'join.way.name.email') })).join(' ')
            : t('join.way.stopped.all')}
        </p>
      )}

      {passkey && (
        <>
          <div className="flex items-center gap-3 text-small text-muted" aria-hidden>
            <span className="h-px flex-1 bg-line" />
            {t('join.or')}
            <span className="h-px flex-1 bg-line" />
          </div>
          {/* Two lines: what it is for is said under the label (C17 m18). */}
          <Button variant="ghost" icon={<KeyRound aria-hidden className="size-5" />} busy={busy} onClick={onPasskey} data-testid="join-passkey" className="w-full py-1.5">
            <span className="flex flex-col items-start">
              <span>{t('join.passkey')}</span>
              <span className="text-caption font-normal text-muted">{t('join.passkey.hint')}</span>
            </span>
          </Button>
        </>
      )}
      <ErrorLine text={error} />

      {words.promise && (
        <p className="flex items-start gap-3 rounded-card bg-surface-2 p-3 text-small text-muted" data-testid="join-promise">
          <Lock aria-hidden className="mt-0.5 size-4 flex-none text-accent" />
          <span>{t(words.promise)}</span>
        </p>
      )}
    </div>
  );
}
