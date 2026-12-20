import { describe, expect, it, vi } from 'vitest';

// The boundary is the SDK: we stub its stream, while anthropicProvider's usage path (finalMessage().usage) is real.
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      stream: () => ({
        async *[Symbol.asyncIterator]() {
          yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'hel' } };
          yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'lo' } };
        },
        finalMessage: async () => ({ usage: { input_tokens: 120, output_tokens: 30 } }),
      }),
    };
  },
}));

const { anthropicProvider } = await import('../../src/modules/llm/provider.ts');

describe('anthropicProvider.onUsage', () => {
  it('after the stream reports input+output from finalMessage().usage', async () => {
    const seen: number[] = [];
    let text = '';
    for await (const c of anthropicProvider('k').stream({ system: 's', user: 'u', onUsage: (n) => seen.push(n) })) text += c;
    expect(text).toBe('hello');
    expect(seen).toEqual([150]);
  });

  it('stream works without onUsage', async () => {
    let text = '';
    for await (const c of anthropicProvider('k').stream({ system: 's', user: 'u' })) text += c;
    expect(text).toBe('hello');
  });
});
