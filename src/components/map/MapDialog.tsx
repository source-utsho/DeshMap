'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { IconButton } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { OVERLAYS_CHANGED } from '@/lib/map/overlay-event';

export interface MapDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  /** Left of the title (a back button). */
  leading?: ReactNode;
  /** Under the content, always visible (the panel's actions). */
  footer?: ReactNode;
  children: ReactNode;
  testId?: string;
  /** 'right' on wide screens sits beside the layers button; 'centre' is for the place picker. */
  placement?: 'right' | 'centre';
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A panel over the map: a sheet from the bottom on phones, a card on wide screens. Modal: the
 * keyboard stays inside, Escape and the backdrop close it, and focus goes back to what opened it.
 */
export function MapDialog({ open, onClose, title, closeLabel, leading, footer, children, testId, placement = 'right' }: MapDialogProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const el = panel.current;
    // The first control inside, else the panel itself.
    (el?.querySelector<HTMLElement>('[data-autofocus]') ?? el)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        latestClose.current();
        return;
      }
      if (event.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    // The map hides the count chips the panel cuts, and shows them again when it closes (review
    // round 6: "550 work" at the layers panel's edge on a wide screen).
    const overlays = () => document.dispatchEvent(new Event(OVERLAYS_CHANGED));
    overlays();
    return () => {
      window.removeEventListener('keydown', onKey);
      overlays();
      const back = opener.current;
      if (back instanceof HTMLElement && document.contains(back)) back.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center" data-testid={testId}>
      <div aria-hidden className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-map-overlay
        className={cn(
          'relative flex max-h-[88dvh] w-full flex-col rounded-t-[1.25rem] bg-bg shadow-sheet outline-none',
          'pb-[env(safe-area-inset-bottom,0px)] lg:max-h-[min(44rem,calc(100dvh-4rem))] lg:w-[26rem] lg:rounded-[1.25rem] lg:shadow-float',
          placement === 'right' && 'lg:absolute lg:right-4 lg:bottom-20',
        )}
      >
        <header className="flex flex-none items-center gap-1 border-b border-line py-1.5 pr-1.5 pl-2">
          {leading ?? <span className="w-2" />}
          <h2 id={titleId} className="min-w-0 flex-1 truncate py-2 text-card font-semibold text-fg">
            {title}
          </h2>
          <IconButton label={closeLabel} onClick={onClose} data-testid="dialog-close">
            <X aria-hidden className="size-5" />
          </IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <div className="flex flex-none items-center gap-2 border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}
