// /auth/facebook/retry — where a return from Facebook with no flow to go back to lands (C17 item 11):
// opened in another browser, such as Facebook's own in-app one, or too late. The callback sends the
// browser here (303) instead of drawing a bare page of its own, so the person meets DeshMap's own
// look: the frame, the type, the pill button. It still is a page and not the map with the sheet
// (handoff 86): in an in-app browser that would only start the same failing round again unseen.
// It echoes nothing from the request. Absent with the switch off or Facebook not set up.

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageFrame } from '@/components/shell/PageFrame';
import { buttonClass } from '@/components/ui/Button';
import { facebookConfig } from '@/lib/auth/facebook';
import { waysSetUp } from '@/lib/auth/send';
import { getT } from '@/lib/i18n/server';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

function open(): boolean {
  return netSignup() && facebookConfig() !== null && waysSetUp().includes('facebook');
}

export async function generateMetadata(): Promise<Metadata> {
  if (!open()) return {};
  const { t } = await getT();
  return { title: t('contrib.facebook.retry.title'), robots: { index: false }, referrer: 'no-referrer' };
}

export default async function FacebookRetryPage() {
  if (!open()) notFound();
  const { t } = await getT();
  return (
    <PageFrame>
      <div data-testid="facebook-retry">
        <h1 className="text-page font-bold text-fg">{t('contrib.facebook.retry.title')}</h1>
        <p className="mt-3 text-body text-fg">{t('contrib.facebook.retry.body')}</p>
        <p className="mt-2 text-body text-muted" data-testid="facebook-retry-in-app">
          {t('contrib.facebook.retry.inApp')}
        </p>
        {/* A full load, not a client step: the map starts fresh and its Join button reads #join=retry. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/?pane=stories#join=retry" className={buttonClass('primary', 'mt-6 w-full sm:w-auto')} data-testid="facebook-retry-link">
          {t('contrib.facebook.retry.link')}
        </a>
      </div>
    </PageFrame>
  );
}
