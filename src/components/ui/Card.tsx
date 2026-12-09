import type { ReactNode } from 'react';
import { stageVar } from '@/lib/design/tokens';
import type { StageKey } from '@/lib/i18n';
import { cn } from './cn';

export interface CardProps {
  /** Colours the 3px bar on the leading edge. Without it the card is a plain surface. */
  stage?: StageKey;
  className?: string;
  children: ReactNode;
}

/**
 * `--surface`, 16px radius, hairline border, no shadow at rest (docs/DESIGN.md "Components").
 * The work card built on it is src/components/work/WorkCard.tsx.
 */
export function Card({ stage, className, children }: CardProps) {
  return (
    <article
      data-stage={stage}
      className={cn('relative overflow-hidden rounded-card border border-line bg-surface py-3.5 pr-4', stage ? 'pl-5' : 'pl-4', className)}
    >
      {stage && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: stageVar(stage) }} />}
      {children}
    </article>
  );
}
