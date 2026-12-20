// Pool of warm view-bot connections (SPEC §6.1): opened in advance, taken one at a time; failed or exhausted gives undefined.
// alive: whether the connection survived idling (dead ones are skipped and closed); closeAll: close everything untouched.
export function createPool<T>(open: () => Promise<T>, size: number, close: (c: T) => unknown = () => undefined, alive: (c: T) => boolean = () => true): {
  take(): Promise<T | undefined>; closeAll(): Promise<void>;
} {
  const ready = Array.from({ length: size }, () => open().catch(() => undefined));
  const shut = async (p: Promise<T | undefined>): Promise<void> => { const c = await p; if (c !== undefined) await Promise.resolve(close(c)).catch(() => undefined); };
  return {
    async take() {
      for (let p = ready.shift(); p; p = ready.shift()) {
        const c = await p;
        if (c === undefined) continue; // failed while opening: take the next one
        if (alive(c)) return c;
        await shut(Promise.resolve(c));
      }
      return undefined;
    },
    async closeAll() { await Promise.all(ready.splice(0).map(shut)); },
  };
}
