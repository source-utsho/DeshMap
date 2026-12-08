import type { ReactNode } from 'react';
import { stageVar } from '@/lib/design/tokens';
import type { StageKey } from '@/lib/i18n';
import { cn } from './cn';
import { STAGE_ICONS } from './icons';

export interface TimelineStep {
  key: string;
  /** "টেন্ডার", "চুক্তি" … */
  title: string;
  /** The stage whose colour and icon mark this step. */
  stage: StageKey;
  /** A date or a short line next to the title. */
  meta?: ReactNode;
  /** The facts of the step. */
  children?: ReactNode;
  /** The source published nothing for this step: drawn hollow and labelled. */
  missing?: boolean;
}

export interface TimelineProps {
  steps: TimelineStep[];
  /** "প্রকাশিত নয়" / "Not published" */
  missingText: string;
  className?: string;
}

/**
 * The story of a work, top to bottom: one node per step in the stage colour; steps the source did
 * not publish stay in the list, hollow, so a gap is visible as a gap (docs/DESIGN.md "Components").
 */
export function Timeline({ steps, missingText, className }: TimelineProps) {
  return (
    <ol className={cn('flex flex-col', className)}>
      {steps.map((step, i) => {
        const Icon = STAGE_ICONS[step.stage];
        const colour = stageVar(step.stage);
        const last = i === steps.length - 1;
        return (
          <li key={step.key} data-missing={step.missing || undefined} className="relative flex gap-3 pb-5 last:pb-0">
            {!last && <span aria-hidden className="absolute top-8 bottom-0 left-[0.9375rem] w-px bg-line" />}
            <span
              aria-hidden
              className={cn(
                'relative z-[1] flex size-8 flex-none items-center justify-center rounded-full',
                step.missing ? 'border-2 border-dashed border-line bg-bg text-muted' : 'text-white',
              )}
              style={step.missing ? undefined : { backgroundColor: colour, color: 'var(--surface)' }}
            >
              {!step.missing && <Icon className="size-4" strokeWidth={2.25} />}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <h3 className={cn('text-body font-semibold', step.missing ? 'text-muted' : 'text-fg')}>{step.title}</h3>
                {step.missing ? (
                  <span className="text-small text-muted">{missingText}</span>
                ) : (
                  step.meta && <span className="text-small text-muted">{step.meta}</span>
                )}
              </div>
              {!step.missing && step.children && <div className="mt-1 text-small text-fg">{step.children}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
