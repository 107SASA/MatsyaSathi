import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod/v4';

import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { enqueue } from '../../lib/jobQueue.js';
import { JOB_TYPES } from '../webhooks/jobTypes.js';
import { requestHandoff } from './handoff.js';

/**
 * WhatsApp AI agent. Runs ONLY as the `whatsapp.ai_reply` job handler, never
 * inline in the webhook, so a slow or failing model call cannot affect ingest.
 *
 * Request layout for prompt caching (render order tools -> system -> messages):
 *   tools (fixed definitions) -> system prompt -> catalog [cache breakpoint]
 *   -> recent conversation (volatile, last).
 */

export const AI_MODEL = 'claude-opus-5';
const HISTORY_LIMIT = 20;
const MAX_ITERATIONS = 6;
const SEARCH_LIMIT = 5;

const SYSTEM_PROMPT = `You are Matsya Sathi's WhatsApp assistant for fish and shrimp farmers in India. You help with day-to-day aquaculture questions - water quality, feeding, stocking, common disease signs, pond management - and point farmers to the right Matsya Sathi expert or learning material.

How to reply:
- Reply in the language and script the farmer wrote in (Hindi, Bengali, English, or a mix). Keep replies short and practical for a phone screen: plain text, no markdown headings or tables.
- Use get_farmer_profile when their species, pond size, or location would change your advice. Use search_doctors and search_tutorials to recommend real Matsya Sathi experts and lessons; never invent names, phone numbers, or links.
- End every reply that gives advice with one short line, in the farmer's language, saying this is general guidance and not a veterinary prescription, and that a Matsya Sathi expert can confirm.

Hand off to a human - call request_human_handoff, then tell the farmer briefly that a team member will follow up here - when:
- the farmer reports mass mortality or sudden large-scale deaths of fish or shrimp;
- a good answer would need specific chemical, drug, or antibiotic dosing amounts (never give doses yourself);
- you are not confident your guidance is correct and safe, or the request is outside aquaculture support;
- the farmer asks to talk to a person.`;

// ---------------------------------------------------------------------------
// Pre-model keyword check: an explicit request for a person skips the model.
// ---------------------------------------------------------------------------

const LATIN_HANDOFF = /\b(human|agent|person|call me|representative|insaan|insan|manush)\b/i;
const SCRIPT_HANDOFF = [
  // Hindi
  'इंसान', 'इन्सान', 'एजेंट', 'व्यक्ति', 'कॉल करो', 'कॉल करें', 'कॉल कीजिए', 'फोन करो', 'फ़ोन करो', 'फोन करें', 'बात कराओ',
  // Bengali
  'মানুষ', 'এজেন্ট', 'ব্যক্তি', 'কল করুন', 'কল করো', 'ফোন করুন', 'ফোন করো',
];

export function wantsHuman(text) {
  const value = String(text ?? '');
  return LATIN_HANDOFF.test(value) || SCRIPT_HANDOFF.some((phrase) => value.includes(phrase));
}

// ---------------------------------------------------------------------------
// Prompt pieces
// ---------------------------------------------------------------------------

/** Deterministic (ordered by id, no timestamps) so the cached prefix is stable. */
async function buildCatalog() {
  const [doctors, tutorials] = await Promise.all([
    prisma.doctor.findMany({
      where: { isActive: true },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        name: true,
        qualification: true,
        languages: true,
        categories: { select: { category: { select: { name: true } } }, orderBy: { categoryId: 'asc' } },
      },
    }),
    prisma.tutorial.findMany({
      orderBy: { id: 'asc' },
      select: { id: true, title: true, category: { select: { name: true } } },
    }),
  ]);

  const doctorLines = doctors.map((d) => {
    const categories = d.categories.map((c) => c.category.name).join(', ') || 'general';
    const languages = [...d.languages].sort().join(', ') || 'not listed';
    return `- ${d.name} (${d.qualification}); areas: ${categories}; languages: ${languages}`;
  });
  const tutorialLines = tutorials.map((t) => `- ${t.title} [${t.category.name}]`);

  return [
    'Matsya Sathi catalog (reference only - use the search tools for details and links).',
    '',
    `Experts (${doctors.length}):`,
    ...(doctorLines.length ? doctorLines : ['- none listed']),
    '',
    `Learning material (${tutorials.length}):`,
    ...(tutorialLines.length ? tutorialLines : ['- none listed']),
  ].join('\n');
}

