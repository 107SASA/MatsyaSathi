// Integration tests for /inbox against the real app + database. Skipped (not
// faked) when DATABASE_URL is unreachable.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';

process.env.WHATSAPP_MODE = 'mock';

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { runWithRlsContext } = await import('../src/db/rlsContext.js');
const { issueTokenPair } = await import('../src/modules/auth/tokens.js');

const asService = (fn) => runWithRlsContext({ role: 'SERVICE' }, fn);
const tag = crypto.randomUUID().slice(0, 8);

let server;
let baseUrl;
let dbReason = null;
let agent;
let outsider;
let conversation;
let replyMessageId = null;

function tokenFor(admin) {
  return issueTokenPair({ sub: admin.id, role: admin.role, userId: admin.userId }).accessToken;
}

async function call(admin, method, path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${tokenFor(admin)}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    await asService(async () => {
      agent = await prisma.adminUser.create({
        data: { userId: `inbox-agent-${tag}`, name: 'Asha Agent', passwordHash: 'x', role: 'SUPER_ADMIN' },
      });
      outsider = await prisma.adminUser.create({
        data: {
          userId: `inbox-outsider-${tag}`,
          passwordHash: 'x',
          role: 'SUPPORT_STAFF',
          permissions: ['farmers'],
        },
      });
      const lastInboundAt = new Date(Date.now() - 60_000);
      conversation = await prisma.conversation.create({
        data: {
          waContactId: `+9198${crypto.randomInt(10_000_000, 99_999_999)}`,
          lastInboundAt,
          lastMessageAt: lastInboundAt,
          unreadCount: 35,
        },
      });
      // 35 inbound messages, one second apart, to exercise the cursor.
      await prisma.message.createMany({
        data: Array.from({ length: 35 }, (_, i) => ({
          conversationId: conversation.id,
          direction: 'INBOUND',
          author: 'FARMER',
          body: `farmer message ${i + 1}`,
          status: 'DELIVERED',
          createdAt: new Date(lastInboundAt.getTime() - (34 - i) * 1000),
        })),
      });
    });
  } catch (err) {
    dbReason = `database unavailable (${err.code ?? err.message.split('\n')[0]})`;
  }
});

after(async () => {
  if (!dbReason) {
    await asService(async () => {
      if (conversation) {
        if (replyMessageId) {
          await prisma.jobQueue.deleteMany({
            where: { type: 'whatsapp.send', payload: { path: ['messageId'], equals: replyMessageId } },
          });
        }
        await prisma.conversation.delete({ where: { id: conversation.id } });
      }
      await prisma.adminUser.deleteMany({ where: { userId: { endsWith: tag } } });
    });
  }
  await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
});

test('admin without the inbox module gets 403', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const res = await call(outsider, 'GET', '/inbox/conversations');
  assert.equal(res.status, 403);
});

test('list shows the conversation as unread with a last-message preview', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const res = await call(agent, 'GET', `/inbox/conversations?q=${encodeURIComponent(conversation.waContactId)}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.items.length, 1);
  const [row] = res.body.items;
  assert.equal(row.unread, true);
  assert.equal(row.inServiceWindow, true);
  assert.equal(row.lastMessage.body, 'farmer message 35');
  assert.ok(res.body.unreadTotal >= 1);
});

test('thread paginates by cursor without gaps or overlap', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const path = `/inbox/conversations/${conversation.id}/messages`;
  const first = await call(agent, 'GET', `${path}?limit=20`);
  assert.equal(first.status, 200);
  assert.equal(first.body.items.length, 20);
  assert.equal(first.body.items.at(-1).body, 'farmer message 35');
  assert.ok(first.body.nextCursor);

  const older = await call(agent, 'GET', `${path}?limit=20&before=${first.body.nextCursor}`);
  assert.equal(older.body.items.length, 15);
  assert.equal(older.body.items[0].body, 'farmer message 1');
  assert.equal(older.body.items.at(-1).body, 'farmer message 15');
  assert.equal(older.body.nextCursor, null);
});

test('mark read clears unread for this admin', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const res = await call(agent, 'POST', `/inbox/conversations/${conversation.id}/read`);
  assert.equal(res.status, 200);
  const one = await call(agent, 'GET', `/inbox/conversations/${conversation.id}`);
  assert.equal(one.body.unread, false);
  assert.equal(one.body.unreadCount, 0);
});

test('reply stores an AGENT message, claims the thread, and enqueues a send job', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const res = await call(agent, 'POST', `/inbox/conversations/${conversation.id}/messages`, {
    body: 'Please reduce feeding for two days.',
  });
  assert.equal(res.status, 201);
  replyMessageId = res.body.id;
  assert.equal(res.body.author, 'AGENT');
  assert.equal(res.body.status, 'QUEUED');
  assert.equal(res.body.authorAdmin.id, agent.id);

  const convo = await call(agent, 'GET', `/inbox/conversations/${conversation.id}`);
  assert.equal(convo.body.status, 'HUMAN');
  assert.equal(convo.body.assignedTo.id, agent.id);

  const jobs = await asService(() =>
    prisma.jobQueue.count({
      where: { type: 'whatsapp.send', payload: { path: ['messageId'], equals: res.body.id } },
    }),
  );
  assert.equal(jobs, 1);
});

test('assign rejects admins without inbox access; unassign and resolve work', async (t) => {
  if (dbReason) return t.skip(dbReason);
  const path = `/inbox/conversations/${conversation.id}`;

  const bad = await call(agent, 'POST', `${path}/assign`, { adminId: outsider.id });
  assert.equal(bad.status, 400);

  const agents = await call(agent, 'GET', '/inbox/agents');
  assert.ok(agents.body.some((a) => a.id === agent.id));
  assert.ok(!agents.body.some((a) => a.id === outsider.id));

  const unassigned = await call(agent, 'POST', `${path}/assign`, { adminId: null });
  assert.equal(unassigned.body.assignedTo, null);

  const resolved = await call(agent, 'POST', `${path}/resolve`);
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.status, 'RESOLVED');
});
