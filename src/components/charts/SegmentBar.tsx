import { cn } from '@/components/ui/cn';

export interface Segment {
  key: string;
  value: number;
  /** A CSS colour: a stage token, a ramp step. */
  color: string;
}

export interface SegmentBarProps {
  segments: Segment[];
  className?: string;
}

/**
 * One whole split into parts, read beside a list that names each part and gives its figure (the
 * dataviz "thin segmented bar"): 8 px, fully rounded ends, a 2 px gap of the page between parts,
 * no text on it. Decorative for assistive technology: the list beside it carries the numbers.
 */
export function SegmentBar({ segments, className }: SegmentBarProps) {
  const shown = segments.filter((s) => s.value > 0);
  if (shown.length === 0) return null;
  return (
    <div aria-hidden className={cn('flex h-2 w-full gap-[2px] overflow-hidden rounded-full', className)} data-testid="segment-bar">
      {shown.map((s) => (
        // flex-basis 0 and a grow of the value: widths in proportion; a part that exists keeps 3 px.
        <span key={s.key} data-segment={s.key} className="block h-full min-w-[3px] basis-0" style={{ flexGrow: s.value, backgroundColor: s.color }} />
      ))}
    </div>
  );
}
