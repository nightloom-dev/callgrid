import { describe, expect, it } from 'vitest';
import { jitsiConfig } from '../../src/modules/engine/jitsi-config.ts';

describe('jitsiConfig', () => {
  it('meet.jit.si: muc conference.<host>, wss with room', () => {
    expect(jitsiConfig('https://meet.jit.si', 'a b')).toEqual({
      domain: 'meet.jit.si',
      muc: 'conference.meet.jit.si',
      serviceUrl: 'wss://meet.jit.si/xmpp-websocket?room=a%20b',
    });
  });
  it('VM (docker-jitsi-meet behind a public domain): XMPP domain meet.jitsi, wss to the public host', () => {
    expect(jitsiConfig('https://1-2-3-4.sslip.io', 'r')).toEqual({ domain: 'meet.jitsi', muc: 'muc.meet.jitsi', serviceUrl: 'wss://1-2-3-4.sslip.io/xmpp-websocket?room=r' });
  });
  it('localhost: local dev stand', () => {
    expect(jitsiConfig('http://localhost:8000', 'r')).toEqual({ domain: 'meet.jitsi', muc: 'muc.meet.jitsi', serviceUrl: 'ws://localhost:8000/xmpp-websocket?room=r' });
  });
});
