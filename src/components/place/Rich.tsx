import { Fragment, type ReactNode } from 'react';
import { splitSlots } from './slots';

/** A translated sentence whose slots (./slots.ts) become the given elements. */
export function Rich({ text, parts }: { text: string; parts: Record<string, ReactNode> }) {
  return (
    <>
      {splitSlots(text).map((p, i) => (
        <Fragment key={i}>{'slot' in p ? (parts[p.slot] ?? null) : p.text}</Fragment>
      ))}
    </>
  );
}
