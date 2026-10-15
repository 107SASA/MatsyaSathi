// Visitor counter (ported from the design's Vercel function api/visits.js).
// Stores one number in Upstash Redis through its REST API.
//   POST /api/visits  -> adds one visit and returns {"total": N}
//   GET  /api/visits  -> returns the current total without changing it
// Needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN. Without them it
// answers 503 and site.js simply hides the counter (footer line + home box).
// Exception: under `npm run dev` it falls back to a local file
// (.visits-dev.json, gitignored) so the counter can be demoed without Upstash.
import fs from 'node:fs/promises';
import path from 'node:path';

export const dynamic = 'force-dynamic';

const KEY = 'ads-visits';

function send(status: number, body: unknown) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

const DEV_FILE = path.join(process.cwd(), '.visits-dev.json');

/** Dev-only stand-in for Upstash: one number in a local JSON file. */
async function devCounter(command: 'incr' | 'get') {
  let total = 0;
  try {
    total = Number(JSON.parse(await fs.readFile(DEV_FILE, 'utf8')).total) || 0;
  } catch {
    // no file yet: start from zero
  }
  if (command === 'incr') {
    total += 1;
    await fs.writeFile(DEV_FILE, JSON.stringify({ total }));
  }
  return send(200, { total });
}

async function counter(command: 'incr' | 'get') {
  const base = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!base || !token) {
    if (process.env.NODE_ENV === 'development') return devCounter(command);
    return send(503, { error: 'counter not configured' });
  }

  try {
    const r = await fetch(`${base.replace(/\/+$/, '')}/${command}/${encodeURIComponent(KEY)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!r.ok) throw new Error(`Upstash responded ${r.status}`);
    const data = await r.json();
    return send(200, { total: Number(data?.result) || 0 });
  } catch {
    return send(502, { error: 'counter unavailable' });
  }
}

export const GET = () => counter('get');
export const POST = () => counter('incr');
