import { CircleCheck, EyeOff, Hourglass, Undo2, XCircle, type LucideIcon } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import type { ContributionStatus } from '@/lib/contrib/rules';

const ICONS: Record<ContributionStatus, LucideIcon> = {
  pending: Hourglass,
  approved: CircleCheck,
  rejected: XCircle,
  removed: EyeOff,
  withdrawn: Undo2,
};

/**
 * Where an item stands, for its author and for moderators. Only "published" is in the accent
 * colour (the stage colours stay the only saturated ones); waiting is a dashed outline, the way
 * the map draws what is not yet certain.
 */
export function StatusChip({ status, label, className }: { status: ContributionStatus; label: string; className?: string }) {
  const Icon = ICONS[status];
  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-caption font-medium whitespace-nowrap',
        status === 'approved' && 'border-accent/40 bg-accent-soft text-fg',
        status === 'pending' && 'border-dashed border-muted bg-surface text-fg',
        (status === 'rejected' || status === 'removed' || status === 'withdrawn') && 'border-line bg-surface-2 text-muted',
        className,
      )}
    >
      <Icon aria-hidden className={cn('size-3.5', status === 'approved' ? 'text-accent' : 'text-muted')} strokeWidth={2.25} />
      {label}
    </span>
  );
}
