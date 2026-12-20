# Модуль openui

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/openui/, tests/openui/, spec/
- Контракты: нет
- Связанные ADR: ADR-0005 (зависимость `@openuidev/lang-core`)

## Назначение

Библиотека OpenUI Lang CallGrid, промпт, runtime-хост и аллокатор плиток (SPEC §5.5–5.7).

## Публичный API

- `library` (`library.ts`): `createLibrary` с root `Call`. В ней 9 видов плиток (без `MonidSwitchboard` и `Tool`:
  их props собирает brain, SPEC §5.7), нативный `Poll` и функции `@Rank` и `@Without`.
- `buildSystemPrompt(caps = CAPABILITIES, editMode?)` (`prompt.ts`): `generateSystemPrompt` + `RULES` +
  `COMPARE_EXAMPLE`/`PLAN_EXAMPLE`, `ToolSpec` только по выбранным способностям.
- `createHost({library, toolProvider?, emit, onTicker?, warn?})` (`host.ts`) возвращает `push(chunk)`, `end()`,
  `beginPatch()`, `newProgram()`, `bind(toolId, cap)`, `kick(key)`, `mute(key, muted)`, `answerPoll(key, option)`,
  `program`.
  Стрим lang-core → аллокатор (≤ 7 плиток, стабильные ключи) → `tile.upsert`/`tile.remove` с троттлом 100 мс.
  Mute и Poll — через `$state`, Kick — host-патч.
- `gen-spec.ts`: `node src/modules/openui/gen-spec.ts` пишет `spec/openui-library.json` (LibrarySpec + промпт).

`bind(toolId, capability)`: хост-плитка Query (§5.7: opinions → FilterToggle/Radar, prices → BarChart/LineChart,
weather → LineChart, places → MapView/Itinerary; через `dataSources`) → `tool.bind`, нет хоста → `undefined`
(brain ничего не шлёт, `tool.leave` — от лобби по done). Зовёт brain на `lobby.admitted` и после стрима
программы: хосты ищутся только при `!streaming`, поэтому bind приходит после конца стрима (callgrid-kqg.55).
Счётчик `llmTokensLastAction` ведёт brain (`SessionDeps.llmTokens`), в хосте его нет (kqg.61).

## Зависит от

`@openuidev/lang-core` 1.3.1 (+ peer `zod` ^4), `src/contracts`. React не нужен.

## Заметки для воркера

- Тип `Out` в `host.ts` и `CAPABILITIES` в `prompt.ts` повторяются в других модулях: callgrid-0fi.21.

## Спайк S5 (lang-core, AC-0.7) — итог: всё работает, запасной план не нужен

Тесты: `tests/openui/probe.test.ts` (регрессия). Версии: lang-core 1.3.1, zod 4.6.7.

| Пункт | Результат | Как |
| --- | --- | --- |
| LibrarySpec без React | работает | `createLibrary` / `defineComponent` / `defineFunction` экспортируются из `@openuidev/lang-core` (не react-lang); `component: null`. `library.toSpec()` → LibrarySpec, `library.toJSONSchema()` → схема парсера |
| `generateSystemPrompt` | работает | `{library: lib.toSpec(), promptOptions: {tools: ToolSpec[], toolCalls, bindings, additionalRules, examples}}`; в промпте сигнатуры, `$binding<boolean>`, `@Rank`, Query по ToolSpec, правила и примеры |
| Стрим compare по 20 символов | работает | `createStreamingParser(schema, 'Call')`, `push(chunk)`, `getResult().root`; первая плитка появляется ≤ 50 % текста; ключ `props.id ?? statementId ?? componentId` стабилен, ошибок нет |
| `mergeStatements(p, "sony = null")` | работает | убирает только sony; `bars/airpods/bose/…` остаются |
| Query + `toolProvider` | работает | `createRendererRuntime({library, toolProvider: () => ({prices: fn})})`; `mount()`, `render(text, false)`, `commit()`; до ответа — defaults, после резолва отложенного промиса сработал `rt.subscribe`, props пересчитаны |
| `@Rank`, `@Without` | работают | `defineFunction({name, params: z.object, fn})`; порядок ключей params = порядок аргументов |
| `store.set('$reddit', false)` | работает | `rt.render(...).view.store.set`; бары пересчитались (score 5 у всех, порядок по цене) |

Найденные API и подводные камни:

- Runtime: `@openuidev/lang-core/runtime` (`createRendererRuntime`, `reactive`). Без `mount()` + `commit()` Query не стартуют.
- `toolProvider` в `createRendererRuntime` — геттер `() => ({...})`, а не объект.
- Биндинг: `on: reactive(z.boolean())` (в промпте `$binding<boolean>`). **`reactive()` помечает свой
  аргумент на месте** — общий экземпляр `z.string()` для других props получит `$binding<string>` в сигнатурах. Для каждого
  биндинга создавать свежий `z.xxx()`.
- Плитки: `root.props.tiles` — массив `ElementNode`; неразрешённые ссылки выпадают из массива (hoisting).
- Телеметрия postinstall: `DO_NOT_TRACK=1` (выбор ADR-0005; `OPENUI_TELEMETRY_DISABLED=1` тоже работает).
