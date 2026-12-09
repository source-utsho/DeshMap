'use client';

import { Ban, Check, EyeOff, ShieldOff, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { useToast } from '@/components/ui/Toast';
import { call } from '@/lib/contrib/client';
import { ReasonPicker } from './ReasonPicker';

type Open = 'reject' | 'remove' | 'block' | null;

function failureKey(code: string) {
  if (code === 'wrong_status') return 'admin.action.conflict' as const;
  if (code === 'signed_out') return 'admin.action.signedOut' as const;
  return 'admin.action.failed' as const;
}

/**
 * A moderator's decision on one item: approve, or reject with a reason (waiting items); take down
 * with a reason (published ones); block the sender (anywhere). Each change is confirmed by the
 * server, written to the log there, and the list is then reloaded.
 */
export function ModerationActions({ contributionId, identityId, mode, authorBlocked }: { contributionId: string; identityId: string; mode: 'queue' | 'published'; authorBlocked: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState<Open>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<ReturnType<typeof failureKey> | null>(null);

  const act = async (what: 'approve' | 'reject' | 'remove' | 'block' | 'unblock') => {
    setBusy(what);
    setProblem(null);
    const result =
      what === 'block' || what === 'unblock'
        ? await call<{ rejected: number }>('/api/admin/block', { body: { identityId, action: what, reason } })
        : await call('/api/admin/moderate', { body: { contributionId, action: what, reason: what === 'approve' ? undefined : reason } });
    setBusy(null);
    if (!result.ok) return setProblem(failureKey(result.code));
    toast(
      what === 'block'
        ? t('admin.action.done.block', { n: (result.data as { rejected: number }).rejected })
        : what === 'unblock'
          ? t('admin.action.done.unblock')
          : t(`admin.action.done.${what}`),
    );
    setOpen(null);
    router.refresh();
  };

  const toggle = (which: Open) => {
    setOpen((o) => (o === which ? null : which));
    setReason('');
    setProblem(null);
  };

  return (
    <div className="flex flex-col gap-3" data-testid="moderation-actions">
      <div className="flex flex-wrap gap-2">
        {mode === 'queue' && (
          <>
            <Button variant="primary" className="h-11" busy={busy === 'approve'} disabled={busy !== null} onClick={() => void act('approve')} icon={<Check aria-hidden className="size-5" />} data-testid="approve">
              {t('admin.action.approve')}
            </Button>
            <Button variant="outline" className={cn('h-11', open === 'reject' && 'border-fg')} aria-expanded={open === 'reject'} onClick={() => toggle('reject')} icon={<X aria-hidden className="size-5" />} data-testid="reject">
              {t('admin.action.reject')}
            </Button>
          </>
        )}
        {mode === 'published' && (
          <Button variant="outline" className={cn('h-11', open === 'remove' && 'border-fg')} aria-expanded={open === 'remove'} onClick={() => toggle('remove')} icon={<EyeOff aria-hidden className="size-5" />} data-testid="remove">
            {t('admin.action.remove')}
          </Button>
        )}
        {authorBlocked ? (
          <Button variant="ghost" className="h-11" busy={busy === 'unblock'} onClick={() => void act('unblock')} icon={<ShieldOff aria-hidden className="size-5" />} data-testid="unblock">
            {t('admin.action.unblock')}
          </Button>
        ) : (
          <Button variant="ghost" className={cn('h-11', open === 'block' && 'bg-surface-2')} aria-expanded={open === 'block'} onClick={() => toggle('block')} icon={<Ban aria-hidden className="size-5" />} data-testid="block">
            {t('admin.action.block')}
          </Button>
        )}
      </div>

      {(open === 'reject' || open === 'remove' || open === 'block') && (
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/60 p-3">
          {open === 'block' && <p className="text-small text-fg">{t('admin.action.blockHint')}</p>}
          <ReasonPicker onChange={setReason} />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" className="h-11" busy={busy === open} disabled={!reason || busy !== null} onClick={() => void act(open)} data-testid="confirm">
              {t('admin.action.confirm')}: {open === 'reject' ? t('admin.action.reject') : open === 'remove' ? t('admin.action.remove') : t('admin.action.block')}
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => toggle(null)}>
              {t('admin.action.cancel')}
            </Button>
          </div>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-small font-medium text-st-overdue">
          {t(problem)}
        </p>
      )}
    </div>
  );
}

/** Takes one photo of a set down (the rest stay), with a reason. */
export function PhotoRemove({ mediaId }: { mediaId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ReturnType<typeof failureKey> | null>(null);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="pressable -ml-2 inline-flex min-h-10 items-center gap-1 rounded-full px-2 text-left text-caption font-medium text-muted hover:bg-surface-2 hover:text-fg" data-testid="photo-remove">
        <EyeOff aria-hidden className="size-3.5" />
        {t('admin.action.removePhoto')}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface-2/60 p-2">
      <ReasonPicker onChange={setReason} />
      <div className="flex flex-wrap gap-1.5">
        <Button
          variant="primary"
          className="h-10 px-4 text-small"
          busy={busy}
          disabled={!reason}
          data-testid="photo-remove-confirm"
          onClick={async () => {
            setBusy(true);
            const result = await call('/api/admin/photo', { body: { mediaId, reason } });
            setBusy(false);
            if (!result.ok) return setProblem(failureKey(result.code));
            toast(t('admin.action.done.photo'));
            setOpen(false);
            router.refresh();
          }}
        >
          {t('admin.action.confirm')}
        </Button>
        <Button variant="ghost" className="h-10 px-3 text-small" onClick={() => setOpen(false)}>
          {t('admin.action.cancel')}
        </Button>
      </div>
      {problem && <p role="alert" className="text-caption text-st-overdue">{t(problem)}</p>}
    </div>
  );
}
