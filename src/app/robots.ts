// /robots.txt. The pages are for everyone, search engines included; the data behind them is not
// for collecting (card ND1, owner 24 Dec 2026), so no crawler is sent to /api/. The share card (a
// picture of one record that chat apps and social sites fetch to show a shared link) stays open:
// the longer rule wins, so /api/card/ is allowed.
import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: ['/', '/api/card/'], disallow: '/api/' },
  };
}
