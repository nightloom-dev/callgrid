// Tiles: what brain sends the engine in tile.upsert (SPEC §4.1, catalog in §7).
// Type changes: ADR by naezo and approval by the unwinned lead. A new field goes here first, then the renderer and the parser (protocol.ts).

export type TileKind = 'BarChart' | 'LineChart' | 'Donut' | 'Radar' | 'ComparisonCard' | 'MapView' | 'Itinerary'
  | 'FilterToggle' | 'VerdictBanner' | 'MonidSwitchboard' | 'Tool'; // 10 kinds + the service Tool

export type ToolState = 'knocking' | 'denied' | 'running' | 'done' | 'empty' | 'failed' | 'stopped' | 'blocked';

export interface TileSpec<K extends TileKind = TileKind> {
  key: string;          // stable key (§5.7); for a tool before binding: `tool:<toolId>`
  kind: K;
  props: TileProps[K];  // already computed values; partial during the stream (partial: true), missing ones empty
  partial: boolean;
  displayName: string;  // participant name in Jitsi (≤ 40 chars)
  role: 'operator' | 'view' | 'tool';
  order: number;        // 0: Switchboard, 1..7: position in root, then Tool tiles before binding
}

// All strings are already in the display language; numbers are raw, Body formats them.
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
    ticker: string[];             // last ≤ 3 lines of the OpenUI Lang program
    llmTokensLastAction: number;  // 0 after a local recompute → "0 LLM tokens"
    status: string };             // «4 tools waiting in the lobby», «streaming UI…», «ready»
  Tool: { name: string; capability: string; priceUsd: number; p50Ms?: number; state: ToolState; badge?: string };
}
