// Пул прогретых соединений view-ботов (SPEC §6.1): открываем заранее, берём по одному; упавшее или кончившееся — undefined.
export function createPool<T>(open: () => Promise<T>, size: number): { take(): Promise<T | undefined> } {
  const ready = Array.from({ length: size }, () => open().catch(() => undefined));
  return { take: async () => ready.shift() };
}
