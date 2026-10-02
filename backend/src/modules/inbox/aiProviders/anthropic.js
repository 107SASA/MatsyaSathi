import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';

import { logger } from '../../../config/logger.js';

/**
 * Anthropic Messages API via the SDK tool runner.
 *
 * Request layout for prompt caching (render order tools -> system -> messages):
 *   tools (fixed definitions) -> system prompt -> catalog [cache breakpoint]
 *   -> recent conversation (volatile, last).
 */
export function createAnthropicProvider({ apiKey, model, baseUrl, client, maxIterations }) {
  const sdk =
    client ?? new Anthropic({ apiKey, baseURL: baseUrl || undefined, timeout: 60_000, maxRetries: 2 });

  return {
    name: 'anthropic',
    model,
    async reply({ conversationId, system, catalog, tools, messages }) {
      const runner = sdk.beta.messages.toolRunner({
        model,
        max_tokens: 16000,
        max_iterations: maxIterations,
        // Refusals are retried server-side on Anthropic's recommended fallback model.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'low' },
        // Auto-cache the growing conversation across tool-loop iterations.
        cache_control: { type: 'ephemeral' },
        system: [
          { type: 'text', text: system },
          { type: 'text', text: catalog, cache_control: { type: 'ephemeral' } },
        ],
        tools: tools.map((tool) => betaZodTool(tool)),
        messages,
      });

      let final = null;
      const totals = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };
      let turn = 0;
      try {
        for await (const message of runner) {
          turn += 1;
          const entry = logUsage(conversationId, turn, message);
          for (const key of Object.keys(totals)) totals[key] += entry[key];
          final = message;
        }
      } catch (err) {
        // Bad key, no credits / billing, no model access: retrying will not help.
        if ([401, 402, 403, 404].includes(err?.status)) err.retryable = false;
        throw err;
      }
      logger.info('ai.usage.total', { conversationId, provider: 'anthropic', model, turns: turn, ...totals });

      return {
        text: textOf(final),
        stopReason: final?.stop_reason ?? null,
        refused: final?.stop_reason === 'refusal',
      };
    },
  };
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
    provider: 'anthropic',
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
