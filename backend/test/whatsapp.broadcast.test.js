// Unit tests for WhatsApp broadcasts: template helpers, opt-out keywords and
// the chunked dispatch job. No database or network: Prisma, the WhatsApp
// client and the scheduler are injected fakes.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const {
  describeTemplate,
  validateVariables,
  buildComponents,
  renderPreview,
  buildTemplateDefinition,
  toWhatsAppNumber,
} = await import('../src/modules/broadcasts/broadcasts.templates.js');
const { optOutIntent } = await import('../src/lib/whatsappOptOut.js');
const { createBroadcastDispatchHandler, CHUNK_SIZE } = await import('../src/modules/broadcasts/broadcasts.jobs.js');

const RAW_TEMPLATE = {
  id: '123',
  name: 'matsya_sathi_update',
  language: 'en',
  status: 'APPROVED',
  category: 'MARKETING',
  components: [
    { type: 'HEADER', format: 'TEXT', text: 'Update for {{1}}', example: { header_text: ['Nellore'] } },
    {
      type: 'BODY',
      text: 'Namaste {{1}},\n\n{{2}}\n\nThanks',
      example: { body_text: [['Ramesh', 'Camp on Saturday']] },
    },
    { type: 'FOOTER', text: 'Reply STOP to unsubscribe' },
    {
      type: 'BUTTONS',
      buttons: [
        { type: 'QUICK_REPLY', text: 'Stop promotions' },
        { type: 'URL', text: 'Details', url: 'https://matsyasathi.ai/n/{{1}}' },
      ],
    },
  ],
};

const VARIABLES = {
  'header.1': { source: 'farmer_district', value: 'your area' },
  'body.1': { source: 'farmer_name', value: 'Farmer' },
  'body.2': { source: 'text', value: 'Free water testing\non Saturday' },
  'button.1': { source: 'text', value: 'camp-42' },
};

test('describeTemplate lists header, body and URL-button slots', () => {
  const t = describeTemplate(RAW_TEMPLATE);
  assert.deepEqual(
    t.slots.map((s) => s.key),
    ['header.1', 'body.1', 'body.2', 'button.1'],
  );
  assert.equal(t.slots[1].example, 'Ramesh');
  assert.equal(t.supported, true);
  assert.equal(t.footer, 'Reply STOP to unsubscribe');
});

test('describeTemplate flags unsupported headers and buttons', () => {
  const t = describeTemplate({
    ...RAW_TEMPLATE,
    components: [{ type: 'HEADER', format: 'LOCATION' }, { type: 'BODY', text: 'Hi' }],
  });
  assert.equal(t.supported, false);
});

test('validateVariables reports missing, unknown and empty values', () => {
  const t = describeTemplate(RAW_TEMPLATE);
  assert.doesNotThrow(() => validateVariables(t, VARIABLES));
  assert.throws(
    () => validateVariables(t, { ...VARIABLES, 'body.2': { source: 'text', value: '' }, 'body.9': { source: 'text', value: 'x' } }),
    (err) => err.status === 400 && /body\.2/.test(err.message) && /body\.9/.test(err.message),
  );
  const { 'button.1': _omit, ...missing } = VARIABLES;
  assert.throws(() => validateVariables(t, missing), /button\.1/);
});

test('buildComponents fills farmer fields, falls back, and strips newlines', () => {
  const t = describeTemplate(RAW_TEMPLATE);
  const [header, body, button] = buildComponents(t, VARIABLES, { name: 'Lakshmi', district: '' });
  assert.deepEqual(header, { type: 'header', parameters: [{ type: 'text', text: 'your area' }] });
  assert.deepEqual(body.parameters, [
    { type: 'text', text: 'Lakshmi' },
    { type: 'text', text: 'Free water testing on Saturday' },
  ]);
  assert.deepEqual(button, { type: 'button', sub_type: 'url', index: '1', parameters: [{ type: 'text', text: 'camp-42' }] });
});

