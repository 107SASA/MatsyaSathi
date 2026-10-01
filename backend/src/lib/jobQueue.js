import { logger } from '../config/logger.js';
import { prisma } from '../db/prisma.js';
import { runWithRlsContext } from '../db/rlsContext.js';

/**
 * Postgres-backed job queue on the `JobQueue` table.
 *
 * - Claim: `SELECT ... FOR UPDATE SKIP LOCKED` inside a transaction, then
 *   stamp `lockedAt`, so several backend replicas can poll safely.
 * - Success deletes the row. Failure bumps `attempts`, stores `lastError` and
 *   reschedules with exponential backoff. After MAX_ATTEMPTS (or an error with
 *   `retryable === false`) the row is kept as a dead letter and never claimed
 *   again; the handler's `onDead` hook runs once.
 * - A `lockedAt` older than LOCK_TIMEOUT_MS is treated as a crashed worker and
 *   the job is reclaimed, so handlers must be idempotent.
 * - The poller always runs as RLS role SERVICE.
 */

export const MAX_ATTEMPTS = 8;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 60 * 60 * 1000;
const LOCK_TIMEOUT_MS = 5 * 60 * 1000;
const BATCH_SIZE = 10;
const POLL_INTERVAL_MS = 2_000;
const MAX_ERROR_LENGTH = 1_000;

const handlers = new Map();

/**
 * @param {string} type
 * @param {(payload: any, job: object) => Promise<void>} handler
 * @param {{ onDead?: (payload: any, err: Error) => Promise<void>, maxAttempts?: number }} [options]
 *   `maxAttempts` (<= MAX_ATTEMPTS) for jobs that go stale fast, e.g. chat replies.
 */
export function registerJobHandler(type, handler, { onDead, maxAttempts = MAX_ATTEMPTS } = {}) {
  handlers.set(type, { handler, onDead, maxAttempts: Math.min(maxAttempts, MAX_ATTEMPTS) });
}

/**
 * Add a job. Pass `client` (a transaction) to enqueue atomically with the
 * write that caused it.
 */
export function enqueue(type, payload, runAt = new Date(), { client = prisma } = {}) {
  return client.jobQueue.create({
    data: { type, payload, nextRunAt: runAt },
    select: { id: true },
  });
}

/** 30s, 60s, 2m, 4m ... capped at 1h. */
export function backoffMs(attempts) {
  return Math.min(BASE_BACKOFF_MS * 2 ** Math.max(attempts - 1, 0), MAX_BACKOFF_MS);
}

// Columns are TIMESTAMP(3) holding UTC (Prisma's convention). Casting an ISO
// string with "Z" to `timestamp` keeps the UTC wall-clock regardless of the
// session TimeZone, unlike now().
const pgTimestamp = (date) => date.toISOString();

async function claimBatch(now) {
  const staleBefore = new Date(now.getTime() - LOCK_TIMEOUT_MS);
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw`
      SELECT "id" FROM "JobQueue"
      WHERE "nextRunAt" <= ${pgTimestamp(now)}::timestamp(3)
        AND ("lockedAt" IS NULL OR "lockedAt" < ${pgTimestamp(staleBefore)}::timestamp(3))
        AND "attempts" < ${MAX_ATTEMPTS}
      ORDER BY "nextRunAt"
      LIMIT ${BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    `;
    if (!rows.length) return [];

    const ids = rows.map((row) => row.id);
    await tx.jobQueue.updateMany({ where: { id: { in: ids } }, data: { lockedAt: now } });
    return tx.jobQueue.findMany({ where: { id: { in: ids } }, orderBy: { nextRunAt: 'asc' } });
  });
}

async function runJob(job) {
  const entry = handlers.get(job.type);
  try {
    if (!entry) {
      const err = new Error(`No handler registered for job type "${job.type}"`);
      err.retryable = false;
      throw err;
    }
    await entry.handler(job.payload, job);
    await prisma.jobQueue.delete({ where: { id: job.id } });
    logger.info('job.done', { jobId: job.id, type: job.type, attempts: job.attempts + 1 });
  } catch (err) {
    await recordFailure(job, entry, err);
  }
}

async function recordFailure(job, entry, err) {
  const attempts = job.attempts + 1;
  const dead = err?.retryable === false || attempts >= (entry?.maxAttempts ?? MAX_ATTEMPTS);
  const lastError = String(err?.message ?? err).slice(0, MAX_ERROR_LENGTH);
  const nextRunAt = new Date(Date.now() + backoffMs(attempts));

  await prisma.jobQueue.update({
    where: { id: job.id },
    data: {
      // Dead letters are pinned at MAX_ATTEMPTS so claimBatch skips them.
      attempts: dead ? Math.max(attempts, MAX_ATTEMPTS) : attempts,
      lastError,
      lockedAt: null,
      nextRunAt,
    },
  });

  if (!dead) {
    logger.warn('job.retry', { jobId: job.id, type: job.type, attempts, nextRunAt, lastError });
    return;
  }

  logger.error('job.dead', { jobId: job.id, type: job.type, attempts, lastError });
  if (entry?.onDead) {
    try {
      await entry.onDead(job.payload, err);
    } catch (hookErr) {
      logger.error('job.on_dead.failed', { jobId: job.id, type: job.type, message: hookErr.message });
    }
  }
}

let timer = null;
let inflight = null;
let stopping = false;

/** Claim and run one batch of due jobs as SERVICE. Exposed for tests/scripts. */
export function runDueJobs() {
  return runWithRlsContext({ role: 'SERVICE' }, async () => {
    const jobs = await claimBatch(new Date());
    for (let i = 0; i < jobs.length; i += 1) {
      if (stopping) {
        // Hand unstarted jobs back instead of waiting out LOCK_TIMEOUT_MS.
        const rest = jobs.slice(i).map((job) => job.id);
        await prisma.jobQueue.updateMany({ where: { id: { in: rest } }, data: { lockedAt: null } });
        break;
      }
      await runJob(jobs[i]);
    }
    return jobs.length;
  });
}

export function startJobPoller({ intervalMs = POLL_INTERVAL_MS } = {}) {
  if (timer) return;
  stopping = false;
  timer = setInterval(() => {
    if (inflight || stopping) return;
    inflight = runDueJobs()
      .catch((err) => logger.error('job.poll.failed', { message: err.message }))
      .finally(() => {
        inflight = null;
      });
  }, intervalMs);
  logger.info('job.poller.started', { intervalMs, handlers: [...handlers.keys()] });
}

/** Stop polling and wait for the job currently running (if any) to finish. */
export async function stopJobPoller() {
  stopping = true;
  if (timer) clearInterval(timer);
  timer = null;
  if (inflight) await inflight;
  logger.info('job.poller.stopped');
}

export default {
  enqueue,
  registerJobHandler,
  runDueJobs,
  startJobPoller,
  stopJobPoller,
  backoffMs,
  MAX_ATTEMPTS,
};
