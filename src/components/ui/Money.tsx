import { takaParts } from '@/lib/format';
import { uiWord, valueKindLabel, type Lang, type ValueKind } from '@/lib/i18n';
import { cn } from './cn';

export interface MoneyProps {
  taka: number | string | null | undefined;
  lang: Lang;
  /** Says what the amount is (an estimate is not a contract). Shown above the number. */
  kind?: ValueKind;
  size?: 'inline' | 'card' | 'page';
  className?: string;
}

const SIZES = {
  inline: 'text-body',
  card: 'text-title',
  page: 'text-[1.875rem] leading-[2.5rem]',
} as const;

/**
 * The loudest number on a card: symbol, value, unit — the unit in a lighter weight
 * (docs/DESIGN.md "Type"). A missing amount is said in words, never printed as zero.
 */
export function Money({ taka, lang, kind, size = 'card', className }: MoneyProps) {
  const parts = takaParts(taka, lang);
  const label = kind ? valueKindLabel(kind, lang) : null;
  return (
    <span className={cn('inline-flex flex-col', className)}>
      {label && <span className="text-caption text-muted">{label}</span>}
      {parts ? (
        // The unit may go under the number when the box is narrow ("Tk 12.3 / lakh crore" in a
        // two-column stats card at 360 px ran out of it; review round 4); each part stays whole.
        <span className={cn('num font-bold text-fg', SIZES[size])} data-testid="money">
          <span className="whitespace-nowrap">
            {parts.negative && '−'}
            {parts.symbol} {parts.value}
          </span>
          {parts.unit && (
            <>
              {' '}
              <span className="font-normal whitespace-nowrap text-muted">{parts.unit}</span>
            </>
          )}
        </span>
      ) : (
        <span className="text-small text-muted">{uiWord('moneyNotPublished', lang)}</span>
      )}
    </span>
  );
}
