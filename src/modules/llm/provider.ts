// LLM-провайдер: стрим текста. Реальный — Anthropic SDK, в тестах — replay записи (fixtures/llm/*.jsonl).
import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'node:fs';

interface LlmRequest {
  system: string;
  user: string;
  model?: string;
  /** JSON Schema для structured outputs (`output_config.format`) */
  schema?: object;
  maxTokens?: number;
  /** Токены запроса (вход+выход) по завершении стрима; фейки не зовут. */
  onUsage?(tokens: number): void;
}

export interface LlmProvider {
  stream(req: LlmRequest): AsyncIterable<string>;
}

const MODEL_FAST = process.env.LLM_MODEL_FAST ?? 'claude-haiku-5-5';

// Haiku — мышление выключено; Sonnet 5.5 — `between_tools` (research §1)
// на Sonnet 5.5 «мышление выключено» = between_tools; disabled даёт 400 (7ab.14)
const thinkingFor = (model: string) => (model.includes('sonnet') ? { type: 'between_tools' } : { type: 'disabled' });

export function anthropicProvider(apiKey: string): LlmProvider {
  const client = new Anthropic({ apiKey });
  return {
    async *stream({ system, user, model = MODEL_FAST, schema, maxTokens = 1000, onUsage }) {
      const params = {
        model,
        max_tokens: maxTokens,
        thinking: thinkingFor(model),
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: user }],
        ...(schema && { output_config: { format: { type: 'json_schema', schema } } }),
      };
      // thinking/output_config новее типов SDK — параметры проверяет API
      const events = client.messages.stream(params as unknown as Anthropic.MessageStreamParams);
      for await (const ev of events) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') yield ev.delta.text;
      }
      if (onUsage) { const u = (await events.finalMessage()).usage; onUsage(u.input_tokens + u.output_tokens); }
    },
  };
}

/** Запись стрима: по строке `{t, chunk}` на дельту, t — мс от начала запроса. */
export async function recordStream(src: AsyncIterable<string>): Promise<string> {
  const t0 = performance.now();
  let out = '';
  for await (const chunk of src) out += JSON.stringify({ t: Math.round(performance.now() - t0), chunk }) + '\n';
  return out;
}

/** Провайдер из записи; отвечает записанными чанками, без сети. */
export function replayProvider(jsonl: string): LlmProvider {
  const chunks = jsonl.split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { chunk: string }).chunk);
  return {
    async *stream() {
      yield* chunks;
    },
  };
}

export const replayFile = (path: string) => replayProvider(readFileSync(path, 'utf8'));
