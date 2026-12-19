import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createJitsiAuth } from '../../src/modules/launcher/index.ts';

const auth = createJitsiAuth({ appId: 'callgrid', secret: 's3cret', domain: 'localhost', now: () => 1_000_000 });
const decode = (p: string) => JSON.parse(Buffer.from(p, 'base64url').toString());

describe('JitsiAuth.mint', () => {
  it('подписывает HS256 и кладёт claims room/moderator/exp', () => {
    const [h, p, sig] = auth.mint('cg-abc123', 'operator', 'Operator').split('.') as [string, string, string];
    expect(decode(h)).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(sig).toBe(createHmac('sha256', 's3cret').update(`${h}.${p}`).digest('base64url'));
    expect(decode(p)).toEqual({
      aud: 'callgrid',
      iss: 'callgrid',
      sub: 'localhost',
      room: 'cg-abc123',
      exp: 1000 + 900,
      context: { user: { name: 'Operator', moderator: true } },
    });
  });

  it('moderator: human/operator/view да, tool нет', () => {
    const mod = (r: 'human' | 'operator' | 'view' | 'tool') =>
      decode(auth.mint('r', r, 'n').split('.')[1]!).context.user.moderator;
    expect([mod('human'), mod('operator'), mod('view'), mod('tool')]).toEqual([true, true, true, false]);
  });
});
