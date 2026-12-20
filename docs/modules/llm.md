# Module llm

- Owner: naezo (see OWNERS)
- Paths: src/modules/llm/ tests/llm/ fixtures/llm/ src/modules/llm/record.ts
- Contracts: `planner.ts` (`Plan`, `parsePlan`)
- Related ADRs: ADR-0005 (`@anthropic-ai/sdk`)

## Purpose

The LLM provider and all model calls: planner, UI generation, args mapping and row extraction (SPEC §5.2,
§5.3, §5.6), fixture recording and replay.

## Public API

- `LlmProvider.stream({system, user, model?, schema?, maxTokens?, onUsage?})` returns text chunks (`provider.ts`).
  `anthropicProvider(key)`: `LLM_MODEL_FAST` (Haiku 5.5 by default), system prompt caching, `schema` →
  structured output; at the end of the stream it calls `onUsage(input + output)` from `finalMessage().usage` (the Switchboard
  token counter, kqg.56). `replayProvider(jsonl)`/`replayFile` and `recordStream` are for fixtures.
- `llmFromEnv(argv, env)` (`fake.ts`): `--fake-llm` → recordings in `fixtures/llm/` (forbidden in production), otherwise
  `ANTHROPIC_API_KEY`. Scenario B (probe[2]) runs on a recording made with the current prompt (`scenario-b-plan-2.jsonl`,
  `scenario-b-ui-2.jsonl`), place rows have `kind` from the poll options and Lisbon coordinates (hzf.18).
- The module reads `LLM_MODEL_FAST`, `LLM_MODEL_UI` (fallback plan R-17) from env itself; they are not in `.env.example`.
- `plan(llm, query, tileNames)` (`planner.ts`): one call with structured output, one retry on an invalid
  answer, the result is `Plan | null`.
- `mapArgs(llm, args, inputSchema)` and `extractRows(llm, cap, output, args?)` (`extract.ts`, A-12): mapArgs works
  without strict, rows without `evidence` are dropped. They are wired into lobby via `main.ts`. `collect` takes the JSON
  from the first `{` to the last `}`: prose around it does not break the answer (hzf.19); if it cannot be parsed, mapArgs → `null`,
  extractRows throws (the lobby goes to failover).
- `warmPlanner(llm)` (`planner.ts`): warms up the connection and the structured output schema at startup (not with `--fake-llm`).
- `generateUi(llm, UiRequest, maxTokens?)`/`uiPrompt` (`ui.ts`): stream of a program or patch; the system prompt
  comes as a string from openui via `main.ts`.
- `npm run record -- --probe | --plan [--system <file>]` (`record.ts`).

## Depends on

`@anthropic-ai/sdk`, `src/contracts`. It gets the UI system prompt as a string from openui (INV-6).

## Spike S6 (2026-12-19, AC-0.8)

`npm run record -- --probe` (`src/modules/llm/record.ts`, fetch to the Messages API with streaming, key from `.env`) runs 5 requests
(2 compare, 2 plan, 1 odd) per model; answers are in `fixtures/llm/probe.jsonl`. A draft prompt per §5.6 with
two examples, prompt caching. Validity: `root = Call([...])` is the first line, ≤ 7 tiles, compare has
`FilterToggle` with a `$` binding, no markdown.

| Model (thinking) | TTFT p50 | program p50 / max | valid |
| --- | --- | --- | --- |
| claude-haiku-5-5 (`disabled`) | 0.49 s | 1.45 / 1.96 s | 4/5 |
| claude-sonnet-5-5 (`between_tools` = thinking off) | 1.50 s | 3.56 / 4.03 s | 5/5 |

About "thinking off": on Sonnet 5.5 the API rejects `disabled` (400: "To turn thinking off on this model, send
`thinking: {type: 'between_tools'}`"), so `between_tools` is thinking turned off; the TTFT comparison is fair
(checked 2026-12-19, callgrid-7ab.14).

Conclusion: **Haiku 5.5 passes** (TTFT ≤ 2 s, program ≤ 10 s, 4/5). The only invalid one is the "odd" request: Haiku
answered with prose instead of a program; this is the planner's `domain: 'other'` case, and UI generation is not called for it.
Sonnet 5.5 is the fallback (also within limits; 5/5 at ×3 TTFT). The sample is small (n=5, one run): the prompt cache was not
warmed separately, validity is checked by a heuristic, not by the lang-core parser.