test('buildComponents uses parameter_name for NAMED templates and links for media headers', () => {
  const t = describeTemplate({
    name: 'alert',
    language: 'hi',
    status: 'APPROVED',
    category: 'UTILITY',
    parameter_format: 'NAMED',
    components: [
      { type: 'HEADER', format: 'IMAGE' },
      { type: 'BODY', text: 'Hello {{farmer}}, see {{place}} today' },
    ],
  });
  const comps = buildComponents(
    t,
    {
      'header.media': { source: 'text', value: 'https://cdn.example.com/a.jpg' },
      'body.farmer': { source: 'farmer_name', value: 'Farmer' },
      'body.place': { source: 'farmer_village', value: 'the village' },
    },
    { name: 'Asha', village: 'Kavali' },
  );
  assert.deepEqual(comps[0], { type: 'header', parameters: [{ type: 'image', image: { link: 'https://cdn.example.com/a.jpg' } }] });
  assert.deepEqual(comps[1].parameters, [
    { type: 'text', parameter_name: 'farmer', text: 'Asha' },
    { type: 'text', parameter_name: 'place', text: 'Kavali' },
  ]);
});

test('renderPreview shows placeholders for farmer fields', () => {
  const t = describeTemplate(RAW_TEMPLATE);
  const preview = renderPreview(t, VARIABLES);
  assert.equal(preview.header, 'Update for [District]');
  assert.equal(preview.body, 'Namaste [Farmer name],\n\nFree water testing\non Saturday\n\nThanks');
  assert.deepEqual(preview.buttons, ['Stop promotions', 'Details']);
});

test('buildTemplateDefinition builds Meta components with examples', () => {
  const def = buildTemplateDefinition({
    name: 'pond_tip',
    language: 'en',
    category: 'MARKETING',
    headerText: 'Tip for {{1}}',
    headerExample: 'Ramesh',
    body: 'This week: {{1}}. Reply for help.',
    bodyExamples: ['check oxygen at dawn'],
    footer: 'Reply STOP to unsubscribe',
    quickReplies: ['Stop promotions'],
  });
  assert.deepEqual(def.components.map((c) => c.type), ['HEADER', 'BODY', 'FOOTER', 'BUTTONS']);
  assert.deepEqual(def.components[1].example, { body_text: [['check oxygen at dawn']] });
  assert.deepEqual(def.components[0].example, { header_text: ['Ramesh'] });
});

test('buildTemplateDefinition rejects what Meta would reject', () => {
  const base = { name: 'x', language: 'en', category: 'MARKETING' };
  assert.throws(() => buildTemplateDefinition({ ...base, body: '{{1}} is here', bodyExamples: ['a'] }), /start or end/);
  assert.throws(() => buildTemplateDefinition({ ...base, body: 'Hi {{2}} there', bodyExamples: ['a'] }), /in order/);
  assert.throws(() => buildTemplateDefinition({ ...base, body: 'Hi {{1}} there', bodyExamples: [] }), /sample/);
});

test('toWhatsAppNumber normalises Indian numbers as stored', () => {
  assert.equal(toWhatsAppNumber('9876543210'), '919876543210');
  assert.equal(toWhatsAppNumber('09876543210'), '919876543210');
  assert.equal(toWhatsAppNumber('+91 98765-43210'), '919876543210');
  assert.equal(toWhatsAppNumber('919876543210'), '919876543210');
  assert.equal(toWhatsAppNumber('12345'), null);
  assert.equal(toWhatsAppNumber('1234567890'), null);
});

test('optOutIntent matches whole STOP / START replies only', () => {
  assert.equal(optOutIntent('STOP'), 'stop');
  assert.equal(optOutIntent(' Stop promotions '), 'stop');
  assert.equal(optOutIntent('बंद करो।'), 'stop');
  assert.equal(optOutIntent('start'), 'start');
  assert.equal(optOutIntent('stop feeding the fish?'), null);
  assert.equal(optOutIntent(''), null);
});

// ---------------------------------------------------------------------------
// Dispatch job
// ---------------------------------------------------------------------------

const NOW = new Date('2026-10-12T10:00:00.000Z');

