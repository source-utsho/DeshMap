'use client';

// The line under a send button for photos and reports: sending accepts the terms, and the privacy
// page says what happens to what is sent. Shown before the first send, every time, so nobody sends
// without the two links in reach. Words in `common`, which every page's client gets.

import Link from 'next/link';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';

export function LegalNote({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <p className={cn('text-center text-caption text-muted', className)} data-testid="legal-note">
      {t('common.legal.beforeSend')}{' '}
      <Link href="/terms" className="font-medium" data-testid="legal-terms">
        {t('common.nav.terms')}
      </Link>
      <span aria-hidden> · </span>
      <Link href="/privacy" className="font-medium" data-testid="legal-privacy">
        {t('common.nav.privacy')}
      </Link>
    </p>
  );
}
