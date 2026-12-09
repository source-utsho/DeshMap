// ROUTE STUB — owner: the open-data session (dev port 3245).
// TODO(data): the API guide (/api/v1/*), bulk downloads, OCDS, licences and attribution of the
// sources, how locations are derived and how precise they are, known limits (docs/SPEC.md §12).
// Long text belongs in a server-only content module of this route, not in the messages.

import type { Metadata } from 'next';
import { PageFrame } from '@/components/shell/PageFrame';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('data.page.title') };
}

export default async function DataPage() {
  const { t } = await getT();
  return (
    <PageFrame stub width="wide">
      <h1 className="text-page font-bold text-fg">{t('data.page.title')}</h1>
      <p className="mt-2 text-body text-muted">{t('data.page.intro')}</p>
    </PageFrame>
  );
}