function dispatchFakes({
  recipients,
  broadcastStatus = 'SENDING',
  template = describeTemplate(RAW_TEMPLATE),
  sendImpl,
  quota = async () => ({ limit: null, used: 0 }),
}) {
  const broadcast = {
    id: 'b1',
    name: 'Camp notice',
    status: broadcastStatus,
    templateName: 'matsya_sathi_update',
    templateLanguage: 'en',
    variables: VARIABLES,
  };
  const rows = new Map(recipients.map((r) => [r.id, { attempts: 0, status: 'QUEUED', ...r }]));
  const calls = { sent: [], scheduled: [], alerts: [], farmerUpdates: [], contactUpdates: [] };
  const db = {
    whatsAppBroadcast: {
      findUnique: async () => broadcast,
      updateMany: async ({ where, data }) => {
        if (where.status && broadcast.status !== where.status) return { count: 0 };
        Object.assign(broadcast, data);
        return { count: 1 };
      },
    },
    whatsAppBroadcastRecipient: {
      findMany: async ({ take }) =>
        [...rows.values()].filter((r) => r.status === 'QUEUED').slice(0, take).map((r) => ({ ...r })),
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const row of rows.values()) {
          if (where.id && row.id !== where.id) continue;
          if (where.status && row.status !== where.status) continue;
          if (where.broadcastId && row.broadcastId && row.broadcastId !== where.broadcastId) continue;
          if (where.updatedAt) continue; // no stale rows in these tests
          const { attempts, ...rest } = data;
          Object.assign(row, rest);
          if (attempts?.increment) row.attempts += attempts.increment;
          count += 1;
        }
        return { count };
      },
      update: async ({ where, data }) => Object.assign(rows.get(where.id), data),
      count: async ({ where }) => [...rows.values()].filter((r) => r.status === where.status).length,
    },
    farmer: { update: async (args) => calls.farmerUpdates.push(args) },
    farmerContact: { update: async (args) => calls.contactUpdates.push(args) },
  };
  const client = {
    sendTemplate: async (to, payload) => {
      calls.sent.push([to, payload]);
      return sendImpl ? sendImpl(to) : { waMessageId: `wamid.${to}` };
    },
  };
  const handler = createBroadcastDispatchHandler({
    db,
    client,
    loadTemplate: async () => template,
    schedule: async (...args) => calls.scheduled.push(args),
    alert: async (a) => calls.alerts.push(a),
    quota,
    now: () => NOW,
  });
  return { handler, rows, calls, broadcast };
}

const farmer = (name) => ({ name, district: 'Nellore', state: 'AP', village: 'Kavali', blocked: false, whatsappOptOutAt: null });

test('dispatch sends one chunk, records wamids and schedules the next chunk', async () => {
  const recipients = Array.from({ length: CHUNK_SIZE + 5 }, (_, i) => ({
    id: `r${String(i).padStart(3, '0')}`,
    phone: `9198765${String(i).padStart(5, '0')}`,
    farmerId: `f${i}`,
    farmer: farmer(`F${i}`),
  }));
  const { handler, rows, calls } = dispatchFakes({ recipients });

  await handler({ broadcastId: 'b1' });

  assert.equal(calls.sent.length, CHUNK_SIZE);
  const first = rows.get('r000');
  assert.equal(first.status, 'SENT');
  assert.equal(first.waMessageId, `wamid.${first.phone}`);
  assert.equal(calls.sent[0][1].components[1].parameters[0].text, 'F0');
  assert.equal(calls.scheduled.length, 1);
  assert.equal(calls.scheduled[0][0], 'whatsapp.broadcast_dispatch');
});

test('dispatch skips farmers who opted out after the broadcast was created', async () => {
  const { handler, rows, calls } = dispatchFakes({
    recipients: [
      { id: 'r1', phone: '919800000001', farmer: { ...farmer('A'), whatsappOptOutAt: NOW } },
      { id: 'r2', phone: '919800000002', farmer: farmer('B') },
    ],
  });
  await handler({ broadcastId: 'b1' });
  assert.equal(rows.get('r1').status, 'SKIPPED');
  assert.equal(rows.get('r2').status, 'SENT');
  assert.equal(calls.sent.length, 1);
});

test('dispatch completes the broadcast when nothing is queued', async () => {
  const { handler, broadcast, calls } = dispatchFakes({ recipients: [] });
  await handler({ broadcastId: 'b1' });
  assert.equal(broadcast.status, 'COMPLETED');
  assert.equal(calls.scheduled.length, 0);
});

test('dispatch pauses (and requeues the row) on an expired token', async () => {
  const { handler, rows, broadcast, calls } = dispatchFakes({
    recipients: [{ id: 'r1', phone: '919800000001', farmer: farmer('A') }],
    sendImpl: () => {
      const err = new Error('The WhatsApp access token is invalid or expired.');
      Object.assign(err, { retryable: true, providerCode: 190, reason: 'auth' });
      throw err;
    },
  });
  await handler({ broadcastId: 'b1' });
  assert.equal(broadcast.status, 'PAUSED');
  assert.equal(rows.get('r1').status, 'QUEUED');
  assert.equal(calls.alerts.length, 1);
  assert.equal(calls.scheduled.length, 0);
});

