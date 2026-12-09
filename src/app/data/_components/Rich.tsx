import { Fragment, type ReactNode } from 'react';

/**
 * The page's prose with two marks: `code` in mono (paths, parameters, values, which stay Latin in
 * both languages) and **bold**. Nothing else is interpreted; the text is never HTML.
 */
export function Rich({ text }: { text: string }) {
  const out: ReactNode[] = [];
  text.split(/(`[^`]+`)/g).forEach((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      const code = part.slice(1, -1);
      // A short token ("?outline=z9", "DESHMAP-WORK-TYPE") stays whole; only a long path may wrap.
      out.push(
        <code key={i} lang="en" className={`rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[0.875em] text-fg ${code.length <= 28 ? 'whitespace-nowrap' : 'break-all'}`}>
          {code}
        </code>,
      );
      return;
    }
    part.split(/(\*\*[^*]+\*\*)/g).forEach((bit, j) => {
      if (bit.startsWith('**') && bit.endsWith('**') && bit.length > 4) out.push(<strong key={`${i}-${j}`} className="font-semibold text-fg">{bit.slice(2, -2)}</strong>);
      else if (bit) out.push(<Fragment key={`${i}-${j}`}>{bit}</Fragment>);
    });
  });
  return <>{out}</>;
}
