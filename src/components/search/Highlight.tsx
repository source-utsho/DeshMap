import { highlight } from '@/lib/search/highlight';

/**
 * Text with the query's words marked (src/lib/search/highlight.ts). Renders on the server and in
 * the browser. A mark changes only the background, never the weight, so a line never reflows as
 * marks come and go while typing.
 */
export function Highlight({ text, words }: { text: string; words: string[] }) {
  const segments = highlight(text, words);
  if (segments.length <= 1 && !segments[0]?.hit) return <>{text}</>;
  return (
    <>
      {segments.map((s, i) =>
        s.hit ? (
          <mark key={i} className="rounded-[0.1875rem] bg-accent-soft text-fg [box-decoration-break:clone] [-webkit-box-decoration-break:clone]">
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}
