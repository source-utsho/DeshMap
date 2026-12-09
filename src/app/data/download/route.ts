// /data/download — the link people are given for the nightly bulk file. It sends them on to
// /api/v1/ocds/bulk, which serves the file: the service worker saves pages it sees opened
// (public/sw.js) but never anything under /api, and a download is opened like a page.

export const dynamic = 'force-dynamic';

export function GET(): Response {
  return new Response(null, { status: 307, headers: { location: '/api/v1/ocds/bulk', 'cache-control': 'no-store' } });
}

export function HEAD(): Response {
  return GET();
}
