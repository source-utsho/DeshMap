// ROUTE STUB — owner: the contributions session (dev port 3246). Keep the data call.
// TODO(contrib): pin the site, up to 4 photos (before / during / after), a report (category + 500
// characters); pending until a moderator approves (docs/SPEC.md §8). State-changing requests go
// through src/lib/http (same origin, rate limits) and src/lib/identity (ensureIdentity).

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageFrame } from '@/components/shell/PageFrame';
import { workHeadline } from '@/components/work/WorkCard';
import { getWork } from '@/lib/data';
import { getT } from '@/lib/i18n/server';
import { workPath } from '@/lib/ids';

type Props = { params: Promise<{ recordId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('contrib.page.title'), robots: { index: false } };
}

export default async function ContributePage({ params }: Props) {
  const { recordId } = await params;
  const { lang, t } = await getT();
  const work = await getWork(recordId);
  if (!work) notFound();
  return (
    <PageFrame stub>
      <h1 className="text-page font-bold text-fg">{t('contrib.page.title')}</h1>
      <p className="mt-2 text-body">
        <Link href={workPath(work.recordId)}>{workHeadline(work.card, lang)}</Link>
      </p>
      <p className="mt-3 text-small text-muted">{t('contrib.entry.note')}</p>
    </PageFrame>
  );
}
