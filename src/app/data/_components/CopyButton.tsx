'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { cn } from '@/components/ui/cn';

export interface CopyButtonProps {
  text: string;
  /** "Copy" and "Copied", in the page's language (the server page passes them: no catalog needed). */
  label: string;
  doneLabel: string;
  className?: string;
}

const subscribe = () => () => {};
const hasClipboard = () => typeof navigator !== 'undefined' && !!navigator.clipboard?.writeText;

/** Copies `text`; says so for two seconds, out loud for screen readers too. Not shown without a clipboard. */
export function CopyButton({ text, label, doneLabel, className }: CopyButtonProps) {
  // Known only in the browser; the server (and the first render) shows no button.
  const supported = useSyncExternalStore(subscribe, hasClipboard, () => false);
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  if (!supported) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setDone(false), 2000);
        } catch {
          setDone(false);
        }
      }}
      className={cn(
        'pressable tap inline-flex flex-none items-center justify-center gap-1.5 rounded-full px-3 text-caption font-medium text-muted hover:bg-surface hover:text-fg',
        className,
      )}
      data-testid="copy-button"
    >
      {done ? <Check aria-hidden className="size-4 text-accent" /> : <Copy aria-hidden className="size-4" />}
      <span aria-live="polite">{done ? doneLabel : label}</span>
    </button>
  );
}
