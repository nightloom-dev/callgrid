# Исследование: OpenUI Lang 1.0 и `@openuidev/lang-core` для CallGrid

Источники: `sources/research/openui/{language,prompt,overview}.md`, `openui-docs-full.txt` (grep), заметки прошлого
проекта команды `openui-rive/docs/architecture/contracts/{lang-core,llm}.md` (проверены их unit-тестами на
lang-core 1.3). Ссылки на разделы — `language.md §N`, `prompt.md §N`.

## 1. Что из спеки нужно CallGrid

| Фича | Где в спеке | Как используем |
| --- | --- | --- |
| Стриминг: валидный рендер после каждого чанка, завершённые statement'ы не меняются, pending-хвост закрывается неявно | language.md §4 | плитка входит в звонок, как только её statement появился в дереве; props дописываются по чанкам |
| Hoisting: ссылка вперёд разрешена; неразрешённый элемент массива выпадает | §2.3, §4 п.5 | `root = Call([bars, sony, …])` первой строкой — слоты-плитки известны сразу, входят по мере определения |
| `$state`: плоский store, `$var` реактивен, defaults не перетирают пользовательские значения | §5.1 | `$reddit`, `$vibe`, `$kicked`: Mute/Poll/Kick пишут в store → пересчёт без LLM |
| Two-way binding (`$binding<T>` prop) | §5.2, prompt.md §2.3 | `FilterToggle(..., $reddit)`, `Poll(..., $vibe)` |
| Встроенные функции `@Filter/@Sort/@Count/@Sum/@Avg/@Max/@Min/@First/@Round/@Each` | §3.4–3.5 | фильтры по категории (Б), сортировки, итоги |
| Кастомные функции (чистые, синхронные) | §3.6, prompt.md §2.5 | `@Rank`, `@Without` (SPEC §5.5) |
| `Query(tool, args, defaults)` — бежит после конца стрима, повторно при смене `$var` в args; до ответа — defaults | §6.1 | данные Monid по «способностям» (capabilities); провайдер инструментов ждёт Admit |
| `Mutation` — только через `@Run` из действия компонента | §6.2 | не используем (CONFLICTS R-7) |
| `@ToAssistant(message, context)` → событие `continue_conversation` | §6.3, prompt.md §6.3 | 🔥 и приватный чат плитке → следующий ход (P1) |
| Инкрементальное редактирование: патч по именам, `name = null` удаляет, недостижимое из `root` удаляется | §7, prompt.md §6.4 | Kick → локальный патч `card = null` (без LLM); уточняющий запрос → патч от модели |
| Дубли имён: побеждает последнее; pending не перетирает completed | §2.4 | стрим патча рисуем как `program + "\n" + patchSoFar`, по концу — `mergeStatements` |
| Ошибки показываются только после конца стрима | §4, §8 | неизвестный компонент/ошибка не роняют звонок, в Switchboard — счётчик ошибок |

## 2. API lang-core (проверено в openui-rive)

- Парсер: `createStreamingParser(schema, root)`, `p.push(chunk, isLast)`, `p.getResult()` → `ParseResult {root,
  meta{incomplete, unresolved, orphaned, statementCount, errors}, stateDeclarations, queryStatements,
  mutationStatements}`; `ElementNode {typeName, props, partial, statementId?, componentId?}`.
- Ключи: у элемента верхнеуровневого statement — `statementId` = имя; у inline — только `componentId =
  "<statement>.<n>"`, где n — сквозной счётчик обхода (сдвигается при выпадении соседа!) → ключ плитки:
  `props.id ?? statementId ?? componentId` (SPEC §5.7).
- Runtime без фреймворка: `createRendererRuntime({library, toolProvider, callbacks})` из
  `@openuidev/lang-core/runtime`; цикл `rt.render(text, streaming)` → `mount()` / `commit()` → `{view, tree}`;
  `rt.subscribe(cb)` — изменения store и результатов Query. `view.store` (`get/set`), `view.triggerAction(...)`,
  `resolveStateField(...)` для биндингов.
- Library-подобный объект без zod годится: runtime читает `root`, `toJSONSchema()`, ключи `components`,
  `components[n].props.shape[key]`, `functions[n].fn`. Но сам lang-core тянет `zod/v4` (peer) — в бандл попадёт.
- `mergeStatements(existing, patch, rootId?) → string`; `generateSystemPrompt({library: LibrarySpec,
  promptOptions: {tools, toolCalls, bindings, editMode, additionalRules, examples}})`.
- `ToolSpec {name, description, inputSchema, outputSchema}` — список инструментов для промпта (Query по имени).
- postinstall lang-core шлёт телеметрию (PostHog); отключение `OPENUI_TELEMETRY_DISABLED=1` или `DO_NOT_TRACK=1`.

## 3. Своя библиотека без React (открыто → спайк S5)

- `createLibrary`/`defineComponent` документированы в `@openuidev/react-lang` (и angular/svelte/vue биндингах),
  требуют фреймворк-компонент. Для промпта нужен `LibrarySpec` (`{root, components:{Имя:{signature, description}},
  schema}`, prompt.md §2).
- Варианты: (а) экспорт из lang-core, если есть framework-free `createLibrary` — проверить `dist`; (б)
  `@openuidev/react-lang` + `react` только как devDependency в скрипте генерации спеки с компонентами-заглушками
  `() => null`; (в) LibrarySpec руками + тест парсером. По умолчанию (а) → (б).

## 4. Скорость генерации (замер openui-rive, Sonnet 5.5, полный промпт 82 компонентов)

TTFT 0,9–12,9 с (медиана 5,4 с), 80–120 ток/с, экран 7–20 с. Вывод: маленькая библиотека (≈12 компонентов),
мышление выключено, кэш промпта, Haiku 5.5 по умолчанию; UI-генерацию запускаем, пока человек решает в лобби
(SPEC §8, §9).

## 5. Как одно дерево раскладывается на плитки

`root = Call([...])`; каждый элемент массива `Call` — один участник звонка (≤7 + Switchboard). `Poll` в массиве —
не плитка, а нативный опрос. Плитка входит, когда элемент появился в дереве; выходит, когда пропал (удалён патчем,
отфильтрован `$kicked`, новый домен). Детали — SPEC §5.7.
