// Content-Security-Policy for pages. Scripts need a per-request nonce (Next.js puts its data into
// inline scripts), so the policy is built for each request by the gate rather than set as a fixed
// header in next.config.ts.

export interface CspOptions {
  nonce: string;
  /** Development needs eval (React's error overlay and stack reconstruction). Never in production. */
  dev: boolean;
}

export function buildCsp({ nonce, dev }: CspOptions): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    // 'strict-dynamic': scripts that a nonce'd script loads (the map chunk) are trusted in turn.
    'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])],
    // Inline style attributes are how React sets a bar's width or a chip's tint. No inline <script> is allowed by this.
    'style-src': ["'self'", "'unsafe-inline'"],
    // MapLibre decodes images through blob: URLs and draws label glyphs on a canvas.
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'"],
    // Tiles, API calls and fonts are all same-origin (the basemap is proxied under /basemap).
    'connect-src': ["'self'"],
    // The map's worker is a same-origin file; blob: is kept for browsers where MapLibre falls back to it.
    'worker-src': ["'self'", 'blob:'],
    'child-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
    'media-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}
