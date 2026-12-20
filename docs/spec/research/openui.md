# Research: OpenUI Lang 1.0 and `@openuidev/lang-core` for CallGrid

Sources: `sources/research/openui/{language,prompt,overview}.md`, `openui-docs-full.txt` (grep), notes from the team's previous
project `openui-rive/docs/architecture/contracts/{lang-core,llm}.md` (verified by its unit tests on
lang-core 1.3). Section references — `language.md §N`, `prompt.md §N`.

## 1. What CallGrid needs from the spec

| Feature | Where in the spec | How we use it |
| --- | --- | --- |
| Streaming: a valid render after every chunk, completed statements do not change, the pending tail is closed implicitly | language.md §4 | a tile joins the call as soon as its statement appears in the tree; props are filled in chunk by chunk |
| Hoisting: forward references are allowed; an unresolved array element is dropped | §2.3, §4 item 5 | `root = Call([bars, sony, …])` as the first line — the tile slots are known right away, they join as they get defined |
| `$state`: flat store, `$var` is reactive, defaults do not overwrite user values | §5.1 | `$reddit`, `$vibe`, `$kicked`: Mute/Poll/Kick write to the store → recompute without the LLM |
| Two-way binding (`$binding<T>` prop) | §5.2, prompt.md §2.3 | `FilterToggle(..., $reddit)`, `Poll(..., $vibe)` |
| Built-in functions `@Filter/@Sort/@Count/@Sum/@Avg/@Max/@Min/@First/@Round/@Each` | §3.4–3.5 | filters by category (B), sorting, totals |
| Custom functions (pure, synchronous) | §3.6, prompt.md §2.5 | `@Rank`, `@Without` (SPEC §5.5) |
| `Query(tool, args, defaults)` — runs after the end of the stream, again when a `$var` in args changes; defaults until the response | §6.1 | Monid data by capabilities; the tool provider waits for Admit |
| `Mutation` — only via `@Run` from a component action | §6.2 | not used (CONFLICTS R-7) |
| `@ToAssistant(message, context)` → `continue_conversation` event | §6.3, prompt.md §6.3 | 🔥 and private chat to a tile → next turn (P1) |
| Incremental editing: patch by names, `name = null` deletes, whatever is unreachable from `root` is deleted | §7, prompt.md §6.4 | Kick → local patch `card = null` (no LLM); a follow-up request → a patch from the model |
| Duplicate names: the last one wins; pending does not overwrite completed | §2.4 | the patch stream is drawn as `program + "\n" + patchSoFar`, at the end — `mergeStatements` |
| Errors are shown only after the end of the stream | §4, §8 | an unknown component/error does not crash the call; the Switchboard shows an error counter |

## 2. lang-core API (verified in openui-rive)

- Parser: `createStreamingParser(schema, root)`, `p.push(chunk, isLast)`, `p.getResult()` → `ParseResult {root,
  meta{incomplete, unresolved, orphaned, statementCount, errors}, stateDeclarations, queryStatements,
  mutationStatements}`; `ElementNode {typeName, props, partial, statementId?, componentId?}`.
- Keys: the element of a top-level statement has `statementId` = the name; an inline one has only `componentId =
  "<statement>.<n>"`, where n is a running traversal counter (it shifts when a sibling drops out!) → tile key:
  `props.id ?? statementId ?? componentId` (SPEC §5.7).
- Framework-free runtime: `createRendererRuntime({library, toolProvider, callbacks})` from
  `@openuidev/lang-core/runtime`; loop `rt.render(text, streaming)` → `mount()` / `commit()` → `{view, tree}`;
  `rt.subscribe(cb)` — changes to the store and to Query results. `view.store` (`get/set`), `view.triggerAction(...)`,
  `resolveStateField(...)` for bindings.
- A Library-like object without zod works: the runtime reads `root`, `toJSONSchema()`, the `components` keys,
  `components[n].props.shape[key]`, `functions[n].fn`. But lang-core itself pulls in `zod/v4` (peer) — it will end up in the bundle.
- `mergeStatements(existing, patch, rootId?) → string`; `generateSystemPrompt({library: LibrarySpec,
  promptOptions: {tools, toolCalls, bindings, editMode, additionalRules, examples}})`.
- `ToolSpec {name, description, inputSchema, outputSchema}` — the list of tools for the prompt (Query by name).
- lang-core's postinstall sends telemetry (PostHog); disable with `OPENUI_TELEMETRY_DISABLED=1` or `DO_NOT_TRACK=1`.

## 3. Our own library without React (open → spike S5)

- `createLibrary`/`defineComponent` are documented in `@openuidev/react-lang` (and the angular/svelte/vue bindings),
  they require a framework component. The prompt needs a `LibrarySpec` (`{root, components:{Name:{signature, description}},
  schema}`, prompt.md §2).
- Options: (a) an export from lang-core, if there is a framework-free `createLibrary` — check `dist`; (b)
  `@openuidev/react-lang` + `react` only as a devDependency in the spec generation script, with stub components
  `() => null`; (c) LibrarySpec by hand + a parser test. Default (a) → (b).

## 4. Generation speed (openui-rive measurement, Sonnet 5.5, full prompt of 82 components)

TTFT 0.9–12.9 s (median 5.4 s), 80–120 tok/s, a screen in 7–20 s. Conclusion: a small library (≈12 components),
thinking off, prompt cache, Haiku 5.5 by default; we start UI generation while the person decides in the Lobby
(SPEC §8, §9).

## 5. How one tree is laid out into tiles

`root = Call([...])`; each element of the `Call` array is one call participant (≤7 + Switchboard). A `Poll` in the array is
not a tile but a native poll. A tile joins when its element appears in the tree; it leaves when the element is gone (deleted by a patch,
filtered by `$kicked`, a new domain). Details — SPEC §5.7.
