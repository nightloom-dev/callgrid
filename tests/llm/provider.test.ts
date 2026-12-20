import { describe, expect, it, vi } from 'vitest';

// Граница — SDK: подменяем его стрим, а usage-путь anthropicProvider (finalMessage().usage) настоящий.
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      stream: () => ({
        async *[Symbol.asyncIterator]() {
          yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'при' } };
          yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'вет' } };
        },
        finalMessage: async () => ({ usage: { input_tokens: 120, output_tokens: 30 } }),
      }),
    };
  },
}));

const { anthropicProvider } = await import('../../src/modules/llm/provider.ts');

describe('anthropicProvider.onUsage', () => {
  it('после стрима отдаёт вход+выход из finalMessage().usage', async () => {
    const seen: number[] = [];
    let text = '';
    for await (const c of anthropicProvider('k').stream({ system: 's', user: 'u', onUsage: (n) => seen.push(n) })) text += c;
    expect(text).toBe('привет');
    expect(seen).toEqual([150]);
  });

  it('без onUsage стрим работает', async () => {
    let text = '';
    for await (const c of anthropicProvider('k').stream({ system: 's', user: 'u' })) text += c;
    expect(text).toBe('привет');
  });
});
