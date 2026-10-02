// Point Meta's WhatsApp webhook for our number at a URL - for local testing
// through a tunnel, whose address changes every time cloudflared restarts.
//
//   node scripts/whatsapp-webhook.js            show where Meta sends messages now
//   node scripts/whatsapp-webhook.js tunnel     use the running cloudflared quick tunnel
//   node scripts/whatsapp-webhook.js <https://host>   use this base URL
//   node scripts/whatsapp-webhook.js reset      back to the app-level URL (production)
//
// Uses Meta's per-phone-number override, so the app-level callback URL set in
// the Meta dashboard (production) is left untouched.
import { config } from '../src/config/env.js';

const { phoneNumberId, accessToken, verifyToken, graphVersion } = config.whatsapp;
const GRAPH = `https://graph.facebook.com/${graphVersion}/${phoneNumberId}`;
const auth = { authorization: `Bearer ${accessToken}` };

async function graph(method, body) {
  const res = await fetch(
    method === 'GET' ? `${GRAPH}?fields=webhook_configuration` : GRAPH,
    {
      method,
      headers: { ...auth, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message ?? `HTTP ${res.status}`);
  return data;
}

/** Hostname of a running cloudflared quick tunnel (metrics on 20241-20245). */
async function quickTunnelUrl() {
  for (let port = 20241; port <= 20245; port += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/quicktunnel`, { signal: AbortSignal.timeout(2000) });
      const { hostname } = await res.json();
      if (hostname) return `https://${hostname}`;
    } catch {
      // not this port
    }
  }
  throw new Error('No running cloudflared quick tunnel found. Start: cloudflared tunnel --url http://localhost:4000');
}

async function show() {
  const { webhook_configuration: wh = {} } = await graph('GET');
  console.log(`Messages go to: ${wh.phone_number ?? wh.application ?? '(not set)'}`);
  if (wh.phone_number) console.log(`(override; app-level URL is ${wh.application})`);
}

async function main() {
  if (!phoneNumberId || !accessToken) throw new Error('WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN not set');
  const arg = process.argv[2];
  if (!arg) return show();

  if (arg === 'reset') {
    await graph('POST', { webhook_configuration: { override_callback_uri: '' } });
    return show();
  }

  const base = (arg === 'tunnel' ? await quickTunnelUrl() : arg).replace(/\/+$/, '');
  const url = `${base}/webhooks/whatsapp`;

  // Meta verifies the URL itself; check first for a clearer error.
  const probe = await fetch(
    `${url}?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(verifyToken)}&hub.challenge=ok`,
    { signal: AbortSignal.timeout(15000) },
  ).catch((err) => ({ ok: false, status: err.message }));
  if (!probe.ok) throw new Error(`${url} is not reachable (${probe.status}). Is the backend running on port ${config.port}?`);

  await graph('POST', { webhook_configuration: { override_callback_uri: url, verify_token: verifyToken } });
  return show();
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
