// Конфиг lib-jitsi-meet из хоста. localhost — стенд U1 (docker-jitsi-meet), иначе публичный/VM-Jitsi по wss.
export function jitsiConfig(url: string, room: string) {
  const { hostname, host } = new URL(url);
  if (hostname === 'localhost') return { domain: 'meet.jitsi', muc: 'muc.meet.jitsi', serviceUrl: 'ws://localhost:8000/xmpp-websocket' };
  return { domain: hostname, muc: `conference.${hostname}`, serviceUrl: `wss://${host}/xmpp-websocket?room=${encodeURIComponent(room)}` };
}