/**
 * Recent thread as alternating turns: farmer -> user, anything we sent
 * (AI / agent / system) -> assistant. Must start with a user turn.
 */
function toModelMessages(history) {
  const turns = [];
  for (const message of history) {
    const role = message.direction === 'INBOUND' ? 'user' : 'assistant';
    const last = turns.at(-1);
    if (last?.role === role) last.content += `\n\n${message.body}`;
    else turns.push({ role, content: message.body });
  }
  while (turns.length && turns[0].role !== 'user') turns.shift();
  return turns;
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

function buildTools(conversation, state) {
  const getFarmerProfile = betaZodTool({
    name: 'get_farmer_profile',
    description:
      "Get the registered Matsya Sathi profile of the farmer in this chat: location, species farmed, pond size and stocking density. Returns a note if the WhatsApp number isn't linked to a registered farmer.",
    inputSchema: z.object({}),
    run: async () => {
      if (!conversation.farmerId) {
        return 'This WhatsApp number is not linked to a registered Matsya Sathi farmer.';
      }
      const farmer = await prisma.farmer.findUnique({
        where: { id: conversation.farmerId },
        select: {
          name: true,
          village: true,
          district: true,
          state: true,
          species: true,
          pondSize: true,
          stockingDensity: true,
        },
      });
      return farmer ? JSON.stringify(farmer) : 'Farmer profile not found.';
    },
  });

  const searchDoctors = betaZodTool({
    name: 'search_doctors',
    description:
      'Search active Matsya Sathi aquaculture experts by topic (e.g. "shrimp disease", "water quality") and/or language. Farmers consult them through the Matsya Sathi app.',
    inputSchema: z.object({
      topic: z.string().max(100).optional().describe('Problem area or category name'),
      language: z.string().max(40).optional().describe('Language the farmer prefers, e.g. "Hindi"'),
    }),
    run: async ({ topic, language }) => {
      const where = { isActive: true };
      if (topic) {
        where.OR = [
          { categories: { some: { category: { name: { contains: topic, mode: 'insensitive' } } } } },
          { about: { contains: topic, mode: 'insensitive' } },
          { qualification: { contains: topic, mode: 'insensitive' } },
        ];
      }
      if (language) where.languages = { has: language };

      const doctors = await prisma.doctor.findMany({
        where,
        take: SEARCH_LIMIT,
        orderBy: [{ rating: 'desc' }, { experienceYears: 'desc' }],
        select: {
          name: true,
          qualification: true,
          experienceYears: true,
          languages: true,
          about: true,
          categories: { select: { category: { select: { name: true } } } },
        },
      });
      if (!doctors.length) return 'No matching experts found.';
      return JSON.stringify(
        doctors.map((d) => ({
          name: d.name,
          qualification: d.qualification,
          experienceYears: d.experienceYears,
          languages: d.languages,
          areas: d.categories.map((c) => c.category.name),
          about: d.about?.slice(0, 300) ?? null,
        })),
      );
    },
  });

  const searchTutorials = betaZodTool({
    name: 'search_tutorials',
    description:
      'Search Matsya Sathi learning material (videos and PDFs) by keyword or category. Returns titles and links to share with the farmer.',
    inputSchema: z.object({
      query: z.string().min(1).max(100).describe('Keyword or category, e.g. "feeding" or "pond preparation"'),
    }),
    run: async ({ query }) => {
      const tutorials = await prisma.tutorial.findMany({
        where: {
          OR: [
            { title: { contains: query, mode: 'insensitive' } },
            { category: { name: { contains: query, mode: 'insensitive' } } },
            { resources: { some: { title: { contains: query, mode: 'insensitive' } } } },
          ],
        },
        take: SEARCH_LIMIT,
        orderBy: { views: 'desc' },
        select: {
          title: true,
          youtubeUrl: true,
          pdfUrl: true,
          category: { select: { name: true } },
          resources: {
            orderBy: { sortOrder: 'asc' },
            select: { title: true, youtubeUrl: true, pdfUrl: true },
          },
        },
      });
      if (!tutorials.length) return 'No matching learning material found.';
      return JSON.stringify(
        tutorials.map((t) => ({
          title: t.title,
          category: t.category.name,
          youtubeUrl: t.youtubeUrl,
          pdfUrl: t.pdfUrl,
          lessons: t.resources,
        })),
      );
    },
  });

  const requestHumanHandoff = betaZodTool({
    name: 'request_human_handoff',
    description:
      'Hand this conversation to the Matsya Sathi team. Use for mass mortality, anything needing chemical/drug/antibiotic dosing amounts, low confidence, out-of-scope requests, or when the farmer asks for a person. After calling it, tell the farmer a team member will follow up here.',
    inputSchema: z.object({
      reason: z.string().min(3).max(300).describe('Short reason for the team, e.g. "Reports mass shrimp mortality overnight"'),
    }),
    run: async ({ reason }) => {
      await requestHandoff(conversation.id, { reason, source: 'ai_tool' });
      state.handedOff = true;
      return 'Handoff requested. The team has been alerted. Briefly tell the farmer a team member will follow up here.';
    },
  });

  // Fixed order - part of the cached prefix.
  return [getFarmerProfile, searchDoctors, searchTutorials, requestHumanHandoff];
}

// ---------------------------------------------------------------------------
// Job handler
// ---------------------------------------------------------------------------

let client = null;
function getClient() {
  client ??= new Anthropic({ apiKey: config.whatsapp.anthropicApiKey, timeout: 60_000, maxRetries: 2 });
  return client;
}

/** Tests only: swap in a fake Anthropic client (null restores the real one). */
export function setAiClientForTests(fake) {
  client = fake;
}

function textOf(message) {
  return (message?.content ?? [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
    .trim();
}

/** Token counts only - no message content, no phone numbers. */
function logUsage(conversationId, turn, message) {
  const usage = message.usage ?? {};
  const entry = {
    conversationId,
    turn,
    model: message.model,
    stopReason: message.stop_reason,
    inputTokens: usage.input_tokens ?? 0,
    outputTokens: usage.output_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    fallback: (usage.iterations ?? []).some((it) => it.type === 'fallback_message'),
  };
  logger.info('ai.usage', entry);
  return entry;
}

/**
 * Load everything the job needs and decide whether it should still run.
 * Returns null when the job is stale.
 */
async function loadContext(conversationId, messageId) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, status: true, farmerId: true },
  });
  if (!conversation || conversation.status !== 'BOT') return null;

  const history = await prisma.message.findMany({
    where: { conversationId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: HISTORY_LIMIT,
    select: { id: true, direction: true, body: true },
  });
  history.reverse();

  // Only the newest farmer message's job answers: a burst of messages gets
  // one reply, and anything already answered is skipped.
  const latest = history.at(-1);
  if (!latest || latest.id !== messageId || latest.direction !== 'INBOUND') return null;

  const lastOutbound = history.findLastIndex((m) => m.direction === 'OUTBOUND');
  const unanswered = history.slice(lastOutbound + 1);
  return { conversation, history, unanswered };
}

