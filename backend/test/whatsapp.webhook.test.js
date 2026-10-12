// Integration tests for POST /webhooks/whatsapp against the real app and
// database. Needs DATABASE_URL reachable with migrations applied; the DB
// assertions are skipped (not faked) when it is not.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';

const APP_SECRET = 'test-app-secret';
const VERIFY_TOKEN = 'test-verify-token';
process.env.WHATSAPP_MODE = 'mock';
process.env.WHATSAPP_APP_SECRET = APP_SECRET;
process.env.WHATSAPP_VERIFY_TOKEN = VERIFY_TOKEN;
process.env.WHATSAPP_PHONE_NUMBER_ID = '';
// Jobs are only enqueued here, never run, so the key is never used.
process.env.WHATSAPP_AI_MODE = 'live';
process.env.WHATSAPP_AI_PROVIDER = 'groq';
process.env.WHATSAPP_AI_API_KEY = 'test-key-not-used';

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { runWithRlsContext } = await import('../src/db/rlsContext.js');

const asService = (fn) => runWithRlsContext({ role: 'SERVICE' }, fn);

let server;
let baseUrl;
let dbReason = null;

// Unique per run so we never collide with real rows.
const contactDigits = `9199${crypto.randomInt(10_000_000, 99_999_999)}`;
const waContactId = `+${contactDigits}`;

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    await asService(() => prisma.conversation.count({ where: { waContactId } }));
  } catch (err) {
    dbReason = `database unavailable (${err.code ?? err.message.split('\n')[0]})`;
  }
});

