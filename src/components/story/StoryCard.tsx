'use client';

// A tall card in the stories pane (docs/DESIGN.md "Stories"): the work-type glyph in its stage
// circle, the stage, the headline large, the official title muted under it, the place and how sure
// it is, the money as the loudest number, the one date that matters. The whole card is one link to
// the work's story.

import { DateText } from '@/components/ui/DateText';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { Money } from '@/components/ui/Money';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { StageChip } from '@/components/ui/StageChip';
import { cardTitleLine } from '@/components/work/card-lines';
import { workHeadline } from '@/components/work/WorkCard';
import type { WorkCardData } from '@/lib/data/types';
import { stageVar } from '@/lib/design/tokens';
import { daysUntil } from '@/lib/format';
import { placeName, stageDateLabel, uiWord, workTypeLabel, type Lang } from '@/lib/i18n';
import { storyPath } from './story-nav';

export function StoryCard({ work, lang, onOpen }: { work: WorkCardData; lang: Lang; onOpen: (recordId: string) => void }) {
  const TypeIcon = WORK_TYPE_ICONS[work.workType];
  const headline = workHeadline(work, lang);
  const title = cardTitleLine(work, headline);
  const days = work.keyDate ? daysUntil(work.keyDate) : null;
  return (
    <article className="relative flex min-h-[13.5rem] flex-col overflow-hidden rounded-card border border-line bg-surface py-4 pr-4 pl-5" data-testid="story-card" data-record-id={work.recordId} data-stage={work.stage}>
      <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: stageVar(work.stage) }} />
      <div className="flex items-center justify-between gap-2">
        <span aria-hidden className="flex size-9 flex-none items-center justify-center rounded-full" style={{ backgroundColor: stageVar(work.stage), color: 'var(--surface)' }}>
          <TypeIcon className="size-5" />
        </span>
        <StageChip stage={work.stage} lang={lang} planStale={work.planStale} />
      </div>
      <h3 className="mt-3 text-title font-semibold text-fg">
        <a
          href={storyPath(work.recordId)}
          data-story-card={work.recordId}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.button > 0) return;
            event.preventDefault();
            onOpen(work.recordId);
          }}
          className="clamp-3 text-fg no-underline after:absolute after:inset-0 after:content-['']"
        >
          {headline}
          <span className="sr-only">
            {' '}
            — {uiWord('workType', lang)}: {workTypeLabel(work.workType, lang)}
          </span>
          {/* Part of the link's name, as on a work card: headlines are a type and a place, and the
              stories of six roads of one upazila had the same one (X3 second check). */}
          {title && <span className="sr-only"> — {uiWord('officialTitle', lang)}: {title}</span>}
        </a>
      </h3>
      {/* What exactly: the official title names the road, the school, the bridge. Read once, above. */}
      {title && (
        <p aria-hidden className="clamp-2 mt-1 text-small break-words text-muted" data-testid="story-card-title">
          {title}
        </p>
      )}
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-muted">
        {work.place && <span className="min-w-0 break-words">{placeName(work.place, lang)}</span>}
        <PrecisionBadge precision={work.precision} lang={lang} />
      </p>
      <div className="mt-auto flex flex-wrap items-end justify-between gap-x-3 gap-y-1 pt-3">
        <Money taka={work.valueTaka} kind={work.valueKind ?? undefined} lang={lang} />
        {work.keyDate && (
          <p className="text-small text-muted">
            {stageDateLabel(work.stage, lang, (days ?? 0) < 0, { recordId: work.recordId })} <DateText date={work.keyDate} lang={lang} className="text-fg" />
          </p>
        )}
      </div>
    </article>
  );
}
