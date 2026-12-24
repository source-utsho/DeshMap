'use client';

// One item of the Now feed (SPEC A4): what happened in a plain sentence with its date, the work's
// headline (a link to its story), the place and how sure it is, the money and what it is, the buying
// office and, once there is a contract, the firm; Follow and Share for the work. It shows only what
// the work's card shows (A5). Styled as the stories pane's card (StoryCard), shorter.

import { Building, Check, HardHat } from 'lucide-react';
import { FollowButton } from '@/components/follow/FollowButton';
import { useI18n } from '@/components/providers/I18nProvider';
import { ShareButton } from '@/components/share/ShareButton';
import { storyPath } from '@/components/story/story-nav';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { Money } from '@/components/ui/Money';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { cardTitleLine } from '@/components/work/card-lines';
import { workHeadline } from '@/components/work/WorkCard';
import type { NowEventItem } from '@/lib/data/now';
import { stageVar } from '@/lib/design/tokens';
import { formatDate } from '@/lib/format';
import { placeName, uiWord, workTypeLabel } from '@/lib/i18n';

export function NowMark() {
  const { t } = useI18n();
  return (
    <span className="inline-flex h-7 items-center gap-1 rounded-full bg-accent-soft px-2.5 text-caption whitespace-nowrap text-fg" data-testid="now-mark">
      <Check aria-hidden className="size-3.5" />
      {t('now.mark')}
    </span>
  );
}

export function NowItemCard({ item, marked, onOpen }: { item: NowEventItem; marked: boolean; onOpen: (recordId: string) => void }) {
  const { t, lang } = useI18n();
  const work = item.card;
  const TypeIcon = WORK_TYPE_ICONS[work.workType];
  const headline = workHeadline(work, lang);
  const title = cardTitleLine(work, headline);
  const date = formatDate(item.date, lang);
  return (
    <article
      className="relative flex flex-col overflow-hidden rounded-card border border-line bg-surface py-3 pr-4 pl-5"
      data-testid="now-item"
      data-event={item.event}
      data-record-id={work.recordId}
      data-office-id={item.officeId ?? undefined}
      data-marked={marked || undefined}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: stageVar(work.stage) }} />
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden className="flex size-8 flex-none items-center justify-center rounded-full" style={{ backgroundColor: stageVar(work.stage), color: 'var(--surface)' }}>
          <TypeIcon className="size-4" />
        </span>
        <span className="text-small font-semibold text-fg" data-testid="now-item-kind">
          {t(`now.kind.${item.event}`)}
        </span>
        {marked && (
          <span className="ml-auto">
            <NowMark />
          </span>
        )}
      </div>

      <p className="mt-2 text-body text-fg" data-testid="now-item-say">
        {t(`now.say.${item.event}`, { date })}
      </p>

      <h3 className="mt-1 text-card font-semibold text-fg">
        <a
          href={storyPath(work.recordId)}
          data-testid="now-item-link"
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
          {title && <span className="sr-only"> — {uiWord('officialTitle', lang)}: {title}</span>}
        </a>
      </h3>
      {title && (
        <p aria-hidden className="line-clamp-1 mt-0.5 text-small break-words text-muted">
          {title}
        </p>
      )}

      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-muted" data-testid="now-item-place">
        {work.place && <span className="min-w-0 break-words">{placeName(work.place, lang)}</span>}
        <PrecisionBadge precision={work.precision} lang={lang} />
      </p>

      <div className="mt-2" data-testid="now-item-money">
        <Money taka={work.valueTaka} kind={work.valueKind ?? undefined} lang={lang} />
      </div>

      {(work.office || work.firm) && (
        <div className="mt-2 flex flex-col gap-1 text-small text-muted">
          {work.office && (
            <p className="flex min-w-0 items-start gap-1.5" data-testid="now-item-office">
              <Building aria-hidden className="mt-[0.1875rem] size-4 flex-none" />
              <span className="sr-only">{uiWord('office', lang)}: </span>
              <span className="clamp-2 min-w-0 break-words">{work.office.name}</span>
            </p>
          )}
          {work.firm && (
            <p className="flex min-w-0 items-start gap-1.5" data-testid="now-item-firm">
              <HardHat aria-hidden className="mt-[0.1875rem] size-4 flex-none" />
              <span className="sr-only">{uiWord('firm', lang)}: </span>
              <span className="clamp-2 min-w-0 break-words">{work.firm.name}</span>
            </p>
          )}
        </div>
      )}

      {/* Above the card's link box, so a tap on them follows or shares instead of opening the story. */}
      <div className="relative z-[1] mt-2.5 flex items-center gap-2">
        <FollowButton kind="work" id={work.recordId} className="min-h-11 px-4 text-small" />
        <ShareButton kind="work" id={work.recordId} title={headline} iconOnly />
      </div>
    </article>
  );
}
