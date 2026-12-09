// GET /api/card/[kind]/[id] — the share card of a work (any member record id), a place (id or
// slug), a firm or an office: a 1200×630 PNG (docs/SPEC.md §10, the og:image of those pages).
// Bangla unless ?lang=en. Drawn once and kept (src/components/share/card/cache.ts); the ETag is a
// hash of what the card says, so a crawler or browser revalidates for free.

import { cachedCard, cardOnce } from '@/components/share/card/cache';
import { hashOf } from '@/components/share/card/markup';
import { cardModel } from '@/components/share/card/model';
import { renderCard } from '@/components/share/card/render';
import { isCardKind } from '@/components/share/metadata';
import { clientIp, ipKey, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { parseLang } from '@/lib/i18n/lang';

export const runtime = 'nodejs';

/** Bumped when the drawing changes, so every cached card is drawn again. */
const DESIGN = 2;

function host(): string | null {
  try {
    return process.env.DESHMAP_ORIGIN ? new URL(process.env.DESHMAP_ORIGIN).host : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!isCardKind(kind) || id.length > 80) return notFound('No such card.');
  const lang = parseLang(new URL(request.url).searchParams.get('lang')) ?? 'bn';
  let decoded: string;
  try {
    decoded = decodeURIComponent(id);
  } catch {
    return notFound('No such card.');
  }
  const model = await cardModel(kind, decoded, lang);
  if (!model) return notFound(`No ${kind} with this id.`);

  const site = host();
  const key = hashOf({ DESIGN, site, model });
  const etag = `"${key}"`;
  // While the preview key is set the site is private: no shared cache may keep a card.
  const cacheControl = process.env.DESHMAP_PREVIEW_KEY ? 'private, max-age=600' : 'public, max-age=3600, stale-while-revalidate=86400';
  const headers = { 'content-type': 'image/png', 'cache-control': cacheControl, etag, 'x-content-type-options': 'nosniff' };
  if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });

  if (!cachedCard(key)) {
    // Only drawing costs; serving a drawn card does not count against anyone.
    const limit = await rateLimit({ bucket: 'card:ip', key: ipKey(clientIp(request.headers)), limit: 60, windowSec: 600 });
    if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  }
  const png = await cardOnce(key, () => renderCard(model, site));
  return new Response(new Uint8Array(png), { headers: { ...headers, 'content-length': String(png.length) } });
}
