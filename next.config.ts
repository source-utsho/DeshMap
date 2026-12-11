import type { NextConfig } from "next";

// The basemap tile server (scripts/dev-tiles.sh in development, the deshmap-tiles service in
// production) is reached through src/app/basemap/[...path]/route.ts, on the site's own origin, so
// the page makes no cross-origin request, the request gate covers tiles too and they carry the
// site's headers (a rewrite here passed them through without any; review round 4).

// Headers that are the same for every response. The Content-Security-Policy is not here: it needs a
// per-request nonce and is set by the request gate (src/proxy.ts, src/lib/security/csp.ts).
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  {
    // Location for "near me" and the camera for photos of a work, on this site only; nothing else.
    // The compass of the live map (round 2, src/components/live) is the phone's orientation, which
    // browsers gate behind the motion sensors: Chrome fires `deviceorientationabsolute` only where
    // accelerometer, gyroscope and magnetometer are allowed. On this site only, as location is.
    key: "Permissions-Policy",
    value: [
      "geolocation=(self)",
      "camera=(self)",
      "microphone=()",
      "payment=()",
      "usb=()",
      "serial=()",
      "midi=()",
      "magnetometer=(self)",
      "gyroscope=(self)",
      "accelerometer=(self)",
      "display-capture=()",
    ].join(", "),
  },
  // While the preview key is set the site must stay out of search indexes. The gate also sets this
  // at request time, which covers a key that was added after the build.
  ...(process.env.DESHMAP_PREVIEW_KEY ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The request gate (src/proxy.ts) runs first and redirects "/x/" to "/x" itself: Next's own 308
  // answered before the gate, without the security headers, for anyone (review round 2).
  skipTrailingSlashRedirect: true,
  reactStrictMode: true,
  // The development badge sits exactly where the sheet's text is.
  devIndicators: false,
  experimental: {
    // `next dev` otherwise keeps an "upgrade reminders" block in AGENTS.md that tells coding agents to
    // act on upgrade prompts, and a reminder can stop `next build` when an agent runs it. Versions
    // here are pinned on purpose and upgraded deliberately. The agent-rules block (where to read the
    // bundled docs) stays. `false` also silences Next.js's own security-advisory reminder, so
    // advisories are checked by `pnpm audit:deps` instead (all dependencies, not only Next.js).
    agentUpgrade: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // The offline service worker (public/sw.js): browsers check it for updates, never a stale copy.
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default nextConfig;
