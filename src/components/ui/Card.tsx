import Link from 'next/link';
import type { ReactNode } from 'react';
import { stageVar } from '@/lib/design/tokens';
import { workTypeLabel, type Lang, type Precision, type StageKey, type ValueKind, type WorkType } from '@/lib/i18n';
import type { DateInput } from '@/lib/format';
import { cn } from './cn';
import { DateText } from './DateText';
import { WORK_TYPE_ICONS } from './icons';
import { Money } from './Money';
import { PrecisionBadge } from './PrecisionBadge';
import { StageChip } from './StageChip';

export interface CardProps {
  /** Colours the 3px bar on the leading edge. Without it the card is a plain surface. */
  stage?: StageKey;
  className?: string;
  children: ReactNode;
}

/** `--surface`, 16px radius, hairline border, no shadow at rest (docs/DESIGN.md "Components"). */
export function Card({ stage, className, children }: CardProps) {
  return (
    <article
      data-stage={stage}
      className={cn('relative overflow-hidden rounded-card border border-line bg-surface py-3.5 pr-4', stage ? 'pl-5' : 'pl-4', className)}
    >
      {stage && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: stageVar(stage) }} />}
      {children}
    </article>
  );
}

export interface WorkCardProps {
  lang: Lang;
  /** `/w/<recordId>` */
  href: string;
  /** The plain headline in the page's language. */
  headline: string;
  workType: WorkType;
  stage: StageKey;
  /** The most precise place the work is known to be in. */
  placeName: string;
  precision: Precision;
  valueTaka: number | string | null;
  valueKind?: ValueKind;
  /** What the date is: "বন্ধ হবে", "শেষ হওয়ার কথা" … */
  dateLabel?: string;
  date?: DateInput | null;
  /** The firm doing the work, or the office buying it. */
  party?: string | null;
  /** For tests and the styleguide. */
  now?: DateInput;
  className?: string;
}

/**
 * A work in a feed: plain headline, place with its precision badge, value, stage, key date, who
 * (docs/SPEC.md §2). The whole card is one link; the value is the loudest thing on it.
 */
export function WorkCard(props: WorkCardProps) {
  const { lang, href, headline, workType, stage, placeName, precision, valueTaka, valueKind, dateLabel, date, party, now, className } = props;
  const TypeIcon = WORK_TYPE_ICONS[workType];
  return (
    <Card stage={stage} className={cn('transition-colors duration-150 hover:border-muted/60', className)}>
      <h3 className="clamp-2 text-card font-semibold text-fg">
        <Link href={href} className="text-fg no-underline after:absolute after:inset-0 after:content-['']">
          {headline}
        </Link>
      </h3>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="inline-flex items-center gap-1 text-small text-muted">
          <TypeIcon aria-hidden className="size-4" />
          <span className="sr-only">{workTypeLabel(workType, lang)}: </span>
          {placeName}
        </span>
        <PrecisionBadge precision={precision} lang={lang} />
      </div>
      <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <Money taka={valueTaka} kind={valueKind} lang={lang} />
        <StageChip stage={stage} lang={lang} />
      </div>
      {(date || party) && (
        <div className="mt-2.5 text-small text-muted">
          {date && (
            <p>
              {dateLabel && <>{dateLabel} </>}
              <DateText date={date} lang={lang} short now={now} className="text-fg" />
            </p>
          )}
          {party && <p className="break-words">{party}</p>}
        </div>
      )}
    </Card>
  );
}