test('dispatch pauses when Meta has paused the template', async () => {
  const { handler, broadcast, calls } = dispatchFakes({
    recipients: [{ id: 'r1', phone: '919800000001', farmer: farmer('A') }],
    template: { ...describeTemplate(RAW_TEMPLATE), status: 'PAUSED' },
  });
  await handler({ broadcastId: 'b1' });
  assert.equal(broadcast.status, 'PAUSED');
  assert.match(broadcast.lastError, /PAUSED/);
  assert.equal(calls.sent.length, 0);
});

test('dispatch marks a rejected recipient FAILED and opts out on 131050', async () => {
  const { handler, rows, calls } = dispatchFakes({
    recipients: [{ id: 'r1', phone: '919800000001', farmerId: 'f1', farmer: farmer('A') }],
    sendImpl: () => {
      const err = new Error('WhatsApp rejected the message.');
      Object.assign(err, { retryable: false, providerCode: 131050, reason: 'rejected' });
      throw err;
    },
  });
  await handler({ broadcastId: 'b1' });
  assert.equal(rows.get('r1').status, 'FAILED');
  assert.equal(rows.get('r1').errorCode, 131050);
  assert.equal(calls.farmerUpdates[0].where.id, 'f1');
});

test('dispatch retries a rate-limited recipient later, then gives up', async () => {
  const rateLimited = () => {
    const err = new Error('WhatsApp rate limit reached.');
    Object.assign(err, { retryable: true, providerCode: 130429, reason: 'rate_limit' });
    throw err;
  };
  const { handler, rows, calls } = dispatchFakes({
    recipients: [{ id: 'r1', phone: '919800000001', farmer: farmer('A') }],
    sendImpl: rateLimited,
  });
  await handler({ broadcastId: 'b1' });
  assert.equal(rows.get('r1').status, 'QUEUED');
  assert.ok(calls.scheduled[0][2] - NOW >= 30_000, 'backs off before the next chunk');

  await handler({ broadcastId: 'b1' });
  await handler({ broadcastId: 'b1' });
  assert.equal(rows.get('r1').status, 'FAILED');
});

test('dispatch does nothing for a cancelled broadcast', async () => {
  const { handler, calls } = dispatchFakes({
    recipients: [{ id: 'r1', phone: '919800000001', farmer: farmer('A') }],
    broadcastStatus: 'CANCELLED',
  });
  await handler({ broadcastId: 'b1' });
  assert.equal(calls.sent.length, 0);
});

test('dispatch sends imported contacts by name and honours their opt-out', async () => {
  const { handler, rows, calls } = dispatchFakes({
    recipients: [
      { id: 'r1', phone: '919800000001', contactId: 'c1', farmer: null, contact: { name: 'Suresh', whatsappOptOutAt: null } },
      { id: 'r2', phone: '919800000002', contactId: 'c2', farmer: null, contact: { name: 'Gita', whatsappOptOutAt: NOW } },
    ],
  });
  await handler({ broadcastId: 'b1' });
  assert.equal(rows.get('r1').status, 'SENT');
  assert.equal(calls.sent[0][1].components[1].parameters[0].text, 'Suresh');
  // District has no value for a contact: the fallback is used.
  assert.equal(calls.sent[0][1].components[0].parameters[0].text, 'your area');
  assert.equal(rows.get('r2').status, 'SKIPPED');
});

test('dispatch stops at the daily limit and waits instead of failing', async () => {
  const recipients = Array.from({ length: 10 }, (_, i) => ({
    id: `r${i}`,
    phone: `91980000000${i}`,
    farmer: farmer(`F${i}`),
  }));
  // Limit 100, 97 already used -> room for 3.
  const { handler, rows, calls, broadcast } = dispatchFakes({
    recipients,
    quota: async () => ({ limit: 100, used: 97 }),
  });
  await handler({ broadcastId: 'b1' });
  assert.equal(calls.sent.length, 3);
  assert.equal([...rows.values()].filter((r) => r.status === 'QUEUED').length, 7);

  const full = dispatchFakes({ recipients, quota: async () => ({ limit: 100, used: 100 }) });
  await full.handler({ broadcastId: 'b1' });
  assert.equal(full.calls.sent.length, 0);
  assert.equal(full.broadcast.status, 'SENDING', 'waits, does not pause');
  assert.match(full.broadcast.lastError, /daily limit/);
  assert.ok(full.calls.scheduled[0][2] - NOW >= 30 * 60 * 1000);
  assert.equal(broadcast.status, 'SENDING');
});
