// /capture — the capture flow on a page of its own (docs/DESIGN.md "Capture and Find it"): a photo
// of a work, "Is this the site?", "Pin it here". Opened from the Find it list (?work=<record id>,
// &know=1 for "I know where this is") and used as the test page of the flow the camera pane's
// shutter opens (src/components/capture/CaptureFlow.tsx). Owner: capture (X4).

import type { Metadata } from 'next';
import { CaptureFlow } from '@/components/capture/CaptureFlow';
import { ClientMessages } from '@/components/providers/ClientMessages';
import { PageFrame } from '@/components/shell/PageFrame';
import { captureWork } from '@/lib/data/capture';
import { getT } from '@/lib/i18n/server';
import { parseRecordId } from '@/lib/ids/record';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('capture.page.title'), robots: { index: false } };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CapturePage({ searchParams }: Props) {
  const query = await searchParams;
  const { t } = await getT();
  const record = typeof query.work === 'string' ? parseRecordId(query.work) : null;
  const work = record ? await captureWork(record.id) : null;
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
