// One header for the work, place, firm and office pages (network step 1, A15–A18 in
// docs/specs/network-1-pages-feed/SPEC.md): what kind of page it is, the name, one line of facts
// from the record, Follow and Share, the follower count from 5 up, and the line that says the page
// is made from the public record. Shown only while the step's switch is on; each page keeps its
// old title block otherwise. Never names an official, never says who follows.

import type { ReactNode } from 'react';
import { FollowButton } from '@/components/follow/FollowButton';
import { ShareButton } from '@/components/share/ShareButton';
import { sql } from '@/lib/db';
import { followerCount, followerCountShown } from '@/lib/follow/count';
import { normaliseFollowId, type FollowKind } from '@/lib/follow/types';
import { getT } from '@/lib/i18n/server';

export interface PageHeaderProps {
  kind: FollowKind;
  /** The page's follow id: record id, place id, firm id or office id. */
  id: string;
  /** The h1. */
  name: string;
  /** The page's name as the record prints it, when it differs (a work's official title). */
  nameNote?: ReactNode;
  /** One line of facts from the record. */
  facts?: ReactNode;
  /** Beside the name, on the trailing side (a place's key map). */
  aside?: ReactNode;
  /** The headline shared with the link; the name if not given. */
  shareTitle?: string;
}

async function shownCount(kind: FollowKind, id: string): Promise<number | null> {
  const canonical = normaliseFollowId(kind, id);
  if (!canonical) return null;
  try {
    return followerCountShown(await followerCount(sql, kind, canonical));
  } catch {
    // A count that cannot be read is left out; the page itself must still open.
    return null;
  }
}

export async function PageHeader({ kind, id, name, nameNote, facts, aside, shareTitle }: PageHeaderProps) {
  const [{ t }, followers] = await Promise.all([getT(), shownCount(kind, id)]);
  const record = kind === 'office' ? t('common.page.record.office') : kind === 'firm' ? t('common.page.record.firm') : t('common.page.record');
  return (
    <header className="flex flex-col gap-3" data-testid="page-header" data-kind={kind}>
      <div className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-small text-muted" data-testid="page-header-kind">
            {t(`common.page.kind.${kind}`)}
          </p>
          <h1 className="text-page font-bold break-words text-fg">{name}</h1>
          {nameNote}
          {facts && (
            <div className="mt-1 min-w-0 text-small break-words text-muted" data-testid="page-header-facts">
              {facts}
            </div>
          )}
        </div>
        {aside}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2" role="group" aria-label={t('common.page.actions')}>
        <FollowButton kind={kind} id={id} />
        <ShareButton kind={kind} id={id} title={shareTitle ?? name} />
        {followers !== null && (
          <p className="text-small text-muted" data-testid="follower-count">
            {t('common.page.followers', { n: followers })}
          </p>
        )}
      </div>
      <p className="text-caption text-muted" data-testid="page-header-record">
        {record}
      </p>
    </header>
  );
}

/**
 * The next fact of the facts line, after a middle dot. The dot stays with the fact it leads, so a
 * wrapped line never ends or starts on a lone dot.
 */
export function NextFact({ children }: { children: ReactNode }) {
  return (
    <span className="whitespace-nowrap">
      <span aria-hidden className="mx-1.5">
        ·
      </span>
      {children}
    </span>
  );
}
