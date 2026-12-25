'use client';

// A part of a sheet whose code comes when it is needed: until then its outline stands there, and when it
// does not come, one line and a way to try again. In the sheet itself, not in a toast (ui/lazy-part.tsx):
// under an open <dialog> a toast is not seen.

import { createElement, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { again } from '@/components/ui/lazy-part';

/** The code of a part, fetched once. */
export interface PartCode<P> {
  /** Null until it is there. */
  part: ComponentType<P> | null;
  load: () => Promise<ComponentType<P>>;
  /** On pointer-down: nobody waits for it. */
  preload: () => void;
}

export function partCode<P>(get: () => Promise<ComponentType<P>>): PartCode<P> {
  const code: PartCode<P> = {
    part: null,
    load: () => get().then((part) => (code.part = part)),
    preload: () => void code.load().catch(() => {}),
  };
  return code;
}

export interface LazyPartProps<P extends object> {
  code: PartCode<P>;
  /** What its test ids begin with. */
  name: string;
  /** What the part is given. */
  work: P;
  /** The way to try again has worked, and its button is gone: the focus goes elsewhere. */
  onArrived?: () => void;
  /** Of the box around what stands there until the part does. */
  className?: string;
  /** Its outline. */
  children: ReactNode;
}

export function LazyPart<P extends object>({ code, name, work, onArrived, className, children }: LazyPartProps<P>) {
  const { t } = useI18n();
  const [ready, setReady] = useState(() => (code.part ? { Part: code.part } : null));
  const [failed, setFailed] = useState(false);
  const [trying, setTrying] = useState(false);

  useEffect(() => {
    if (code.part) return;
    let live = true;
    again(code.load).then(
      (Part) => live && setReady({ Part }),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [code]);

  const retry = () => {
    setTrying(true);
    code.load().then(
      (Part) => {
        onArrived?.();
        setReady({ Part });
      },
      () => setTrying(false),
    );
  };

  if (ready) return createElement(ready.Part, work);
  return (
    <div className={className}>
      <p role="alert" className="text-body text-fg empty:absolute" data-testid={`${name}-part-failed`}>
        {failed ? t('common.error.part') : ''}
      </p>
      {failed ? (
        <button type="button" aria-disabled={trying || undefined} aria-busy={trying || undefined} onClick={trying ? undefined : retry} className={buttonClass('primary', 'w-full aria-disabled:opacity-50')} data-testid={`${name}-part-retry`}>
          {t('common.error.retry')}
        </button>
      ) : (
        children
      )}
    </div>
  );
}
