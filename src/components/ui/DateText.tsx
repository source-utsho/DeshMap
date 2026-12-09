import { dhakaParts, formatDate, formatRelativeDate, type DateInput } from '@/lib/format';
import { uiWord, type Lang } from '@/lib/i18n';
import { cn } from './cn';

export interface DateTextProps {
  date: DateInput | null | undefined;
  lang: Lang;
  /** Adds "· আর ৩৪ দিন". Default true. */
  relative?: boolean;
  short?: boolean;
  /** For tests and the styleguide; defaults to the present moment. */
  now?: DateInput;
  className?: string;
}

/** A date as docs/DESIGN.md writes it: "১২ জানুয়ারি ২০২৭ · আর ৩৪ দিন", in the Dhaka calendar. */
export function DateText({ date, lang, relative = true, short = false, now, className }: DateTextProps) {
  const parts = dhakaParts(date);
  if (!parts) return <span className={cn('text-muted', className)}>{uiWord('dateNotPublished', lang)}</span>;
  const iso = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  const rel = relative ? formatRelativeDate(date, lang, now) : '';
  return (
    <time dateTime={iso} className={cn('num whitespace-nowrap', className)}>
      {formatDate(date, lang, { short })}
      {/* "today" can differ between the server's render and the browser's around midnight */}
      {rel && (
        <span className="text-muted" suppressHydrationWarning>
          {' · '}
          {rel}
        </span>
      )}
    </time>
  );
}
