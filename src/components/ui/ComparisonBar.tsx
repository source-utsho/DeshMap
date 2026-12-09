import { cn } from './cn';

export interface ComparisonRow {
  label: string;
  /** The raw number, used only for the bar's length. */
  value: number | null;
  /** What is printed next to the bar, already formatted. */
  display: string;
  /** The row the comparison is about. Exactly one row should be highlighted. */
  highlight?: boolean;
}

export interface ComparisonBarProps {
  rows: ComparisonRow[];
  /** Read out before the rows, e.g. "জনপ্রতি খরচের তুলনা". */
  label: string;
  /** Said for a row with no number. */
  missingText: string;
  className?: string;
}

/**
 * A few bars on one scale with direct labels — no axis, no legend (docs/DESIGN.md "Charts").
 * Used for taka per person against the parent place and the national median.
 */
export function ComparisonBar({ rows, label, missingText, className }: ComparisonBarProps) {
  const max = Math.max(0, ...rows.map((r) => r.value ?? 0));
  return (
    <dl aria-label={label} className={cn('flex flex-col gap-3', className)}>
      {rows.map((row) => {
        const share = row.value !== null && max > 0 ? Math.max(row.value / max, 0) : 0;
        return (
          // dt and dd straight inside the row's div (a valid <dl>; review round 1, axe "dlitem").
          <div key={row.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1">
            <dt className={cn('text-small', row.highlight ? 'font-semibold text-fg' : 'text-muted')}>{row.label}</dt>
            <dd className={cn('num text-small whitespace-nowrap', row.highlight ? 'font-bold text-fg' : 'text-fg')}>
              {row.value === null ? <span className="text-muted">{missingText}</span> : row.display}
            </dd>
            <dd aria-hidden className={cn('col-span-2 h-2.5 overflow-hidden rounded-full', row.value === null ? 'dm-hatch' : 'bg-surface-2')}>
              {row.value !== null && (
                <div
                  className={cn('h-full rounded-full', row.highlight ? 'bg-accent' : 'bg-muted/50')}
                  // A value that exists always shows at least a sliver, so "small" never looks like "none".
                  style={{ width: `${Math.max(share * 100, 1.5)}%` }}
                />
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
