// The few pictures DeshMap's layers need, painted on a canvas when the map first asks for them
// (the style has no sprite: src/lib/map/style.ts). docs/DESIGN.md "The map":
//   pin    28 px circle in the stage colour with the work-type glyph, a ring, a small shadow; the
//          ring is solid for a pin from typed coordinates and dotted (2 px dashes, 2 px gaps) for
//          one matched to an institution or chosen by agent readings (docs/DESIGN.md "Saying how
//          sure a position is"; the tiles' `bs`)
//   ring   18 px, hollow, a dashed stroke in the stage colour over the paper, no glyph, no white ring,
//          no shadow: an "about here" marker (docs/specs/about-here/SPEC.md §4), never like a pin
//   chip   the rounded background of a count chip, stretched around its words
//   hatch  the "no data" pattern of the place shading (never white, never zero)
// An image's id says everything needed to paint it, so a restyle (theme change) can repaint it.

import { TOKENS, stageHex } from '../design/tokens';
import { isStageKey, isWorkType, type StageKey, type WorkType } from '../i18n/glossary';
import type { Theme } from '../theme';
import { WORK_TYPE_GLYPHS } from './glyphs';

export const PIN_SIZE = 28;
const PIN_RING = 2;
const PIN_GLYPH = 16;
/** The "about here" ring: smaller than a pin, and the same size at every zoom. */
export const RING_SIZE = 18;
const RING_STROKE = 2.5;
const RING_DASHES = 8;
/** Room around the pin for its shadow. */
const PIN_MARGIN = 3;

export type MapImage =
  | { kind: 'pin'; theme: Theme; stage: StageKey; type: WorkType; dotted?: boolean }
  | { kind: 'ring'; theme: Theme; stage: StageKey }
  | { kind: 'chip'; theme: Theme; selected: boolean }
  | { kind: 'hatch'; theme: Theme };

const isTheme = (v: string): v is Theme => v === 'light' || v === 'dark';

export function imageId(image: MapImage): string {
  switch (image.kind) {
    case 'pin':
      return `dm-pin:${image.theme}:${image.stage}:${image.type}${image.dotted ? ':dot' : ''}`;
    case 'ring':
      return `dm-ring:${image.theme}:${image.stage}`;
    case 'chip':
      return `dm-chip:${image.theme}:${image.selected ? 'sel' : 'plain'}`;
    case 'hatch':
      return `dm-hatch:${image.theme}`;
  }
}

/** The image an id names, or null when it is not one of DeshMap's. */
export function parseImageId(id: string): MapImage | null {
  const [prefix, theme, a, b, c] = id.split(':');
  if (!theme || !isTheme(theme)) return null;
  if (prefix === 'dm-pin' && isStageKey(a) && isWorkType(b) && (c === undefined || c === 'dot'))
    return c === 'dot' ? { kind: 'pin', theme, stage: a, type: b, dotted: true } : { kind: 'pin', theme, stage: a, type: b };
  if (prefix === 'dm-ring' && isStageKey(a) && b === undefined) return { kind: 'ring', theme, stage: a };
  if (prefix === 'dm-chip' && (a === 'sel' || a === 'plain') && b === undefined) return { kind: 'chip', theme, selected: a === 'sel' };
  if (prefix === 'dm-hatch' && a === undefined) return { kind: 'hatch', theme };
  return null;
}

/** The pin's ring and glyph: white on the light map; on the dark map the stage colours are light, so the ink is dark. */
export function pinInk(theme: Theme): string {
  return theme === 'light' ? '#ffffff' : TOKENS.dark.bg;
}

export interface PaintedImage {
  data: ImageData;
  pixelRatio: number;
  /** For a stretchable image (the chip). */
  stretchX?: [number, number][];
  stretchY?: [number, number][];
  content?: [number, number, number, number];
}

function canvas(width: number, height: number, ratio: number): CanvasRenderingContext2D {
  const el = document.createElement('canvas');
  el.width = Math.round(width * ratio);
  el.height = Math.round(height * ratio);
  const ctx = el.getContext('2d')!;
  ctx.scale(ratio, ratio);
  return ctx;
}

