// /following (docs/SPEC.md §9): what this device follows and what is new in it. Owner: the
// follow/offline session. The list lives on the device, so the page is the same for everyone and
// the content is drawn in the browser (src/components/follow/FollowingView.tsx); the service
// worker saves it like any page, and offline it shows the last answer it had.

import type { Metadata } from 'next';
import { FollowingView } from '@/components/follow/FollowingView';
import { JoinButton } from '@/components/join/JoinButton';
import { JoinReturn } from '@/components/join/JoinReturn';
import { PageFrame } from '@/components/shell/PageFrame';
import { signupLive } from '@/lib/auth/send';
import { currentAccount } from '@/lib/auth/session';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('follow.page.title'), robots: { index: false } };
}

export default async function FollowingPage() {
  const { t } = await getT();
  // Network step 2 (B2): a visitor may join from here, and the follows become the account's. With
  // the switch off (or no way set up) the session cookie is not read and the page is as before.
  const live = signupLive();
  const join = live && !(await currentAccount());
  return (
    <PageFrame>
      <h1 className="text-page font-bold text-fg">{t('follow.page.title')}</h1>
      <p className="mt-1 text-body text-muted">{t('follow.page.intro')}</p>
      {join && (
        <div className="mt-4 flex items-center gap-3 rounded-card border border-line bg-surface p-3" data-testid="following-join">
          <p className="min-w-0 flex-1 text-small text-fg">{t('join.entry.following')}</p>
          <JoinButton label={t('join.entry.button')} className="flex-none px-4" />
        </div>
      )}
      {/* A member back from Facebook (#join=done) is told so here too (card C10b). */}
      {live && !join && <JoinReturn done={t('join.done.signed.in')} />}
      <FollowingView />
    </PageFrame>
  );
}
