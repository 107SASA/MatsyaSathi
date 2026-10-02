// AI agent job tests. Model calls are faked (no network, no spend);
// DB-backed cases are skipped (not faked) when DATABASE_URL is unreachable.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, afterEach, before, test } from 'node:test';

import { z } from 'zod/v4';

process.env.WHATSAPP_MODE = 'mock';
process.env.WHATSAPP_AI_MODE = 'live';
process.env.WHATSAPP_AI_PROVIDER = 'groq';
process.env.WHATSAPP_AI_API_KEY = 'test-key-not-used';

const { prisma } = await import('../src/db/prisma.js');
const { runWithRlsContext } = await import('../src/db/rlsContext.js');
const { runAiReply, setAiProviderForTests, wantsHuman, detectReplyLanguage, handoffAfterAiFailure } =
  await import('../src/modules/inbox/aiAgent.js');
const { createAnthropicProvider, createOpenAiCompatibleProvider } = await import(
  '../src/modules/inbox/aiProviders/index.js'
);
const { checkHandoffSla, ACK_TEXTS } = await import('../src/modules/inbox/handoff.js');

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

afterEach(() => setAiProviderForTests(null));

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

/** Fake provider: records each request, returns the scripted results in order. */
function fakeProvider(results) {
  const calls = [];
  return {
    calls,
    async reply(params) {
      calls.push(params);
      return results.shift();
    },
  };
}

const reply = (text) => ({ text, stopReason: 'end_turn', refused: false });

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

test("reply language follows the script of the farmer's own words", () => {
  const app = (problem) =>
    `Hello Matsya Sathi, I'd like advice from Dr. Sarvesh about Fish Diseases.\n\n• Location: Kolkata, West Bengal\n\nMy problem: ${problem}`;
  assert.equal(detectReplyLanguage('My lake is getting dry day by day'), 'latin');
  assert.equal(detectReplyLanguage('mera talab sukh raha hai'), 'latin');
  assert.equal(detectReplyLanguage('मेरे तालाब का पानी हरा है'), 'hindi');
  assert.equal(detectReplyLanguage('আমার পুকুরের জল কমে যাচ্ছে'), 'bengali');
  assert.equal(detectReplyLanguage(app('lake is getting dry')), 'latin');
  assert.equal(detectReplyLanguage(app('पानी हरा हो गया है')), 'hindi');
  assert.equal(detectReplyLanguage(app('')), 'latin');
});

test('keyword request -> immediate handoff, model never called', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation, message } = await seed('I want to talk to a person please');
  const fake = fakeProvider([]);
  setAiProviderForTests(fake);

  await asService(() => runAiReply({ conversationId: conversation.id, messageId: message.id }));

  assert.equal(fake.calls.length, 0);
  const convo = await conversationOf(conversation.id);
  assert.equal(convo.status, 'HANDOFF_REQUESTED');
  assert.ok(convo.handoffRequestedAt);

  const [ack] = await outbound(conversation.id);
  assert.equal(ack.author, 'SYSTEM');
  // The farmer wrote in English, so the acknowledgement is English only.
  assert.equal(ack.body, ACK_TEXTS.handoff.latin);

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

test('model reply is saved as AI and queued', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation, message } = await seed('मेरे तालाब का पानी हरा हो गया है, क्या करूँ?');
  const fake = fakeProvider([reply('पानी का रंग ... (यह सामान्य मार्गदर्शन है)')]);
  setAiProviderForTests(fake);

  await asService(() => runAiReply({ conversationId: conversation.id, messageId: message.id }));

  const [params] = fake.calls;
  assert.match(params.catalog, /^Matsya Sathi catalog/);
  assert.deepEqual(
    params.tools.map((tool) => tool.name),
    ['get_farmer_profile', 'search_doctors', 'search_tutorials', 'request_human_handoff'],
  );
  // The farmer's words are passed through, followed by the reply-language note.
  assert.equal(params.messages.length, 1);
  assert.equal(params.messages[0].role, 'user');
  assert.ok(params.messages[0].content.startsWith(message.body));
  assert.match(params.messages[0].content, /\[Reply language: Hindi, in Devanagari script\.\]$/);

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

