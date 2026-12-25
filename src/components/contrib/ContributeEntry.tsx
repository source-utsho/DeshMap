// SLOT — owner: the contributions session. The way in from a work page: what a citizen can add
// (photos, the site on the map, a report), each one tap from its form. Server component.
//
// With posts on (network step 3, C2, C67) "Post" takes the place of photos and reports; the site on
// the map stays, still without an account and still after a moderator.

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { PostButton } from '@/components/posts/PostButton';
import { cn } from '@/components/ui/cn';
import { currentAccount } from '@/lib/auth/session';
import { contributePath } from '@/lib/contrib/paths';
import { getT } from '@/lib/i18n/server';
import { postsLive } from '@/lib/posts/live';
import { drawnFor } from '@/lib/posts/mark';
import { photoLimits } from '@/lib/posts/settings';
import { KIND_ICONS } from './ContributionCard';

export interface ContributeEntryProps {
  /** The work's record id (any member's id works; app tables store record ids). */
  recordId: string;
  /** The work's name, as the page's header gives it: the post sheet says which page a post is for. */
  name: string;
  /** The work has a pin or a road line a visitor may confirm (docs/LOCATE.md method 8): offer "Is this the site?" first. */
  canConfirm?: boolean;
  className?: string;
}

export async function ContributeEntry({ recordId, name, canConfirm = false, className }: ContributeEntryProps) {
  const { t } = await getT();
  const posts = postsLive();
  const member = posts ? drawnFor(await currentAccount()) : null;
  const KINDS = posts
    ? canConfirm
      ? (['pin', 'confirm'] as const)
      : (['pin'] as const)
    : canConfirm
      ? (['confirm', 'photos', 'pin', 'report'] as const)
      : (['photos', 'pin', 'report'] as const);
  return (
    <section aria-labelledby="contribute-h" className={cn('rounded-card border border-line bg-surface-2/60 p-4', className)} data-testid="contribute-entry">
      <h2 id="contribute-h" className="text-title font-semibold text-fg">
        {t('contrib.entry.heading')}
      </h2>
      {posts ? (
        <>
          <p className="mt-1 text-small text-muted">{t('compose.entry.note')}</p>
          <PostButton page={{ kind: 'work', id: recordId, name }} member={member} limits={photoLimits()} label={t('compose.post.button')} lead={t('compose.lead.post')} className="mt-3 w-full sm:w-auto" />
          <p className="mt-4 text-small text-muted">{t('compose.entry.map')}</p>
        </>
      ) : (
        <p className="mt-1 text-small text-muted">{t('contrib.entry.note')}</p>
      )}
      <ul className={cn('mt-3 grid grid-cols-1 gap-2', posts ? 'sm:grid-cols-2' : canConfirm ? 'sm:grid-cols-4' : 'sm:grid-cols-3')}>
        {KINDS.map((kind) => {
          const Icon = KIND_ICONS[kind];
          return (
            <li key={kind}>
              <Link
                href={contributePath(recordId, kind)}
                className="pressable flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2 text-fg no-underline hover:border-muted/60 sm:h-full sm:flex-col sm:items-start sm:gap-2 sm:py-3"
                data-testid={`contribute-${kind}`}
              >
                <span className="flex size-9 flex-none items-center justify-center rounded-full bg-accent-soft text-accent">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-medium">{t(`contrib.kind.${kind}`)}</span>
                  <span className="block text-caption text-muted">{t(`contrib.kind.${kind}.hint`)}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 flex-none text-muted sm:hidden" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
