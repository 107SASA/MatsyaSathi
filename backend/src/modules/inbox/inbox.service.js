import { prisma } from '../../db/prisma.js';
import { hasModule } from '../../lib/adminPermissions.js';
import { badRequest, notFound } from '../../lib/httpError.js';
import { enqueue } from '../../lib/jobQueue.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';
import { isWithinServiceWindow } from '../../lib/whatsappCloud.js';
import { JOB_TYPES } from '../webhooks/jobTypes.js';

const ADMIN_SELECT = { id: true, name: true, userId: true };

function conversationInclude(adminId) {
  return {
    farmer: { select: { id: true, name: true, photoUrl: true, district: true, state: true } },
    assignedTo: { select: ADMIN_SELECT },
    reads: { where: { adminId }, select: { readAt: true } },
    messages: {
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 1,
      select: { body: true, direction: true, author: true, createdAt: true },
    },
  };
}

/** Unread for this admin = an inbound message newer than their read receipt. */
function isUnread(row) {
  if (!row.lastInboundAt) return false;
  const readAt = row.reads?.[0]?.readAt;
  return !readAt || readAt < row.lastInboundAt;
}

function serializeConversation(row, now = new Date()) {
  return {
    id: row.id,
    waContactId: row.waContactId,
    status: row.status,
    farmer: row.farmer ?? null,
    assignedTo: row.assignedTo ?? null,
    lastInboundAt: row.lastInboundAt,
    lastMessageAt: row.lastMessageAt,
    handoffRequestedAt: row.handoffRequestedAt,
    unreadCount: row.unreadCount,
    unread: isUnread(row),
    // Outside the window, replies go out as the approved template.
    inServiceWindow: isWithinServiceWindow(row.lastInboundAt, now),
    lastMessage: row.messages?.[0] ?? null,
    createdAt: row.createdAt,
  };
}

function serializeMessage(row) {
  return {
    id: row.id,
    direction: row.direction,
    author: row.author,
    authorAdmin: row.authorAdmin ?? null,
    body: row.body,
    mediaUrl: row.mediaUrl,
    status: row.status,
    createdAt: row.createdAt,
  };
}

async function findConversationOr404(id, adminId) {
  const row = await prisma.conversation.findUnique({
    where: { id },
    include: conversationInclude(adminId),
  });
  if (!row) throw notFound('Conversation not found.');
  return row;
}

/** Unread conversation count for one admin (raw: compares two columns). */
async function unreadTotal(adminId) {
  // $queryRaw is not a model call, so run it inside an RLS transaction.
  const [row] = await prisma.$transaction((tx) => tx.$queryRaw`
    SELECT COUNT(*)::int AS "count"
    FROM "Conversation" c
    LEFT JOIN "ConversationRead" r
      ON r."conversationId" = c."id" AND r."adminId" = ${adminId}
    WHERE c."lastInboundAt" IS NOT NULL
      AND c."status" <> 'RESOLVED'
      AND (r."readAt" IS NULL OR r."readAt" < c."lastInboundAt")
  `);
  return row?.count ?? 0;
}

