// AI agent job tests. The Anthropic client is a fake (no network, no spend);
// DB-backed cases are skipped (not faked) when DATABASE_URL is unreachable.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, afterEach, before, test } from 'node:test';

process.env.WHATSAPP_MODE = 'mock';
process.env.WHATSAPP_AI_MODE = 'live';
process.env.ANTHROPIC_API_KEY = 'test-key-not-used';

const { prisma } = await import('../src/db/prisma.js');
const { runWithRlsContext } = await import('../src/db/rlsContext.js');
const { runAiReply, setAiClientForTests, wantsHuman, AI_MODEL } = await import(
  '../src/modules/inbox/aiAgent.js'
);
const { checkHandoffSla, HANDOFF_ACK_TEXT } = await import('../src/modules/inbox/handoff.js');

const asService = (fn) => runWithRlsContext({ role: 'SERVICE' }, fn);
const created = [];
let dbReason = null;

before(async () => {
  try {
    await asService(() => prisma.conversation.count());
  } catch (err) {
    dbReason = `database unavailable (${err.code ?? err.message.split('\n')[0]})`;
  }
});

afterEach(() => setAiClientForTests(null));

after(async () => {
  if (!dbReason && created.length) {
    await asService(async () => {
      await prisma.jobQueue.deleteMany({
        where: { OR: created.map((id) => ({ payload: { path: ['conversationId'], equals: id } })) },
      });
      const messageIds = (
        await prisma.message.findMany({ where: { conversationId: { in: created } }, select: { id: true } })
      ).map((m) => m.id);
      await prisma.jobQueue.deleteMany({
        where: { OR: messageIds.map((id) => ({ payload: { path: ['messageId'], equals: id } })) },
      });
      await prisma.adminAlert.deleteMany({ where: { entityId: { in: created } } });
      await prisma.conversation.deleteMany({ where: { id: { in: created } } });
    });
  }
  await prisma.$disconnect();
});

/** Conversation with the given farmer message as the latest inbound. */
async function seed(text, { status = 'BOT' } = {}) {
  return asService(async () => {
    const now = new Date();
    const conversation = await prisma.conversation.create({
      data: {
        waContactId: `+9197${crypto.randomInt(10_000_000, 99_999_999)}`,
        status,
        lastInboundAt: now,
        lastMessageAt: now,
      },
    });
    created.push(conversation.id);
    const message = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: 'INBOUND',
        author: 'FARMER',
        body: text,
        status: 'DELIVERED',
        createdAt: now,
      },
    });
    return { conversation, message };
  });
}

/** Fake client: records the request, yields the scripted messages. */
function fakeClient(messages) {
  const calls = [];
  return {
    calls,
    beta: {
      messages: {
        toolRunner(params) {
          calls.push(params);
          return (async function* run() {
            yield* messages;
          })();
        },
      },
    },
  };
}

const reply = (text, extra = {}) => ({
  model: AI_MODEL,
  stop_reason: 'end_turn',
  content: [{ type: 'text', text }],
  usage: { input_tokens: 900, output_tokens: 120, cache_creation_input_tokens: 0, cache_read_input_tokens: 4000 },
  ...extra,
});

const outbound = (conversationId) =>
  asService(() =>
    prisma.message.findMany({
      where: { conversationId, direction: 'OUTBOUND' },
      orderBy: { createdAt: 'asc' },
    }),
  );
const conversationOf = (id) => asService(() => prisma.conversation.findUnique({ where: { id } }));

test('keyword check catches English, Hindi and Bengali requests for a person', () => {
  for (const text of [
    'Please connect me to a human',
    'can you call me',
    'मुझे किसी इंसान से बात करनी है',
    'कृपया कॉल करें',
    'একজন মানুষের সাথে কথা বলতে চাই',
    'আমাকে ফোন করুন',
  ]) {
    assert.equal(wantsHuman(text), true, text);
  }
  for (const text of ['My shrimp are not eating', 'personal pond records', 'मछलियाँ मर रही हैं']) {
    assert.equal(wantsHuman(text), false, text);
  }
});

test('keyword request -> immediate handoff, model never called', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation, message } = await seed('I want to talk to a person please');
  const fake = fakeClient([]);
  setAiClientForTests(fake);

  await asService(() => runAiReply({ conversationId: conversation.id, messageId: message.id }));

  assert.equal(fake.calls.length, 0);
  const convo = await conversationOf(conversation.id);
  assert.equal(convo.status, 'HANDOFF_REQUESTED');
  assert.ok(convo.handoffRequestedAt);

  const [ack] = await outbound(conversation.id);
  assert.equal(ack.author, 'SYSTEM');
  assert.equal(ack.body, HANDOFF_ACK_TEXT);

  const jobs = await asService(() =>
    prisma.jobQueue.findMany({
      where: { payload: { path: ['conversationId'], equals: conversation.id } },
    }),
  );
  const sla = jobs.find((j) => j.type === 'whatsapp.handoff_sla');
  assert.ok(sla, 'SLA job scheduled');
  assert.ok(sla.nextRunAt > new Date(Date.now() + 14 * 60_000), 'SLA job runs ~15 min out');

  const alerts = await asService(() =>
    prisma.adminAlert.count({ where: { entityId: conversation.id, type: 'WHATSAPP_HANDOFF' } }),
  );
  assert.equal(alerts, 1);
});

