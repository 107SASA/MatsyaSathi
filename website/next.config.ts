import type { NextConfig } from 'next';

import pages from './content/pages.json';

const slugs = Object.keys(pages).filter((s) => s !== 'index');

// Admin dashboard (Vite SPA) is built into public/admin by scripts/sync-admin.mjs.
// Same browser security headers it had under `vite preview` (see
// admin-dashboard/vite.config.js and docs/SECURITY.md), minus dev-only HMR origins.
const adminSecurityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      // WhatsApp inbox plays farmer videos / voice notes from blob: URLs.
      "media-src 'self' blob:",
      // The backend API lives on its own origin (VITE_API_URL), e.g. https://api.matsyasathi.ai
      "connect-src 'self' https:",
    ].join('; '),
  },
  // index.html must never be cached, or admins keep loading an old build.
  { key: 'Cache-Control', value: 'no-cache' },
];

const siteHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  // The design preview was deployed with noindex; opt back in with SITE_NOINDEX=true.
  ...(process.env.SITE_NOINDEX === 'true' ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // This app is self-contained; don't treat the monorepo root as the project root.
  turbopack: { root: __dirname },
  outputFileTracingRoot: __dirname,

  async redirects() {
    // Old static-site URLs (e.g. the Play Console privacy-policy / delete-account links).
    return [
      { source: '/index.html', destination: '/', permanent: true },
      { source: '/index', destination: '/', permanent: true },
      ...slugs.map((s) => ({ source: `/${s}.html`, destination: `/${s}`, permanent: true })),
    ];
  },

  async rewrites() {
    return {
      // afterFiles: real files in public/admin (JS, CSS, logo) are served first;
      // every other /admin URL is a client-side route → the SPA's index.html.
      afterFiles: [
        { source: '/admin', destination: '/admin/index.html' },
        { source: '/admin/:path*', destination: '/admin/index.html' },
      ],
      beforeFiles: [],
      fallback: [],
    };
  },

  async headers() {
    return [
      { source: '/((?!admin(?:/|$)).*)', headers: siteHeaders },
      { source: '/admin', headers: adminSecurityHeaders },
      { source: '/admin/:path*', headers: adminSecurityHeaders },
      // Vite emits content-hashed file names under /admin/assets.
      {
        source: '/admin/assets/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
};

export default nextConfig;
