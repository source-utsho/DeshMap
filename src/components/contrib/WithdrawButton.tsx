'use client';

import { Undo2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { call } from '@/lib/contrib/client';

/** The author takes back an item no moderator has looked at yet (asks once first). */
export function WithdrawButton({ id }: { id: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!asking) {
    return (
      <Button variant="ghost" className="h-10 px-3 text-small" onClick={() => setAsking(true)} icon={<Undo2 aria-hidden className="size-4" />} data-testid="withdraw">
        {t('contrib.me.withdraw')}
      </Button>
    );
  }
  return (
    <div className="flex w-full flex-wrap items-center justify-end gap-2">
      <p className="min-w-0 flex-1 text-small text-fg">{t('contrib.me.withdrawConfirm')}</p>
      <Button
        variant="outline"
        className="h-10 px-4 text-small"
        busy={busy}
        data-testid="withdraw-confirm"
        onClick={async () => {
          setBusy(true);
          const result = await call(`/api/contrib/${id}`, { method: 'DELETE' });
          setBusy(false);
          setAsking(false);
          toast(result.ok ? t('contrib.me.withdrawn') : t('contrib.error.generic'));
          if (result.ok) router.refresh();
        }}
      >
        {t('contrib.me.withdraw')}
      </Button>
      <Button variant="ghost" className="h-10 px-3 text-small" onClick={() => setAsking(false)}>
        {t('contrib.me.cancel')}
      </Button>
    </div>
  );
}