test('farmer sends a photo -> handoff with "we received your file" ack, model never called', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation } = await seed('मेरी झींगा मछली मर रही है');
  // The photo arrives right after the Hindi text, with no caption.
  const photo = await asService(() =>
    prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: 'INBOUND',
        author: 'FARMER',
        body: '',
        mediaType: 'IMAGE',
        waMediaId: 'MEDIA_1',
        status: 'DELIVERED',
        createdAt: new Date(Date.now() + 1000),
      },
    }),
  );
  const fake = fakeProvider([]);
  setAiProviderForTests(fake);

  await asService(() => runAiReply({ conversationId: conversation.id, messageId: photo.id }));

  assert.equal(fake.calls.length, 0);
  assert.equal((await conversationOf(conversation.id)).status, 'HANDOFF_REQUESTED');
  const [ack] = await outbound(conversation.id);
  assert.equal(ack.author, 'SYSTEM');
  // Language comes from the farmer's latest text, not the caption-less photo.
  assert.equal(ack.body, ACK_TEXTS.media.hindi);
});

test('refusal -> handoff with acknowledgement instead of a reply', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation, message } = await seed('How much oxytetracycline per kg of feed?');
  setAiProviderForTests(fakeProvider([{ text: '', stopReason: 'refusal', refused: true }]));

  await asService(() => runAiReply({ conversationId: conversation.id, messageId: message.id }));

  assert.equal((await conversationOf(conversation.id)).status, 'HANDOFF_REQUESTED');
  const messages = await outbound(conversation.id);
  assert.deepEqual(messages.map((m) => m.author), ['SYSTEM']);
});

test('conversation taken over by a human -> job does nothing', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation, message } = await seed('Water is green', { status: 'HUMAN' });
  const fake = fakeProvider([reply('should not be used')]);
  setAiProviderForTests(fake);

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

// ---------------------------------------------------------------------------
// Provider adapters (no database)
// ---------------------------------------------------------------------------

const echoTool = (runs) => ({
  name: 'search_tutorials',
  description: 'Search tutorials',
  inputSchema: z.object({ query: z.string().min(1) }),
  run: async ({ query }) => {
    runs.push(query);
    return `found: ${query}`;
  },
});

const adapterInput = (tools) => ({
  conversationId: 'c1',
  system: 'SYSTEM',
  catalog: 'CATALOG',
  tools,
  messages: [{ role: 'user', content: 'feeding tips?' }],
});

test('anthropic adapter: caching, low effort, fallbacks', async () => {
  const calls = [];
  const client = {
    beta: {
      messages: {
        toolRunner(params) {
          calls.push(params);
          return (async function* run() {
            yield {
              model: 'claude-opus-5',
              stop_reason: 'end_turn',
              content: [{ type: 'text', text: 'Feed twice a day.' }],
              usage: { input_tokens: 900, output_tokens: 120 },
            };
          })();
        },
      },
    },
  };
  const provider = createAnthropicProvider({ model: 'claude-opus-5', client, maxIterations: 6 });

  const result = await provider.reply(adapterInput([echoTool([])]));

  assert.deepEqual(result, { text: 'Feed twice a day.', stopReason: 'end_turn', refused: false });
  const [params] = calls;
  assert.equal(params.model, 'claude-opus-5');
  assert.deepEqual(params.output_config, { effort: 'low' });
  assert.deepEqual(params.thinking, { type: 'adaptive' });
  assert.equal(params.fallbacks, 'default');
  assert.deepEqual(params.betas, ['server-side-fallback-2026-07-01']);
  // Stable prefix first: system prompt, then catalog carrying the breakpoint.
  assert.deepEqual(params.system, [
    { type: 'text', text: 'SYSTEM' },
    { type: 'text', text: 'CATALOG', cache_control: { type: 'ephemeral' } },
  ]);
  assert.deepEqual(params.tools.map((tool) => tool.name), ['search_tutorials']);
});

