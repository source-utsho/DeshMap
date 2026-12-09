import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import type { ShapeSet } from '@/lib/data/profiles';
import { classOf, classRanges, quantileBreaks, rampShare } from './scales';

export interface ChoroplethDatum {
  /** Null: no figure (hatched). 0: none. */
  value: number | null;
  /** Said on hover: name and figure. */
  title: string;
  href?: string;
}

export interface ChoroplethMapProps {
  shapes: ShapeSet;
  /** By place id; a shape without an entry counts as no figure. */
  data: Record<string, ChoroplethDatum>;
  /** What the map shows, for the caption read out in place of the drawing. */
  label: string;
  /** Formats a legend bound (taka, a count). */
  format: (value: number) => string;
  words: { none: string; noData: string; legend: string };
  /** Drawn on the map under the legend: a caveat ("2 have no outline"). */
  note?: ReactNode;
  className?: string;
  testId?: string;
}

/** The ink of a ramp step: the accent mixed into the quiet surface, so the ramp follows the theme. */
export function rampInk(share: number): string {
  return share >= 100 ? 'var(--accent)' : `color-mix(in srgb, var(--accent) ${share}%, var(--surface-2))`;
}

/**
 * A small choropleth (docs/DESIGN.md "Colour"): one hue in up to five quantile steps from the quiet
 * surface to the accent, "none" in the surface itself, "no figure" hatched, never white; the
 * legend always shown. The drawing is a picture for sighted readers (each shape names itself on
 * hover and leads to its page on a tap); the list beside it on the page carries the same figures
 * for everyone, so the shapes are kept out of the keyboard order.
 */
export function ChoroplethMap({ shapes, data, label, format, words, note, className, testId }: ChoroplethMapProps) {
  const values = shapes.shapes.map((s) => data[s.placeId]?.value ?? null);
  const positive = values.filter((v): v is number => v !== null && v > 0);
  const breaks = quantileBreaks(positive);
  const classes = breaks.length + 1;
  const ranges = classRanges(positive, breaks);
  const hasNone = values.some((v) => v === 0);
  const hasNoData = values.some((v) => v === null);
  const hatch = `hatch-${testId ?? 'map'}`;

  return (
    <figure className={cn('flex flex-col gap-3', className)} data-testid={testId}>
      <svg viewBox={`0 0 ${shapes.width} ${shapes.height}`} className="h-auto w-full" aria-hidden focusable="false">
        <defs>
          <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(135)">
            <rect width="6" height="6" fill="var(--surface-2)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--line)" strokeWidth="2.5" />
          </pattern>
        </defs>
        {shapes.frame && <path d={shapes.frame} fill="var(--surface-2)" stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
        {shapes.shapes.map((shape) => {
          const datum = data[shape.placeId];
          const v = datum?.value ?? null;
          const fill = v === null ? `url(#${hatch})` : v <= 0 ? 'var(--surface-2)' : rampInk(rampShare(classOf(v, breaks), classes));
          const path = (
            <path
              d={shape.d}
              fill={fill}
              stroke="var(--bg)"
              strokeWidth={1}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              data-place={shape.placeId}
              className={datum?.href ? 'transition-opacity hover:opacity-80' : undefined}
            >
              <title>{datum?.title ?? shape.nameEn}</title>
            </path>
          );
          return datum?.href ? (
            <a key={shape.placeId} href={datum.href} tabIndex={-1}>
              {path}
            </a>
          ) : (
            <g key={shape.placeId}>{path}</g>
          );
        })}
      </svg>
      <figcaption className="flex flex-col gap-1.5">
        <span className="sr-only">{label}</span>
        {/* The ramp from the smallest to the largest figure: the list beside the map gives each one. */}
        <ul aria-label={words.legend} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-caption text-muted">
          {hasNone && <LegendItem fill="var(--surface-2)" text={words.none} />}
          {ranges.length > 0 && (
            <li className="flex items-center gap-1.5" data-testid="map-ramp">
              <span className="num">{format(ranges[0].min)}</span>
              <span aria-hidden className="flex gap-[2px]">
                {ranges.map((_, i) => (
                  <span key={i} className="inline-block h-3 w-4 rounded-[3px]" style={{ backgroundColor: rampInk(rampShare(i, classes)) }} />
                ))}
              </span>
              <span className="num">{format(ranges[ranges.length - 1].max)}</span>
            </li>
          )}
          {hasNoData && <LegendItem hatched text={words.noData} />}
        </ul>
        {note && <p className="text-caption text-muted">{note}</p>}
      </figcaption>
    </figure>
  );
}

function LegendItem({ fill, hatched = false, text }: { fill?: string; hatched?: boolean; text: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden className={cn('inline-block size-3 flex-none rounded-[3px] border border-line', hatched && 'dm-hatch')} style={hatched ? undefined : { backgroundColor: fill }} />
      <span className="num">{text}</span>
    </li>
  );
}
