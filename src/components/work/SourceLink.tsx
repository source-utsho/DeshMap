// The way from a work to the official page of one of its records: the same words and look wherever
// the work page gives it (the list of records, the "about here" block). Server component.

import { ExternalLink } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import type { Translator } from '@/lib/i18n';

export function SourceLink({ href, t, className }: { href: string; t: Translator; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn('tap inline-flex items-center gap-1', className)}>
      {t('common.action.viewSource')}
      <ExternalLink aria-hidden className="size-3.5" />
    </a>
  );
}