export async function listConversations(adminId, { status, assignee, q, page, pageSize }) {
  const where = {};
  if (status) where.status = status;
  if (assignee === 'me') where.assignedToId = adminId;
  else if (assignee === 'unassigned') where.assignedToId = null;
  else if (assignee) where.assignedToId = assignee;
  if (q) {
    where.OR = [
      { waContactId: { contains: q.replace(/[\s-]/g, '') } },
      { farmer: { name: { contains: q, mode: 'insensitive' } } },
    ];
  }

  const [rows, total, unread] = await Promise.all([
    prisma.conversation.findMany({
      where,
      include: conversationInclude(adminId),
      orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.conversation.count({ where }),
    unreadTotal(adminId),
  ]);

  const now = new Date();
  return {
    ...paginated(rows.map((row) => serializeConversation(row, now)), total, { page, pageSize }),
    unreadTotal: unread,
  };
}

export async function getConversation(adminId, id) {
  return serializeConversation(await findConversationOr404(id, adminId));
}

/**
 * Cursor page of a thread, newest first from the database, returned oldest
 * first for display. `nextCursor` is passed back as `before` to load older.
 */
export async function listMessages(id, { before, limit }) {
  const exists = await prisma.conversation.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw notFound('Conversation not found.');

  const rows = await prisma.message.findMany({
    where: { conversationId: id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
    include: { authorAdmin: { select: ADMIN_SELECT } },
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    items: page.reverse().map(serializeMessage),
    nextCursor: hasMore ? page[0].id : null,
  };
}

/** Agent reply: store as QUEUED, hand the conversation to a human, enqueue the send. */
export async function reply(adminId, id, { body }) {
  const now = new Date();
  const message = await prisma.$transaction(async (tx) => {
    const conversation = await tx.conversation.findUnique({
      where: { id },
      select: { id: true, assignedToId: true },
    });
    if (!conversation) throw notFound('Conversation not found.');

    const created = await tx.message.create({
      data: {
        conversationId: id,
        direction: 'OUTBOUND',
        author: 'AGENT',
        authorAdminId: adminId,
        body,
        status: 'QUEUED',
        createdAt: now,
      },
      include: { authorAdmin: { select: ADMIN_SELECT } },
    });

    await tx.conversation.update({
      where: { id },
      data: {
        status: 'HUMAN',
        lastMessageAt: now,
        unreadCount: 0,
        // Replying to an unowned thread claims it.
        ...(conversation.assignedToId ? {} : { assignedToId: adminId }),
      },
    });

    // Replying implies the admin has seen everything up to now.
    await tx.conversationRead.upsert({
      where: { conversationId_adminId: { conversationId: id, adminId } },
      update: { readAt: now },
      create: { conversationId: id, adminId, readAt: now },
    });

    await enqueue(JOB_TYPES.SEND, { messageId: created.id }, now, { client: tx });
    return created;
  });

  return serializeMessage(message);
}

/** Admins who may be assigned conversations (they hold the inbox module). */
export async function listAgents() {
  const admins = await prisma.adminUser.findMany({
    select: {
      ...ADMIN_SELECT,
      role: true,
      permissions: true,
      roleProfile: { select: { privilege: true, permissions: true } },
    },
    orderBy: [{ name: 'asc' }, { userId: 'asc' }],
  });
  return admins
    .filter((admin) => hasModule(admin, 'inbox'))
    .map(({ id, name, userId }) => ({ id, name, userId }));
}

export async function assign(adminId, id, { adminId: assigneeId }) {
  if (assigneeId) {
    const agents = await listAgents();
    if (!agents.some((agent) => agent.id === assigneeId)) {
      throw badRequest('adminId: that admin does not have inbox access');
    }
  }

  const current = await prisma.conversation.findUnique({ where: { id }, select: { status: true } });
  if (!current) throw notFound('Conversation not found.');

  await prisma.conversation.update({
    where: { id },
    data: {
      assignedToId: assigneeId,
      // A human owner takes the thread over from the bot.
      ...(assigneeId && current.status !== 'RESOLVED' ? { status: 'HUMAN' } : {}),
    },
  });
  return getConversation(adminId, id);
}

export async function resolve(adminId, id) {
  const current = await prisma.conversation.findUnique({ where: { id }, select: { id: true } });
  if (!current) throw notFound('Conversation not found.');

  await prisma.conversation.update({
    where: { id },
    data: { status: 'RESOLVED', unreadCount: 0 },
  });
  return getConversation(adminId, id);
}

export async function markRead(adminId, id) {
  const current = await prisma.conversation.findUnique({ where: { id }, select: { id: true } });
  if (!current) throw notFound('Conversation not found.');

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.conversationRead.upsert({
      where: { conversationId_adminId: { conversationId: id, adminId } },
      update: { readAt: now },
      create: { conversationId: id, adminId, readAt: now },
    });
    // Shared counter: "unread by the team". Per-admin state is ConversationRead.
    await tx.conversation.update({ where: { id }, data: { unreadCount: 0 } });
  });
  return { id, unread: false };
}

/** Stop the AI: a human owns the thread from now on (claims it if unowned). */
export async function takeOver(adminId, id) {
  const current = await prisma.conversation.findUnique({
    where: { id },
    select: { status: true, assignedToId: true },
  });
  if (!current) throw notFound('Conversation not found.');

  if (current.status === 'BOT' || current.status === 'HANDOFF_REQUESTED') {
    await prisma.conversation.update({
      where: { id },
      data: {
        status: 'HUMAN',
        ...(current.assignedToId ? {} : { assignedToId: adminId }),
      },
    });
  }
  return getConversation(adminId, id);
}
