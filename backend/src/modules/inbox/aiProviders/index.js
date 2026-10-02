import { createAnthropicProvider } from './anthropic.js';
import { createOpenAiCompatibleProvider } from './openaiCompatible.js';

/**
 * Pick the model adapter for WHATSAPP_AI_PROVIDER. Every provider exposes
 * `reply({ conversationId, system, catalog, tools, messages })` ->
 * `{ text, stopReason, refused }`, where `tools` are
 * `{ name, description, inputSchema (zod/v4), run }` and `messages` are
 * alternating `{ role: 'user' | 'assistant', content: string }` turns.
 */
export function createAiProvider({ provider, apiKey, model, baseUrl }, { maxIterations }) {
  if (provider === 'anthropic') {
    return createAnthropicProvider({ apiKey, model, baseUrl, maxIterations });
  }
  return createOpenAiCompatibleProvider({ name: provider, apiKey, model, baseUrl, maxIterations });
}

export { createAnthropicProvider, createOpenAiCompatibleProvider };
