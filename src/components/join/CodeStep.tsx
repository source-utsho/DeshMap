'use client';

// The code step (B3, B4, B33): the number keyboard, the code offered by the keyboard or, on Android
// Chrome, by the text itself (WebOTP: the text's last line is "@<host> #<code>"), six digits sign in
// at once. "Send a new code" waits out the server's minute with a countdown. The preview sender's
// code is shown under its own line, never as if a text had come.

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { toDigits } from '@/lib/format';
import { codeFrom, type Way } from './join-client';
import { Field } from './parts';

interface OtpCredential extends Credential {
  code: string;
}

export function CodeStep({
  way,
  where,
  shown,
  busy,
  error,
  note,
  waitUntil,
  onCheck,
  onResend,
  onChange,
  button,
}: {
  way: Way;
  /** The address as the line names it (whereOf). */
  where: string;
  /** The preview sender's code. */
  shown?: string;
  busy: boolean;
  error: string | null;
  /** A quiet line ("A new code was sent."), read out politely. */
  note: string | null;
  /** When a new code may be asked for (ms since the epoch). */
  waitUntil: number;
  /** Resolves false when the code was not taken. */
  onCheck: (code: string) => Promise<boolean | undefined>;
  onResend: () => void;
  onChange: () => void;
  /** The main button's words where the code does something else than sign in (/me: "Add"). */
  button?: string;
}) {
  const { t, lang } = useI18n();
  const [code, setCode] = useState('');
  // The WebOTP wait that is running, so a digit typed by hand can stop it; `round` starts a new one
  // after a wrong code (a new code starts one through `waitUntil`).
  const otp = useRef<AbortController | null>(null);
  const [round, setRound] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const input = useRef<HTMLInputElement>(null);
  const check = useRef(onCheck);
  useEffect(() => {
    check.current = onCheck;
  });

  const left = Math.max(0, Math.ceil((waitUntil - now) / 1000));
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [left, now]);

  // A code that was not taken is cleared, so the next six digits go into an empty field.
  const submit = async (value: string) => {
    if ((await check.current(value)) !== false) return;
    setCode('');
    input.current?.focus();
    setRound((r) => r + 1);
  };

  useEffect(() => {
    if (way !== 'mobile' || typeof window === 'undefined' || !('OTPCredential' in window)) return;
    const abort = new AbortController();
    otp.current = abort;
    const options = { otp: { transport: ['sms'] }, signal: abort.signal } as CredentialRequestOptions;
    navigator.credentials
      .get(options)
      .then((credential) => {
        if (abort.signal.aborted) return;
        const got = codeFrom((credential as OtpCredential | null)?.code ?? '');
        if (got.length !== 6) return;
        setCode(got);
        void submit(got);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [way, waitUntil, round]);

  return (
    <form
      className="flex flex-col gap-4"
      data-testid="join-code"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit(code);
      }}
    >
      <p className="text-body text-fg" data-testid="join-code-sent">
        {t('join.code.sent', { where })}
        {/* A mail can land in spam; a text cannot (C17 m7). */}
        {way === 'email' && !shown && (
          <span className="mt-1 block text-small text-muted" data-testid="join-code-spam">
            {t('join.code.spam')}
          </span>
        )}
      </p>
      {shown && (
        <p className="rounded-card bg-accent-soft p-3 text-small text-fg" data-testid="join-preview">
          {/* The code itself stands out: it is what the person types next. */}
          {t('join.code.preview', { code: '\u0000' }).split('\u0000').map((part, i) =>
            i === 0 ? (
              part
            ) : (
              <span key={i}>
                <strong className="num text-title tracking-[0.2em]">{toDigits(shown, lang)}</strong>
                {part}
              </span>
            ),
          )}
        </p>
      )}
      <Field
        id="join-code-input"
        data-testid="join-code-input"
        ref={input}
        label={t('join.code.label')}
        error={error}
        value={code}
        onChange={(event) => {
          // Typing by hand: the text's code is no longer waited for (it would overwrite the field).
          otp.current?.abort();
          const next = codeFrom(event.target.value);
          setCode(next);
          if (next.length === 6 && !busy) void submit(next);
        }}
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        enterKeyHint="go"
        dir="ltr"
        className="num h-14 text-center text-title tracking-[0.4em]"
      />
      <Button type="submit" busy={busy} className="w-full" data-testid="join-check">
        {button ?? t('join.code.button')}
      </Button>
      {/* Laid out while empty, like ErrorLine, so the new line is read out when it appears. */}
      <p role="status" className="text-small text-muted empty:absolute" data-testid="join-note">
        {note ?? ''}
      </p>
      <div className="flex flex-col items-stretch gap-1">
        {/* While it counts down it is a line to read, not a faded button: the muted colour, full strength (C17 m5). */}
        <Button
          type="button"
          variant="ghost"
          disabled={left > 0 || busy}
          onClick={onResend}
          data-testid="join-resend"
          className={left > 0 ? 'w-full text-small text-muted! disabled:opacity-100!' : 'w-full text-small'}
        >
          {left > 0 ? t('join.code.resend.wait', { n: left }) : t('join.code.resend')}
        </Button>
        {/* A way back, drawn as a link so it does not read like the countdown above it: the accent, underlined, 44 px (C18 N9). */}
        <Button type="button" variant="ghost" onClick={onChange} data-testid="join-change" className="min-h-11 w-full text-small text-accent underline underline-offset-4">
          {t(way === 'mobile' ? 'join.code.change.mobile' : 'join.code.change.email')}
        </Button>
      </div>
    </form>
  );
}
