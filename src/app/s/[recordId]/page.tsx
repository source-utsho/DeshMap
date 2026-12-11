// A work's story as a page of its own (a link, a reload, a shared address): the same parts as over
// the map (src/components/story/Story.tsx); closing it goes to the map at the work's place.
// No loading.tsx: notFound() must answer 404 (docs/ARCHITECTURE.md "Request flow").

import type { Metadata } from 'next';
import { Story } from '@/components/story/Story';
import { workHeadline } from '@/components/work/WorkCard';
import { getWork } from '@/lib/data';
import { getT } from '@/lib/i18n/server';

type Props = { params: Promise<{ recordId: string }> };

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { recordId } = await params;
  const { lang, t } = await getT();
  const work = await getWork(decode(recordId));
  if (!work) return { title: t('common.notFound.title'), robots: { index: false } };
  // The work's page is the address to index and share; the story is a way of reading it.
  return { title: workHeadline(work.card, lang), alternates: { canonical: `/w/${encodeURIComponent(work.recordId)}` } };
}

export default async function StoryPage({ params }: Props) {
  const { recordId } = await params;
  return (
    <main>
      <Story recordId={decode(recordId)} mode="page" />
    </main>
  );
}
