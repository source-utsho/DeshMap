// The two marks the legal pages' prose may carry: **bold** and [a link](/path) to another page of
// this site. Anything else stays text, and the text is never HTML. Links go only to the site's own
// pages, so a typo in the words cannot send a reader somewhere else.

export type LegalPart = { kind: 'text'; text: string } | { kind: 'bold'; text: string } | { kind: 'link'; text: string; href: string };

const MARK = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((\/[^)\s]*)\)/g;

export function legalParts(text: string): LegalPart[] {
  const out: LegalPart[] = [];
  let at = 0;
  for (const m of text.matchAll(MARK)) {
    const start = m.index ?? 0;
    if (start > at) out.push({ kind: 'text', text: text.slice(at, start) });
    if (m[1] !== undefined) out.push({ kind: 'bold', text: m[1] });
    else if (m[3].startsWith('//')) out.push({ kind: 'text', text: m[0] });
    else out.push({ kind: 'link', text: m[2], href: m[3] });
    at = start + m[0].length;
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) });
  // Neighbouring text pieces (a refused link beside plain text) read as one.
  return out.reduce<LegalPart[]>((acc, p) => {
    const last = acc[acc.length - 1];
    if (p.kind === 'text' && last?.kind === 'text') acc[acc.length - 1] = { kind: 'text', text: last.text + p.text };
    else acc.push(p);
    return acc;
  }, []);
}
