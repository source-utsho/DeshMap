// The warehouse answers reconcile.ts through `psql -At` (docs/DATA.md, the read-only command).
// Fields are split on US (\x1f) and rows on RS (\x1e), never on tab or newline: a warehouse value
// can hold a line break (0.23% of tender packages do), and splitting on '\n' cut such a row in two,
// so the random sample reported a false difference (refresh of 19 Dec 2026).

export const FS = '\x1f';
export const RS = '\x1e';

/** `psql -At -F FS -R RS` output -> rows: RS between rows, one '\n' after the last (none when empty). */
export function splitRows(out: string): string[][] {
  const body = out.endsWith('\n') ? out.slice(0, -1) : out;
  return body === '' ? [] : body.split(RS).map((l) => l.split(FS));
}