function strokeGlyph(ctx: CanvasRenderingContext2D, type: WorkType) {
  for (const [tag, attrs] of WORK_TYPE_GLYPHS[type]) {
    if (tag === 'path') {
      ctx.stroke(new Path2D(attrs.d));
    } else if (tag === 'circle') {
      ctx.beginPath();
      ctx.arc(Number(attrs.cx), Number(attrs.cy), Number(attrs.r), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const x = Number(attrs.x ?? 0);
      const y = Number(attrs.y ?? 0);
      ctx.beginPath();
      ctx.roundRect(x, y, Number(attrs.width), Number(attrs.height), Number(attrs.rx ?? 0));
      ctx.stroke();
    }
  }
}

export function paintImage(image: MapImage, ratio: number): PaintedImage {
  if (image.kind === 'pin') {
    const size = PIN_SIZE + PIN_MARGIN * 2;
    const ctx = canvas(size, size, ratio);
    const c = size / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = image.dotted ? stageHex(image.stage, image.theme) : pinInk(image.theme);
    ctx.beginPath();
    ctx.arc(c, c, PIN_SIZE / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (image.dotted) {
      // the ring as dashes over the stage colour: matched, not typed
      ctx.save();
      ctx.strokeStyle = pinInk(image.theme);
      ctx.lineWidth = PIN_RING;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.arc(c, c, PIN_SIZE / 2 - PIN_RING / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = stageHex(image.stage, image.theme);
      ctx.beginPath();
      ctx.arc(c, c, PIN_SIZE / 2 - PIN_RING, 0, Math.PI * 2);
      ctx.fill();
    }
    // Lucide draws on a 24-unit grid with a 2-unit stroke.
    const scale = PIN_GLYPH / 24;
    ctx.save();
    ctx.translate(c - PIN_GLYPH / 2, c - PIN_GLYPH / 2);
    ctx.scale(scale, scale);
    ctx.strokeStyle = pinInk(image.theme);
    ctx.lineWidth = 2.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokeGlyph(ctx, image.type);
    ctx.restore();
    return { data: ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height), pixelRatio: ratio };
  }

  if (image.kind === 'ring') {
    const ctx = canvas(RING_SIZE, RING_SIZE, ratio);
    const c = RING_SIZE / 2;
    const r = c - RING_STROKE / 2;
    // whole dashes round the ring, a little longer than their gaps
    const period = (2 * Math.PI * r) / RING_DASHES;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = TOKENS[image.theme].surface;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = stageHex(image.stage, image.theme);
    ctx.lineWidth = RING_STROKE;
    ctx.setLineDash([period * 0.62, period * 0.38]);
    ctx.stroke();
    return { data: ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height), pixelRatio: ratio };
  }

  if (image.kind === 'chip') {
    // A pill 24 px tall: the ends stay round, the middle stretches around the words.
    const w = 24;
    const h = 24;
    const ctx = canvas(w, h, ratio);
    const t = TOKENS[image.theme];
    ctx.fillStyle = image.selected ? t.accent : t.surface;
    ctx.strokeStyle = image.selected ? t.accent : image.theme === 'light' ? '#cfc8b8' : '#3a4a42';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(0.5, 0.5, w - 1, h - 1, (h - 1) / 2);
    ctx.fill();
    ctx.stroke();
    const mid = Math.round(12 * ratio);
    return {
      data: ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height),
      pixelRatio: ratio,
      stretchX: [[mid - 1, mid + 1]],
      stretchY: [[mid - 1, mid + 1]],
      content: [Math.round(8 * ratio), Math.round(3 * ratio), Math.round(16 * ratio), Math.round(21 * ratio)],
    };
  }

  // Diagonal hairlines on a quiet ground, seamless when repeated.
  const size = 8;
  const ctx = canvas(size, size, ratio);
  const t = TOKENS[image.theme];
  ctx.fillStyle = t['surface-2'];
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = image.theme === 'light' ? '#c9c2b2' : '#3b4943';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  for (const offset of [-size, 0, size]) {
    ctx.moveTo(offset, size);
    ctx.lineTo(offset + size, 0);
  }
  ctx.stroke();
  return { data: ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height), pixelRatio: ratio };
}
