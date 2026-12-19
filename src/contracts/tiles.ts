// Плитки: что brain присылает движку в tile.upsert (SPEC §4.1, каталог — §7).
// Изменение типов — ADR naezo и approve лида unwinned. Новое поле — сначала здесь, потом рендерер и парсер (protocol.ts).

export type TileKind = 'BarChart' | 'LineChart' | 'Donut' | 'Radar' | 'ComparisonCard' | 'MapView' | 'Itinerary'
  | 'FilterToggle' | 'VerdictBanner' | 'MonidSwitchboard' | 'Tool'; // 10 видов + служебная Tool

export type ToolState = 'knocking' | 'denied' | 'running' | 'done' | 'empty' | 'failed' | 'stopped' | 'blocked';

export interface TileSpec<K extends TileKind = TileKind> {
  key: string;          // стабильный ключ (§5.7); для инструмента до привязки — `tool:<toolId>`
  kind: K;
  props: TileProps[K];  // уже вычисленные значения; во время стрима — частичные (partial: true), недостающее — пустым
  partial: boolean;
  displayName: string;  // имя участника в Jitsi (≤ 40 символов)
  role: 'operator' | 'view' | 'tool';
  order: number;        // 0 — Switchboard, 1..7 — позиция в root, дальше — Tool-плитки до привязки
}

// Все строки — уже на языке показа; числа — сырые, форматирует Body.
export interface TileProps {
  BarChart: { title: string; labels: string[]; values: number[]; unit?: string; highlight?: string };
  LineChart: { title: string; labels: string[]; values: number[]; unit?: string; delta?: string };
  Donut: { title: string; labels: string[]; values: number[]; center?: string };
  Radar: { title: string; axes: string[]; series: { name: string; values: number[] }[] };
  ComparisonCard: { id: string; name: string; price?: number; currency?: string; score?: number;
    pros: string[]; cons: string[]; image?: string; badge?: string };
  MapView: { title: string; pins: { name: string; lat: number; lng: number; tag?: string }[]; route?: boolean };
  Itinerary: { title: string; steps: { time: string; title: string; detail?: string }[] };
  FilterToggle: { label: string; on: boolean; source?: string; speech?: string; speaking?: boolean };
  VerdictBanner: { headline: string; value: string; caption?: string };
  MonidSwitchboard: { mode: 'paid' | '$0-only'; capUsd: number; spentUsd: number;
    rows: { tool: string; capability: string; state: ToolState; priceUsd: number; costUsd?: number; ms?: number }[];
    ticker: string[];             // последние ≤ 3 строки программы OpenUI Lang
    llmTokensLastAction: number;  // 0 после локального пересчёта → «0 LLM tokens»
    status: string };             // «4 tools waiting in the lobby», «streaming UI…», «ready»
  Tool: { name: string; capability: string; priceUsd: number; p50Ms?: number; state: ToolState; badge?: string };
}
