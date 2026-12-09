'use client';

import { ShieldOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { call } from '@/lib/contrib/client';

export function UnblockButton({ identityId }: { identityId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      className="h-11"
      busy={busy}
      icon={<ShieldOff aria-hidden className="size-4" />}
      data-testid="unblock"
      onClick={async () => {
        setBusy(true);
        const result = await call('/api/admin/block', { body: { identityId, action: 'unblock' } });
        setBusy(false);
        toast(result.ok ? t('admin.action.done.unblock') : t('admin.action.failed'));
        if (result.ok) router.refresh();
      }}
    >
      {t('admin.action.unblock')}
    </Button>
  );
}
