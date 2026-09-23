import { randomUUID } from 'node:crypto';

import { logger } from '../config/logger.js';

/**
 * Sliding-window counter for express-rate-limit.
 *
 * In-process default: timestamps in a Map (single instance).
 * When Upstash Redis REST credentials are configured, uses a ZSET so the
 * window is shared across instances (`ZREMRANGEBYSCORE` + `ZADD` + `ZCARD`).
 */
export class SlidingWindowStore {
  /**
   * @param {{ prefix?: string, url?: string, token?: string }} [opts]
   */
  constructor({ prefix = 'rl:', url = '', token = '' } = {}) {
    this.prefix = prefix;
    this.windowMs = 60_000;
    this.hits = new Map();
    this.url = url.replace(/\/+$/, '');
    this.token = token;
    this.localKeys = !this.remote;
  }

  get remote() {
    return Boolean(this.url && this.token);
  }

  init(options) {
    if (options?.windowMs) this.windowMs = options.windowMs;
  }

  #key(key) {
    return `${this.prefix}${key}`;
  }

  #prune(key, now) {
    const cutoff = now - this.windowMs;
    const current = this.hits.get(key) ?? [];
    const next = current.filter((ts) => ts > cutoff);
    if (next.length) this.hits.set(key, next);
    else this.hits.delete(key);
    return next;
  }

  async increment(key) {
    if (this.remote) return this.#upstashIncr(this.#key(key));

    const now = Date.now();
    const hits = this.#prune(this.#key(key), now);
    hits.push(now);
    this.hits.set(this.#key(key), hits);
    return {
      totalHits: hits.length,
      resetTime: new Date(hits[0] + this.windowMs),
    };
  }

  async decrement(key) {
    if (this.remote) {
      await this.#upstashCommand(['ZPOPMAX', this.#key(key)]);
      return;
    }
    const hits = this.hits.get(this.#key(key));
    if (hits?.length) hits.pop();
  }

  async resetKey(key) {
    if (this.remote) {
      await this.#upstashCommand(['DEL', this.#key(key)]);
      return;
    }
    this.hits.delete(this.#key(key));
  }

  async #upstashIncr(key) {
    const now = Date.now();
    const windowStart = now - this.windowMs;
    const member = `${now}-${randomUUID()}`;
    const results = await this.#upstashPipeline([
      ['ZREMRANGEBYSCORE', key, '0', String(windowStart)],
      ['ZADD', key, String(now), member],
      ['ZCARD', key],
      ['PEXPIRE', key, String(this.windowMs)],
    ]);
    const totalHits = Number(results[2]?.result ?? results[2] ?? 0);
    return {
      totalHits,
      resetTime: new Date(now + this.windowMs),
    };
  }

  async #upstashCommand(command) {
    const results = await this.#upstashPipeline([command]);
    return results[0];
  }

  async #upstashPipeline(commands) {
    let res;
    try {
      res = await fetch(`${this.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(commands),
      });
    } catch (err) {
      logger.error('ratelimit.upstash_network', { err: err.message });
      throw err;
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      logger.error('ratelimit.upstash_http', { status: res.status, body: body.slice(0, 200) });
      throw new Error(`Upstash rate-limit store HTTP ${res.status}`);
    }
    return res.json();
  }
}

export default SlidingWindowStore;
