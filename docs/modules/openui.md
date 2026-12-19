# Модуль openui

- Владелец: naezo (см. OWNERS)
- Пути: src/modules/openui/, tests/openui/, spec/
- Контракты: нет
- Связанные ADR: ADR-0005 (зависимость `@openuidev/lang-core`)

## Назначение

Библиотека OpenUI Lang CallGrid, промпт, runtime-хост и аллокатор плиток (SPEC §5.5–5.7).

## Публичный API

Пока нет (спайк S5). Прототип библиотеки — `tests/openui/library.ts`.

## Зависит от

`@openuidev/lang-core` 1.3.1 (+ peer `zod` ^4). React не нужен.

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
- Телеметрия postinstall: `OPENUI_TELEMETRY_DISABLED=1`.
- `zod` — peer-зависимость, её нужно добавить в deps.allow вместе с lang-core (ADR-0005).
