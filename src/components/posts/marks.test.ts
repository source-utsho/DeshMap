// The eight colours of the marks beside members' names (docs/specs/network-3-posts, C21; globals.css):
// readable, told apart, and none of them near a colour that means a stage of a work.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast, parseHex, TOKENS } from '@/lib/design/tokens';
import { MEMBER_MARKS } from '@/lib/posts/mark';

const css = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8');

/** The marks of every block that declares them, with the block's selector. */
const blocks = [...css.matchAll(/^[ \t]*(\S[^{}\n]*) \{((?:\s*--mark-\d: #[0-9a-f]{6};)+)\s*\}/gm)].map(([, selector, body]) => ({
  selector,
  colours: [...body.matchAll(/--mark-(\d): (#[0-9a-f]{6});/g)].map(([, n, hex]) => ({ n: Number(n), hex })),
}));

/** How far apart two colours look: their distance in OKLab, times 100. About 2 is seen side by side; 8 at a glance. */
function apart(a: string, b: string): number {
  const lab = (hex: string) => {
    const [r, g, bl] = parseHex(hex).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    const [l, m, s] = [
      0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl,
      0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl,
      0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl,
    ].map(Math.cbrt) as [number, number, number];
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const [x, y] = [lab(a), lab(b)];
  return 100 * Math.hypot(...x.map((v, i) => v - y[i]!));
}

it('are declared once for the light theme and, the same, twice for the dark one', () => {
  expect(blocks.map((b) => b.selector)).toEqual([':root', ':root:not([data-theme="light"])', '[data-theme="dark"]']);
  for (const { colours } of blocks) expect(colours.map((c) => c.n)).toEqual(Array.from({ length: MEMBER_MARKS }, (_, n) => n));
  expect(blocks[2]!.colours).toEqual(blocks[1]!.colours);
});

describe.each([
  ['light', 0],
  ['dark', 1],
] as const)('in the %s theme', (theme, block) => {
  const marks = blocks[block]!.colours.map((c) => c.hex);
  const others = Object.entries(TOKENS[theme]).filter(([name]) => name.startsWith('st-') || name === 'accent');

  it.each(marks)('%s carries its letter, and stands apart', (mark) => {
    expect(contrast(mark, TOKENS[theme].surface)).toBeGreaterThanOrEqual(4.5);
    for (const other of marks) if (other !== mark) expect(apart(mark, other), other).toBeGreaterThan(8);
    expect(others.length).toBeGreaterThan(8);
    for (const [name, hex] of others) expect(apart(mark, hex), name).toBeGreaterThan(8);
  });
});
