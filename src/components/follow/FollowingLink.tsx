'use client';

// The way to /following from any page: a bell with how many things this device follows. Shown only
// once something is followed (before that there is nothing to see there); appears the moment the
// first follow is made, which is also how people learn where their follows went.

import { BellRing } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from '@/components/ui/cn';
import { formatNumber } from '@/lib/format';
import { useFollowState } from '@/lib/follow/client';

export function FollowingLink({ className }: { className?: string }) {
  const { lang, t } = useI18n();
  const { items } = useFollowState();
  const here = usePathname() === '/following';
  if (items.length === 0 || here) return null;
  return (
    <Link
      href="/following"
      aria-label={t('follow.link.label', { n: items.length })}
      title={t('follow.link.label', { n: items.length })}
      data-testid="following-link"
      className={cn('pressable tap relative inline-flex size-11 flex-none items-center justify-center rounded-full text-fg no-underline hover:bg-surface-2', className)}
    >
      <BellRing aria-hidden className="size-5" />
      {/* Bangla is never set below 13px (docs/DESIGN.md "Type"), digits included. */}
      <span aria-hidden className="num absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-accent px-1 text-center text-caption leading-5 font-semibold text-on-accent ring-2 ring-bg">
        {formatNumber(items.length, lang)}
      </span>
    </Link>
  );
}
