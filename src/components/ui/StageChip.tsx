import { stageVar } from '@/lib/design/tokens';
import { stageChipLabel, type Lang, type StageKey } from '@/lib/i18n';
import { cn } from './cn';
import { STAGE_ICONS } from './icons';

export interface StageChipProps {
  stage: StageKey;
  lang: Lang;
  size?: 'sm' | 'md';
  /** A planned work with no tender seen for two fiscal years and more, or a council's line with no later news (`work.plan_stale`). */
  planStale?: boolean | 'council';
  className?: string;
}

/**
 * The stage of a work. The words are set in the text colour and only the icon and the tint carry
 * the stage colour: several stage colours are too light to be read as text (AA).
 */
export function StageChip({ stage, lang, size = 'md', planStale = false, className }: StageChipProps) {
  const Icon = STAGE_ICONS[stage];
  const colour = stageVar(stage);
  return (
    <span
      data-stage={stage}
      data-plan-stale={planStale && stage === 'planned' ? '' : undefined}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap text-fg',
        size === 'md' ? 'h-8 px-3 text-small' : 'h-7 px-2.5 text-caption',
        className,
      )}
      style={{ backgroundColor: `color-mix(in srgb, ${colour} 12%, var(--surface))` }}
    >
      <Icon aria-hidden className={size === 'md' ? 'size-4' : 'size-3.5'} style={{ color: colour }} strokeWidth={2.25} />
      {stageChipLabel(stage, lang, planStale)}
    </span>
  );
}
