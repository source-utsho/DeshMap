import { cn } from './cn';

/**
 * The DeshMap mark: a map tile with a river running down into its delta and one marked place on
 * the bank. The same drawing as public/icons/icon.svg — change both together.
 */
export function Mark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('flex-none', className ?? 'size-8')} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <rect width="64" height="64" rx="14" fill="#0a6b4f" />
      <g fill="none" stroke="#fff" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M25 0c-1 10 8 16 4 28" />
        <path d="M29 28C24 42 15 49 11 64M29 28c2 14 11 22 13 36" />
      </g>
      <circle cx="46" cy="22" r="7.5" fill="#f2b24a" />
    </svg>
  );
}
