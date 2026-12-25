'use client';

// What deleting the account does, and the one confirmation (network step 2, B19, B20; card C12
// part b). Its own chunk with both languages' `join` words: DeleteAccount fetches it on the tap.
//
// The question is in the page, never confirm(): the "Delete account" button gives way to this
// panel, which says first what is deleted and what stays (SPEC §5, as written), with "Keep my
// account" as the main button and focused, so the deletion is a second, deliberate press in
// another place. Escape keeps the account too. The request is POST /api/auth/account/delete with
// { confirm: true } (handoff 88); only its 200 counts as deleted. Then this device's follow list
// and saved pages are cleared (PLAN §2 p) and /me is loaded afresh, signed out.

import { useEffect, useRef, useState } from 'react';
import { forgetReader } from '@/components/posts/list';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { call } from '@/lib/contrib/client';
import { updateFollowState } from '@/lib/follow/device';
import { EMPTY_STATE } from '@/lib/follow/state';
import { join as joinBn } from '@/lib/i18n/messages/bn/join';
import { join as joinEn } from '@/lib/i18n/messages/en/join';
import { forgetSavedPages } from '@/lib/offline/saved';
import { forgetWords } from '@/lib/posts/kept-words';
import { DELETED_HASH, deleteLineFor, leftUnclear, markJustDeleted } from './delete-client';
import { broadcastHereStop } from './here-stop';
import type { Line } from './join-client';
import { useSay } from './parts';

export interface DeleteAccountPanelProps {
  /** Always true while shown (partOr's stand-in retries while it is). */
  open: boolean;
  blocked: boolean;
  onClose: () => void;
}

export function DeleteAccountPanel(props: DeleteAccountPanelProps) {
  const { lang } = useI18n();
  return (
    <I18nProvider lang={lang} messages={{ join: lang === 'bn' ? joinBn : joinEn }}>
      <Panel {...props} />
    </I18nProvider>
  );
}

function Panel({ blocked, onClose }: DeleteAccountPanelProps) {
  const { t } = useI18n();
  const say = useSay();
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  // A try left unclear (broke on the way, or a server error) may have deleted the account: no later
  // answer in this panel may say nothing was deleted.
  const broke = useRef(false);

  useEffect(() => {
    keepRef.current?.focus();
  }, []);

  // The pressed button was disabled while busy, which drops focus to the body: put it on the line.
  useEffect(() => {
    if (line) lineRef.current?.focus();
  }, [line]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const remove = async () => {
    setBusy(true);
    setLine(null);
    // Every other tab's "Keep my area" sender stops before the account goes (C15 item 37).
    broadcastHereStop();
    const result = await call('/api/auth/account/delete', { body: { confirm: true } });
    if (result.ok) {
      updateFollowState(() => EMPTY_STATE);
      forgetWords();
      forgetReader();
      await forgetSavedPages();
      // The one-time flag the signed-out stub needs to say "your account was deleted".
      markJustDeleted();
      // A fresh load, not a client refresh: nothing of the signed-in page stays in memory.
      history.replaceState(null, '', `/me${DELETED_HASH}`);
      window.location.reload();
      return;
    }
    setLine(deleteLineFor(result.code, broke.current));
    if (leftUnclear(result.code)) broke.current = true;
    setBusy(false);
  };

  return (
    <div role="group" aria-labelledby="delete-panel-h" className="mt-3 rounded-card border border-line bg-surface p-4 sm:p-5" data-testid="delete-panel">
      <h3 id="delete-panel-h" className="text-body font-semibold text-fg">
        {t('join.delete.title')}
      </h3>
      <p className="mt-2 text-small text-fg" data-testid="delete-what">
        {t('join.delete.what')}
      </p>
      <p className="mt-2 text-small text-muted">{t('join.delete.also')}</p>
      <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-small text-fg">{t(blocked ? 'join.delete.final.blocked' : 'join.delete.final')}</p>
      {line && (
        <p ref={lineRef} tabIndex={-1} role="alert" className="mt-3 text-small text-fg outline-none" data-testid="delete-line">
          {say(line)}
        </p>
      )}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Button ref={keepRef} variant="primary" className="min-h-11" onClick={onClose} disabled={busy} data-testid="delete-keep">
          {t('join.delete.keep')}
        </Button>
        {/* Deleting is the dangerous answer: the red outline of the ways' "Remove" (C18 N5); keeping is the primary one, with the focus. */}
        <Button variant="outline" className="min-h-11 border-st-overdue! text-st-overdue!" onClick={() => void remove()} busy={busy} data-testid="delete-confirm">
          {t('join.delete.confirm')}
        </Button>
      </div>
    </div>
  );
}
