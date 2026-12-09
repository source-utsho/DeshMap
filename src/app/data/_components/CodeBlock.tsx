import { cn } from '@/components/ui/cn';
import { CopyButton } from './CopyButton';

export interface CodeBlockProps {
  code: string;
  /** What the block is for, said above it. */
  caption?: string;
  /** The kind of code ("curl", "JavaScript", "JSON"), shown in the block's top bar. */
  label?: string;
  copy?: { label: string; doneLabel: string };
  /** A one-line command: wrap it rather than hide its end off the side of a phone. */
  wrap?: boolean;
  /** Folded away behind this summary until opened (a long example answer). */
  folded?: string;
  className?: string;
}

// Plex Mono has no Bangla; names inside an answer fall back to the page's Bangla face, not the system's.
const MONO = { fontFamily: 'var(--font-plex-mono), var(--font-bn), ui-monospace, monospace' };

/**
 * Code as it is typed, in mono. A long line scrolls inside the block, never the page (360 px
 * phones), unless the block wraps (a one-line command). The copy button copies exactly what is shown.
 */
export function CodeBlock({ code, caption, label, copy, wrap = false, folded, className }: CodeBlockProps) {
  const block = (
    <div className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface-2">
      {(label || copy) && (
        <div className="flex min-h-11 items-center justify-between gap-2 border-b border-line pr-1 pl-4">
          <span lang="en" className="font-mono text-caption text-muted">
            {label}
          </span>
          {copy && <CopyButton text={code} label={copy.label} doneLabel={copy.doneLabel} />}
        </div>
      )}
      <pre
        lang="en"
        tabIndex={0}
        style={MONO}
        className={cn('overflow-x-auto px-4 py-3 text-[0.8125rem] leading-5 text-fg focus-visible:outline-offset-[-2px]', wrap && 'whitespace-pre-wrap [overflow-wrap:anywhere]')}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
  if (folded) {
    return (
      <details className={cn('group min-w-0', className)}>
        <summary className="tap inline-flex items-center gap-2 rounded-full text-small font-medium text-accent">
          <span aria-hidden className="inline-block transition-transform group-open:rotate-90">›</span>
          {folded}
        </summary>
        <div className="mt-2">{block}</div>
      </details>
    );
  }
  return (
    <figure className={cn('min-w-0', className)}>
      {caption && <figcaption className="mb-2 text-small text-muted">{caption}</figcaption>}
      {block}
    </figure>
  );
}
