// Конфиг lib-jitsi-meet из хоста. meet.jit.si — свой XMPP-домен; иначе docker-jitsi-meet (стенд U1, VM из deploy/vm):
// XMPP-домен внутренний (meet.jitsi), от публичного хоста не зависит.
// `?room=` обязателен и на стенде: по нему Prosody находит комнату для компонента опросов (без него — «No main room found»).
export function jitsiConfig(url: string, room: string) {
  const { hostname, host, protocol } = new URL(url);
  const serviceUrl = `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/xmpp-websocket?room=${encodeURIComponent(room)}`;
  if (hostname === 'meet.jit.si') return { domain: hostname, muc: `conference.${hostname}`, serviceUrl };
  return { domain: 'meet.jitsi', muc: 'muc.meet.jitsi', serviceUrl };
}
