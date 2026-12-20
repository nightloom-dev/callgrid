// Конфиг lib-jitsi-meet из хоста. localhost — стенд U1 (docker-jitsi-meet), иначе публичный/VM-Jitsi по wss.
// `?room=` обязателен и на стенде: по нему Prosody находит комнату для компонента опросов (без него — «No main room found»).
export function jitsiConfig(url: string, room: string) {
  const { hostname, host } = new URL(url);
  const q = `?room=${encodeURIComponent(room)}`;
  if (hostname === 'localhost') return { domain: 'meet.jitsi', muc: 'muc.meet.jitsi', serviceUrl: `ws://localhost:8000/xmpp-websocket${q}` };
  return { domain: hostname, muc: `conference.${hostname}`, serviceUrl: `wss://${host}/xmpp-websocket${q}` };
}
