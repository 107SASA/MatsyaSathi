// Unit tests for the outbound sender job. No database or network: the
// Prisma client and WhatsApp client are injected fakes.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { createSendHandler } = await import('../src/modules/webhooks/whatsapp.jobs.js');

const HOUR = 60 * 60 * 1000;
const NOW = new Date('2026-09-27T12:00:00.000Z');

function fakes({ lastInboundAt, status = 'QUEUED' }) {
  const message = {
    id: 'msg_1',
    direction: 'OUTBOUND',
    status,
    body: 'Hello\nfrom the vet',
    conversation: { waContactId: '+919876543210', lastInboundAt },
  };
  const calls = { text: [], template: [], updates: [] };
  const db = {
    message: {
      findUnique: async () => message,
      update: async (args) => calls.updates.push(args),
      updateMany: async (args) => calls.updates.push(args),
    },
  };
  const client = {
    sendText: async (...args) => {
      calls.text.push(args);
      return { waMessageId: 'wamid.text' };
    },
    sendTemplate: async (...args) => {
      calls.template.push(args);
      return { waMessageId: 'wamid.template' };
    },
  };
  return { db, client, calls };
}

const template = { name: 'agent_reply', language: 'en' };

test('lastInboundAt 25h ago -> approved template, not free-form', async () => {
  const { db, client, calls } = fakes({ lastInboundAt: new Date(NOW - 25 * HOUR) });
  const send = createSendHandler({ db, client, now: () => NOW, template });

  await send({ messageId: 'msg_1' });

  assert.equal(calls.text.length, 0);
  assert.equal(calls.template.length, 1);
  const [to, sent] = calls.template[0];
  assert.equal(to, '+919876543210');
  assert.equal(sent.name, 'agent_reply');
  assert.equal(sent.language, 'en');
  // Template params cannot contain newlines.
  assert.equal(sent.components[0].parameters[0].text, 'Hello from the vet');
  assert.deepEqual(calls.updates[0].data, { status: 'SENT', waMessageId: 'wamid.template' });
});

test('lastInboundAt 1h ago -> free-form text', async () => {
  const { db, client, calls } = fakes({ lastInboundAt: new Date(NOW - 1 * HOUR) });
  const send = createSendHandler({ db, client, now: () => NOW, template });

  await send({ messageId: 'msg_1' });

  assert.equal(calls.template.length, 0);
  assert.deepEqual(calls.text[0], ['+919876543210', 'Hello\nfrom the vet']);
  assert.deepEqual(calls.updates[0].data, { status: 'SENT', waMessageId: 'wamid.text' });
});

test('outside window with no template configured -> FAILED, not retried', async () => {
  const { db, client, calls } = fakes({ lastInboundAt: new Date(NOW - 25 * HOUR) });
  const send = createSendHandler({ db, client, now: () => NOW, template: { name: '', language: 'en' } });

  await assert.rejects(send({ messageId: 'msg_1' }), (err) => err.retryable === false);
  assert.equal(calls.template.length + calls.text.length, 0);
  assert.equal(calls.updates[0].data.status, 'FAILED');
});

test('already-sent message is not sent again', async () => {
  const { db, client, calls } = fakes({ lastInboundAt: new Date(NOW - HOUR), status: 'SENT' });
  const send = createSendHandler({ db, client, now: () => NOW, template });

  await send({ messageId: 'msg_1' });

  assert.equal(calls.text.length + calls.template.length, 0);
});
