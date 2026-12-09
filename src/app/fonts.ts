// Self-hosted fonts (docs/DESIGN.md "Type"). The files are the Google Fonts subsets of each family
// (SIL Open Font License, see src/app/fonts/LICENSES.md), vendored so a build needs no network.
// Each face carries the unicode-range of its subset: Latin text falls to Inter, Bangla to Noto Sans
// Bengali, and a page with no Bangla on it never downloads the Bangla file.

import localFont from 'next/font/local';

// next/font reads its options at build time, so every value below has to be a literal (no shared constant).

export const fontBn = localFont({
  src: './fonts/NotoSansBengali-bengali-wght.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  variable: '--font-bn',
  // The fallback metrics next/font computes assume Latin text; they would be wrong for Bangla.
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0951-0952, U+0964-0965, U+0980-09FE, U+1CD0, U+1CD2, U+1CD5-1CD6, U+1CD8, U+1CE1, U+1CEA, U+1CED, U+1CF2, U+1CF5-1CF7, U+200C-200D, U+20B9, U+25CC, U+A8F1',
    },
  ],
});

// The fallback faces next/font makes from `local(Arial)` never apply on Android (Roboto) or Linux,
// where there is no Arial: English pages jumped 64 px when Inter arrived (review round 3, CLS 0.13).
// Our own faces, sized to Inter, name the fonts phones and computers have (globals.css
// "Inter fb Roboto" / "Inter fb Arial").
export const fontLatin = localFont({
  src: './fonts/Inter-latin-wght.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  variable: '--font-latin',
  adjustFontFallback: false,
  fallback: ['Inter fb Roboto', 'Inter fb Arial'],
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

export const fontMono = localFont({
  src: [
    { path: './fonts/IBMPlexMono-latin-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/IBMPlexMono-latin-500.woff2', weight: '500', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-plex-mono',
  // Only record ids use it; not worth a place in the first requests on a slow connection.
  preload: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

/** Passed to <html> so the three --font-* variables exist everywhere. */
export const fontVariables = `${fontLatin.variable} ${fontBn.variable} ${fontMono.variable}`;

/**
 * The CSS family names next/font generated, for the map: MapLibre draws labels with the page's own
 * fonts (see src/lib/map/style.ts), so it has to be told what they are called.
 */
export const mapFontFamilies = {
  bn: firstFamily(fontBn.style.fontFamily),
  latin: firstFamily(fontLatin.style.fontFamily),
};

function firstFamily(fontFamily: string): string {
  return fontFamily.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
}
