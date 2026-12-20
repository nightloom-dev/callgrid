// lib-jitsi-meet config from the host. meet.jit.si has its own XMPP domain; otherwise docker-jitsi-meet (local stand, VM from deploy/vm):
// the XMPP domain is internal (meet.jitsi) and does not depend on the public host.
// `?room=` is required on the stand too: Prosody uses it to find the room for the polls component (without it: "No main room found").
export function jitsiConfig(url: string, room: string) {
  const { hostname, host, protocol } = new URL(url);
  const serviceUrl = `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/xmpp-websocket?room=${encodeURIComponent(room)}`;
  if (hostname === 'meet.jit.si') return { domain: hostname, muc: `conference.${hostname}`, serviceUrl };
  return { domain: 'meet.jitsi', muc: 'muc.meet.jitsi', serviceUrl };
}
