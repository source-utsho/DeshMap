// Draws a share card (1200×630 PNG, docs/SPEC.md §10) with sharp: the shapes as one SVG, the words
// set by Pango (through sharp's text input) in the site's own fonts — Noto Sans Bengali shapes
// conjuncts with HarfBuzz — and laid on top. Always the light theme: a card is seen in chat apps of
// either theme, on paper colour it reads in both. Server only.

import 'server-only';
import sharp, { type OverlayOptions } from 'sharp';
import { mix, TOKENS } from '@/lib/design/tokens';
import { placeName, type Lang } from '@/lib/i18n';
import { CARD_SIZE } from '../metadata';
import { cardFonts, FAMILIES } from './fonts';
import { iconSvg, type CardIcon } from './icons';
import { escapeXml, firstWords, keepAmountTogether, words } from './markup';
import { CARD_MAP_BOX, type CardModel } from './model';

const C = TOKENS.light;
const W = CARD_SIZE.width;
const H = CARD_SIZE.height;
const LEFT = 76;
const RIGHT = W - 64;
const MAP = { x: RIGHT - 368, y: 136, w: 368, h: 368 };
const FOOTER_RULE = 560;

type Weight = 'Regular' | 'Medium' | 'Semi-Bold' | 'Bold';

interface TextImage {
  input: Buffer;
  width: number;
  height: number;
  lines: number;
}

interface TextOptions {
  size: number;
  weight?: Weight;
  colour?: string;
  width: number;
  lang: Lang;
  align?: 'left' | 'right';
}

function fontOf(o: TextOptions): string {
  const families = o.lang === 'bn' ? `${FAMILIES.bn}, ${FAMILIES.latin}` : `${FAMILIES.latin}, ${FAMILIES.bn}`;
  return `${families} ${o.weight ?? 'Regular'} ${o.size}`;
}

/** Extra space between lines: Bangla already has air in its own line height; Inter's is tighter. */
function spacingOf(o: TextOptions): number {
  return o.lang === 'en' ? Math.round(o.size * 0.18) : 0;
}

