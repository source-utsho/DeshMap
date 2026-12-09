// Small pure helpers for the share card's text and SVG. Pango markup (the card's text engine) and
// SVG are both XML: everything from the data is escaped.

const XML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => XML[c]);
}

/**
 * Keeps an amount on one line: "৳ ৬২.৮ লাখ", "Tk 62.8 lakh" never break between the symbol, the
 * number and the unit (no-break spaces).
 */
export function keepAmountTogether(text: string): string {
  return text.replace(/(৳|Tk) (\S+)(?: (লাখ কোটি|lakh crore|হাজার|লাখ|কোটি|thousand|lakh|crore))?/g, (_, sym: string, num: string, unit?: string) =>
    unit ? `${sym} ${num} ${unit.replace(' ', ' ')}` : `${sym} ${num}`,
  );
}

/** The words of a text, for shortening it word by word (never inside a word, so never mid-conjunct). */
export function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** The first `n` words and an ellipsis (or the whole text when it has no more than `n`). */
export function firstWords(text: string, n: number): string {
  const all = words(text);
  if (n >= all.length) return all.join(' ');
  return `${all
    .slice(0, Math.max(1, n))
    .join(' ')
    .replace(/[\s,;:.—–-]+$/u, '')}…`;
}

/** A short hash of anything JSON can hold: the card's cache key and ETag. */
export function hashOf(value: unknown): string {
  const text = JSON.stringify(value);
  // FNV-1a, 52 bits in two halves: plenty to tell two cards apart, no crypto needed.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x01000193 ^ 0x5bd1e995) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}
