'use client';

// The code of a part that loads on demand (a panel, a dialog, a card: next/dynamic or React.lazy)
// can fail to arrive: the connection dropped, or the visitor is offline and the service worker never
// saved that file. Thrown during render, that failure took the whole app down to Next's own error
// page, in English, with the map gone (review round 3, 9 Dec 2026: the layers button offline).
//
// `partOr(load)` is the loader to hand to next/dynamic or lazy instead: it tries once more after a
// moment, and if the code still does not come it resolves to a stand-in rather than failing. The
// stand-in tries again every time the part is shown (`open` true, or on mount when there is no
// `open`); if that fails too, it says so in a toast in the visitor's language and calls `onClose`,
// so whatever opened the part is shut and the map stays.

import { createElement, useEffect, useState, type ComponentType } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { useToast } from './Toast';

/** A failed load is tried once more after `wait` ms (a dropped request often succeeds at once). */
export function again<T>(load: () => Promise<T>, wait = 700): Promise<T> {
  return load().catch(() => new Promise<T>((resolve, reject) => setTimeout(() => load().then(resolve, reject), wait)));
}

interface Closable {
  open?: boolean;
  onClose?: () => void;
}

export function partOr<P extends object>(load: () => Promise<ComponentType<P>>): () => Promise<ComponentType<P>> {
  return () =>
    again(load).catch(
      () =>
        function PartRetry(props: P) {
          const { t } = useI18n();
          const toast = useToast();
          const [part, setPart] = useState<{ C: ComponentType<P> } | null>(null);
          const { open, onClose } = props as Closable;
          useEffect(() => {
            if (open === false || part) return;
            let live = true;
            again(load).then(
              (C) => live && setPart({ C }),
              () => {
                if (!live) return;
                toast(t('common.error.part'));
                onClose?.();
              },
            );
            return () => {
              live = false;
            };
            // Each showing tries again; the props' callbacks are read when it fails.
            // eslint-disable-next-line react-hooks/exhaustive-deps
          }, [open, part]);
          return part ? createElement(part.C, props) : null;
        },
    );
}
