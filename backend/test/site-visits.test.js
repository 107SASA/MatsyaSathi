// Website visitor counter (/site-visits): shared-key gate + counting.
// Skipped (not faked) without a database.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

const KEY = 'test-site-visits-key-0123456789';
process.env.SITE_VISITS_KEY = KEY;

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { runWithRlsContext } = await import('../src/db/rlsContext.js');
const { WEBSITE_VISITS } = await import('../src/modules/site-visits/site-visits.service.js');

const asService = (fn) => runWithRlsContext({ role: 'SERVICE' }, fn);

let server;
let baseUrl;
let dbReason = null;
let original = null;

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/site-visits`;
  try {
    original = await asService(() => prisma.siteCounter.findUnique({ where: { key: WEBSITE_VISITS } }));
  } catch (err) {
    dbReason = `database unavailable (${err.code ?? err.message.split('\n')[0]})`;
  }
});

after(async () => {
  if (!dbReason) {
    // put the real count back
    await asService(() =>
      prisma.siteCounter.upsert({
        where: { key: WEBSITE_VISITS },
        create: { key: WEBSITE_VISITS, value: original?.value ?? 0 },
        update: { value: original?.value ?? 0 },
      }),
    );
  }
  await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

const call = (method, key) => fetch(baseUrl, { method, headers: key ? { 'X-Site-Key': key } : {} });

test('without the right key the endpoint is a 404', async () => {
  assert.equal((await call('GET')).status, 404);
  assert.equal((await call('POST', 'x'.repeat(KEY.length))).status, 404);
  assert.equal((await call('POST', 'short')).status, 404);
});

test('POST adds one visit and GET reads it without counting', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const before = (await (await call('GET', KEY)).json()).total;
  const added = await (await call('POST', KEY)).json();
  assert.equal(added.total, before + 1);
  const read = await (await call('GET', KEY)).json();
  assert.equal(read.total, before + 1);
});
