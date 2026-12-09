// Opaque keyset cursors for every list: where the last page ended, never an offset, so a page is
// as fast as the first and nothing is skipped or repeated while the data is read. Isomorphic: the
// browser only passes cursors back, but tests and routes read them.

export interface Cursor {
  /** Which part of a multi-part section the list had reached (0 for single lists). */
  p: number;
  /** The sort key of the last row: a date "YYYY-MM-DD" (or ISO timestamp), or null for rows without one. */
  d: string | null;
  /** The last row's work id (decimal string). */
  w: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const ID = /^\d{1,16}$/;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): string {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function encodeCursor(cursor: Cursor): string {
  return toBase64Url(JSON.stringify([cursor.p, cursor.d, cursor.w]));
}

/** Null for anything that is not a cursor this code wrote (a hand-edited URL is just the first page). */
export function decodeCursor(text: string | null | undefined): Cursor | null {
  if (!text || text.length > 200 || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const value: unknown = JSON.parse(fromBase64Url(text));
    if (!Array.isArray(value) || value.length !== 3) return null;
    const [p, d, w] = value;
    if (!Number.isInteger(p) || p < 0 || p > 50) return null;
    if (d !== null && (typeof d !== 'string' || !DATE.test(d))) return null;
    if (typeof w !== 'string' || !ID.test(w)) return null;
    return { p, d, w };
  } catch {
    return null;
  }
}
