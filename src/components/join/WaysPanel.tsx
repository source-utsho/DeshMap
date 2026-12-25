'use client';

// The member's ways to sign in on /me (network step 2, B17, B18, B29; card C11). One list: each
// email and number in its shortened form (r•••@gmail.com, 01•••••••89), Facebook as "connected",
// then the passkeys. The full address or number never reaches the browser: the server page hands
// over the masked column only.
//
// A way is added with a code sent to it (WayAdd, its own chunk: fetched on pointer-down of an
// "Add" button) and removed after one question in the row. The last way in cannot be removed
// (PLAN §2 o): with one left there is no remove button, only the line that says why. A blocked
// account sees its ways and changes none. The server decides all of it again.

import { KeyRound, Link2, Mail, Plus, Smartphone, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { PasskeyRow } from '@/components/contrib/AccountPanel';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { partOr } from '@/components/ui/lazy-part';
import { useToast } from '@/components/ui/Toast';
import { call } from '@/lib/contrib/client';
import { formatDate } from '@/lib/format';
import { SAID, type Line, type Way } from './join-client';
import { FacebookButton } from './FacebookButton';
import { useSay } from './parts';
import { canAddContact, canRemove, maskedFor, meBackOf, wayLabel, type WayKind } from './ways-client';

const loadAdd = () => import('./WayAdd');
const WayAdd = dynamic(partOr(() => loadAdd().then((m) => m.WayAdd)), { ssr: false });
const preloadAdd = () => void loadAdd().catch(() => {});

/** A way as the server page hands it over: the masked form only (src/lib/auth/ways.ts ContactWay). */
export interface WayRow {
  wayId: number;
  way: WayKind;
  masked: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface WaysPanelProps {
  ways: WayRow[];
  passkeys: PasskeyRow[];
  /** The ways this server can add now (waysSetUp()). */
  setUp: WayKind[];
  /** MAX_WAYS: emails, numbers and Facebook together. */
  max: number;
  blocked: boolean;
  /** The "add a passkey" button and its hint, from AccountPanel (it owns the passkey ceremony). */
  children?: React.ReactNode;
}

const ICON = { email: Mail, mobile: Smartphone, facebook: Link2 } as const;
/** The add buttons' one look on /me, the Facebook button's: full width, outlined, icon and label at the start (C18 N4; AccountPanel's "Add a passkey" too). */
export const ADD_BUTTON = 'min-h-12 w-full justify-start gap-3 text-left';

export function WaysPanel({ ways, passkeys, setUp, max, blocked, children }: WaysPanelProps) {
  const { t, lang } = useI18n();
  const say = useSay();
  const toast = useToast();
  const router = useRouter();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [line, setLine] = useState<Line | null>(null);
  const [adding, setAdding] = useState<Way | null>(null);
  // Where focus goes once the next render is on screen (C15 item 30): after a remove or an add the
  // list heading, after a cancel the button that opened it. Never left to fall to the page's body.
  const root = useRef<HTMLDivElement>(null);
  const focusTo = useRef<string | null>(null);
  useEffect(() => {
    if (!focusTo.current) return;
    const target = root.current?.querySelector<HTMLElement>(focusTo.current);
    if (!target) return;
    focusTo.current = null;
    target.focus();
  });
  const HEADING = '[data-testid="ways-heading"]';

  // A return from Facebook's screen (C10b's button, `returnTo: '/me'`) says how it went. Read
  // after hydration: the server never sees a fragment. Removed so a reload says nothing again.
  useEffect(() => {
    const { hash, pathname, search } = window.location;
    const back = meBackOf(hash, max);
    if (!back) return;
    history.replaceState(history.state, '', pathname + search);
    if ('toast' in back) toast(say(back.toast), SAID);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    else setLine(back.line);
  }, [max, say, toast]);

  const removable = !blocked && canRemove(passkeys.length, ways.length);
  const roomForMore = canAddContact(ways.length, max);

  const remove = async (key: string, url: string) => {
    setBusy(key);
    setLine(null);
    const result = await call(url, { method: 'DELETE' });
    setBusy(null);
    setConfirm(null);
    if (result.ok) {
      focusTo.current = HEADING;
      toast(t('contrib.me.way.removed'), SAID);
      router.refresh();
      return;
    }
    const code = result.code;
    setLine(
      code === 'last_way' || code === 'last_passkey'
        ? { key: 'contrib.me.passkey.last' }
        : code === 'blocked'
          ? { key: 'contrib.me.way.blocked' }
          : code === 'rate_limited'
            ? { key: 'contrib.error.rate_limited' }
            : code === 'offline'
              ? { key: 'contrib.error.offline' }
              : { key: 'contrib.me.error.generic' },
    );
    // A way already gone elsewhere, or one more was added meanwhile: show the account as it is.
    if (code === 'not_found' || code === 'last_way' || code === 'last_passkey') router.refresh();
  };

  // `which` names the row (its shortened value and the date added), so two alike are told apart. On
  // screen the row itself shows them just above, so only a screen reader hears it again (C17 m11).
  const rowConfirm = (key: string, which: string, question: string, url: string) => (
    <div className="flex w-full flex-wrap items-center justify-end gap-2" data-testid="way-confirm">
      <p className="min-w-0 flex-1 basis-48 text-small text-fg">
        <span className="sr-only">{which}. </span>
        {question}
      </p>
      {/* Removing is the dangerous answer: a red outline (C17 m11). */}
      <Button
        variant="outline"
        className="h-11 border-st-overdue! text-st-overdue!"
        onClick={() => void remove(key, url)}
        busy={busy === key}
        data-testid={key.startsWith('p:') ? 'passkey-remove-confirm' : 'way-remove-confirm'}
      >
        {t('contrib.me.passkey.remove')}
      </Button>
      <Button
        variant="ghost"
        className="h-11"
        onClick={() => {
          focusTo.current = `[data-remove-key="${key}"]`;
          setConfirm(null);
        }}
        disabled={busy === key}
      >
        {t('contrib.me.cancel')}
      </Button>
    </div>
  );

  const removeButton = (key: string, label: string, testId: string) =>
    removable && (
      <button
        type="button"
        onClick={() => {
          setLine(null);
          setConfirm(key);
        }}
        disabled={busy !== null}
        aria-label={wayLabel(t('contrib.me.passkey.remove'), [label])}
        data-remove-key={key}
        title={t('contrib.me.passkey.remove')}
        className="pressable flex size-11 flex-none items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
        data-testid={testId}
      >
        <Trash2 aria-hidden className="size-5" />
      </button>
    );

  const added = (createdAt: string) => t('contrib.me.passkey.created', { date: formatDate(createdAt, lang) });
  const dates = (createdAt: string, lastUsedAt: string | null) => (
    <p className="text-caption text-muted">
      <span data-testid="way-added">{added(createdAt)}</span>
      {lastUsedAt && <> · {t('contrib.me.passkey.used', { date: formatDate(lastUsedAt, lang) })}</>}
    </p>
  );

  const addable = (['email', 'mobile'] as const).filter((w) => setUp.includes(w));

  return (
    <div data-testid="ways-panel" ref={root}>
      <h3 tabIndex={-1} className="text-small font-semibold text-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-accent" data-testid="ways-heading">
        {t('contrib.me.ways')}
      </h3>
      <p className="mt-1 text-caption text-muted">{t('contrib.me.ways.lead')}</p>
      <ul className="mt-2 flex flex-col divide-y divide-line overflow-hidden rounded-2xl border border-line" data-testid="ways">
        {ways.map((w) => {
          const Icon = ICON[w.way];
          const key = `w:${w.wayId}`;
          const name = t(w.way === 'email' ? 'contrib.me.way.email' : w.way === 'mobile' ? 'contrib.me.way.mobile' : 'contrib.me.way.facebook');
          const value = w.way === 'facebook' ? t('contrib.me.way.connected') : maskedFor(w.way, w.masked, lang);
          const confirming = confirm === key;
          return (
            <li
              key={key}
              className={cn('flex flex-wrap items-center gap-3 px-3 py-2.5', confirming && 'bg-surface-2')}
              data-testid="way"
              data-way={w.way}
              data-confirming={confirming ? 'true' : undefined}
            >
              <Icon aria-hidden className="size-5 flex-none text-muted" />
              <div className="min-w-0 flex-1">
                {/* Two lines, not "name · value": a shortened address is one word and must not break. */}
                <p className="text-small font-medium text-fg">{name}</p>
                {w.way === 'facebook' ? (
                  <p className="text-small text-muted">{t('contrib.me.way.connected')}</p>
                ) : (
                  <p dir="ltr" className="num text-small [overflow-wrap:anywhere] text-fg" data-testid="way-masked">
                    {maskedFor(w.way, w.masked, lang)}
                  </p>
                )}
                {dates(w.createdAt, w.lastUsedAt)}
              </div>
              {confirming
                ? rowConfirm(
                    key,
                    `${value} · ${added(w.createdAt)}`,
                    t(w.way === 'email' ? 'contrib.me.way.remove.email' : w.way === 'mobile' ? 'contrib.me.way.remove.mobile' : 'contrib.me.way.remove.facebook'),
                    `/api/auth/way/${w.wayId}`,
                  )
                : removeButton(key, `${name}, ${value}, ${added(w.createdAt)}`, 'way-remove')}
            </li>
          );
        })}
        {passkeys.map((p, i) => {
          const key = `p:${p.credentialId}`;
          const name = t('contrib.me.passkey.name', { n: i + 1 });
          const confirming = confirm === key;
          return (
            <li key={key} className={cn('flex flex-wrap items-center gap-3 px-3 py-2.5', confirming && 'bg-surface-2')} data-testid="passkey" data-confirming={confirming ? 'true' : undefined}>
              <KeyRound aria-hidden className="size-5 flex-none text-muted" />
              <div className="min-w-0 flex-1">
                <p className="text-small font-medium text-fg">
                  {name} · <span className="font-normal text-muted">{t(p.deviceType === 'multiDevice' ? 'contrib.me.passkey.synced' : 'contrib.me.passkey.device')}</span>
                </p>
                {dates(p.createdAt, p.lastUsedAt)}
              </div>
              {confirming
                ? rowConfirm(key, `${name} · ${added(p.createdAt)}`, t('contrib.me.passkey.removeConfirm.ways'), `/api/auth/passkeys/${encodeURIComponent(p.credentialId)}`)
                : removeButton(key, `${name}, ${added(p.createdAt)}`, 'passkey-remove')}
            </li>
          );
        })}
      </ul>

      {blocked ? (
        <p className="mt-2 text-small text-muted" data-testid="ways-blocked">
          {t('contrib.me.way.blocked')}
        </p>
      ) : (
        !removable && (
          <p className="mt-2 text-small text-muted" data-testid="ways-last">
            {t('contrib.me.passkey.last')}
          </p>
        )
      )}

      <p role="alert" className="mt-2 text-small font-medium text-st-overdue empty:hidden" data-testid={line ? 'ways-problem' : undefined}>
        {line ? say(line) : ''}
      </p>

      {!blocked && (
        <div className="mt-3 flex flex-col gap-3">
          {adding ? (
            <WayAdd
              key={adding}
              way={adding}
              setUp={addable}
              max={max}
              onOther={setAdding}
              onCancel={() => {
                focusTo.current = `[data-testid="add-${adding}"]`;
                setAdding(null);
              }}
              onDone={(way) => {
                focusTo.current = HEADING;
                setAdding(null);
                toast(t(way === 'email' ? 'contrib.me.way.added.email' : 'contrib.me.way.added.mobile'), SAID);
                router.refresh();
              }}
            />
          ) : roomForMore ? (
            addable.length > 0 && (
              <div className="flex flex-col gap-2">
                {/* The add buttons on /me: one style and one width, the Facebook button's (C18 N4). */}
                <div className="flex flex-col gap-2">
                  {addable.map((w) => (
                    <Button
                      key={w}
                      variant="outline"
                      className={ADD_BUTTON}
                      onPointerDown={preloadAdd}
                      onClick={() => {
                        setLine(null);
                        setAdding(w);
                      }}
                      icon={<Plus aria-hidden className="size-5 text-accent" />}
                      data-testid={`add-${w}`}
                    >
                      {t(w === 'email' ? 'contrib.me.way.add.email' : 'contrib.me.way.add.mobile')}
                    </Button>
                  ))}
                </div>
                <p className="text-caption text-muted">{t('contrib.me.way.add.hint')}</p>
              </div>
            )
          ) : (
            <p className="text-small text-muted" data-testid="ways-full">
              {t('contrib.me.way.tooMany', { n: max })}
            </p>
          )}
          {/* Facebook is added by leaving for Facebook and coming back to /me#join=<outcome> (the effect above). */}
          {!adding && roomForMore && setUp.includes('facebook') && !ways.some((w) => w.way === 'facebook') && (
            <FacebookButton
              purpose="add"
              returnTo="/me"
              label={t('contrib.me.way.add.facebook')}
              onLine={setLine}
              onSignedOut={() => setLine({ key: 'contrib.me.way.signedOut' })}
              className="w-full"
            />
          )}
          {!adding && children}
        </div>
      )}
    </div>
  );
}
