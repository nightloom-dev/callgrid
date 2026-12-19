# callgrid

Видеозвонок вместо окна чата. Человек один заходит в настоящую комнату Jitsi Meet и пишет в чат звонка запрос.
Модель отвечает на OpenUI Lang, и каждый компонент ответа подключается к звонку отдельным участником-плиткой:
его «вебкамера» — нарисованный график, карточка или карта. Данные приносят инструменты Monid: они стучатся
в Зал ожидания (Lobby) с ценником, человек жмёт `Admit` или `Deny`. Управление — только штатными кнопками Jitsi
(`Mute`, `Kick`, Poll, реакции, чат). Людей на встрече нет: звонок и есть интерфейс.

Проект хакатона Burn The Chat (трек Wildcard, Best Use of Monid).

## Запуск

```bash
npm ci
cp .env.example .env     # ключи и адреса — только в локальном .env (он в .gitignore)
npm run jitsi:dev        # локальный Jitsi
npm run dev -- --fake-llm --fake-monid   # без ключей: сессия на записях
npm run dev              # живьём: нужны ANTHROPIC_API_KEY и MONID_API_KEY в .env
```

Лаунчер слушает `PORT`; кнопка «Start my call» создаёт сессию и открывает комнату Jitsi.
Проверки: `npm test`, `npm run e2e`, `npm run build`.

## Демо

- **Сценарий А.** Запрос в чат звонка — на звонок приходят плитки-компоненты; инструмент Monid стучится
  в Lobby с ценником, `Admit` запускает реальный run, `Deny` стоит `$0.00`. `Mute` на плитке фильтра
  пересчитывает соседние графики без LLM, `Kick` на плитке инструмента включает альтернативу (failover).
- **Сценарий Б.** Уточнение в чате или Poll меняют `$state`: карта и маршрут перестраиваются; `Mute` на
  `MonidSwitchboard` включает режим `$0-only`. Ссылка второму человеку — он стучится в Lobby.

## Стек и архитектура

TypeScript на Node, Jitsi Meet, OpenUI Lang, Anthropic SDK, Monid. Модули, границы и потоки —
[docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).
