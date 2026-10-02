import { z } from 'zod/v4';

import { logger } from '../../../config/logger.js';

const TIMEOUT_MS = 60_000;
const MAX_COMPLETION_TOKENS = 4096;
// Bad key, no credits, unknown model, wrong URL: retrying will not help.
const PERMANENT_STATUSES = new Set([401, 402, 403, 404]);

/**
 * Any OpenAI-style `POST {baseUrl}/chat/completions` API with function
 * calling: Groq, OpenAI, OpenRouter, Gemini's OpenAI endpoint, Ollama, ...
 * Runs the tool loop itself (these APIs have no server-side runner).
 */
export function createOpenAiCompatibleProvider({ name, apiKey, model, baseUrl, maxIterations, fetchImpl = fetch }) {
  async function complete(body) {
    const res = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      // Provider error bodies carry no farmer content; keep them short in logs.
      const detail = (await res.text().catch(() => '')).slice(0, 500);
      const err = new Error(`${name} chat/completions failed: HTTP ${res.status} ${detail}`);
      if (PERMANENT_STATUSES.has(res.status)) err.retryable = false;
      throw err;
    }
    return res.json();
  }

  return {
    name,
    model,
    async reply({ conversationId, system, catalog, tools, messages }) {
      const byName = new Map(tools.map((tool) => [tool.name, tool]));
      const toolDefs = tools.map((tool) => {
        const { $schema, ...parameters } = z.toJSONSchema(tool.inputSchema);
        return { type: 'function', function: { name: tool.name, description: tool.description, parameters } };
      });
      const thread = [{ role: 'system', content: `${system}\n\n${catalog}` }, ...messages];

      const totals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 };
      let finishReason = null;
      let text = '';
      let turn = 0;
      try {
        while (turn < maxIterations) {
          turn += 1;
          const data = await complete({
            model,
            messages: thread,
            tools: toolDefs,
            tool_choice: 'auto',
            max_completion_tokens: MAX_COMPLETION_TOKENS,
          });
          const entry = logUsage(conversationId, turn, name, data);
          for (const key of Object.keys(totals)) totals[key] += entry[key];

          const choice = data.choices?.[0] ?? {};
          const message = choice.message ?? {};
          finishReason = choice.finish_reason ?? null;
          const calls = message.tool_calls ?? [];
          if (!calls.length) {
            text = String(message.content ?? '').trim();
            break;
          }

          thread.push({ role: 'assistant', content: message.content ?? null, tool_calls: calls });
          for (const call of calls) {
            thread.push({
              role: 'tool',
              tool_call_id: call.id,
              content: await runTool(byName.get(call.function?.name), call.function?.arguments),
            });
          }
        }
      } finally {
        logger.info('ai.usage.total', { conversationId, provider: name, model, turns: turn, ...totals });
      }

      return {
        text,
        stopReason: text ? finishReason : (finishReason ?? 'max_iterations'),
        refused: finishReason === 'content_filter',
      };
    },
  };
}

/** Tool errors go back to the model as text so it can recover or hand off. */
async function runTool(tool, rawArgs) {
  if (!tool) return 'Error: unknown tool.';
  let args;
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {};
  } catch {
    return 'Error: tool arguments were not valid JSON.';
  }
  const parsed = tool.inputSchema.safeParse(args ?? {});
  if (!parsed.success) return `Error: invalid arguments - ${parsed.error.message}`;
  try {
    return String(await tool.run(parsed.data));
  } catch (err) {
    logger.warn('ai.tool.failed', { tool: tool.name, error: err.message });
    return 'Error: the tool failed. Continue without it or hand off to a human.';
  }
}

/** Token counts only - no message content, no phone numbers. */
function logUsage(conversationId, turn, provider, data) {
  const usage = data.usage ?? {};
  const entry = {
    conversationId,
    turn,
    provider,
    model: data.model,
    stopReason: data.choices?.[0]?.finish_reason ?? null,
    inputTokens: usage.prompt_tokens ?? 0,
    outputTokens: usage.completion_tokens ?? 0,
    cacheReadTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
  };
  logger.info('ai.usage', entry);
  return entry;
}
