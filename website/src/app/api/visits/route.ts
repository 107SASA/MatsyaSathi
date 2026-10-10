// Visitor counter (ported from the design's Vercel function api/visits.js).
// Stores one number in Upstash Redis through its REST API.
//   POST /api/visits  -> adds one visit and returns {"total": N}
//   GET  /api/visits  -> returns the current total without changing it
// Needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN. Without them it
// answers 503 and site.js simply hides the footer counter line.

export const dynamic = 'force-dynamic';

const KEY = 'ads-visits';

function send(status: number, body: unknown) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function counter(command: 'incr' | 'get') {
  const base = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!base || !token) return send(503, { error: 'counter not configured' });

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
