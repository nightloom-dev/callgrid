// Spend cap and limits (SPEC §5.4): session, UTC day, $0-only mode (Mute Switchboard), hint and LLM counters.
export type Limits = {
  sessionCapUsd: number; globalDailyCapUsd: number; perRunMaxUsd: number;
  maxPrompts: number; maxLlmCalls: number; globalDailyLlmCalls: number;
};
export const DEFAULT_LIMITS: Limits = {
  sessionCapUsd: 0.03, globalDailyCapUsd: 3, perRunMaxUsd: 0.01, maxPrompts: 8, maxLlmCalls: 40, globalDailyLlmCalls: 2000,
};

/** Reads env (names from the §5.4 table); garbage → default value. */
export function limitsFromEnv(env: Record<string, string | undefined> = process.env): Limits {
  const n = (k: string, d: number) => { const v = Number(env[k]); return env[k] !== undefined && env[k] !== '' && Number.isFinite(v) && v >= 0 ? v : d; };
  const d = DEFAULT_LIMITS;
  return {
    sessionCapUsd: n('SESSION_CAP_USD', d.sessionCapUsd), globalDailyCapUsd: n('GLOBAL_DAILY_CAP_USD', d.globalDailyCapUsd),
    perRunMaxUsd: n('PER_RUN_MAX_USD', d.perRunMaxUsd), maxPrompts: n('MAX_PROMPTS_PER_SESSION', d.maxPrompts),
    maxLlmCalls: n('MAX_LLM_CALLS_PER_SESSION', d.maxLlmCalls), globalDailyLlmCalls: n('GLOBAL_DAILY_LLM_CALLS', d.globalDailyLlmCalls),
  };
}

/** Shared per process: spend and LLM calls per UTC day. */
export function createDaily(now: () => number = Date.now) {
  let day = '', usd = 0, llm = 0, held = 0; // held is not reset when the day rolls over: the run is still going
  const roll = () => { const d = new Date(now()).toISOString().slice(0, 10); if (d !== day) { day = d; usd = 0; llm = 0; } };
  return {
    usd: () => (roll(), usd), held: () => held, hold: (v: number) => { held += v; }, release: (v: number) => { held = Math.max(0, held - v); }, llm: () => (roll(), llm),
    addUsd: (v: number) => { roll(); usd += v; }, addLlm: () => { roll(); llm++; },
  };
}
export type Daily = ReturnType<typeof createDaily>;

export function createSpend(limits: Limits, daily: Daily) {
  let spent = 0, held = 0, muted = false, llm = 0;
  const dailyHit = () => daily.usd() + daily.held() >= limits.globalDailyCapUsd;
  const mode = (): 'paid' | '$0-only' => (muted || dailyHit() ? '$0-only' : 'paid');
  return {
    limits, mode, spent: () => spent, held: () => held,
    /** Switchboard Mute/Unmute; unmute does not lift the global cap, mode() accounts for it. */
    setMuted(m: boolean) { muted = m; },
    /** Before a run: spent + held + estimate ≤ cap; in $0-only, free only. */
    canSpend(est: number): boolean {
      if (est <= 0) return true;
      return mode() === 'paid' && est <= limits.perRunMaxUsd && spent + held + est <= limits.sessionCapUsd
        && daily.usd() + daily.held() + est <= limits.globalDailyCapUsd;
    },
    hold(est: number) { held += est; daily.hold(est); },
    /** After a run: release the hold, record the actual cost.value. */
    settle(est: number, cost: number) { const r = Math.min(est, held); held -= r; daily.release(r); spent += cost; daily.addUsd(cost); },
    /** Before an LLM call; false → skip the call. */
    llmCall(): boolean {
      if (llm >= limits.maxLlmCalls || daily.llm() >= limits.globalDailyLlmCalls) return false;
      llm++; daily.addLlm(); return true;
    },
    /** TTS is off in $0-only (the line goes out as a subtitle). */
    ttsAllowed: () => mode() === 'paid',
    /** For the MonidSwitchboard tile. */
    board: () => ({ mode: mode(), capUsd: limits.sessionCapUsd, spentUsd: spent }),
  };
}
