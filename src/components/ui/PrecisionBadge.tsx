import { precisionBadge, precisionShape, type Lang, type Precision } from '@/lib/i18n';
import { cn } from './cn';
import { PRECISION_ICONS } from './icons';

export interface PrecisionBadgeProps {
  precision: Precision;
  lang: Lang;
  className?: string;
}

/**
 * How sure we are of where the work is (docs/DATA.md §5). Precision is drawn, not only written:
 * an exact place and a road get a solid outline, an area a dashed one, "not stated" a dotted one —
 * the same language the map uses.
 */
export function PrecisionBadge({ precision, lang, className }: PrecisionBadgeProps) {
  const shape = precisionShape(precision);
  const Icon = PRECISION_ICONS[shape];
  return (
    <span
      data-precision={precision}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-caption whitespace-nowrap',
        shape === 'pin' && 'border-accent bg-accent-soft text-fg',
        shape === 'line' && 'border-muted bg-surface text-fg',
        shape === 'area' && 'border-dashed border-muted bg-surface text-fg',
        shape === 'none' && 'border-dotted border-muted bg-surface-2 text-muted',
        className,
      )}
    >
      <Icon aria-hidden className={cn('size-3.5', shape === 'pin' ? 'text-accent' : 'text-muted')} strokeWidth={2.25} />
      {precisionBadge(precision, lang)}
    </span>
  );
}