export async function runAiReply({ conversationId, messageId }) {
  const ctx = await loadContext(conversationId, messageId);
  if (!ctx) {
    logger.info('ai.reply.skipped', { conversationId, messageId });
    return;
  }
  const { conversation, history, unanswered } = ctx;

  if (unanswered.some((m) => wantsHuman(m.body))) {
    await requestHandoff(conversationId, {
      reason: 'Farmer asked to talk to a person.',
      source: 'keyword',
      ackFarmer: true,
    });
    return;
  }

  const state = { handedOff: false };
  const catalog = await buildCatalog();

  const runner = getClient().beta.messages.toolRunner({
    model: AI_MODEL,
    max_tokens: 16000,
    max_iterations: MAX_ITERATIONS,
    // Refusals are retried server-side on Anthropic's recommended fallback model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: { effort: 'low' },
    // Auto-cache the growing conversation across tool-loop iterations.
    cache_control: { type: 'ephemeral' },
    system: [
      { type: 'text', text: SYSTEM_PROMPT },
      { type: 'text', text: catalog, cache_control: { type: 'ephemeral' } },
    ],
    tools: buildTools(conversation, state),
    messages: toModelMessages(history),
  });

  let final = null;
  const totals = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };
  let turn = 0;
  for await (const message of runner) {
    turn += 1;
    const entry = logUsage(conversationId, turn, message);
    for (const key of Object.keys(totals)) totals[key] += entry[key];
    final = message;
  }
  logger.info('ai.usage.total', { conversationId, model: AI_MODEL, turns: turn, ...totals });

  if (final?.stop_reason === 'refusal') {
    await requestHandoff(conversationId, {
      reason: 'The AI assistant could not answer this message.',
      source: 'ai_refusal',
      ackFarmer: true,
    });
    return;
  }

  const reply = textOf(final);
  if (!reply) {
    if (!state.handedOff) {
      await requestHandoff(conversationId, {
        reason: `The AI assistant produced no reply (stop reason: ${final?.stop_reason ?? 'none'}).`,
        source: 'ai_failure',
        ackFarmer: true,
      });
    }
    return;
  }

  await saveReply(conversationId, messageId, reply);
}

