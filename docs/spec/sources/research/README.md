# Burn The Chat (OpenUI Buildathon): вся информация по трекам

Собрано 2026-12-16 с https://www.burnthechat.com/ (главная, все боковые панели, `config.js`), API лидерборда (обновлён 2026-12-19 10:26 UTC), документации OpenUI и репозитория `thesysdev/openui`. Документ — база для поиска идей и составления ТЗ.

Файлы рядом:

- [leaderboard.md](leaderboard.md) — все 301 поданный проект по трекам (снимок 2026-12-19, новые с 16 декабря отмечены), с описанием и repo; [leaderboard.json](leaderboard.json) — сырые данные.
- [ideator-vocab.md](ideator-vocab.md) — словари генератора идей организаторов по трекам (124 стека-кандидата для Renderer, 105 «поверхностей» для Wildcard, 40 сценариев для Application).
- [openui/language.md](openui/language.md) — формальная спецификация OpenUI Lang 1.0 (из `spec/` репозитория). Рядом `overview.md`, `prompt.md` (формат LibrarySpec и генерация промпта), `conformance-fixtures-README.md` (как устроен набор тестов на соответствие).
- [openui/openui-docs-full.txt](openui/openui-docs-full.txt) — вся документация openui.com одним файлом (llms-full.txt, 1.1 МБ), [openui/openui-docs-index.txt](openui/openui-docs-index.txt) — её оглавление.

---

## 1. Коротко

| | |
|---|---|
| Что | Онлайн-buildathon от OpenUI (open-source проект компании Thesys). Тема: ИИ отвечает не стеной текста, а настоящим интерфейсом |
| Слоган | «Burn the chat»: сжечь чат-ответ и заменить его UI |
| Формат | Онлайн, бесплатно, 18+, соло или команда, число проектов не ограничено |
| Призовой фонд | «Up to $30K»: железо $13,874 + PS5-бандл + $1,500 кэш (Monid) + $15K кредитов OpenUI Cloud |
| Старые проекты | Можно, если OpenUI делает в них реальную работу |
| Инструменты | AI coding tools и open-source код разрешены |
| Модели | Любые: OpenAI, Anthropic, Gemini, локальные |
| Помощь | Discord https://discord.com/invite/Pbv5PsqUSv (там разработчики OpenUI и поиск команды) |

### Даты (время Pacific, в декабре это PST = UTC−8)

| Дата | Событие |
|---|---|
| Dec 8, 9:00 AM PT | Старт, приём работ и голосование открыты |
| **Dec 20, 11:59 PM PT** (= Dec 21, 07:59 UTC) | **Конец приёма работ и правок** |
| Dec 21, 11:59 PM PT (= Dec 22, 07:59 UTC) | Конец голосования, судейство завершается |
| Dec 22 | Объявление победителей (объявляют только победителей, баллы не публикуют) |

На 2026-12-19 10:26 UTC до дедлайна подачи осталось около 45,5 часа.

---

## 2. Как подать работу

1. **Сохранить build на сайте** (вход по email-коду, без пароля). Поля:
   - название и одна строка о том, что делает;
   - трек;
   - ссылка на repo или пакет;
   - демо-видео около минуты (YouTube или Loom);
   - Renderer: плюс шаги установки и рабочий пример;
   - Wildcard: видео работы на «настоящей штуке»;
   - Application: ссылка «попробовать» опциональна, деплой не обязателен;
   - флажок Best Use of Monid (если претендуем на $1,500);
   - флажок Leaderboard (оставить включённым, чтобы участвовать в Hottest Build).
