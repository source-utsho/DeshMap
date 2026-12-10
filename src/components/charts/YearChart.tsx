'use client';

import Link from 'next/link';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/components/ui/cn';

export interface YearChartBar {
  /** "2018-19" */
  key: string;
  /** "২০১৮-১৯", for the readout and the table. */
  label: string;
  /** "১৮-১৯", under the column. */
  short: string;
  n: number;
  taka: number;
  /** The current fiscal year, still running. */
  partial: boolean;
  /** Already formatted: "৩১৯টি কাজ", "৳ ৫৫৪ কোটি"; the bare count "৩১৯" for the table. */
  nText: string;
  nNumber: string;
  takaText: string;
  /** Whether the short label is printed on a phone, only on a wider screen, or never (scales.ts labelTier). */
  tier: 'always' | 'wide' | 'never';
  /** The works of that year, e.g. the place's feed filtered by fiscal year. */
  href?: string;
}

export interface YearChartRow {
  label: string;
  nNumber: string;
  takaText: string;
}

export interface YearChartLabels {
  measure: string;
  taka: string;
  count: string;
  pickYear: string;
  partial: string;
  table: string;
  year: string;
  works: string;
  value: string;
  highest: string;
  seeYear?: string;
  /** "12 are outside the chart …", when rows were folded out. */
  outside?: string;
  empty: string;
}

export interface YearChartProps {
  bars: YearChartBar[];
  /** Folded buckets (earlier years, later years, no year), listed in the table only. */
  extraRows?: YearChartRow[];
  labels: YearChartLabels;
  /** The year selected at first; default the latest complete year with works. */
  defaultKey?: string;
  className?: string;
}

type Measure = 'taka' | 'n';

const INK = {
  shown: 'var(--accent)',
  shownPartial: 'color-mix(in srgb, var(--accent) 45%, var(--surface-2))',
  other: 'color-mix(in srgb, var(--accent) 42%, var(--surface-2))',
  otherPartial: 'color-mix(in srgb, var(--accent) 18%, var(--surface-2))',
};

/**
 * Value (or number of works) by fiscal year: columns on one baseline, one hue, the chosen year in
 * full accent and the rest quieter (dataviz "emphasis"). The current fiscal year is drawn lighter
 * because it is not over. The readout above says the chosen year's figures; hovering, tapping or
 * the arrow keys choose a year; the highest column carries its value; the table under the chart
 * has every number, the years folded out of the chart included.
 */
