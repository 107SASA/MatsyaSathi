import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Browser security headers for the admin SPA (Vite has no next.config.js).
// Production static hosting must send the same set — copy from SECURITY.md.
const securityHeaders = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'Content-Security-Policy': [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    // Vite HMR in `vite` / `vite preview` needs eval; keep hashes unused.
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    // WhatsApp inbox plays farmer videos / voice notes from blob: URLs.
    "media-src 'self' blob:",
    "connect-src 'self' http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* https:",
  ].join('; '),
};

// Dev server runs on :3000 to match the backend CORS allow-list
// (ALLOWED_ORIGINS in backend/.env). Change both together if you move it.
//
// The dashboard is served at matsyasathi.ai/admin (by the website's Next.js app,
// see website/scripts/sync-admin.mjs), so every URL is under /admin/ — in dev
// too: open http://localhost:3000/admin/
export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    headers: securityHeaders,
  },
  preview: {
    headers: securityHeaders,
  },
});
