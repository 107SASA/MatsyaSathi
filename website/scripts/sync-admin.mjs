/**
 * Builds the admin dashboard (../admin-dashboard, Vite, base "/admin/") and
 * copies its dist/ into public/admin, so this Next.js app serves it at
 * matsyasathi.ai/admin (SPA routes are rewritten in next.config.ts).
 *
 * The admin calls the backend at VITE_API_URL, baked in at build time. For a
 * production build set it in admin-dashboard/.env.production (or the shell),
 * e.g. VITE_API_URL=https://api.matsyasathi.ai
 *
 * Usage: node scripts/sync-admin.mjs [--skip-build]
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(HERE, '..');
const ADMIN = path.resolve(SITE, '..', 'admin-dashboard');
const DIST = path.join(ADMIN, 'dist');
const TARGET = path.join(SITE, 'public', 'admin');

function apiUrlFromEnvFiles() {
  // Vite precedence for `vite build`: shell env > .env.production(.local) > .env(.local)
  if (process.env.VITE_API_URL) return process.env.VITE_API_URL;
  for (const f of ['.env.production.local', '.env.production', '.env.local', '.env']) {
    const p = path.join(ADMIN, f);
    if (!fs.existsSync(p)) continue;
    const m = fs.readFileSync(p, 'utf8').match(/^\s*VITE_API_URL\s*=\s*(.*)\s*$/m);
    if (m) return m[1].replace(/^["']|["']$/g, '');
  }
  return undefined;
}

const apiUrl = apiUrlFromEnvFiles();
if (!apiUrl || /localhost|127\.0\.0\.1/.test(apiUrl)) {
  console.warn(
    `\n  WARNING: the admin build will call the API at ${apiUrl ?? 'http://localhost:4000 (default)'}.` +
      '\n  For production set VITE_API_URL (e.g. https://api.matsyasathi.ai) in admin-dashboard/.env.production.\n',
  );
}

if (!process.argv.includes('--skip-build')) {
  if (!fs.existsSync(path.join(ADMIN, 'node_modules'))) {
    execSync('npm ci', { cwd: ADMIN, stdio: 'inherit' });
  }
  execSync('npm run build', { cwd: ADMIN, stdio: 'inherit' });
}

const index = path.join(DIST, 'index.html');
if (!fs.existsSync(index)) {
  console.error('sync-admin: admin-dashboard/dist/index.html not found; build the admin first');
  process.exit(1);
}
if (!fs.readFileSync(index, 'utf8').includes('/admin/assets/')) {
  console.error('sync-admin: admin build is not using base "/admin/" (check admin-dashboard/vite.config.js)');
  process.exit(1);
}

fs.rmSync(TARGET, { recursive: true, force: true });
fs.cpSync(DIST, TARGET, { recursive: true });
console.log(`sync-admin: copied admin-dashboard/dist -> public/admin (API: ${apiUrl ?? 'default'})`);