2. **Публичный пост в X или LinkedIn** с тегом `@openuidev` (X) / `OpenUI` (LinkedIn) и ссылкой на build. Пост проверяют, кнопки Share мало. Если пост не нашли — вставить ссылку на него в checker на сайте.
3. После проверки поста проект попадает на лидерборд («you're on fire»). Первые 150 мейкеров с принятым build получают $100 кредитов.

Правила подачи:

- OpenUI должен делать реальную работу в проекте.
- Сколько угодно проектов, у каждого свой пост. Тот же код или демо дважды не засчитываются.
- Править можно до закрытия приёма. Смена ссылки на repo/пакет требует нового поста и повторной проверки.
- Команда: подаёт team lead под своим именем, тиммейтов указать в описании и отметить в посте. Приз получает team lead.
- Статус, голоса и место своих работ: страница My submissions.

---

## 3. Призы

| Приз | Что | Стоимость |
|---|---|---|
| Best Renderer | Mac Studio M5 Max, 40-core GPU, 64 GB, 1 TB | $3,799 |
| Best Application | 14-inch MacBook Pro M5 Max | $3,599 |
| Best Wildcard | Apple Vision Pro M5 | $3,699 |
| Hottest Build (People's Favourite) | PS5 Pro bundle: PS5 Pro с дисководом, 65″ LG C5 OLED, DualSense Edge, GTA VI Ultimate, GTA V, GTA Trilogy, 12 мес. PS Plus Premium | $2,777 |
| Best Use of Monid | $1,500 кэшем, любой трек | $1,500 |
| Пул кредитов | $100 OpenUI Cloud первым 150 мейкерам с принятым build (один раз на человека) | $15,000 всего |

- Один build выигрывает максимум один трековый приз. Hottest Build и Monid суммируются с трековым.
- Hottest Build: больше всего валидных апвоутов на момент закрытия голосования, по всем трекам. Голосовать может кто угодно, один голос на человека на проект. Даунвоуты не уменьшают счёт. Накрутка ведёт к дисквалификации.
- Если приз недоступен, его заменят аналогом или подарочной картой той же цены. Победитель должен ответить в течение 14 дней.

---

## 4. Судейство (общее)

Судьи оценивают каждый трек по трём критериям, каждый от 1 до 5, веса равные. Судьи могут перенести проект в трек, которому он лучше подходит. Если идея подходит в два трека, подавать в тот, что подходит лучше.

---

## 5. Треки

### 5.1 Renderer — «Firestarter» (01)

**Суть:** заставить OpenUI рендериться там, где он ещё не работает: написать рендерер OpenUI Lang для стека, у которого его нет.

**Засчитывается, если:**

- читает OpenUI Lang и рисует настоящий нативный UI этого стека;
- рендерит по мере стриминга ответа, а не только в конце;
- другой человек может установить и запустить пример.

**Не засчитывается:** второй рендерер для стека, у которого он уже есть (React, Vue и т. п.), даже если лучше; смена модели; ещё одно React-приложение. Это трек Application. Всё, что есть на openui.com/integrations (официальное или community), считается занятым.

**Не обязательно UI-фреймворк:** редактор, игровой движок, 3D-инструмент, терминал подходят, если ответ рисуется нативно.

**Подать:** repo с шагами установки и рабочим примером + короткое демо-видео.

**Критерии (по 1–5):**

| Критерий | Что значит |
|---|---|
| Spec coverage | Какая часть OpenUI Lang работает. Не обязательно всё, но это треть оценки. Начинать с самых частых компонентов: cards, text, lists, buttons |
| Streaming quality | Рендерит вживую по мере прихода ответа |
| The code | Нативно для платформы, легко взять и использовать |

**Приз:** Mac Studio M5 Max ($3,799).

**Примеры организаторов:** «Vim, Go, Godot, Blender, Unity: pick one». Все пять уже заняты участниками (см. ниже).

#### Уже занятые стеки

Официальные рендереры: React, React Native, Vue, Svelte, Angular, SwiftUI (iOS/macOS), Kotlin/Jetpack Compose (Android), Lynx, каналы Slack, Teams, Discord, Telegram, WhatsApp (`@openuidev/channels`).

Community на странице integrations: Flutter (два пакета), HarmonyOS ArkUI, Elixir/Phoenix LiveView (два), Rails/Hotwire (ERB), .NET, Blazor, MudBlazor, Laravel, Python (genui-py, openui-server), Rust (engine-agnostic runtime `openui-rs`, парсер `openui-lang`), терминал (pi), VS Code (превью `.openui`), Telegram Mini App, Open WebUI, Nuxt UI, Inglorious Web, Preact (Kamod UI), assistant-ui, Volcengine ChatKit, Stream Chat iOS, Plotly, Convex, Handsontable, React Email, Material UI, ShadCN.

Поданные на хакатон рендереры (87 проектов на 2026-12-19, часть стеков взята несколько раз):

| Стек | Проекты |
|---|---|
| Godot 4 | 7 штук (+ Godot в Wildcard «Worldsmith») |
| Blender | 4 (плюс Blender в Application «Inkform») |
| GPUI (Zed, Rust) | 5 |
| Терминал/TUI | Go (2), Vim, Python Textual (2), Python TUI, terminal для Claude, Zig, Native Shell (NSH) |
| Minecraft / Luanti | 3 (серверный без модов, город из блоков, Luanti) |
| Qt | Qt6/PySide6, Qt Quick, Loomprint (Qt) |
| Excel | 2 (+ FormulaBurn в Wildcard) |
| Home Assistant | 2 |
| Unity | UI Toolkit, uGUI |
| LVGL (embedded) | 2 |
| SolidJS | 1 (лидер трека, 1,309 голосов) |
| Python-десктоп | Tk/Tkinter (2), Dear PyGui, Gradio |
| Прочее (по одному, если не указано) | JavaFX (OpenUI/FX, 328 голосов), Nintendo 3DS, FLTK (C++), RPG Maker MV, World of Warcraft add-on (Lua), MyGo, моушн-графика (Kintax), 3D-миссия (OpenUI Spatial), Figma/FigJam (2), Three.js и WebXR (2), web components (custom elements), Canvas+Rough.js, Canvas 2D ретро-консоль, Expo, LÖVE 2D, Drupal, WordPress/Gutenberg, Notion, Excalidraw, Obsidian, Jupyter, Emacs, Dear ImGui, GTK4, Avalonia, WPF, PowerShell, Rune (2), Effect/UI, RealityKit, PICO Spatial, AppKit, Telegram Loom, NaxUI, MoUI, видео (fframes), векторная графика (Egaku) |

#### Стеки из списка организаторов, которые на 2026-12-19 никто не взял

Из 124 стеков-кандидатов в генераторе идей ([ideator-vocab.md](ideator-vocab.md), слот `K`) на 2026-12-19 свободными выглядят:

- **Игровые движки и игры:** Unreal UMG, Bevy, Roblox, Playdate SDK, Ren'Py, PICO-8, Phaser, Twine, GameMaker, Defold, MonoGame, Pygame, Garry's Mod, Factorio mods, Stardew Valley mods, GBA homebrew, Scratch extensions. (RPG Maker и World of Warcraft add-ons заняли 17–19 декабря.)
- **Десктоп и ОС:** WinUI 3, egui, Slint, Rainmeter, macOS menu bar, GNOME Shell extensions, KDE Plasma widgets, Hammerspoon, Raycast extensions.
- **Редакторы и инструменты:** Neovim (если не считать занятым vi), Helix, JetBrains plugins, Zed extensions, Logseq, Tiptap, tmux status bars, Zellij plugins, k9s.
- **Embedded и железо:** MicroPython on a Pico, Flipper Zero, Arduino + TFT, ESP32 + e-paper, Raspberry Pi kiosk, Zephyr RTOS, ESPHome, Garmin Connect IQ, Apple Watch complications, Wear OS tiles.
- **TV и медиа:** Roku SceneGraph, tvOS, Android TV, LG webOS, Kodi skins, Jellyfin, OBS overlays, Twitch extensions, StreamElements, Stream Deck plugins, Discord Activities.
- **Креатив и аудио:** TouchDesigner, Processing, p5.js, openFrameworks, Max/MSP, JUCE, VCV Rack, Sonic Pi, Houdini, Lens Studio, Babylon.js.
- **Данные и ноутбуки:** Streamlit, R Shiny, marimo, Observable, Grafana panels, Metabase, Google Sheets sidebars, Airtable extensions, QGIS, MapLibre, Kepler.gl, Kubernetes dashboards, Node-RED.
- **Веб без React:** htmx, Elm, Qwik, Alpine.js, Gleam, WebAssembly.
- **E-ink и авто:** KOReader на Kindle, reMarkable, Boox, CarPlay templates, Android Auto, Meta Quest.

Риск: стеки поверх React (Ink, Raycast, React Three Fiber) судьи могут посчитать «ещё одним React». Проверять список подач прямо перед подачей: лидерборд растёт.

#### Ориентиры по качеству (что заявляют сильные подачи)

- Проход официального набора conformance-тестов 1.0: «72/72», «71/71», «59/59», «12 interaction conformance cases». Набор лежит в репозитории `thesysdev/openui`, папка `spec/fixtures/1.0/` (области: grammar, entry, evaluation, state, actions, errors, editing, streaming; 76 JSON-файлов). Тесты-раннеры: `packages/lang-core/src/__tests__/conformance.test.ts` и `packages/lang-core/src/runtime/renderer/__tests__/conformance.interactions.test.ts`.
- Полный порт стандартной библиотеки: «all 82 standard components» (react-ui), у кого-то 86–108.
- Нативность без WebView/Electron, установка одной командой (cargo, pip, Hex, NuGet, pub.dev).
- Парсер: либо порт `lang-core` на язык платформы, либо вызов официального JS-парсера.

---

### 5.2 Application — «Slow Burn» (02)

**Суть:** полезное приложение, к которому люди возвращаются («one people would open again tomorrow»). Каждый ответ — правильный экран, а не чат с парой вставленных компонентов.

**Засчитывается, если:**

- решает реальную проблему реальных людей;
- каждый ответ — правильный экран для этого момента;
- по нему кликают и тапают, а не только печатают.

**Как выглядит хорошо (пример организаторов):** спросить inbox «what needs me today?» и получить карточки «ответить, подписать, оплатить». Сказать «quiet at night, but let Mum through» и получить ровно эти настройки, уже выставленные.

**FAQ:** не обязано быть чатом, вопрос может быть входом, но ответы — интерфейсы. Можно добавить OpenUI в существующее приложение, если он делает реальную работу. Любая модель.

**Подать:** демо-видео. Ссылка на рабочую версию — бонус, деплой не обязателен.

**Критерии (по 1–5):**

| Критерий | Что значит |
|---|---|
| Usefulness | Решает реальную проблему |
| Interface fit | Правильный экран на каждый ответ |
| UX polish | Ощущается законченным |

**Приз:** 14-inch MacBook Pro M5 Max ($3,599).

**Примеры организаторов:** видеоредактор с боковой панелью на OpenUI (in-house), Curio — читалка, объясняющая любое слово (community, https://curio-landing-phi.vercel.app), inbox, превращающийся в to-do доску (concept), trip planner, собирающий маршрут (in-house, https://www.openui.com/demo/trip-planner/planner). Ещё демо: https://www.openui.com/demos.

**Конкуренция:** самый людный трек, 173 проекта на 2026-12-19 (+61 за три дня). Топ по голосам: Wat (терминальный помощник, 1,627), Simulation Lab (физические эксперименты, 567), RackSmith (аудио-треки, 438), PorchLight (выписка из больницы по фото, 393), Sensei (визуальный тьютор, 391), Austere-axi (ревью работы coding-агента, 390), RedlineBench (редлайн контрактов, 350). Уже много: финансы и бюджеты, трип-планнеры, учёба и квизы, дашборды для coding-агентов, SQL/данные, решения «что выбрать», юридические документы, 3D-студии.

---

### 5.3 Wildcard — «Playing with Fire» (03)

**Суть:** OpenUI там, где его никто не ждёт. «Weird is good».

**Единственное правило:** очень нестандартно. Веб или мобильное приложение тоже можно, как и игра, чековый принтер, дверь холодильника, приборная панель машины, крошечный экран на столе. OpenUI может рисовать интерфейс или быть форматом, в котором отвечает модель, а действует по нему что-то другое.

**Засчитывается, если:**

- OpenUI в цикле: рисует интерфейс или является форматом ответа модели;
- работает вживую, без мокапов.

**FAQ:** специальное железо не нужно (браузер, телефон, игра или имеющийся экран подходят). Нужна «реальная поверхность вне обычного окна чата»: принтер, Minecraft-сервер или игра. Можно быть немного глупым: реакция аудитории — треть оценки.

**Подать:** видео работы на настоящей штуке.

**Критерии (по 1–5):**

| Критерий | Что значит |
|---|---|
| Originality | Насколько неожиданно |
| Real demo | На реальной штуке, без мокапов |
| Audience reaction | «Why would you even do that?» |

**Приз:** Apple Vision Pro M5 ($3,699).

**Примеры организаторов:** Endless Craft — 3D-мир, нарисованный OpenUI (Minecraft, https://github.com/vishxrad/openui-minecraft), крошечный настольный экран для coding-агента (https://github.com/knoopx/waveshare-genui), Pixel Atelier — модель рисует попиксельно (https://github.com/AbhinRustagi/pixel-artist), дверь холодильника (concept). «Любимый пример» организаторов ведёт на Rick Roll.

**Конкуренция (2026-12-19):** самый пустой трек, 41 проект (+16 за три дня), медиана 2 голоса. Топ: Burn The Cartridge (OpenUI по Link Cable в ROM Game Boy, 373), kui (ОС на Rust, где Gemini пишет OpenUI-приложения, 282), Sensei Ink (Chrome-расширение, превращающее страницы в мангу, 214), OpenUI Phosphor (осциллограф + синтезатор, 205), Splitwire (кооп-хейст на двух консолях, 199), CalmOS on Kindle (старый Kindle как домашний пульт и читалка, Monid, 187, новый), Screenless Computer (голосовой компьютер, строящий интерфейс по ходу речи, 168, новый), Clamshell (крышка MacBook как зум детализации, 130).

Уже заняты поверхности и идеи: Game Boy, DOOM, DNS-пакеты, печатная плата RP2040/KiCad, вебкамера, окна ОС как контролы, ESP32 OLED, VR-хижина, бумага через AR, Kindle, голос без экрана, RollerCoaster Tycoon 2, Football Manager, десктопный питомец на Windows, шрифт с OpenType-правилами, рисующий OpenUI, передача экранов звуком на телефон без интернета (Cicada), кнопочный телефон через SMS (Revive), Android-лаунчер, круглый кухонный экран с тепловизором, гоночный симулятор, игра-вождение по своей улице, **чековый принтер** (Expense Claim Court, пример организаторов уже взят), жесты руками через камеру, рисованные кнопки (PaperOS Duet), гравитационная лаборатория в Godot, Excel-формулы (FormulaBurn), синтезатор Eurorack (Patchbay).

---

## 6. Партнёры и бесплатные ресурсы

| Ресурс | Что даёт | Как получить |
|---|---|---|
| OpenUI free plan | 3,000 API-вызовов в месяц через Gateway. Часть моделей без платы за токены (около 100 вызовов в день, данные могут идти на обучение) | `npx skills add thesysdev/skills` (ставит skill для coding-агента и выдаёт ключ) |
| OpenUI Cloud credits | $100 первым 150 мейкерам с принятым build | Автоматически после принятия |
| Nebius Token Factory | $50 всем участникам + до $50 через AI Builder Program ($25 Token Factory + $25 GPU) | Форма после регистрации на сайте; бонус: https://dev.nebius.com/builders |
| Monid | $10 для новых аккаунтов, один на билдера до 2027-01-10, сгорают через 30 дней | Та же форма после регистрации |

**Monid** (https://monid.ai): маркетплейс из 4,500+ инструментов и API для агентов (скрейпинг Reddit/TikTok/YouTube/Amazon, поиск людей, web search через Exa, генерация видео и голоса и т. п.), агент сам выбирает инструмент. Подключение: `set up https://monid.ai/SKILL.md`. Для приза $1,500 отметить Best Use of Monid и показать Monid в демо. Пример: Reddit Times — тред Reddit превращается в интерактивную газету (https://github.com/thesysdev/burn-the-chat-cookbook/tree/main/monid).

**Nebius:** cookbook с trip planner на Token Factory (https://github.com/thesysdev/burn-the-chat-cookbook/tree/main/nebius).

Стоимость Gateway сверх бесплатного: Build $49/мес (25k вызовов), Autofix $0.02 за исправление, web search и image search 200 бесплатно в месяц. BYOK (свой ключ OpenAI/Anthropic/Google) на всех планах.

---

## 7. OpenUI в двух словах (для ТЗ)

OpenUI — open-source тулкит для generative UI (https://github.com/thesysdev/openui, около 16K звёзд). Разработчик описывает компоненты (Zod-схемы), из библиотеки генерируется системный промпт, модель отвечает на **OpenUI Lang**, рендерер превращает ответ в интерфейс по мере стриминга. Заявляет до 67% меньше токенов, чем JSON.

Пример OpenUI Lang:

```text
root = Stack([title, form])
title = TextContent("Sign up", "large-heavy")
form = Form("signup", actions, [nameField, emailField])
nameField = FormControl("Name", Input("name", "Your name", "text", {required: true}))
emailField = FormControl("Email", Input("email", "you@example.com", "email", {required: true, email: true}))
actions = Buttons([submitBtn, cancelBtn], "row")
submitBtn = Button("Submit", @ToAssistant("Sign me up"), "primary")
cancelBtn = Button("Cancel", @ToAssistant("Cancel sign up"), "secondary")
```

Ключевое из спецификации 1.0 ([openui/language.md](openui/language.md)):

- Построчно: `identifier = Expression`. Точка входа — `root`; без неё берётся первый вызов root-компонента библиотеки (предупреждение `no-root`).
- Аргументы позиционные, по порядку ключей Zod; `null` пропускает опциональный. Ссылки вперёд разрешены, при повторе имени побеждает последнее.
- Типы выражений: вызов компонента, строка, число, bool, null, массив, объект, ссылка; тернарник и операторы.
- Реактивное состояние: `$variables`, биндинги к инпутам, `Query` и `Mutation` к инструментам хоста.
- Функции `@Name(args)` (встроенные и кастомные, чистые и синхронные) и действия: `@ToAssistant(message, context?)`, `@OpenUrl`, `@Set`, `@Reset`, `@Run`, кастомные `@Name`; несколько — через `Action([...])`.
- Инкрементальное редактирование: модель шлёт патч, `mergeStatements` сливает по имени.
- Стриминг: результат после конца стрима равен разбору всего текста целиком; ошибки показываются только после конца стрима.
- Коды ошибок: `unknown-component`, `missing-required`, `null-required`, `type-mismatch`, `excess-args`, `inline-reserved`, `unknown-function`, `no-root`, `parse-failed`, `runtime-error`.
- Формат хранения сообщений: маркеры `]]>openui:content`, `]]>openui:context`, `]]>openui:end`.

Частые компоненты стандартной библиотеки (`@openuidev/react-ui`): `Stack`, `Card`, `CardHeader`, `TextContent`, `Form`, `FormControl`, `Input`, `Select`, `Button`, `Buttons`, `Tabs`, `TabItem`, `Table`, `Col`, `BarChart`, `Stat` и другие (всего около 82).

Быстрый старт:

```bash
npx skills add thesysdev/skills
```

```bash
npx @openuidev/cli@latest create
```

Бэкенд может быть на любом языке: есть пример на FastAPI, skill содержит шаблоны бэкенда на Python, Go, Rust, C#, Java, Ruby, PHP и Elixir.

---

## 8. Наблюдения по лидерборду для выбора трека

Снято 2026-12-19 10:26 UTC, 301 проект (на 2026-12-16 было 207, за три дня +94):

| Трек | Проектов | Сумма голосов | Медиана | ≥50 голосов | 0 голосов |
|---|---|---|---|---|---|
| Renderer | 87 | 3,399 | 1 | 8 | 28 |
| Application | 173 | 5,751 | 1 | 14 | 85 |
| Wildcard | 41 | 1,820 | 2 | 8 | 16 |

- Голоса сильно сконцентрированы: у большинства проектов 0–5 голосов, у лидеров сотни. Hottest Build почти наверняка уйдёт одному из текущих лидеров (Wat 1,627, openui-solid 1,309).
- Трековые призы решают судьи, а не голоса. Голоса влияют только на PS5-бандл.
- **Wildcard** — меньше всего конкурентов (41) при призе того же уровня. Но трек растёт быстрее всех в процентах: +16 за три дня (+64%), к дедлайну подач будет больше. Треть оценки — реакция зрителей, значит важны вирусное демо и «зачем вы это сделали».
- **Renderer** — 87 подач, но много повторов (Godot ×7, GPUI ×5, Blender ×4). Свободный стек + проход conformance-набора + полный порт компонентов + установка одной командой выделяются. Несколько авторов подали по 5–12 проектов массово, качество у них неровное.
- **Application** — самый людный трек, выигрывать придётся полировкой и реальной пользой в узкой нише.
- Приз Monid $1,500 суммируется с трековым. Monid упоминают 29 из 301 проекта (было 8 из 207), конкуренция за этот приз выросла. Заметные: OpenUI/FX (Renderer, 328 голосов), Where Science Happens (Application, 282), CalmOS on Kindle (Wildcard, 187). В Wildcard ещё Patchbay, OpenUI runs DOOM, ONE STAR, ECLIPSE, Expense Claim Court, Revive.

---

## 9. Ссылки

- Хакатон: https://www.burnthechat.com/ · лидерборд https://www.burnthechat.com/leaderboard/ · API `https://www.burnthechat.com/api/leaderboard?cursor=N`
- OpenUI: https://www.openui.com · docs https://www.openui.com/docs · getting started https://www.openui.com/docs/getting-started
- Спецификация: https://www.openui.com/docs/openui-lang/specification · синтаксис https://www.openui.com/docs/openui-lang/syntax · репозиторий `spec/` https://github.com/thesysdev/openui/tree/main/spec
- Интеграции (занятые стеки): https://www.openui.com/docs/integrations
- Демо: https://www.openui.com/demos
- Agent skill: https://github.com/thesysdev/skills/tree/main/skills/openui
- Browser bundle: https://www.jsdelivr.com/package/npm/@openuidev/browser-bundle
- Cookbook партнёров: https://github.com/thesysdev/burn-the-chat-cookbook
- Monid: https://monid.ai · Nebius AI Builder Program: https://dev.nebius.com/builders
- X: https://x.com/openuidev · LinkedIn: https://www.linkedin.com/showcase/openui-com/ · хэштег `#BurnTheChat`
- Discord: https://discord.com/invite/Pbv5PsqUSv