after(async () => {
  if (!dbReason) {
    await asService(async () => {
      const convo = await prisma.conversation.findUnique({ where: { waContactId } });
      if (convo) {
        await prisma.jobQueue.deleteMany({
          where: { payload: { path: ['conversationId'], equals: convo.id } },
        });
        const messageIds = (
          await prisma.message.findMany({ where: { conversationId: convo.id }, select: { id: true } })
        ).map((m) => m.id);
        if (messageIds.length) {
          await prisma.jobQueue.deleteMany({
            where: { OR: messageIds.map((id) => ({ payload: { path: ['messageId'], equals: id } })) },
          });
        }
        await prisma.conversation.delete({ where: { id: convo.id } });
      }
    });
  }
  await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

function inboundPayload(waMessageId, text = 'My fish are gasping at the surface') {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA_ID',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '15550000000', phone_number_id: 'PNID' },
              contacts: [{ wa_id: contactDigits, profile: { name: 'Test Farmer' } }],
              messages: [
                {
                  from: contactDigits,
                  id: waMessageId,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type: 'text',
                  text: { body: text },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

function sign(raw, secret = APP_SECRET) {
  return `sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`;
}

function post(raw, signature) {
  return fetch(`${baseUrl}/webhooks/whatsapp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(signature ? { 'x-hub-signature-256': signature } : {}),
    },
    body: raw,
  });
}

const countMessages = (waMessageId) =>
  asService(() => prisma.message.count({ where: { waMessageId } }));
const findConversation = () =>
  asService(() => prisma.conversation.findUnique({ where: { waContactId } }));

test('GET handshake echoes hub.challenge only for the right verify token', async () => {
  const ok = await fetch(
    `${baseUrl}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=12345`,
  );
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), '12345');

  const bad = await fetch(
    `${baseUrl}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345`,
  );
  assert.equal(bad.status, 403);
});

test('bad signature -> 401 and no rows written', async (t) => {
  const waMessageId = `wamid.test.${crypto.randomUUID()}`;
  const raw = JSON.stringify(inboundPayload(waMessageId));

  const wrongSecret = await post(raw, sign(raw, 'not-the-secret'));
  assert.equal(wrongSecret.status, 401);
  const tampered = await post(raw.replace('gasping', 'fine'), sign(raw));
  assert.equal(tampered.status, 401);
  const missing = await post(raw, null);
  assert.equal(missing.status, 401);

  if (dbReason) return t.skip(`row assertions skipped: ${dbReason}`);
  assert.equal(await countMessages(waMessageId), 0);
  assert.equal(await findConversation(), null);
});

test('duplicate waMessageId -> one Message row, counters bumped once', async (t) => {
  if (dbReason) return t.skip(dbReason);

  const waMessageId = `wamid.test.${crypto.randomUUID()}`;
  const raw = JSON.stringify(inboundPayload(waMessageId));

  const first = await post(raw, sign(raw));
  assert.equal(first.status, 200);
  const retry = await post(raw, sign(raw));
  assert.equal(retry.status, 200);

  assert.equal(await countMessages(waMessageId), 1);

  const convo = await findConversation();
  assert.equal(convo.unreadCount, 1);
  assert.ok(convo.lastInboundAt);
  assert.equal(convo.status, 'BOT');

  const message = await asService(() => prisma.message.findUnique({ where: { waMessageId } }));
  assert.equal(message.direction, 'INBOUND');
  assert.equal(message.author, 'FARMER');

  const jobs = await asService(() =>
    prisma.jobQueue.count({
      where: { type: 'whatsapp.ai_reply', payload: { path: ['messageId'], equals: message.id } },
    }),
  );
  assert.equal(jobs, 1);
});

test('status callbacks advance Message.status and never regress it', async (t) => {
  if (dbReason) return t.skip(dbReason);

  const convo = await findConversation();
  const waMessageId = `wamid.out.${crypto.randomUUID()}`;
  await asService(() =>
    prisma.message.create({
      data: {
        conversationId: convo.id,
        direction: 'OUTBOUND',
        author: 'AGENT',
        body: 'Reduce feeding for two days.',
        waMessageId,
        status: 'SENT',
      },
    }),
  );

  const statusPayload = (status) =>
    JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: { statuses: [{ id: waMessageId, status, recipient_id: contactDigits }] },
            },
          ],
        },
      ],
    });

  for (const status of ['read', 'delivered']) {
    const raw = statusPayload(status);
    assert.equal((await post(raw, sign(raw))).status, 200);
  }

  const message = await asService(() => prisma.message.findUnique({ where: { waMessageId } }));
  assert.equal(message.status, 'READ');
});

test('inbound photo -> media columns stored, caption as body, media_fetch queued', async (t) => {
  if (dbReason) return t.skip(dbReason);

  const waMessageId = `wamid.img.${crypto.randomUUID()}`;
  const payload = inboundPayload(waMessageId);
  payload.entry[0].changes[0].value.messages[0] = {
    from: contactDigits,
    id: waMessageId,
    timestamp: String(Math.floor(Date.now() / 1000)),
    type: 'image',
    image: { id: 'MEDIA_123', mime_type: 'image/jpeg', sha256: 'x', caption: 'White spots on gills' },
  };
  const raw = JSON.stringify(payload);
  assert.equal((await post(raw, sign(raw))).status, 200);

  const message = await asService(() => prisma.message.findUnique({ where: { waMessageId } }));
  assert.equal(message.body, 'White spots on gills');
  assert.equal(message.mediaType, 'IMAGE');
  assert.equal(message.waMediaId, 'MEDIA_123');
  assert.equal(message.mediaMime, 'image/jpeg');
  assert.equal(message.mediaKey, null);

  const fetchJobs = await asService(() =>
    prisma.jobQueue.count({
      where: { type: 'whatsapp.media_fetch', payload: { path: ['messageId'], equals: message.id } },
    }),
  );
  assert.equal(fetchJobs, 1);
});

// ---------------------------------------------------------------------------
// Broadcast opt-out and delivery receipts
// ---------------------------------------------------------------------------

async function createTestFarmer(t) {
  const farmer = await asService(() =>
    prisma.farmer.create({
      data: {
        name: 'Broadcast Test Farmer',
        gender: 'OTHER',
        phone: waContactId,
        state: 'Andhra Pradesh',
        district: 'Nellore',
        village: 'Kavali',
        species: 'Shrimp',
        pondSize: 1,
        stockingDensity: 1,
      },
    }),
  );
  t.after(() => asService(() => prisma.farmer.deleteMany({ where: { id: farmer.id } })));
  return farmer;
}

test('STOP / START replies toggle the broadcast opt-out and skip the AI', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const farmer = await createTestFarmer(t);

  const stopId = `wamid.test.${crypto.randomUUID()}`;
  const stopRaw = JSON.stringify(inboundPayload(stopId, 'STOP'));
  assert.equal((await post(stopRaw, sign(stopRaw))).status, 200);

  const stopped = await asService(() => prisma.farmer.findUnique({ where: { id: farmer.id } }));
  assert.ok(stopped.whatsappOptOutAt, 'farmer opted out');

  const stopMessage = await asService(() => prisma.message.findUnique({ where: { waMessageId: stopId } }));
  const aiJobs = await asService(() =>
    prisma.jobQueue.count({
      where: { type: 'whatsapp.ai_reply', payload: { path: ['messageId'], equals: stopMessage.id } },
    }),
  );
  assert.equal(aiJobs, 0, 'no AI reply to STOP');
  const ack = await asService(() =>
    prisma.message.findFirst({
      where: { conversationId: stopMessage.conversationId, author: 'SYSTEM', createdAt: { gte: stopMessage.createdAt } },
      orderBy: { createdAt: 'desc' },
    }),
  );
  assert.match(ack.body, /START/);

  const startRaw = JSON.stringify(inboundPayload(`wamid.test.${crypto.randomUUID()}`, 'start'));
  assert.equal((await post(startRaw, sign(startRaw))).status, 200);
  const restarted = await asService(() => prisma.farmer.findUnique({ where: { id: farmer.id } }));
  assert.equal(restarted.whatsappOptOutAt, null);
});

test('status callbacks update broadcast recipients; 131050 opts the farmer out', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const farmer = await createTestFarmer(t);

  const deliveredId = `wamid.bc.${crypto.randomUUID()}`;
  const failedId = `wamid.bc.${crypto.randomUUID()}`;
  const broadcast = await asService(() =>
    prisma.whatsAppBroadcast.create({
      data: {
        name: 'Webhook test',
        templateName: 'matsya_sathi_update',
        templateLanguage: 'en',
        templateCategory: 'MARKETING',
        variables: {},
        preview: {},
        audience: 'SELECTED',
        totalCount: 2,
        recipients: {
          create: [
            { phone: '910000000001', status: 'SENT', waMessageId: deliveredId },
            { phone: contactDigits, farmerId: farmer.id, status: 'SENT', waMessageId: failedId },
          ],
        },
      },
    }),
  );
  t.after(() => asService(() => prisma.whatsAppBroadcast.delete({ where: { id: broadcast.id } })));

  const statusRaw = (id, status, errors) =>
    JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: { statuses: [{ id, status, ...(errors ? { errors } : {}) }] } }] }],
    });

  for (const raw of [statusRaw(deliveredId, 'delivered'), statusRaw(failedId, 'failed', [{ code: 131050 }])]) {
    assert.equal((await post(raw, sign(raw))).status, 200);
  }

  const [delivered, failed] = await asService(() =>
    Promise.all([
      prisma.whatsAppBroadcastRecipient.findUnique({ where: { waMessageId: deliveredId } }),
      prisma.whatsAppBroadcastRecipient.findUnique({ where: { waMessageId: failedId } }),
    ]),
  );
  assert.equal(delivered.status, 'DELIVERED');
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.errorCode, 131050);
  const optedOut = await asService(() => prisma.farmer.findUnique({ where: { id: farmer.id } }));
  assert.ok(optedOut.whatsappOptOutAt);
});