test('model reply is saved as AI and queued; request uses caching, low effort, fallbacks', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation, message } = await seed('मेरे तालाब का पानी हरा हो गया है, क्या करूँ?');
  const fake = fakeClient([reply('पानी का रंग ... (यह सामान्य मार्गदर्शन है)')]);
  setAiClientForTests(fake);

  await asService(() => runAiReply({ conversationId: conversation.id, messageId: message.id }));

  const [params] = fake.calls;
  assert.equal(params.model, 'claude-opus-5');
  assert.deepEqual(params.output_config, { effort: 'low' });
  assert.deepEqual(params.thinking, { type: 'adaptive' });
  assert.equal(params.fallbacks, 'default');
  assert.deepEqual(params.betas, ['server-side-fallback-2026-07-01']);
  // Stable prefix first: system prompt, then catalog carrying the breakpoint.
  assert.equal(params.system.length, 2);
  assert.equal(params.system[0].cache_control, undefined);
  assert.deepEqual(params.system[1].cache_control, { type: 'ephemeral' });
  assert.match(params.system[1].text, /^Matsya Sathi catalog/);
  assert.deepEqual(
    params.tools.map((tool) => tool.name),
    ['get_farmer_profile', 'search_doctors', 'search_tutorials', 'request_human_handoff'],
  );
  assert.deepEqual(params.messages, [{ role: 'user', content: message.body }]);

  const [saved] = await outbound(conversation.id);
  assert.equal(saved.author, 'AI');
  assert.equal(saved.status, 'QUEUED');
  const sendJobs = await asService(() =>
    prisma.jobQueue.count({
      where: { type: 'whatsapp.send', payload: { path: ['messageId'], equals: saved.id } },
    }),
  );
  assert.equal(sendJobs, 1);
  assert.equal((await conversationOf(conversation.id)).status, 'BOT');
});

test('refusal -> handoff with acknowledgement instead of a reply', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation, message } = await seed('How much oxytetracycline per kg of feed?');
  setAiClientForTests(fakeClient([reply('', { stop_reason: 'refusal', content: [] })]));

  await asService(() => runAiReply({ conversationId: conversation.id, messageId: message.id }));

  assert.equal((await conversationOf(conversation.id)).status, 'HANDOFF_REQUESTED');
  const messages = await outbound(conversation.id);
  assert.deepEqual(messages.map((m) => m.author), ['SYSTEM']);
});

test('conversation taken over by a human -> job does nothing', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation, message } = await seed('Water is green', { status: 'HUMAN' });
  const fake = fakeClient([reply('should not be used')]);
  setAiClientForTests(fake);

  await asService(() => runAiReply({ conversationId: conversation.id, messageId: message.id }));

  assert.equal(fake.calls.length, 0);
  assert.equal((await outbound(conversation.id)).length, 0);
});

test('SLA check alerts only when no agent has replied since the handoff', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const handoffAt = new Date(Date.now() - 20 * 60_000);
  const alertsFor = (id) =>
    asService(() => prisma.adminAlert.count({ where: { entityId: id, type: 'WHATSAPP_HANDOFF' } }));

  const waiting = await seed('help', { status: 'HANDOFF_REQUESTED' });
  await asService(() =>
    prisma.conversation.update({ where: { id: waiting.conversation.id }, data: { handoffRequestedAt: handoffAt } }),
  );
  await asService(() =>
    checkHandoffSla({ conversationId: waiting.conversation.id, handoffRequestedAt: handoffAt.toISOString() }),
  );
  assert.equal(await alertsFor(waiting.conversation.id), 1);

  const answered = await seed('help', { status: 'HUMAN' });
  await asService(async () => {
    await prisma.conversation.update({
      where: { id: answered.conversation.id },
      data: { handoffRequestedAt: handoffAt },
    });
    await prisma.message.create({
      data: {
        conversationId: answered.conversation.id,
        direction: 'OUTBOUND',
        author: 'AGENT',
        body: 'Hello, I am here to help.',
        status: 'SENT',
      },
    });
  });
  await asService(() =>
    checkHandoffSla({ conversationId: answered.conversation.id, handoffRequestedAt: handoffAt.toISOString() }),
  );
  assert.equal(await alertsFor(answered.conversation.id), 0);
});