/** Store the AI reply and queue it for sending - unless the world moved on. */
async function saveReply(conversationId, messageId, body) {
  const now = new Date();
  const saved = await prisma.$transaction(async (tx) => {
    const conversation = await tx.conversation.findUnique({
      where: { id: conversationId },
      select: { status: true },
    });
    // An admin took over (HUMAN) or closed the thread while the model ran.
    if (!conversation || !['BOT', 'HANDOFF_REQUESTED'].includes(conversation.status)) return null;

    const trigger = await tx.message.findUnique({
      where: { id: messageId },
      select: { createdAt: true },
    });
    const newer = trigger
      ? await tx.message.findFirst({
          where: { conversationId, createdAt: { gt: trigger.createdAt } },
          select: { id: true },
        })
      : null;
    // A newer farmer message (its own job will answer) or an agent reply landed.
    if (!trigger || newer) return null;

    const message = await tx.message.create({
      data: {
        conversationId,
        direction: 'OUTBOUND',
        author: 'AI',
        body,
        status: 'QUEUED',
        createdAt: now,
      },
      select: { id: true },
    });
    await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } });
    await enqueue(JOB_TYPES.SEND, { messageId: message.id }, now, { client: tx });
    return message;
  });

  if (saved) logger.info('ai.reply.saved', { conversationId, messageId: saved.id });
  else logger.info('ai.reply.discarded', { conversationId, messageId });
}

/** onDead hook: the model kept failing - get a human on it instead. */
export function handoffAfterAiFailure({ conversationId }) {
  return requestHandoff(conversationId, {
    reason: 'The AI assistant is unavailable right now.',
    source: 'ai_failure',
    ackFarmer: true,
  });
}

export default { runAiReply, handoffAfterAiFailure, wantsHuman, AI_MODEL };
