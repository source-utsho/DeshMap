'use client';

// Adding an email or a number on /me (network step 2, B18, B29; card C11): the join sheet's own
// address and code steps, in the page instead of a sheet. The code is asked for at
// POST /api/auth/code/send exactly as at sign-up, and checked at POST /api/auth/way/add, which adds
// the way without ever signing the member in to another account. Until the code is right every
// answer is about the code alone (B10); only then does an address of another account say "sign in
// with it instead".
//
// Its own chunk (WaysPanel loads it on pointer-down of an "Add" button), with both languages'
// `join` words, like the sheet (B27): nothing of it is in /me's first load.

import { useState } from 'react';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { join as joinBn } from '@/lib/i18n/messages/bn/join';
import { join as joinEn } from '@/lib/i18n/messages/en/join';
import { AddressStep } from './AddressStep';
import { CodeStep } from './CodeStep';
import { lineFor, looksLikeEmail, looksLikeMobile, post, whereOf, type Line, type Way } from './join-client';
import { useSay } from './parts';
import { addLineFor } from './ways-client';

/** The server lets a new code be asked for a minute after the last (handoff 80, `wait`). */
const RESEND_MS = 60_000;

/** Answers after which the same code cannot do anything more: the form goes back to the address. */
const SETTLED = new Set(['way_taken', 'already_added', 'too_many_ways', 'blocked', 'signed_out', 'not_set_up']);

export interface WayAddProps {
  way: Way;
  /** The contact ways this server can send to: the other one is offered when this one is closed today. */
  setUp: Way[];
  max: number;
  onDone: (way: Way) => void;
  onCancel: () => void;
  onOther: (way: Way) => void;
}

export function WayAdd(props: WayAddProps) {
  const { lang } = useI18n();
  return (
    <I18nProvider lang={lang} messages={{ join: lang === 'bn' ? joinBn : joinEn }}>
      <Add {...props} />
    </I18nProvider>
  );
}

function Add({ way, setUp, max, onDone, onCancel, onOther }: WayAddProps) {
  const { t, lang } = useI18n();
  const say = useSay();
  const [at, setAt] = useState<'address' | 'code'>('address');
  const [shown, setShown] = useState<string | undefined>(undefined);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [other, setOther] = useState<Way | null>(null);
  const [waitUntil, setWaitUntil] = useState(0);

  const wayName = (w: Way) => t(w === 'mobile' ? 'join.way.name.mobile' : 'join.way.name.email');

  const send = async (resend: boolean) => {
    if (busy) return;
    const address = to.trim();
    if (!(way === 'mobile' ? looksLikeMobile(address) : looksLikeEmail(address))) {
      setLine({ key: way === 'mobile' ? 'join.mobile.invalid' : 'join.email.invalid' });
      return;
    }
    setBusy(true);
    setLine(null);
    setNote(null);
    setOther(null);
    const answer = await post<{ ok: true; shown?: string }>('/api/auth/code/send', { way, to: address });
    setBusy(false);
    if (answer.ok) {
      setWaitUntil(Date.now() + RESEND_MS);
      setShown(answer.data.shown);
      setAt('code');
      if (resend) setNote(t('join.code.resent'));
      return;
    }
    const { problem } = answer;
    if (problem.type === 'wait') {
      // A code went to this address within the minute: it is still good, so the code step is right.
      setWaitUntil(Date.now() + (problem.retryAfter ?? 60) * 1000);
      setAt('code');
      setLine(lineFor('send', problem, way, lang));
      return;
    }
    if (problem.type === 'stopped') {
      const open = (problem.open ?? []).filter((w) => w !== way && setUp.includes(w));
      setOther(open[0] ?? null);
      setAt('address');
      setLine(open.length > 0 ? { key: 'join.send.stopped', values: { way: wayName(way) } } : { key: 'join.way.stopped.all' });
      return;
    }
    if (problem.type === 'not_set_up') {
      setLine({ key: 'contrib.me.way.notSetUp' });
      return;
    }
    if (problem.type === 'failed') setOther(setUp.find((w) => w !== way) ?? null);
    setLine(lineFor('send', problem, way, lang));
  };

  /** False when the code was not taken, so the field is emptied for the next try. */
  const check = async (code: string): Promise<boolean | undefined> => {
    if (busy) return undefined;
    if (code.length !== 6) {
      setLine({ key: 'join.code.invalid' });
      return false;
    }
    setBusy(true);
    setNote(null);
    const answer = await post<{ ok: true }>('/api/auth/way/add', { way, to: to.trim(), code });
    setBusy(false);
    if (answer.ok) {
      onDone(way);
      return true;
    }
    const settled = SETTLED.has(answer.problem.type);
    if (settled) setAt('address');
    setLine(addLineFor(answer.problem, way, lang, max));
    return settled ? true : false;
  };

  const title = t(way === 'mobile' ? 'contrib.me.way.add.mobile' : 'contrib.me.way.add.email');
  const error = line ? say(line) : null;

  return (
    <section aria-label={title} className="flex flex-col gap-4 rounded-2xl border border-line bg-surface-2 p-3 sm:p-4" data-testid="way-add" data-way={way}>
      <h4 className="text-body font-semibold text-fg">{title}</h4>
      {at === 'address' ? (
        <AddressStep way={way} value={to} busy={busy} error={error} other={other} onChange={setTo} onSend={() => void send(false)} onOther={onOther} />
      ) : (
        <CodeStep
          way={way}
          where={whereOf(way, to, lang)}
          shown={shown}
          busy={busy}
          error={error}
          note={note}
          waitUntil={waitUntil}
          onCheck={check}
          onResend={() => void send(true)}
          onChange={() => {
            setLine(null);
            setNote(null);
            setAt('address');
          }}
          button={t('contrib.me.way.add.button')}
        />
      )}
      <Button variant="ghost" className="w-full text-small text-muted" onClick={onCancel} disabled={busy} data-testid="way-add-cancel">
        {t('contrib.me.cancel')}
      </Button>
    </section>
  );
}
