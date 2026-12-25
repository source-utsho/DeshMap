// A soft button in a row that a small phone or large letters can make too narrow: its sign with its words or,
// where they have no room, its sign alone. Nothing is asked of the width, which would miss a phone that
// enlarges the letters only: the whole one lies over the small one, and goes to a second line, out of
// sight, when it does not fit. A screen reader has the words either way.

import type { ReactNode } from 'react';

/** The look of the <button>. It gives up its own room before anything beside it does. */
export const FOLDS = 'pressable flex h-11 min-w-12 shrink-[99999] flex-wrap justify-end overflow-hidden rounded-full text-small font-medium text-accent select-none hover:brightness-[0.97]';

export function Folding({ sign, words }: { sign: ReactNode; words: string }) {
  return (
    <>
      <span className="flex h-11 w-12 flex-none items-center justify-center rounded-full bg-accent-soft">{sign}</span>
      <span className="-ml-12 flex h-11 flex-none items-center gap-2 rounded-full bg-accent-soft px-5 whitespace-nowrap">
        {sign}
        {words}
      </span>
    </>
  );
}
