import { Building, HardHat } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { cn } from '@/components/ui/cn';
import { DateText } from '@/components/ui/DateText';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { Money } from '@/components/ui/Money';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { StageChip } from '@/components/ui/StageChip';
import { workHeadline } from '@/components/work/WorkCard';
import type { WorkCardData } from '@/lib/data/types';
import { daysUntil } from '@/lib/format';
import { isCouncilWorkId, placeName, stageDateLabel, uiWord, workTypeLabel, type Lang } from '@/lib/i18n';
import { workPath } from '@/lib/ids';
import { Highlight } from './Highlight';

/**
 * A work in search results: the work card (src/components/work/WorkCard.tsx, same layout and
 * order) with the query's words marked, and the official title under the plain headline — a
 * person's words often match the title, which the headline (type + place) does not repeat.
 * Renders on the server.
 */
export function SearchWorkCard({ work, words, lang, titleLabel }: { work: WorkCardData; words: string[]; lang: Lang; titleLabel: string }) {
  const TypeIcon = WORK_TYPE_ICONS[work.workType];
  const headline = workHeadline(work, lang);
  const title = work.title && work.title !== headline ? work.title : null;
  const days = work.keyDate ? daysUntil(work.keyDate) : null;
  const party = work.firm?.name ?? work.office?.name ?? null;

  return (
    <Card stage={work.stage} className="transition-colors duration-150 hover:border-muted/60">
      <div data-testid="work-card" data-work-id={work.workId} data-stage={work.stage} data-precision={work.precision}>
        <h3 className="clamp-2 text-card font-semibold text-fg">
          <Link href={workPath(work.recordId)} className="text-fg no-underline after:absolute after:inset-0 after:content-['']">
            <Highlight text={headline} words={words} />
          </Link>
        </h3>
        {title && (
          <p className="clamp-2 mt-1 text-small break-words text-muted">
            <span className="sr-only">{titleLabel}: </span>
            <Highlight text={title} words={words} />
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <span className={cn('inline-flex min-w-0 items-center gap-1 text-small text-muted')}>
            <TypeIcon aria-hidden className="size-4 flex-none" />
            <span className="sr-only">
              {uiWord('workType', lang)}: {workTypeLabel(work.workType, lang)}.
            </span>
            {work.place && <span className="min-w-0 break-words">{placeName(work.place, lang)}</span>}
          </span>
          <PrecisionBadge precision={work.precision} lang={lang} />
        </div>
        <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
          <Money taka={work.valueTaka} kind={work.valueKind ?? undefined} lang={lang} />
          <StageChip stage={work.stage} lang={lang} planStale={work.planStale} />
        </div>
        {(work.keyDate || party) && (
          <div className="mt-2.5 flex flex-col gap-0.5 text-small text-muted">
            {work.keyDate && (
              <p>
                {stageDateLabel(work.stage, lang, days !== null && days < 0, { council: isCouncilWorkId(work.recordId) })} <DateText date={work.keyDate} lang={lang} className="text-fg" />
              </p>
            )}
            {party && (
              <p className="flex min-w-0 items-start gap-1.5">
                {work.firm ? <HardHat aria-hidden className="mt-[0.1875rem] size-4 flex-none" /> : <Building aria-hidden className="mt-[0.1875rem] size-4 flex-none" />}
                <span className="sr-only">{work.firm ? uiWord('firm', lang) : uiWord('office', lang)}: </span>
                <span className="clamp-2 min-w-0 break-words">
                  <Highlight text={party} words={words} />
                </span>
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
