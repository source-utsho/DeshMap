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
import { useEffect, useState } from 'react';
import type { PasskeyRow } from '@/components/contrib/AccountPanel';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { partOr } from '@/components/ui/lazy-part';
import { useToast } from '@/components/ui/Toast';
import { call } from '@/lib/contrib/client';
import { formatDate } from '@/lib/format';
import type { Line, Way } from './join-client';
import { useSay } from './parts';
import { canAddContact, canRemove, maskedFor, meBackOf, type WayKind } from './ways-client';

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

export function WaysPanel({ ways, passkeys, setUp, max, blocked, children }: WaysPanelProps) {
  const { t, lang } = useI18n();
  const say = useSay();
  const toast = useToast();
  const router = useRouter();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [line, setLine] = useState<Line | null>(null);
  const [adding, setAdding] = useState<Way | null>(null);

  // A return from Facebook's screen (C10b's button, `returnTo: '/me'`) says how it went. Read
  // after hydration: the server never sees a fragment. Removed so a reload says nothing again.
  useEffect(() => {
    const { hash, pathname, search } = window.location;
    const back = meBackOf(hash, max);
    if (!back) return;
    history.replaceState(history.state, '', pathname + search);
    if ('toast' in back) toast(say(back.toast));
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
      toast(t('contrib.me.way.removed'));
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

  const rowConfirm = (key: string, question: string, url: string) => (
    <div className="flex w-full flex-wrap items-center justify-end gap-2" data-testid="way-confirm">
      <p className="min-w-0 flex-1 basis-48 text-small text-fg">{question}</p>
      <Button variant="outline" className="h-11" onClick={() => void remove(key, url)} busy={busy === key} data-testid={key.startsWith('p:') ? 'passkey-remove-confirm' : 'way-remove-confirm'}>
        {t('contrib.me.passkey.remove')}
      </Button>
      <Button variant="ghost" className="h-11" onClick={() => setConfirm(null)} disabled={busy === key}>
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
        aria-label={`${t('contrib.me.passkey.remove')}: ${label}`}
        title={t('contrib.me.passkey.remove')}
        className="pressable flex size-11 flex-none items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
        data-testid={testId}
      >
        <Trash2 aria-hidden className="size-5" />
      </button>
    );

  const dates = (createdAt: string, lastUsedAt: string | null) => (
    <p className="text-caption text-muted">
      {t('contrib.me.passkey.created', { date: formatDate(createdAt, lang) })}
      {lastUsedAt && <> · {t('contrib.me.passkey.used', { date: formatDate(lastUsedAt, lang) })}</>}
    </p>
  );

  const addable = (['email', 'mobile'] as const).filter((w) => setUp.includes(w));

  return (
    <div data-testid="ways-panel">
      <h3 className="text-small font-semibold text-muted">{t('contrib.me.ways')}</h3>
      <p className="mt-1 text-caption text-muted">{t('contrib.me.ways.lead')}</p>
      <ul className="mt-2 flex flex-col divide-y divide-line rounded-2xl border border-line" data-testid="ways">
        {ways.map((w) => {
          const Icon = ICON[w.way];
          const key = `w:${w.wayId}`;
          const name = t(w.way === 'email' ? 'contrib.me.way.email' : w.way === 'mobile' ? 'contrib.me.way.mobile' : 'contrib.me.way.facebook');
          return (
            <li key={key} className="flex flex-wrap items-center gap-3 px-3 py-2.5" data-testid="way" data-way={w.way}>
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
              {confirm === key
                ? rowConfirm(key, t(w.way === 'email' ? 'contrib.me.way.remove.email' : w.way === 'mobile' ? 'contrib.me.way.remove.mobile' : 'contrib.me.way.remove.facebook'), `/api/auth/way/${w.wayId}`)
                : removeButton(key, name, 'way-remove')}
            </li>
          );
        })}
        {passkeys.map((p, i) => {
          const key = `p:${p.credentialId}`;
          const name = t('contrib.me.passkey.name', { n: i + 1 });
          return (
            <li key={key} className="flex flex-wrap items-center gap-3 px-3 py-2.5" data-testid="passkey">
              <KeyRound aria-hidden className="size-5 flex-none text-muted" />
              <div className="min-w-0 flex-1">
                <p className="text-small font-medium text-fg">
                  {name} · <span className="font-normal text-muted">{t(p.deviceType === 'multiDevice' ? 'contrib.me.passkey.synced' : 'contrib.me.passkey.device')}</span>
                </p>
                {dates(p.createdAt, p.lastUsedAt)}
              </div>
              {confirm === key ? rowConfirm(key, t('contrib.me.passkey.removeConfirm'), `/api/auth/passkeys/${encodeURIComponent(p.credentialId)}`) : removeButton(key, name, 'passkey-remove')}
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
              onCancel={() => setAdding(null)}
              onDone={(way) => {
                setAdding(null);
                toast(t(way === 'email' ? 'contrib.me.way.added.email' : 'contrib.me.way.added.mobile'));
                router.refresh();
              }}
            />
          ) : roomForMore ? (
            addable.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap gap-2">
                  {addable.map((w) => (
                    <Button
                      key={w}
                      variant="soft"
                      className="min-w-0 flex-1 basis-40"
                      onPointerDown={preloadAdd}
                      onClick={() => {
                        setLine(null);
                        setAdding(w);
                      }}
                      icon={<Plus aria-hidden className="size-5" />}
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
          {/*
            Seam for the "Add Facebook" on /me (C10b's FacebookButton, merged; dropping it in is the
            next card's): when setUp includes 'facebook', roomForMore is true and no row of `ways`
            is a 'facebook' one, put here
              <FacebookButton purpose="add" returnTo="/me" label={t('contrib.me.way.add.facebook')}
                onLine={setLine} onSignedOut={() => setLine({ key: 'contrib.me.way.signedOut' })}
                className="w-full" />
            and add the key `contrib.me.way.add.facebook` (bn "Facebook যোগ করুন", en "Add Facebook").
            Its start lines (facebookStartLine) are `join.*` keys: /me's ClientMessages must then
            also carry 'join' (or the lines be mapped to contrib words). The callback comes back to
            /me#join=<outcome>, which the effect above already reads (meBackOf: done | taken |
            too_many | no | retry | refused | limited); /me has no JoinReturn, so "done" toasts once.
          */}
          {!adding && children}
        </div>
      )}
    </div>
  );
}
