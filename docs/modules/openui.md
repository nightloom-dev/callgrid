# Module openui

- Owner: naezo (see OWNERS)
- Paths: src/modules/openui/, tests/openui/, spec/
- Contracts: none
- Related ADRs: ADR-0005 (dependency `@openuidev/lang-core`)

## Purpose

The CallGrid OpenUI Lang library, the prompt, the runtime host and the tile allocator (SPEC §5.5–5.7).

## Public API

- `library` (`library.ts`): `createLibrary` with root `Call`. It has 9 tile kinds (without `MonidSwitchboard` and `Tool`:
  brain builds their props, SPEC §5.7), the native `Poll` and the functions `@Rank` and `@Without`.
- `buildSystemPrompt(caps = CAPABILITIES, editMode?)` (`prompt.ts`): `generateSystemPrompt` + `RULES` +
  `COMPARE_EXAMPLE`/`PLAN_EXAMPLE`, `ToolSpec` only for the selected capabilities.
- `createHost({library, toolProvider?, emit, onTicker?, warn?})` (`host.ts`) returns `push(chunk)`, `end()`,
  `beginPatch()`, `newProgram()`, `bind(toolId, cap)`, `kick(key)`, `mute(key, muted)`, `answerPoll(key, option)`,
  `program`.
  lang-core stream → allocator (≤ 7 tiles, stable keys) → `tile.upsert`/`tile.remove` with a 100 ms throttle.
  Mute and Poll go through `$state`, Kick is a host patch.
- `gen-spec.ts`: `node src/modules/openui/gen-spec.ts` writes `spec/openui-library.json` (LibrarySpec + prompt).

`bind(toolId, capability)`: the Query host tile (§5.7: opinions → FilterToggle/Radar, prices → BarChart/LineChart,
weather → LineChart, places → MapView/Itinerary; via `dataSources`) → `tool.bind`, no host → `undefined`
(brain sends nothing, `tool.leave` comes from the lobby on done). brain calls it on `lobby.admitted` and after the program
stream: hosts are looked up only when `!streaming`, so bind comes after the stream ends (callgrid-kqg.55).
The `llmTokensLastAction` counter is kept by brain (`SessionDeps.llmTokens`), the host does not have it (kqg.61).

## Depends on

`@openuidev/lang-core` 1.3.1 (+ peer `zod` ^4), `src/contracts`. React is not needed.

## Notes for the worker

- The `Out` type in `host.ts` and `CAPABILITIES` in `prompt.ts` are repeated in other modules: callgrid-0fi.21.

## Spike S5 (lang-core, AC-0.7): result: everything works, no fallback plan needed

Tests: `tests/openui/probe.test.ts` (regression). Versions: lang-core 1.3.1, zod 4.6.7.

| Item | Result | How |
| --- | --- | --- |
| LibrarySpec without React | works | `createLibrary` / `defineComponent` / `defineFunction` are exported from `@openuidev/lang-core` (not react-lang); `component: null`. `library.toSpec()` → LibrarySpec, `library.toJSONSchema()` → parser schema |
| `generateSystemPrompt` | works | `{library: lib.toSpec(), promptOptions: {tools: ToolSpec[], toolCalls, bindings, additionalRules, examples}}`; the prompt has signatures, `$binding<boolean>`, `@Rank`, Query by ToolSpec, rules and examples |
| compare stream in 20-character chunks | works | `createStreamingParser(schema, 'Call')`, `push(chunk)`, `getResult().root`; the first tile appears at ≤ 50 % of the text; the key `props.id ?? statementId ?? componentId` is stable, no errors |
| `mergeStatements(p, "sony = null")` | works | removes only sony; `bars/airpods/bose/…` stay |
| Query + `toolProvider` | works | `createRendererRuntime({library, toolProvider: () => ({prices: fn})})`; `mount()`, `render(text, false)`, `commit()`; before the answer: defaults; after the deferred promise resolved, `rt.subscribe` fired and props were recomputed |
| `@Rank`, `@Without` | work | `defineFunction({name, params: z.object, fn})`; the order of params keys = the order of arguments |
| `store.set('$reddit', false)` | works | `rt.render(...).view.store.set`; the bars were recomputed (score 5 for all, ordered by price) |

APIs found and pitfalls:

- Runtime: `@openuidev/lang-core/runtime` (`createRendererRuntime`, `reactive`). Without `mount()` + `commit()` Queries do not start.
- `toolProvider` in `createRendererRuntime` is a getter `() => ({...})`, not an object.
- Binding: `on: reactive(z.boolean())` (in the prompt `$binding<boolean>`). **`reactive()` marks its
  argument in place**: a shared `z.string()` instance for other props will get `$binding<string>` in the signatures. Create a fresh
  `z.xxx()` for each binding.
- Tiles: `root.props.tiles` is an array of `ElementNode`; unresolved references drop out of the array (hoisting).
- postinstall telemetry: `DO_NOT_TRACK=1` (the ADR-0005 choice; `OPENUI_TELEMETRY_DISABLED=1` also works).
