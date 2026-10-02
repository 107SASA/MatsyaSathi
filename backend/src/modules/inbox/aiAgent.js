import { z } from 'zod/v4';

import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { enqueue } from '../../lib/jobQueue.js';
import { JOB_TYPES } from '../webhooks/jobTypes.js';
import { createAiProvider } from './aiProviders/index.js';
import { ackText, requestHandoff } from './handoff.js';

/**
 * WhatsApp AI agent. Runs ONLY as the `whatsapp.ai_reply` job handler, never
 * inline in the webhook, so a slow or failing model call cannot affect ingest.
 * The model vendor is pluggable (WHATSAPP_AI_PROVIDER, see ./aiProviders).
 */

const HISTORY_LIMIT = 20;
const MAX_ITERATIONS = 6;
const SEARCH_LIMIT = 5;

const SYSTEM_PROMPT = `You are Matsya Sathi's WhatsApp assistant for fish and shrimp farmers in India. You help with day-to-day aquaculture questions - water quality, feeding, stocking, common disease signs, pond management - and point farmers to the right Matsya Sathi expert or learning material.

How to reply:
- Language: reply in the language and script of the farmer's MOST RECENT message only - never switch language because of their location, profile, or earlier messages. English message -> English reply. Each farmer message ends with a "[Reply language: ...]" note added by Matsya Sathi (not written by the farmer); always follow it and never mention it.
- Keep replies short and practical for a phone screen: plain text, at most 5 short points, no markdown headings or tables.
- Use get_farmer_profile when their species, pond size, or location would change your advice. Use search_doctors and search_tutorials to recommend real Matsya Sathi experts and lessons; never invent names, phone numbers, or links.
- Never tell the farmer to contact an expert directly and never offer expert phone numbers or profile links: experts are reached only through this chat. If the farmer needs the expert, use request_human_handoff.
- End every reply that gives advice with one short line, in the farmer's language, saying this is general guidance and not a veterinary prescription, and that a Matsya Sathi expert can confirm.

Messages from the Matsya Sathi app:
- A consultation from the app starts like "Hello Matsya Sathi, I'd like advice from Dr. <name> about <topic>" followed by Expert / Topic / Farmer / Location / Species lines and "My problem:". It is logged in the app as an enquiry for that expert. Use those details as context and answer the problem written after "My problem:" right away (ask at most one short follow-up question if it is essential). If "My problem:" is empty, greet the farmer and ask them to describe the problem (symptoms, since when, how many animals affected).
- A message starting "Hello Matsya Sathi, I need help with the Matsya Sathi farmer app" is an app support request (login, profile, app problems). Help if you can; for account changes or bugs you cannot solve, hand off.
- If the farmer specifically wants the named expert to answer, hand off and include the expert's name and topic in the reason.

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

// ---------------------------------------------------------------------------
// Reply language: decided in code from the farmer's latest words, so the model
// cannot drift into Hindi/Bengali because of the farmer's location or history.
// ---------------------------------------------------------------------------

const APP_PROBLEM = /My problem:\s*([\s\S]*)$/i;

const REPLY_LANGUAGES = {
  hindi: 'Hindi, in Devanagari script',
  bengali: 'Bengali, in Bengali script',
  latin:
    'the language of this message, in English (Latin) letters - English if it is English; if it is Hindi or Bengali typed in English letters (e.g. "mera talab sukh raha hai"), reply the same way in English letters. Do not use Devanagari or Bengali script',
};

/**
 * 'hindi' | 'bengali' | 'latin' from the dominant script of the farmer's own
 * words. For app messages only the text after "My problem:" counts - the rest
 * is an English template.
 */
export function detectReplyLanguage(text) {
  let value = String(text ?? '');
  const problem = value.match(APP_PROBLEM)?.[1]?.trim();
  if (problem) value = problem;
  const count = (re) => (value.match(re) ?? []).length;
  const devanagari = count(/[\u0900-\u097F]/g);
  const bengali = count(/[\u0980-\u09FF]/g);
  const latin = count(/[A-Za-z]/g);
  if (bengali > devanagari && bengali >= latin) return 'bengali';
  if (devanagari > 0 && devanagari >= latin) return 'hindi';
  return 'latin';
}

/**
 * Recent thread as alternating turns: farmer -> user, anything we sent
 * (AI / agent / system) -> assistant. Must start with a user turn. The last
 * farmer turn gets the reply-language note; it is rebuilt fresh every job, so
 * notes never pile up in history.
 */
function toModelMessages(history) {
  const turns = [];
  for (const message of history) {
    const role = message.direction === 'INBOUND' ? 'user' : 'assistant';
    const content = describeMessage(message);
    const last = turns.at(-1);
    if (last?.role === role) last.content += `\n\n${content}`;
    else turns.push({ role, content });
  }
  while (turns.length && turns[0].role !== 'user') turns.shift();

  const last = turns.at(-1);
  const language = farmerLanguage(history);
  if (language && last?.role === 'user') {
    last.content += `\n\n[Reply language: ${REPLY_LANGUAGES[language]}.]`;
  }
  return turns;
}

// Attachments that always go to a human (stickers are just reactions).
const HANDOFF_MEDIA = new Set(['IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT']);
const MEDIA_LABELS = {
  IMAGE: 'photo',
  VIDEO: 'video',
  AUDIO: 'voice note',
  DOCUMENT: 'document',
  STICKER: 'sticker',
};

/** Message text for the model; attachments become a short bracketed note. */
function describeMessage(message) {
  if (!message.mediaType) return message.body;
  const who = message.direction === 'INBOUND' ? 'Farmer' : 'Matsya Sathi team';
  const name = message.mediaFileName ? ` "${message.mediaFileName}"` : '';
  const note = `[${who} sent a ${MEDIA_LABELS[message.mediaType]}${name}]`;
  return message.body ? `${note} ${message.body}` : note;
}

/** Reply language from the farmer's latest message that has text, else null. */
function farmerLanguage(history) {
  const latest = history.findLast((m) => m.direction === 'INBOUND' && m.body?.trim());
  return latest ? detectReplyLanguage(latest.body) : null;
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

function buildTools(conversation, state) {
  const getFarmerProfile = {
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
  };

  const searchDoctors = {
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
  };

  const searchTutorials = {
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
  };

  const requestHumanHandoff = {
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
  };

  // Fixed order - part of the cached prefix.
  return [getFarmerProfile, searchDoctors, searchTutorials, requestHumanHandoff];
}

// ---------------------------------------------------------------------------
// Job handler
// ---------------------------------------------------------------------------

let provider = null;
function getProvider() {
  provider ??= createAiProvider(config.whatsapp.ai, { maxIterations: MAX_ITERATIONS });
  return provider;
}

/** Tests only: swap in a fake provider (null restores the configured one). */
export function setAiProviderForTests(fake) {
  provider = fake;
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
    select: { id: true, direction: true, body: true, mediaType: true, mediaFileName: true },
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
  const language = farmerLanguage(history);

  // Photos, videos, voice notes and documents always go to a person.
  const attachment = unanswered.find((m) => HANDOFF_MEDIA.has(m.mediaType));
  if (attachment) {
    await requestHandoff(conversationId, {
      reason: `Farmer sent a ${MEDIA_LABELS[attachment.mediaType]} - please review it.`,
      source: 'media',
      ackFarmer: true,
      ackBody: ackText('media', language),
    });
    return;
  }

  if (unanswered.some((m) => wantsHuman(m.body))) {
    await requestHandoff(conversationId, {
      reason: 'Farmer asked to talk to a person.',
      source: 'keyword',
      ackFarmer: true,
      ackBody: ackText('handoff', language),
    });
    return;
  }

  const state = { handedOff: false };
  const catalog = await buildCatalog();

  const result = await getProvider().reply({
    conversationId,
    system: SYSTEM_PROMPT,
    catalog,
    tools: buildTools(conversation, state),
    messages: toModelMessages(history),
  });

  if (result.refused) {
    await requestHandoff(conversationId, {
      reason: 'The AI assistant could not answer this message.',
      source: 'ai_refusal',
      ackFarmer: true,
      ackBody: ackText('handoff', language),
    });
    return;
  }

  const reply = result.text;
  if (!reply) {
    if (!state.handedOff) {
      await requestHandoff(conversationId, {
        reason: `The AI assistant produced no reply (stop reason: ${result.stopReason ?? 'none'}).`,
        source: 'ai_failure',
        ackFarmer: true,
        ackBody: ackText('failure', language),
      });
    }
    return;
  }

  await saveReply(conversationId, messageId, reply);
}

/** Store the AI reply and queue it for sending - unless the world moved on. */
const DISCARD = Symbol('discard AI reply');

async function saveReply(conversationId, messageId, body) {
  const now = new Date();
  const saved = await prisma.$transaction(async (tx) => {
    // Conditional UPDATE = row lock + status check in one step: a concurrent
    // "Take over" / "Assign" either commits first (we see HUMAN and discard)
    // or waits for this transaction. An AI reply never lands after a takeover.
    const { count: stillBot } = await tx.conversation.updateMany({
      where: { id: conversationId, status: { in: ['BOT', 'HANDOFF_REQUESTED'] } },
      data: { lastMessageAt: now },
    });
    // An admin took over (HUMAN), assigned, or closed the thread while the model ran.
    if (!stillBot) return null;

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
    // A newer farmer message (its own job will answer) or an agent reply
    // landed. Throw to roll back the lastMessageAt bump above.
    if (!trigger || newer) throw DISCARD;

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
    await enqueue(JOB_TYPES.SEND, { messageId: message.id }, now, { client: tx });
    return message;
  }).catch((err) => {
    if (err === DISCARD) return null;
    throw err;
  });

  if (saved) logger.info('ai.reply.saved', { conversationId, messageId: saved.id });
  else logger.info('ai.reply.discarded', { conversationId, messageId });
}

/** onDead hook: the model kept failing - get a human on it instead. */
/**
 * onDead hook: the model call failed for good (invalid/expired API key, no
 * credits, provider outage) - send the farmer the fallback message in their
 * language and get a human on it.
 */
export async function handoffAfterAiFailure({ conversationId }, err) {
  logger.error('ai.reply.failed', { conversationId, error: err?.message?.slice(0, 300) ?? null });
  const history = await prisma.message.findMany({
    where: { conversationId, direction: 'INBOUND' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 5,
    select: { direction: true, body: true },
  });
  return requestHandoff(conversationId, {
    reason: 'The AI assistant could not reply (check the AI API key / provider). Please answer the farmer.',
    source: 'ai_failure',
    ackFarmer: true,
    ackBody: ackText('failure', farmerLanguage(history.reverse())),
  });
}

export default { runAiReply, handoffAfterAiFailure, wantsHuman, detectReplyLanguage };
