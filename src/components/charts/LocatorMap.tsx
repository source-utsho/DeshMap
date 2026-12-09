import { cn } from '@/components/ui/cn';
import type { ShapeSet } from '@/lib/data/profiles';

export interface LocatorMapProps {
  /** The place's siblings inside their parent (getShapes(parentId)). */
  shapes: ShapeSet;
  /** The place to mark. */
  placeId: string;
  /** "Where Kapasia upazila is on the map". */
  label: string;
  className?: string;
}

/**
 * A thumbnail of the parent place with this place filled in the accent, like the key map in the
 * corner of an atlas page. A picture only: it carries no figure, so it is one image to a screen
 * reader, named by `label`.
 */
export function LocatorMap({ shapes, placeId, label, className }: LocatorMapProps) {
  if (!shapes.shapes.some((s) => s.placeId === placeId)) return null;
  return (
    <svg viewBox={`0 0 ${shapes.width} ${shapes.height}`} role="img" aria-label={label} className={cn('h-auto', className)} data-testid="locator-map">
      {shapes.frame && <path d={shapes.frame} fill="var(--surface-2)" stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      {shapes.shapes.map((s) => (
        <path
          key={s.placeId}
          d={s.d}
          fill={s.placeId === placeId ? 'var(--accent)' : 'var(--surface-2)'}
          stroke={s.placeId === placeId ? 'var(--accent)' : 'color-mix(in srgb, var(--muted) 45%, var(--surface-2))'}
          strokeWidth={1}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          data-place={s.placeId}
        />
      ))}
    </svg>
  );
}