test('openai-compatible adapter: runs the tool loop and returns the final text', async () => {
  const requests = [];
  const responses = [
    {
      model: 'm',
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [
              { id: 't1', type: 'function', function: { name: 'search_tutorials', arguments: '{"query":"feeding"}' } },
            ],
          },
        },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 10 },
    },
    {
      model: 'm',
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'Watch "Feeding basics".' } }],
      usage: { prompt_tokens: 150, completion_tokens: 20 },
    },
  ];
  const fetchImpl = async (url, init) => {
    requests.push({ url, init, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(responses.shift()), { status: 200 });
  };
  const runs = [];
  const provider = createOpenAiCompatibleProvider({
    name: 'groq',
    apiKey: 'k',
    model: 'm',
    baseUrl: 'https://api.example.test/v1',
    maxIterations: 6,
    fetchImpl,
  });

  const result = await provider.reply(adapterInput([echoTool(runs)]));

  assert.deepEqual(result, { text: 'Watch "Feeding basics".', stopReason: 'stop', refused: false });
  assert.deepEqual(runs, ['feeding']);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, 'https://api.example.test/v1/chat/completions');
  assert.equal(requests[0].init.headers.authorization, 'Bearer k');
  const first = requests[0].body;
  assert.deepEqual(first.messages[0], { role: 'system', content: 'SYSTEM\n\nCATALOG' });
  assert.equal(first.tools[0].function.name, 'search_tutorials');
  assert.equal(first.tools[0].function.parameters.type, 'object');
  assert.deepEqual(requests[1].body.messages.at(-1), { role: 'tool', tool_call_id: 't1', content: 'found: feeding' });
});

test('openai-compatible adapter: auth errors are not retried', async () => {
  const provider = createOpenAiCompatibleProvider({
    name: 'groq',
    apiKey: 'bad',
    model: 'm',
    baseUrl: 'https://api.example.test/v1',
    maxIterations: 6,
    fetchImpl: async () => new Response('{"error":"invalid api key"}', { status: 401 }),
  });

  await assert.rejects(provider.reply(adapterInput([])), (err) => err.retryable === false);
});

test('admin takes over while the model is thinking -> AI reply is discarded', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation, message } = await seed('How often should I feed fingerlings?');
  setAiProviderForTests({
    async reply() {
      // "Take over" lands while the model call is in flight.
      await asService(() =>
        prisma.conversation.update({ where: { id: conversation.id }, data: { status: 'HUMAN' } }),
      );
      return reply('Feed 3 times a day.');
    },
  });

  await asService(() => runAiReply({ conversationId: conversation.id, messageId: message.id }));

  assert.equal((await outbound(conversation.id)).length, 0);
  assert.equal((await conversationOf(conversation.id)).status, 'HUMAN');
});

test('AI provider fails for good (bad key) -> farmer gets the fallback message, admins alerted', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const { conversation } = await seed('My pond water smells bad');

  await asService(() =>
    handoffAfterAiFailure({ conversationId: conversation.id }, new Error('HTTP 401 invalid api key')),
  );

  assert.equal((await conversationOf(conversation.id)).status, 'HANDOFF_REQUESTED');
  const [ack] = await outbound(conversation.id);
  assert.equal(ack.author, 'SYSTEM');
  assert.equal(ack.body, ACK_TEXTS.failure.latin);
  const alerts = await asService(() =>
    prisma.adminAlert.count({ where: { entityId: conversation.id, type: 'WHATSAPP_HANDOFF' } }),
  );
  assert.equal(alerts, 1);
});