export function YearChart({ bars, extraRows = [], labels, defaultKey, className }: YearChartProps) {
  const [measure, setMeasure] = useState<Measure>('taka');
  const initial = defaultKey ?? [...bars].reverse().find((b) => !b.partial && b.n > 0)?.key ?? bars.at(-1)?.key ?? '';
  const [pinned, setPinned] = useState(initial);
  const [hover, setHover] = useState<string | null>(null);
  const radios = useRef<(HTMLButtonElement | null)[]>([]);

  if (bars.length === 0) {
    return (
      <div className={className} data-testid="year-chart">
        <p className="text-small text-muted">{labels.empty}</p>
        {extraRows.length > 0 && <YearTable bars={[]} extraRows={extraRows} labels={labels} />}
      </div>
    );
  }

  const value = (b: YearChartBar) => (measure === 'taka' ? b.taka : b.n);
  const max = Math.max(0, ...bars.map(value));
  const maxIndex = max > 0 ? bars.findIndex((b) => value(b) === max) : -1;
  const shownKey = hover ?? pinned;
  const shownIndex = Math.max(0, bars.findIndex((b) => b.key === shownKey));
  const shown = bars[shownIndex];
  const pinnedIndex = Math.max(0, bars.findIndex((b) => b.key === pinned));

  const choose = (index: number) => {
    const i = Math.min(Math.max(index, 0), bars.length - 1);
    // The keys win over a pointer resting on the chart.
    setHover(null);
    setPinned(bars[i].key);
    radios.current[i]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = { ArrowLeft: pinnedIndex - 1, ArrowDown: pinnedIndex - 1, ArrowRight: pinnedIndex + 1, ArrowUp: pinnedIndex + 1, Home: 0, End: bars.length - 1 };
    if (e.key in moves) {
      e.preventDefault();
      choose(moves[e.key]);
    }
  };
  const onPointerEnter = (key: string) => (e: PointerEvent) => {
    if (e.pointerType === 'mouse') setHover(key);
  };

  return (
    <div className={cn('flex flex-col gap-3', className)} data-testid="year-chart" data-measure={measure}>
      <div className="flex items-start justify-between gap-3">
        <div aria-live="polite" className="min-w-0" data-testid="year-readout" data-year={shown.key}>
          <p className="text-small text-muted">
            {shown.label}
            {shown.partial && <span> · {labels.partial}</span>}
          </p>
          <p className="text-title font-bold text-fg">{measure === 'taka' ? shown.takaText : shown.nText}</p>
          <p className="text-small text-muted">{measure === 'taka' ? shown.nText : shown.takaText}</p>
        </div>
        <div role="group" aria-label={labels.measure} className="flex flex-none rounded-full bg-surface-2 p-1">
          {(['taka', 'n'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={measure === m}
              onClick={() => setMeasure(m)}
              data-measure-button={m}
              className={cn(
                // 36 px drawn, 44 px to the finger (review round 5)
                "pressable relative min-h-9 rounded-full px-3 text-caption font-medium after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
                measure === m ? 'bg-surface text-fg shadow-[0_1px_2px_rgb(0_0_0/0.08)]' : 'text-muted hover:text-fg',
              )}
            >
              {m === 'taka' ? labels.taka : labels.count}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div role="radiogroup" aria-label={labels.pickYear} onKeyDown={onKeyDown} onPointerLeave={() => setHover(null)} className="flex h-40 items-end">
          {bars.map((bar, i) => {
            const v = value(bar);
            // The tallest column takes 80% of the height, leaving room for its label above it.
            const pct = max > 0 ? (v / max) * 80 : 0;
            const isShown = i === shownIndex;
            const ink = isShown ? (bar.partial ? INK.shownPartial : INK.shown) : bar.partial ? INK.otherPartial : INK.other;
            const edge = i < 2 ? 'left-0' : i > bars.length - 3 ? 'right-0' : 'left-1/2 -translate-x-1/2';
            return (
              <button
                key={bar.key}
                ref={(el) => {
                  radios.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={bar.key === pinned}
                aria-label={`${bar.label}: ${bar.takaText}, ${bar.nText}${bar.partial ? ` (${labels.partial})` : ''}`}
                tabIndex={bar.key === pinned ? 0 : -1}
                onClick={() => setPinned(bar.key)}
                onPointerEnter={onPointerEnter(bar.key)}
                data-year={bar.key}
                className="relative flex h-full min-w-0 flex-1 items-end justify-center rounded-[4px] px-px focus-visible:outline-offset-0"
              >
                {v > 0 && (
                  <span
                    aria-hidden
                    className="block w-[72%] max-w-6 rounded-t-[4px] transition-[background-color] duration-150"
                    style={{ height: `max(2px, ${pct}%)`, backgroundColor: ink }}
                  />
                )}
                {i === maxIndex && (
                  <span
                    aria-hidden
                    className={cn('pointer-events-none absolute text-caption whitespace-nowrap text-muted', edge)}
                    style={{ bottom: `calc(${pct}% + 4px)` }}
                  >
                    {measure === 'taka' ? bar.takaText : bar.nText}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div aria-hidden className="h-px bg-line" />
        <div aria-hidden className="flex h-6 pt-1">
          {bars.map((bar, i) => (
            // Centred under its column, but the first and last keep inside the chart's edges.
            <span key={bar.key} className="relative min-w-0 flex-1">
              <span
                className={cn(
                  'num absolute top-0 text-caption whitespace-nowrap text-muted',
                  i === 0 && bars.length > 1 ? 'left-0' : i === bars.length - 1 && bars.length > 1 ? 'right-0' : 'left-1/2 -translate-x-1/2',
                  bar.tier === 'never' && 'hidden',
                  bar.tier === 'wide' && 'hidden sm:inline',
                )}
              >
                {bar.short}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        {bars.some((b) => b.partial && b.n > 0) && (
          <p className="flex items-center gap-2 text-caption text-muted">
            <span aria-hidden className="inline-block size-3 rounded-[3px]" style={{ backgroundColor: INK.otherPartial }} />
            {labels.partial}
          </p>
        )}
        {labels.outside && <p className="text-caption text-muted">{labels.outside}</p>}
        {labels.seeYear && shown.href && (
          <p>
            <Link href={shown.href} className="inline-flex min-h-11 items-center text-small font-medium" data-testid="year-link">
              {labels.seeYear} · {shown.label} →
            </Link>
          </p>
        )}
      </div>

      <YearTable bars={bars} extraRows={extraRows} labels={labels} />
    </div>
  );
}

function YearTable({ bars, extraRows, labels }: { bars: YearChartBar[]; extraRows: YearChartRow[]; labels: YearChartLabels }) {
  return (
    <details className="group">
      <summary className="tap -my-1 inline-flex list-none items-center text-small font-medium text-accent [&::-webkit-details-marker]:hidden">{labels.table}</summary>
      <table className="mt-2 w-full text-small">
        <thead>
          <tr className="border-b border-line text-left text-caption text-muted">
            <th scope="col" className="py-1.5 font-medium">
              {labels.year}
            </th>
            <th scope="col" className="py-1.5 text-right font-medium">
              {labels.works}
            </th>
            <th scope="col" className="py-1.5 text-right font-medium">
              {labels.value}
            </th>
          </tr>
        </thead>
        <tbody className="num">
          {[...bars].reverse().map((b) => (
            <tr key={b.key} className="border-b border-line">
              <th scope="row" className="py-1.5 text-left font-normal">
                {/* A column is narrower than a finger on a phone (15 years in 330 px); the year's
                    row here is the way to its works with a 44 px target (review round 5). */}
                {b.href ? (
                  <Link href={b.href} className="tap -my-1.5 inline-flex items-center">
                    {b.label}
                  </Link>
                ) : (
                  b.label
                )}
                {b.partial && <span className="text-muted"> · {labels.partial}</span>}
              </th>
              <td className="py-1.5 text-right">{b.nNumber}</td>
              <td className="py-1.5 text-right">{b.takaText}</td>
            </tr>
          ))}
          {extraRows.map((r) => (
            <tr key={r.label} className="border-b border-line text-muted">
              <th scope="row" className="py-1.5 text-left font-normal">
                {r.label}
              </th>
              <td className="py-1.5 text-right">{r.nNumber}</td>
              <td className="py-1.5 text-right">{r.takaText}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
