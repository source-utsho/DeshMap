'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { call } from '@/lib/contrib/client';

export function AdminSignOut() {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      className="h-11"
      busy={busy}
      icon={<LogOut aria-hidden className="size-4" />}
      data-testid="admin-signout"
      onClick={async () => {
        setBusy(true);
        await call('/api/admin/logout');
        setBusy(false);
        router.refresh();
      }}
    >
      {t('admin.signOut')}
    </Button>
  );
}
