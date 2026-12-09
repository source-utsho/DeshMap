import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { formatCount, formatPercent, toDigits } from '@/lib/format';
import type { Lang, Precision } from '@/lib/i18n';

export interface PrecisionChartProps {
  lang: Lang;
  title: string;
  note: string;
  rows: { precision: Precision; works: number; explain: string }[];
  total: number;
  /** "{n} works" in the page's language. */
  countLabel: (count: string) => string;
}

/** A share with one decimal always ("২৪.০%" beside "৪৩.২%"), so the column reads evenly. */
export function shareText(share: number, lang: Lang): string {
  const pct = Math.round(share * 1000) / 10;
  if (share > 0 && pct < 0.1) return formatPercent(share, lang, { decimals: 1 });
  return `${toDigits(pct.toFixed(1), lang)}%`;
}

/**
 * A meter list (one row per precision level, in the order of the scale, not by size): the badge
 * the site shows, what it means, a bar of its share of all works on a track of the same hue, and
 * the share and count written out — so every value is text, and the bars only add the picture.
 */
export function PrecisionChart({ lang, title, note, rows, total, countLabel }: PrecisionChartProps) {
  return (
    <figure className="rounded-card border border-line bg-surface p-4 sm:p-5" data-testid="precision-chart">
      <figcaption className="text-body font-semibold text-fg">{title}</figcaption>
      <p className="mt-0.5 text-small text-muted">{note}</p>
      <ol className="mt-4 flex flex-col gap-4">
        {rows.map((row) => {
          const share = total > 0 ? row.works / total : 0;
          return (
            <li
              key={row.precision}
              data-precision-row={row.precision}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_6.5rem] md:items-center"
            >
              <div className="min-w-0">
                <PrecisionBadge precision={row.precision} lang={lang} />
                <p className="mt-1 text-caption text-muted">{row.explain}</p>
              </div>
              <div className="col-span-2 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1" aria-hidden>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-accent-soft">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(share * 100, share > 0 ? 0.6 : 0)}%` }} />
                </div>
              </div>
              <p className="col-start-2 row-start-1 text-right md:col-start-3">
                <span className="num block text-body font-bold text-fg">{shareText(share, lang)}</span>
                <span className="num block text-caption text-muted">{countLabel(formatCount(row.works, lang))}</span>
              </p>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
