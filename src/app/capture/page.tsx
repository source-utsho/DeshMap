// /capture — the capture flow on a page of its own (docs/DESIGN.md "Capture and Find it"): a photo
// of a work, "Is this the site?", "Pin it here". Opened from the Find it list (?work=<record id>,
// &know=1 for "I know where this is") and used as the test page of the flow the camera pane's
// shutter opens (src/components/capture/CaptureFlow.tsx). Owner: capture (X4).
//
// While people's posts are on (network step 3, C15) a photo is a member's post: the post camera, then the
// post sheet (src/components/capture/PhotoPost.tsx). "I know where this is" takes the pin with no photo (C67):
// it goes on to "Place" on the contribute page, from the Find it list and from an address of before.

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CaptureFlow } from '@/components/capture/CaptureFlow';
import { PhotoPost } from '@/components/capture/PhotoPost';
import { workPage } from '@/components/capture/which-work';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { PageFrame } from '@/components/shell/PageFrame';
import { currentAccount } from '@/lib/auth/session';
import { contributePath } from '@/lib/contrib/paths';
import { captureWork } from '@/lib/data/capture';
import { getT } from '@/lib/i18n/server';
import { parseRecordId } from '@/lib/ids/record';
import { postsLive } from '@/lib/posts/live';
import { drawnFor } from '@/lib/posts/mark';
import { photoLimits } from '@/lib/posts/settings';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t(postsLive() ? 'compose.photo.add' : 'capture.page.title'), robots: { index: false } };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CapturePage({ searchParams }: Props) {
  const query = await searchParams;
  const { t, lang } = await getT();
  const record = typeof query.work === 'string' ? parseRecordId(query.work) : null;
  const work = record ? await captureWork(record.id) : null;
  if (postsLive()) {
    if (work && query.know === '1') redirect(contributePath(work.rid, 'pin'));
    const member = drawnFor(await currentAccount());
    return (
      <PageFrame>
        <h1 className="text-page font-bold text-fg">{t('compose.photo.add')}</h1>
        <PhotoPost work={work && { page: workPage(work, lang), sites: work.sites, purchase: work.purchase }} member={member} limits={photoLimits()} label={t('compose.post.button')} lead={t('compose.lead.post')} />
      </PageFrame>
    );
  }
  return (
    <PageFrame>
      <h1 className="text-page font-bold text-fg">{t('capture.page.title')}</h1>
      <div className="mt-4">
        <ClientMessages namespaces={['contrib', 'capture']}>
          <CaptureFlow work={work} knowsWhere={query.know === '1'} />
        </ClientMessages>
      </div>
    </PageFrame>
  );
}
