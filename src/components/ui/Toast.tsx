'use client';

import { Info, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';

export interface ToastOptions {
  /** Milliseconds on screen. Default 5000; 0 keeps it until dismissed. */
  duration?: number;
}

interface ToastState {
  id: number;
  message: string;
  duration: number;
}

type ShowToast = (message: string, options?: ToastOptions) => void;

const ToastContext = createContext<ShowToast>(() => {});

/** `const toast = useToast(); toast(t('search.soon'))` — one short message at a time, the newest wins. */
export function useToast(): ShowToast {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const nextId = useRef(1);

  const dismiss = useCallback(() => setToast(null), []);

  const show = useCallback<ShowToast>((message, options) => {
    setToast({ id: nextId.current++, message, duration: options?.duration ?? 5000 });
  }, []);

  // The timer belongs to the toast it closes, so a remount sets it again: one held in a ref was
  // cleared by React's double mount when a page said something as it loaded, and the toast stayed
  // for the whole visit (walk of 25 Dec 2026, /me after Facebook).
  useEffect(() => {
    if (!toast?.duration) return;
    const timer = setTimeout(dismiss, toast.duration);
    return () => clearTimeout(timer);
  }, [toast, dismiss]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* The live region is always in the page, so a screen reader hears a message the moment it is put in.
          It sits under the search pill, and under the offline notice too when there is one. */}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 top-[calc(4.75rem+max(env(safe-area-inset-top,0px),var(--offline-banner-height,0px)))] z-50 flex justify-center px-3 lg:top-[calc(1.5rem+var(--offline-banner-height,0px))]">
        {toast && <ToastView key={toast.id} message={toast.message} onDismiss={dismiss} />}
      </div>
    </ToastContext.Provider>
  );
}

/** The look of a toast, separate from the provider so the styleguide can show it at rest. */
export function ToastView({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="dm-toast pointer-events-auto flex max-w-md items-start gap-2.5 rounded-2xl bg-fg py-2.5 pr-1.5 pl-3.5 text-bg shadow-float">
      <Info aria-hidden className="mt-0.5 size-5 flex-none opacity-80" />
      <p className="min-w-0 flex-1 py-0.5 text-small">{message}</p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t('common.toast.dismiss')}
        className="pressable -my-1.5 flex size-11 flex-none items-center justify-center rounded-full hover:bg-bg/15"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
