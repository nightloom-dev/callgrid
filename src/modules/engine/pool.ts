// Пул прогретых соединений view-ботов (SPEC §6.1): открываем заранее, берём по одному; упавшее или кончившееся — undefined.
// alive — не умерло ли соединение за время простоя (такое пропускаем и закрываем); closeAll — закрыть всё нетронутое.
export function createPool<T>(open: () => Promise<T>, size: number, close: (c: T) => unknown = () => undefined, alive: (c: T) => boolean = () => true): {
  take(): Promise<T | undefined>; closeAll(): Promise<void>;
} {
  const ready = Array.from({ length: size }, () => open().catch(() => undefined));
  const shut = async (p: Promise<T | undefined>): Promise<void> => { const c = await p; if (c !== undefined) await Promise.resolve(close(c)).catch(() => undefined); };
  return {
    async take() {
      for (let p = ready.shift(); p; p = ready.shift()) {
        const c = await p;
        if (c === undefined) continue; // упавшее при открытии — следующее
        if (alive(c)) return c;
        await shut(Promise.resolve(c));
      }
      return undefined;
    },
    async closeAll() { await Promise.all(ready.splice(0).map(shut)); },
  };
}