async function render(content: string, o: TextOptions, fontfile: string): Promise<{ input: Buffer; width: number; height: number }> {
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="${o.colour ?? C.fg}">${escapeXml(keepAmountTogether(content))}</span>`,
      font: fontOf(o),
      fontfile,
      width: o.width,
      dpi: 72,
      rgba: true,
      wrap: 'word',
      align: o.align ?? 'left',
      spacing: spacingOf(o),
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { input: data, width: info.width, height: info.height };
}

/** How tall one line is and how much each further line adds, for a font and size (cached). */
const metrics = new Map<string, { first: number; step: number }>();
async function lineMetrics(o: TextOptions, fontfile: string): Promise<{ first: number; step: number }> {
  const key = `${fontOf(o)}|${spacingOf(o)}`;
  const hit = metrics.get(key);
  if (hit) return hit;
  const one = await render('অAg', { ...o, width: 2000 }, fontfile);
  const two = await render('অAg\nঅAg', { ...o, width: 2000 }, fontfile);
  const m = { first: one.height, step: two.height - one.height };
  metrics.set(key, m);
  return m;
}

async function text(content: string, o: TextOptions, fontfile: string): Promise<TextImage> {
  const img = await render(content, o, fontfile);
  const m = await lineMetrics(o, fontfile);
  return { ...img, lines: Math.max(1, 1 + Math.round((img.height - m.first) / m.step)) };
}

/**
 * Text that must fit in `maxLines`: tried at each size in turn, then shortened word by word (never
 * inside a word, so never through a conjunct) at the smallest.
 */
async function fitted(content: string, sizes: number[], maxLines: number, o: Omit<TextOptions, 'size'>, fontfile: string): Promise<TextImage & { size: number }> {
  for (const size of sizes) {
    const img = await text(content, { ...o, size }, fontfile);
    if (img.lines <= maxLines) return { ...img, size };
  }
  const size = sizes[sizes.length - 1];
  let lo = 1;
  let hi = words(content).length - 1;
  let best = await text(firstWords(content, 1), { ...o, size }, fontfile);
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const img = await text(firstWords(content, mid), { ...o, size }, fontfile);
    if (img.lines <= maxLines) {
      best = img;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return { ...best, size };
}

const MARK = `<rect width="64" height="64" rx="14" fill="#0a6b4f"/><g fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"><path d="M25 0c-1 10 8 16 4 28"/><path d="M29 28C24 42 15 49 11 64M29 28c2 14 11 22 13 36"/></g><circle cx="46" cy="22" r="7.5" fill="#f2b24a"/>`;

function mapSvg(model: CardModel): string {
  const m = model.map;
  if (!m) return '';
  const accent = C.accent;
  const parts: string[] = [];
  parts.push(`<clipPath id="panel"><rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${MAP.h}" rx="28"/></clipPath>`);
  parts.push(`<g clip-path="url(#panel)"><rect x="${MAP.x}" y="${MAP.y}" width="${MAP.w}" height="${MAP.h}" fill="${C['map-paper']}"/>`);
  parts.push(`<g transform="translate(${MAP.x + 6} ${MAP.y})">`);
  parts.push(`<path d="${m.framePath}" fill="${mix(C.surface, C['map-paper'], 0.75)}" stroke="${C.muted}" stroke-opacity="0.55" stroke-width="1.6" stroke-linejoin="round"/>`);
  if (m.childrenPath) parts.push(`<path d="${m.childrenPath}" fill="none" stroke="${C.line}" stroke-width="1.3" stroke-linejoin="round"/>`);
  for (const a of m.areas) {
    parts.push(`<path d="${a.path}" fill="${C['accent-soft']}" stroke="${accent}" stroke-width="2.6" stroke-dasharray="8 6" stroke-linejoin="round"/>`);
  }
  for (const d of m.lines) {
    parts.push(`<path d="${d}" fill="none" stroke="#ffffff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`);
    parts.push(`<path d="${d}" fill="none" stroke="${model.colour}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  for (const p of m.pins) {
    const x = (parseFloat(p.left) / 100) * CARD_MAP_BOX.width;
    const y = (parseFloat(p.top) / 100) * CARD_MAP_BOX.height;
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="17" fill="${model.colour}" stroke="#ffffff" stroke-width="4"/>`);
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#ffffff"/>`);
  }
  parts.push('</g>');
  if (m.inset) {
    const iw = 66;
    const ih = Math.round((iw * m.inset.height) / m.inset.width);
    parts.push(
      `<svg x="${MAP.x + MAP.w - iw - 16}" y="${MAP.y + 16}" width="${iw}" height="${ih}" viewBox="0 0 ${m.inset.width} ${m.inset.height}">` +
        `<path d="${m.inset.country}" fill="${C.surface}" fill-opacity="0.9" stroke="${C.muted}" stroke-opacity="0.6" stroke-width="0.7" stroke-linejoin="round"/>` +
        `<path d="${m.inset.here}" fill="${accent}" stroke="${accent}" stroke-width="0.7"/></svg>`,
    );
  }
  parts.push('</g>');
  parts.push(`<rect x="${MAP.x + 0.75}" y="${MAP.y + 0.75}" width="${MAP.w - 1.5}" height="${MAP.h - 1.5}" rx="27.5" fill="none" stroke="${C.line}" stroke-width="1.5"/>`);
  return parts.join('');
}

/** The card as PNG bytes. */
export async function renderCard(model: CardModel, host: string | null): Promise<Buffer> {
  const fonts = await cardFonts();
  const font = fonts.bn;
  const lang = model.lang;
  const hasMap = !!model.map;
  const colW = (hasMap ? MAP.x - 56 : RIGHT) - LEFT;
  const layers: OverlayOptions[] = [];
  const svg: string[] = [];

  /* the leading bar, the mark and the name */
  svg.push(`<rect width="${W}" height="${H}" fill="${C.bg}"/>`);
  svg.push(`<rect width="14" height="${H}" fill="${model.colour}"/>`);
  svg.push(`<svg x="${LEFT}" y="48" width="52" height="52" viewBox="0 0 64 64">${MARK}</svg>`);
  const brand = await text(lang === 'bn' ? 'দেশম্যাপ' : 'DeshMap', { size: 30, weight: 'Semi-Bold', width: 400, lang }, font);
  layers.push({ input: brand.input, left: LEFT + 66, top: Math.round(74 - brand.height / 2) });

  /* the stage chip, top right */
  if (model.chip) {
    const label = await text(model.chip.label, { size: 26, weight: 'Medium', width: 500, lang }, font);
    const pillH = 52;
    const pillW = 22 + 28 + 12 + label.width + 24;
    const x = RIGHT - pillW;
    svg.push(`<rect x="${x}" y="48" width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="${mix(model.chip.colour, C.surface, 0.14)}"/>`);
    svg.push(iconSvg(model.chip.icon, x + 22, 48 + (pillH - 28) / 2, 28, model.chip.colour, 2.25));
    layers.push({ input: label.input, left: x + 22 + 28 + 12, top: Math.round(48 + (pillH - label.height) / 2) });
  }

  /* the words, top down */
  let y = 140;
  if (model.eyebrow) {
    const eyebrow = await fitted(model.eyebrow, [28], 1, { weight: 'Medium', colour: C.muted, width: colW, lang }, font);
    layers.push({ input: eyebrow.input, left: LEFT, top: y });
    y += eyebrow.height + 18;
  }
  // Smaller steps under an eyebrow, so a long office or firm name still gets three lines.
  const titleSizes = model.eyebrow ? (hasMap ? [52, 46, 40] : [56, 50, 44]) : hasMap ? [56, 50, 44] : [60, 54, 48];
  const title = await fitted(model.title, titleSizes, 3, { weight: 'Bold', width: colW, lang }, font);
  layers.push({ input: title.input, left: LEFT, top: y });
  y += title.height + 26;
  if (model.place) {
    const place = await fitted(model.place.text, [28, 26], 2, { colour: C.muted, width: colW - 44, lang }, font);
    svg.push(iconSvg(model.place.icon, LEFT, y + Math.min(place.height, 36) / 2 - 15, 30, C.muted, 2));
    layers.push({ input: place.input, left: LEFT + 44, top: y });
    y += place.height + 24;
  }

  /* the figure, on a line of its own above the footer, and its facts */
  const label = model.figure?.label ? await text(model.figure.label, { size: 26, colour: C.muted, width: colW, lang }, font) : null;
  const labelH = label ? label.height + 14 : 0;
  let value = model.figure ? await text(model.figure.value, { size: 76, weight: 'Bold', width: colW, lang }, font) : null;
  // A tall title and place leave less room: the number gets smaller rather than touch the footer.
  if (model.figure && value && y + 4 + labelH + value.height > FOOTER_RULE - 20) {
    value = await text(model.figure.value, { size: 60, weight: 'Bold', width: colW, lang }, font);
  }
  const figureH = value ? value.height + labelH : 0;
  const factsX = LEFT + Math.max(value?.width ?? 0, label?.width ?? 0) + 48;
  const beside = !!value && LEFT + colW - factsX >= 260;
  if (!beside) {
    // No room beside the number (a map makes the column narrow): the facts go under the place.
    for (const fact of model.facts.slice(0, 2)) {
      const f = await fitted(fact, [26], 1, { weight: 'Medium', colour: C.muted, width: colW, lang }, font);
      if (y + f.height > FOOTER_RULE - 28 - figureH - 12) break;
      layers.push({ input: f.input, left: LEFT, top: y });
      y += f.height + 12;
    }
  }
  if (value) {
    const top = Math.max(y + 4, FOOTER_RULE - 28 - figureH);
    if (label) layers.push({ input: label.input, left: LEFT, top });
    const valueTop = top + (label ? label.height + 14 : 0);
    layers.push({ input: value.input, left: LEFT, top: valueTop });
    if (beside) {
      let fy = valueTop + 6;
      for (const fact of model.facts.slice(0, 2)) {
        const f = await fitted(fact, [26, 24], 2, { weight: 'Medium', colour: C.muted, width: LEFT + colW - factsX, lang }, font);
        layers.push({ input: f.input, left: factsX, top: fy });
        fy += f.height + 12;
      }
    }
  }

  /* the footer: who, and where to find it */
  svg.push(`<rect x="${LEFT}" y="${FOOTER_RULE}" width="${RIGHT - LEFT}" height="1.5" fill="${C.line}"/>`);
  let footerRight = RIGHT;
  if (host) {
    const h = await text(host, { size: 24, weight: 'Medium', colour: C.accent, width: 400, lang: 'en', align: 'right' }, font);
    layers.push({ input: h.input, left: RIGHT - h.width, top: Math.round(596 - h.height / 2) });
    footerRight = RIGHT - h.width - 40;
  }
  if (model.footer) {
    const f = await fitted(model.footer.text, [24], 1, { colour: C.muted, width: footerRight - LEFT - 40, lang }, font);
    svg.push(iconSvg(model.footer.icon as CardIcon, LEFT, 596 - 13, 26, C.muted, 2));
    layers.push({ input: f.input, left: LEFT + 40, top: Math.round(596 - f.height / 2) });
  }

  svg.push(mapSvg(model));
  if (model.map) {
    const frame = await text(placeName(model.map.frame, lang), { size: 22, weight: 'Medium', colour: C.muted, width: MAP.w - 40, lang }, font);
    layers.push({ input: frame.input, left: MAP.x + 20, top: MAP.y + MAP.h - frame.height - 18 });
  }

  const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${svg.join('')}</svg>`);
  return sharp(base).composite(layers).png({ compressionLevel: 9, palette: true, quality: 95, effort: 8 }).toBuffer();
}
