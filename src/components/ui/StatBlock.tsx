import type { ReactNode } from 'react';
import { cn } from './cn';

export interface StatBlockProps {
  label: string;
  /** Already formatted (src/lib/format) — a string or a <Money/>. */
  value: ReactNode;
  /** One short line of context: the period, the comparison, the caveat. */
  note?: ReactNode;
  className?: string;
}

/** One number with its name. The number is the most important thing in the block. */
export function StatBlock({ label, value, note, className }: StatBlockProps) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      <span className="text-caption text-muted">{label}</span>
      <span className="num text-title font-bold text-fg">{value}</span>
      {/* A note may break where its words say (a "\n"), so it takes the same lines in every font. */}
      {note && <span className="text-caption whitespace-pre-line text-muted">{note}</span>}
    </div>
  );
}
