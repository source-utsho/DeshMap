'use client';

import { forgetSavedPages } from '@/lib/offline/saved';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { Fingerprint, KeyRound, LogOut, Pencil, Plus, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { broadcastHereStop } from '@/components/join/here-stop';
import { JoinButton } from '@/components/join/JoinButton';
import type { WaysPanelProps } from '@/components/join/WaysPanel';
import { forgetReader } from '@/components/posts/list';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { useToast } from '@/components/ui/Toast';
import { call } from '@/lib/contrib/client';
import { DISPLAY_NAME_MAX } from '@/lib/contrib/rules';
import { formatDate } from '@/lib/format';
import { forgetWords } from '@/lib/posts/kept-words';

// Its own chunk, loaded only where it is drawn: a member's /me with the sign-up switch on (C15
// item 34). Rendered on the server like the rest of the panel, so the rows are in the HTML and
// nothing flashes empty while the chunk arrives (hydration keeps the server's rows meanwhile).
const WaysPanel = dynamic(() => import('@/components/join/WaysPanel').then((m) => m.WaysPanel));

export interface PasskeyRow {
  credentialId: string;
  deviceType: 'singleDevice' | 'multiDevice';
  createdAt: string;
  lastUsedAt: string | null;
}

export interface AccountPanelProps {
  account: { displayName: string } | null;
  passkeys: PasskeyRow[];
  /**
   * Network step 2 (B1, B2): with a way to join set up, a visitor gets the Join button and its
   * sheet (mobile, email, passkey) instead of the passkey-only form. The words come from the server.
   */
  join?: { lead: string; button: string };
  /**
   * Network step 2 (B17, B18, B29), switch on only: the account's emails, numbers and Facebook
   * (masked), shown with the passkeys as one list of ways to sign in. Absent: step 1's passkey list.
   */
  ways?: Omit<WaysPanelProps, 'passkeys' | 'children'>;
}

type MessageKey =
  | 'contrib.me.error.cancelled'
  | 'contrib.me.error.unknown_passkey'
  | 'contrib.me.error.already_registered'
  | 'contrib.me.error.name'
  | 'contrib.me.error.name_reserved'
  | 'contrib.me.error.blocked'
  | 'contrib.me.error.generic'
  | 'contrib.error.rate_limited'
  | 'contrib.error.offline'
  | 'contrib.me.passkey.last';

/** The words for what went wrong: the browser's own refusal, or the server's problem code. */
function problemKey(code: string): MessageKey {
  if (code === 'NotAllowedError' || code === 'AbortError' || code === 'expired') return 'contrib.me.error.cancelled';
  if (code === 'InvalidStateError' || code === 'already_registered') return 'contrib.me.error.already_registered';
  if (code === 'unknown_passkey') return 'contrib.me.error.unknown_passkey';
  if (code === 'name_reserved') return 'contrib.me.error.name_reserved';
  if (code.startsWith('name_')) return 'contrib.me.error.name';
  if (code === 'blocked') return 'contrib.me.error.blocked';
  if (code === 'rate_limited') return 'contrib.error.rate_limited';
  if (code === 'offline') return 'contrib.error.offline';
  if (code === 'last_passkey') return 'contrib.me.passkey.last';
  return 'contrib.me.error.generic';
}

/**
 * Passkey accounts (docs/SPEC.md §8): sign in, create an account with a display name only, add or
 * remove passkeys, change the name, sign out. Every ceremony is options → the phone's own prompt
 * → verify; a cancelled prompt is said plainly, not treated as an error.
 */
export function AccountPanel({ account, passkeys, join, ways }: AccountPanelProps) {
  const { lang, t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const id = useId();
  const [supported, setSupported] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(account?.displayName ?? '');
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  // Signed out on /me#join=… (a return from Facebook) with no Join button to read it: the fragment
  // goes, so it is not read again later (C15 item 33). A member's WaysPanel and the Join button read
  // and remove it themselves.
  const joinOffered = Boolean(join);
  useEffect(() => {
    if (account || joinOffered) return;
    const { hash, pathname, search } = window.location;
    if (hash.startsWith('#join=')) history.replaceState(history.state, '', pathname + search);
  }, [account, joinOffered]);

  useEffect(() => {
    // Known only in the browser; the server rendered the usual buttons.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(browserSupportsWebAuthn());
  }, []);

  const run = async (what: string, steps: () => Promise<string | null>) => {
    setBusy(what);
    setProblem(null);
    try {
      const failed = await steps();
      if (failed) setProblem(problemKey(failed));
      else router.refresh();
    } catch (error) {
      setProblem(problemKey(error instanceof Error ? error.name : 'unknown'));
    } finally {
      setBusy(null);
    }
  };

  const signIn = () =>
    run('signin', async () => {
      const options = await call<Parameters<typeof startAuthentication>[0]['optionsJSON']>('/api/auth/login/options');
      if (!options.ok) return options.code;
      const response = await startAuthentication({ optionsJSON: options.data });
      const verified = await call('/api/auth/login/verify', { body: { response } });
      return verified.ok ? null : verified.code;
    });

  const register = (displayName?: string) =>
    run(displayName === undefined ? 'add' : 'create', async () => {
      const options = await call<Parameters<typeof startRegistration>[0]['optionsJSON']>('/api/auth/register/options', { body: displayName === undefined ? {} : { displayName } });
      if (!options.ok) return options.code;
      const response = await startRegistration({ optionsJSON: options.data });
      const verified = await call('/api/auth/register/verify', { body: { response } });
      if (verified.ok && displayName === undefined) toast(t('contrib.me.passkey.added'), ways ? { duration: 6000 } : undefined);
      return verified.ok ? null : verified.code;
    });

  const signOut = () =>
    run('signout', async () => {
      // Every tab's "Keep my area" sender stops before this browser is signed out (C15 item 37).
      broadcastHereStop();
      const result = await call('/api/auth/logout');
      if (result.ok) {
        forgetWords();
        forgetReader();
        await forgetSavedPages();
      }
      return result.ok ? null : result.code;
    });

  const remove = (credentialId: string) =>
    run(`remove:${credentialId}`, async () => {
      const result = await call(`/api/auth/passkeys/${encodeURIComponent(credentialId)}`, { method: 'DELETE' });
      setConfirmRemove(null);
      return result.ok ? null : result.code;
    });

  const rename = () =>
    run('rename', async () => {
      const result = await call('/api/auth/account', { method: 'PATCH', body: { displayName: newName } });
      if (result.ok) setRenaming(false);
      return result.ok ? null : result.code;
    });

  const problemLine = problem && (
    <p role="alert" className="text-small font-medium text-st-overdue" data-testid="account-problem">
      {t(problem)}
    </p>
  );

  // With the sign-up switch on (the ways list): "Add a passkey" while there is none, "another" after (C17 item 10).
  const first = passkeys.length === 0;
  const addPasskey = supported && (
    <div>
      {/* The look of the ways' add buttons above it (WaysPanel's ADD_BUTTON, C18 N4): one style, one width. */}
      <Button
        variant="outline"
        className="min-h-12 w-full justify-start gap-3 text-left"
        onClick={() => void register()}
        busy={busy === 'add'}
        disabled={busy !== null}
        icon={<Plus aria-hidden className="size-5 text-accent" />}
        data-testid="add-passkey"
      >
        {t(first ? 'contrib.me.passkey.add.first' : 'contrib.me.passkey.add')}
      </Button>
      <p className="mt-1.5 text-caption text-muted">{t(first ? 'contrib.me.passkey.addHint.first' : 'contrib.me.passkey.addHint.ways')}</p>
    </div>
  );

  if (!account && join) {
    return (
      <div className="flex flex-col gap-4" data-testid="account-signed-out">
        <p className="text-body text-fg">{join.lead}</p>
        <JoinButton label={join.button} className="w-full" />
      </div>
    );
  }

  if (!account) {
    return (
      <div className="flex flex-col gap-4" data-testid="account-signed-out">
        <p className="text-body text-fg">{t('contrib.me.intro')}</p>
        <p className="flex gap-3 rounded-2xl bg-surface-2 p-3 text-small text-muted">
          <Fingerprint aria-hidden className="mt-0.5 size-5 flex-none text-accent" />
          {t('contrib.me.passkeyWhat')}
        </p>
        {!supported ? (
          <p className="text-small text-muted" data-testid="no-webauthn">
            {t('contrib.me.noWebauthn')}
          </p>
        ) : (
          <>
            <Button variant="primary" onClick={() => void signIn()} busy={busy === 'signin'} disabled={busy !== null} icon={<KeyRound aria-hidden className="size-5" />} data-testid="signin">
              {t('contrib.me.signIn')}
            </Button>
            <div className="flex items-center gap-3 text-caption text-muted" aria-hidden>
              <span className="h-px flex-1 bg-line" />
              {t('contrib.me.newHere')}
              <span className="h-px flex-1 bg-line" />
            </div>
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void register(name);
              }}
            >
              <label htmlFor={`${id}-name`} className="text-small font-semibold text-fg">
                {t('contrib.me.nameLabel')}
              </label>
              <input
                id={`${id}-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={DISPLAY_NAME_MAX * 4}
                autoComplete="nickname"
                placeholder={t('contrib.me.namePlaceholder')}
                aria-describedby={`${id}-name-hint`}
                className="h-12 rounded-full border border-line bg-surface px-4 text-body text-fg placeholder:text-muted focus:outline-2 focus:outline-offset-2 focus:outline-accent"
                data-testid="display-name"
              />
              <p id={`${id}-name-hint`} className="text-caption text-muted">
                {t('contrib.me.nameHint')}
              </p>
              <Button type="submit" variant="outline" busy={busy === 'create'} disabled={busy !== null} icon={<Fingerprint aria-hidden className="size-5" />} data-testid="create-account">
                {t('contrib.me.create')}
              </Button>
            </form>
          </>
        )}
        {problemLine}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5" data-testid="account-signed-in">
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex size-12 flex-none items-center justify-center rounded-full bg-accent-soft text-title font-semibold text-accent">
          {[...account.displayName][0]?.toUpperCase()}
        </span>
        {renaming ? (
          <form
            className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void rename();
            }}
          >
            <label htmlFor={`${id}-rename`} className="sr-only">
              {t('contrib.me.nameLabel')}
            </label>
            <input
              id={`${id}-rename`}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              maxLength={DISPLAY_NAME_MAX * 4}
              className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-body text-fg focus:outline-2 focus:outline-offset-2 focus:outline-accent"
            />
            <Button type="submit" variant="soft" className="h-11" busy={busy === 'rename'}>
              {t('contrib.me.save')}
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setRenaming(false)}>
              {t('contrib.me.cancel')}
            </Button>
          </form>
        ) : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-title font-semibold text-fg" data-testid="account-name">
              {account.displayName}
            </p>
            <p className="text-small text-muted">{t(ways ? 'contrib.me.signedInNote.ways' : 'contrib.me.signedInNote')}</p>
          </div>
        )}
        {!renaming && (
          <button type="button" onClick={() => setRenaming(true)} aria-label={t('contrib.me.rename')} title={t('contrib.me.rename')} className="pressable flex size-11 flex-none items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg">
            <Pencil aria-hidden className="size-5" />
          </button>
        )}
      </div>

      {ways ? (
        <WaysPanel {...ways} passkeys={passkeys}>
          {addPasskey}
        </WaysPanel>
      ) : (
        <div>
          <h3 className="text-small font-semibold text-muted">{t('contrib.me.passkeys')}</h3>
          <ul className="mt-2 flex flex-col divide-y divide-line rounded-2xl border border-line" data-testid="passkeys">
            {passkeys.map((p, i) => (
              <li key={p.credentialId} className="flex flex-wrap items-center gap-3 px-3 py-2.5" data-testid="passkey">
                <KeyRound aria-hidden className="size-5 flex-none text-muted" />
                <div className="min-w-0 flex-1">
                  <p className="text-small font-medium text-fg">
                    {t('contrib.me.passkey.name', { n: i + 1 })} · <span className="font-normal text-muted">{t(p.deviceType === 'multiDevice' ? 'contrib.me.passkey.synced' : 'contrib.me.passkey.device')}</span>
                  </p>
                  <p className="text-caption text-muted">
                    {t('contrib.me.passkey.created', { date: formatDate(p.createdAt, lang) })}
                    {p.lastUsedAt && <> · {t('contrib.me.passkey.used', { date: formatDate(p.lastUsedAt, lang) })}</>}
                  </p>
                </div>
                {confirmRemove === p.credentialId ? (
                  <div className="flex w-full flex-wrap items-center justify-end gap-2">
                    <p className="min-w-0 flex-1 text-small text-fg">{t('contrib.me.passkey.removeConfirm')}</p>
                    <Button variant="outline" className="h-10" onClick={() => void remove(p.credentialId)} busy={busy === `remove:${p.credentialId}`} data-testid="passkey-remove-confirm">
                      {t('contrib.me.passkey.remove')}
                    </Button>
                    <Button variant="ghost" className="h-10" onClick={() => setConfirmRemove(null)}>
                      {t('contrib.me.cancel')}
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => (passkeys.length > 1 ? setConfirmRemove(p.credentialId) : setProblem('contrib.me.passkey.last'))}
                    aria-label={`${t('contrib.me.passkey.remove')}: ${t('contrib.me.passkey.name', { n: i + 1 })}`}
                    title={t('contrib.me.passkey.remove')}
                    className={cn('pressable flex size-11 flex-none items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg')}
                    data-testid="passkey-remove"
                  >
                    <Trash2 aria-hidden className="size-5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {supported && (
            <div className="mt-3">
              <Button variant="soft" onClick={() => void register()} busy={busy === 'add'} disabled={busy !== null} icon={<Plus aria-hidden className="size-5" />} data-testid="add-passkey">
                {t('contrib.me.passkey.add')}
              </Button>
              <p className="mt-1.5 text-caption text-muted">{t('contrib.me.passkey.addHint')}</p>
            </div>
          )}
        </div>
      )}

      {problemLine}

      <div className="border-t border-line pt-4">
        <Button variant="outline" onClick={() => void signOut()} busy={busy === 'signout'} icon={<LogOut aria-hidden className="size-5" />} data-testid="signout">
          {t(ways ? 'contrib.me.signOut.ways' : 'contrib.me.signOut')}
        </Button>
      </div>
    </div>
  );
}
