import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

export interface EmptyStateProps {
  /** What is true, in one sentence: "এই ইউনিয়নে এখন কোনো খোলা টেন্ডার নেই।" */
  title: string;
  /** Optional second line. */
  body?: ReactNode;
  /** What to do next — usually one link or button. */
  action?: ReactNode;
  icon?: LucideIcon;
  className?: string;
}

/** Says what is true and what to do next (docs/DESIGN.md "Components"). */
export function EmptyState({ title, body, action, icon: Icon = Inbox, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-2 rounded-card border border-dashed border-line px-5 py-7 text-center', className)}>
      <span className="flex size-11 items-center justify-center rounded-full bg-surface-2 text-muted">
        <Icon aria-hidden className="size-5" />
      </span>
      <p className="text-body font-medium text-fg">{title}</p>
      {body && <p className="text-small text-muted">{body}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
