import Link from 'next/link';
import { cn } from '@/components/ui/cn';
import { STAGE_ICONS } from '@/components/ui/icons';
import { orderStages } from '@/components/place/rules';
import type { StageCount } from '@/lib/data/profiles';
import { stageVar } from '@/lib/design/tokens';
import { formatCount, formatPercent } from '@/lib/format';
import { stageLabel, type Lang, type StageKey } from '@/lib/i18n';
import { SegmentBar } from './SegmentBar';

export interface StageBreakdownProps {
  rows: StageCount[];
  lang: Lang;
  /** Makes each stage a link, e.g. to the place's feed filtered by that stage. */
  hrefFor?: (stage: StageKey) => string;
  className?: string;
}

/**
 * How many works are at each stage: a thin bar in the stage colours (the only saturated colours
 * of the product, docs/DESIGN.md "Colour"), then one row per stage with its icon, name, count and
 * share — the icon and the name carry the stage, never the colour alone.
 */
export function StageBreakdown({ rows, lang, hrefFor, className }: StageBreakdownProps) {
  const ordered = orderStages(rows);
  const total = ordered.reduce((s, r) => s + r.n, 0);
  if (total === 0) return null;
  return (
    <div className={cn('flex flex-col gap-3', className)} data-testid="stage-breakdown">
      <SegmentBar segments={ordered.map((r) => ({ key: r.stage, value: r.n, color: stageVar(r.stage) }))} />
      <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        {ordered.map((r) => {
          const Icon = STAGE_ICONS[r.stage];
          const body = (
            <>
              <Icon aria-hidden className="size-4 flex-none" style={{ color: stageVar(r.stage) }} strokeWidth={2.25} />
              <span className="min-w-0 flex-1 text-small text-fg">{stageLabel(r.stage, lang)}</span>
              <span className="num text-small font-semibold text-fg">{formatCount(r.n, lang)}</span>
              <span className="num w-11 flex-none text-right text-caption text-muted">{formatPercent(r.n / total, lang)}</span>
            </>
          );
          return (
            <li key={r.stage} data-stage={r.stage} className="border-b border-line">
              {hrefFor ? (
                <Link href={hrefFor(r.stage)} className="flex min-h-11 items-center gap-2.5 text-fg no-underline hover:bg-surface-2/60 focus-visible:bg-surface-2/60">
                  {body}
                </Link>
              ) : (
                <div className="flex min-h-11 items-center gap-2.5">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
