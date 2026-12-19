// Spend cap и лимиты (SPEC §5.4): сессия, сутки UTC, режим $0-only (Mute Switchboard), счётчики подсказок и LLM.
export type Limits = {
  sessionCapUsd: number; globalDailyCapUsd: number; perRunMaxUsd: number;
  maxPrompts: number; maxLlmCalls: number; globalDailyLlmCalls: number;
};
export const DEFAULT_LIMITS: Limits = {
  sessionCapUsd: 0.03, globalDailyCapUsd: 3, perRunMaxUsd: 0.01, maxPrompts: 8, maxLlmCalls: 40, globalDailyLlmCalls: 2000,
};

/** Читает env (имена из таблицы §5.4); мусор → значение по умолчанию. */
export function limitsFromEnv(env: Record<string, string | undefined> = process.env): Limits {
  const n = (k: string, d: number) => { const v = Number(env[k]); return env[k] !== undefined && env[k] !== '' && Number.isFinite(v) && v >= 0 ? v : d; };
  const d = DEFAULT_LIMITS;
  return {
    sessionCapUsd: n('SESSION_CAP_USD', d.sessionCapUsd), globalDailyCapUsd: n('GLOBAL_DAILY_CAP_USD', d.globalDailyCapUsd),
    perRunMaxUsd: n('PER_RUN_MAX_USD', d.perRunMaxUsd), maxPrompts: n('MAX_PROMPTS_PER_SESSION', d.maxPrompts),
    maxLlmCalls: n('MAX_LLM_CALLS_PER_SESSION', d.maxLlmCalls), globalDailyLlmCalls: n('GLOBAL_DAILY_LLM_CALLS', d.globalDailyLlmCalls),
  };
}

/** Общий на процесс: траты и вызовы LLM за сутки UTC. */
export function createDaily(now: () => number = Date.now) {
  let day = '', usd = 0, llm = 0, held = 0; // held — не сбрасывается сменой суток: run ещё идёт
  const roll = () => { const d = new Date(now()).toISOString().slice(0, 10); if (d !== day) { day = d; usd = 0; llm = 0; } };
  return {
    usd: () => (roll(), usd), held: () => held, hold: (v: number) => { held += v; }, release: (v: number) => { held = Math.max(0, held - v); }, llm: () => (roll(), llm),
    addUsd: (v: number) => { roll(); usd += v; }, addLlm: () => { roll(); llm++; },
  };
}
export type Daily = ReturnType<typeof createDaily>;

export function createSpend(limits: Limits, daily: Daily) {
  let spent = 0, held = 0, muted = false, prompts = 0, llm = 0;
  const dailyHit = () => daily.usd() + daily.held() >= limits.globalDailyCapUsd;
  const mode = (): 'paid' | '$0-only' => (muted || dailyHit() ? '$0-only' : 'paid');
  return {
    limits, mode, spent: () => spent, held: () => held,
    /** Switchboard Mute/Unmute; unmute не снимает глобальный cap — его учтёт mode(). */
    setMuted(m: boolean) { muted = m; },
    /** Перед run: spent + held + estimate ≤ cap; в $0-only — только бесплатное. */
    canSpend(est: number): boolean {
      if (est <= 0) return true;
      return mode() === 'paid' && est <= limits.perRunMaxUsd && spent + held + est <= limits.sessionCapUsd
        && daily.usd() + daily.held() + est <= limits.globalDailyCapUsd;
    },
    hold(est: number) { held += est; daily.hold(est); },
    /** После run: снять холд, учесть фактический cost.value. */
    settle(est: number, cost: number) { const r = Math.min(est, held); held -= r; daily.release(r); spent += cost; daily.addUsd(cost); },
    /** Новая подсказка в чате; false → «session limit». */
    prompt: () => prompts < limits.maxPrompts && (prompts++, true),
    /** Перед вызовом LLM; false → вызов не делаем. */
    llmCall(): boolean {
      if (llm >= limits.maxLlmCalls || daily.llm() >= limits.globalDailyLlmCalls) return false;
      llm++; daily.addLlm(); return true;
    },
    /** TTS выключен в $0-only (реплика — субтитром). */
    ttsAllowed: () => mode() === 'paid',
    /** Для плитки MonidSwitchboard. */
    board: () => ({ mode: mode(), capUsd: limits.sessionCapUsd, spentUsd: spent }),
  };
}
