// The colour tokens of docs/DESIGN.md as values, for the places CSS variables cannot reach: the map
// style (MapLibre paints with literal colours), share cards and the web app manifest.
// src/app/globals.css is the source for everything drawn with CSS; tokens.test.ts keeps the two equal.

import type { StageKey } from '../i18n/glossary';
import type { Theme } from '../theme';

export const TOKENS = {
  light: {
    bg: '#fbfaf7',
    surface: '#ffffff',
    'surface-2': '#f2f0ea',
    line: '#e4e0d6',
    fg: '#14201b',
    muted: '#55635c',
    accent: '#0a6b4f',
    'accent-soft': '#e3f2ec',
    river: '#1f6f8b',
    'on-accent': '#ffffff',
    'map-paper': '#f6f3ea',
    'st-planned': '#6b5fb5',
    'st-open': '#c77700',
    'st-closed': '#8a7a55',
    'st-underway': '#1a73c9',
    'st-done': '#1f8a4c',
    'st-overdue': '#c2410c',
    'st-unpublished': '#5d6f86',
    'st-cancelled': '#7b8580',
  },
  dark: {
    bg: '#0e1512',
    surface: '#141d19',
    'surface-2': '#1b2621',
    line: '#26332d',
    fg: '#eef3ef',
    muted: '#a3b2aa',
    accent: '#4fd1a5',
    'accent-soft': '#12392d',
    river: '#6cc4e0',
    'on-accent': '#0e1512',
    'map-paper': '#121a16',
    'st-planned': '#a99cf0',
    'st-open': '#f2b24a',
    'st-closed': '#c9b98f',
    'st-underway': '#6fb1f5',
    'st-done': '#62cf8d',
    'st-overdue': '#f08a5d',
    'st-unpublished': '#94a7bf',
    'st-cancelled': '#8e9993',
  },
} as const satisfies Record<Theme, Record<string, string>>;

export type TokenName = keyof (typeof TOKENS)['light'];

const STAGE_TOKEN: Record<StageKey, TokenName> = {
  planned: 'st-planned',
  tender_open: 'st-open',
  tender_closed: 'st-closed',
  under_way: 'st-underway',
  completed: 'st-done',
  overdue: 'st-overdue',
  completion_unpublished: 'st-unpublished',
  cancelled: 'st-cancelled',
};

/** The CSS variable of a stage's colour, for style attributes: `var(--st-open)`. */
export function stageVar(stage: StageKey): string {
  return `var(--${STAGE_TOKEN[stage]})`;
}

/** The literal colour of a stage in a theme, for the map and for images. */
export function stageHex(stage: StageKey, theme: Theme): string {
  return TOKENS[theme][STAGE_TOKEN[stage]];
}

/* ───────────── contrast (WCAG 2.x) ───────────── */

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function parseHex(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

/** `amount` of `a` over `b`, the way CSS color-mix(in srgb, a amount%, b) does it. */
export function mix(a: string, b: string, amount: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  return toHex([ar * amount + br * (1 - amount), ag * amount + bg * (1 - amount), ab * amount + bb * (1 - amount)]);
}

export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
