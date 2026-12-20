// Loads a script into the page (lib-jitsi-meet from the Jitsi server, R-24).
export const loadScript = (src: string): Promise<void> => new Promise<void>((ok, fail) => {
  const s = Object.assign(document.createElement('script'), { src, onload: () => ok(), onerror: () => fail(new Error(`load ${src}`)) });
  document.head.append(s);
});
