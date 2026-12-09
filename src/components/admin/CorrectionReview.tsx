'use client';

// A moderator's decision on one correction request (/admin/corrections): accepted (DeshMap should
// change something), not right, or already corrected — with an optional note for moderators. The
// server writes it to the log; the list is then reloaded.

import { Check, CheckCheck, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { call } from '@/lib/contrib/client';

type Status = 'accepted' | 'rejected' | 'done';

const ICONS = { accepted: Check, rejected: X, done: CheckCheck } as const;

export function CorrectionReview({ requestId }: { requestId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const noteId = useId();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<Status | null>(null);
  const [problem, setProblem] = useState<'admin.action.conflict' | 'admin.action.signedOut' | 'admin.action.failed' | null>(null);

  const decide = async (status: Status) => {
    setBusy(status);
    setProblem(null);
    const result = await call('/api/admin/corrections', { body: { requestId, status, note: note.trim() || undefined } });
    setBusy(null);
    if (!result.ok) {
      setProblem(result.code === 'wrong_status' ? 'admin.action.conflict' : result.code === 'signed_out' ? 'admin.action.signedOut' : 'admin.action.failed');
      return;
    }
    toast(t('admin.corrections.saved', { status: t(`admin.corrections.status.${status}`) }));
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-3" data-testid="correction-review">
      <div className="flex flex-col gap-1">
        <label htmlFor={noteId} className="text-small font-medium text-fg">
          {t('admin.corrections.noteLabel')}
        </label>
        <textarea
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={500}
          className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-body text-fg"
          data-testid="correction-note"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {(['accepted', 'rejected', 'done'] as const).map((status) => {
          const Icon = ICONS[status];
          return (
            <Button
              key={status}
              variant={status === 'accepted' ? 'primary' : 'outline'}
              className="h-11"
              busy={busy === status}
              disabled={busy !== null}
              icon={<Icon aria-hidden className="size-5" />}
              onClick={() => void decide(status)}
              data-testid={`correction-${status}`}
            >
              {t(`admin.corrections.mark.${status}`)}
            </Button>
          );
        })}
      </div>
      {problem && (
        <p role="alert" className="text-small font-medium text-st-overdue">
          {t(problem)}
        </p>
      )}
    </div>
  );
}
