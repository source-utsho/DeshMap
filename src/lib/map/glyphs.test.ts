import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { WORK_TYPES } from '../i18n/glossary';
import { WORK_TYPE_GLYPHS, type GlyphElement } from './glyphs';

/** The drawing elements of an SVG, attributes in a fixed order, as text. */
function elementsOf(markup: string): string[] {
  return [...markup.matchAll(/<(path|circle|rect)\s([^>]*?)\/?>/g)].map(([, tag, attrs]) => {
    const pairs = [...attrs.matchAll(/([a-z]+)="([^"]*)"/g)].map(([, k, v]) => `${k}=${v}`).sort();
    return `${tag} ${pairs.join(' ')}`;
  });
}

function elementsOfGlyph(glyph: GlyphElement[]): string[] {
  return glyph.map(([tag, attrs]) => {
    const pairs = Object.entries(attrs)
      .map(([k, v]) => `${k}=${v}`)
      .sort();
    return `${tag} ${pairs.join(' ')}`;
  });
}

describe('map pin glyphs', () => {
  it('are the same drawings as the work-type icons the rest of the app shows', () => {
    for (const type of WORK_TYPES) {
      const markup = renderToStaticMarkup(createElement(WORK_TYPE_ICONS[type]));
      expect(elementsOfGlyph(WORK_TYPE_GLYPHS[type]), type).toEqual(elementsOf(markup));
    }
  });
});
