import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STAGE_KEYS } from '../i18n/glossary';
import { contrast, mix, stageHex, stageVar, TOKENS, type TokenName } from './tokens';

const css = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8');

/** The custom properties declared in one rule block of globals.css. */
function block(startMarker: string): Record<string, string> {
  const start = css.indexOf(startMarker);
  expect(start, startMarker).toBeGreaterThan(-1);
  const open = css.indexOf('{', start + startMarker.length - 1);
  const close = css.indexOf('}', open);
  const out: Record<string, string> = {};
  for (const m of css.slice(open, close).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)) out[m[1]] = m[2].toLowerCase();
  return out;
}

describe('tokens.ts and globals.css agree', () => {
  it('light', () => {
    expect(block(':root,\n[data-theme="light"] {')).toEqual(TOKENS.light);
  });
  it('dark, in both places it is declared', () => {
    expect(block(':root:not([data-theme="light"]) {')).toEqual(TOKENS.dark);
    expect(block('\n[data-theme="dark"] {')).toEqual(TOKENS.dark);
  });
});

describe('contrast maths', () => {
  it('matches the known extremes', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#777777')).toBe(1);
  });
  it('mixes like color-mix in srgb', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#c77700', '#ffffff', 0)).toBe('#ffffff');
  });
});

// docs/DESIGN.md: "Check contrast AA for every text/background pair in both themes."
describe.each(['light', 'dark'] as const)('AA contrast, %s theme', (theme) => {
  const c = TOKENS[theme];
  const textPairs: [TokenName, TokenName][] = [
    ['fg', 'bg'],
    ['fg', 'surface'],
    ['fg', 'surface-2'],
    ['fg', 'accent-soft'],
    ['muted', 'bg'],
    ['muted', 'surface'],
    ['muted', 'surface-2'],
    ['accent', 'bg'],
    ['accent', 'surface'],
    ['accent', 'accent-soft'],
    ['on-accent', 'accent'],
    ['river', 'bg'],
    ['river', 'surface'],
  ];

  it.each(textPairs)('%s on %s is at least 4.5:1', (fg, bg) => {
    expect(contrast(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  // The sheet's grab handle is a control: it has to be seen (3:1), and globals.css mixes it like this.
  it('sheet handle reads as a graphic (3:1)', () => {
    expect(css).toContain('color-mix(in srgb, var(--muted) 70%, var(--bg))');
    expect(contrast(mix(c.muted, c.bg, 0.7), c.bg)).toBeGreaterThanOrEqual(3);
  });

  // Stage colours carry an icon and a bar, never the words (the label is set in --fg), so the
  // requirement is the 3:1 of graphical objects — on a card, on the page and on the chip's own tint.
  it.each(STAGE_KEYS.map((s) => [s]))('stage colour %s reads as a graphic (3:1)', (stage) => {
    const hex = stageHex(stage, theme);
    expect(contrast(hex, c.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(hex, c.bg)).toBeGreaterThanOrEqual(3);
    expect(contrast(hex, mix(hex, c.surface, 0.12))).toBeGreaterThanOrEqual(3);
    expect(contrast(c.fg, mix(hex, c.surface, 0.12))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('stage colours', () => {
  it('map every stage to its token', () => {
    expect(stageVar('tender_open')).toBe('var(--st-open)');
    expect(stageVar('under_way')).toBe('var(--st-underway)');
    expect(stageHex('completed', 'light')).toBe('#1f8a4c');
    expect(stageHex('overdue', 'dark')).toBe('#f08a5d');
  });
});
