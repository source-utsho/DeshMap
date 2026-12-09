'use client';

import { cn } from '@/components/ui/cn';

export interface RangeSliderProps {
  /** Number of positions (0 … count − 1). */
  count: number;
  value: [number, number];
  onChange: (value: [number, number]) => void;
  /** Accessible names of the two thumbs. */
  labelLow: string;
  labelHigh: string;
  /** What a position means, for screen readers ("২০২৪-২৫"). */
  valueText: (position: number) => string;
  testId?: string;
}

const THUMB =
  'pointer-events-none absolute inset-x-0 top-0 h-11 w-full cursor-pointer appearance-none bg-transparent focus-visible:outline-none ' +
  '[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-7 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full ' +
  '[&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-accent [&::-webkit-slider-thumb]:bg-surface [&::-webkit-slider-thumb]:shadow-float ' +
  '[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:size-7 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 ' +
  '[&::-moz-range-thumb]:border-accent [&::-moz-range-thumb]:bg-surface ' +
  'focus-visible:[&::-webkit-slider-thumb]:outline-2 focus-visible:[&::-webkit-slider-thumb]:outline-offset-2 focus-visible:[&::-webkit-slider-thumb]:outline-accent ' +
  '[&::-webkit-slider-runnable-track]:bg-transparent [&::-moz-range-track]:bg-transparent';

/**
 * Two thumbs on one track, over a fixed list of positions: a range of fiscal years, a range of
 * amounts. Each thumb is a native range input, so keys, screen readers and touch work as usual.
 */
export function RangeSlider({ count, value: [low, high], onChange, labelLow, labelHigh, valueText, testId }: RangeSliderProps) {
  const last = Math.max(1, count - 1);
  const pct = (i: number) => `${(i / last) * 100}%`;
  return (
    <div className="relative h-11" data-testid={testId}>
      <div aria-hidden className="absolute inset-x-3.5 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line">
        <div className="absolute inset-y-0 rounded-full bg-accent" style={{ left: pct(low), right: `calc(100% - ${pct(high)})` }} />
      </div>
      <input
        type="range"
        min={0}
        max={last}
        step={1}
        value={low}
        aria-label={labelLow}
        aria-valuetext={valueText(low)}
        onChange={(e) => onChange([Math.min(Number(e.target.value), high), high])}
        // When both thumbs meet at the top end, the low one must stay on top to be moved down.
        className={cn(THUMB, low >= last - 0 && 'z-10')}
        data-thumb="low"
      />
      <input
        type="range"
        min={0}
        max={last}
        step={1}
        value={high}
        aria-label={labelHigh}
        aria-valuetext={valueText(high)}
        onChange={(e) => onChange([low, Math.max(Number(e.target.value), low)])}
        className={THUMB}
        data-thumb="high"
      />
    </div>
  );
}
