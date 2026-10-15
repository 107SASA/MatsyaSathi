// Visitor counter (ported from the design's Vercel function api/visits.js).
//   POST /api/visits  -> adds one visit and returns {"total": N}
//   GET  /api/visits  -> returns the current total without changing it
// The count lives in the production Postgres, behind the backend's
// /site-visits endpoint (backend/src/modules/site-visits). Needs:
//   VISITS_API_URL  e.g. https://api.matsyasathi.ai
//   VISITS_API_KEY  same value as SITE_VISITS_KEY in the backend's .env
// Without them it answers 503 and site.js simply hides the counter (footer
// line + home box). Exception: under `npm run dev` it falls back to a local
// file (.visits-dev.json, gitignored) so the counter can be demoed offline.
import fs from 'node:fs/promises';
import path from 'node:path';

export const dynamic = 'force-dynamic';

function send(status: number, body: unknown) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

const DEV_FILE = path.join(process.cwd(), '.visits-dev.json');

/** Dev-only stand-in for the backend: one number in a local JSON file. */
async function devCounter(method: 'GET' | 'POST') {
  let total = 0;
  try {
    total = Number(JSON.parse(await fs.readFile(DEV_FILE, 'utf8')).total) || 0;
  } catch {
    // no file yet: start from zero
  }
  if (method === 'POST') {
    total += 1;
    await fs.writeFile(DEV_FILE, JSON.stringify({ total }));
  }
  return send(200, { total });
}

async function counter(method: 'GET' | 'POST') {
  const base = process.env.VISITS_API_URL;
  const key = process.env.VISITS_API_KEY;
  if (!base || !key) {
    if (process.env.NODE_ENV === 'development') return devCounter(method);
    return send(503, { error: 'counter not configured' });
  }

  try {
    const r = await fetch(`${base.replace(/\/+$/, '')}/site-visits`, {
      method,
      headers: { 'X-Site-Key': key, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error(`backend responded ${r.status}`);
    const data = await r.json();
    return send(200, { total: Number(data?.total) || 0 });
  } catch {
    return send(502, { error: 'counter unavailable' });
  }
}

export const GET = () => counter('GET');
export const POST = () => counter('POST');
