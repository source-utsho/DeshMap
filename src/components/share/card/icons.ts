// The icons on a share card are the product's own: the same lucide components the UI kit maps to
// stages and precisions (src/components/ui/icons.tsx), drawn as plain SVG. A lucide icon is a
// forwardRef whose render function (no hooks) returns an element carrying the icon's drawing.

import { Building, HardHat, Map as MapIcon, type LucideIcon } from 'lucide-react';
import { PRECISION_ICONS, STAGE_ICONS } from '@/components/ui/icons';
import type { PrecisionShape, StageKey } from '@/lib/i18n/glossary';
import { escapeXml } from './markup';

type IconNode = [string, Record<string, string | number>][];

/** The drawing inside a lucide icon component. */
export function iconNode(icon: LucideIcon): IconNode {
  const render = (icon as unknown as { render?: (props: object, ref: null) => { props?: { icon?: { node?: IconNode }; iconNode?: IconNode } } }).render;
  const element = render?.({}, null);
  const node = element?.props?.icon?.node ?? element?.props?.iconNode;
  if (!Array.isArray(node) || node.length === 0) throw new Error('share card: cannot read the drawing of a lucide icon');
  return node;
}

const SOURCES: Record<StageKey | PrecisionShape | 'firm' | 'office' | 'place', LucideIcon> = {
  ...STAGE_ICONS,
  ...PRECISION_ICONS,
  firm: HardHat,
  office: Building,
  place: MapIcon,
};

export type CardIcon = keyof typeof SOURCES;

const cache = new Map<CardIcon, IconNode>();

/** An icon as an SVG fragment at (x, y), `size` px square, stroked in `color`. */
export function iconSvg(icon: CardIcon, x: number, y: number, size: number, color: string, strokeWidth = 2): string {
  let node = cache.get(icon);
  if (!node) {
    node = iconNode(SOURCES[icon]);
    cache.set(icon, node);
  }
  const children = node
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .filter(([k]) => k !== 'key')
        .map(([k, v]) => `${k}="${escapeXml(String(v))}"`)
        .join(' ');
      return `<${tag} ${a}/>`;
    })
    .join('');
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${children}</svg>`;
}
