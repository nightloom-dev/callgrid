# ADR-0005: Зависимости brain и сервера

- Статус: accepted
- Дата: 2026-12-19
- Машина/автор: naezo
- Задача: callgrid-7ab.1

## Контекст

SPEC §3.4: серверу нужны парсер/runtime OpenUI Lang, LLM-клиент и WS-сервер; остальное есть в Node.

## Решение

Добавляем (prod): `@openuidev/lang-core` (парсер, runtime, `mergeStatements`, `generateSystemPrompt`;
в npm есть, 1.3.x), `zod` (peer lang-core, схемы компонентов), `@anthropic-ai/sdk` (стрим, structured
outputs), `ws` (WS-сервер; в Node только клиент). Dev: `@types/ws`.

Не зависимости: `lib-jitsi-meet` (грузится с сервера Jitsi), JWT (`node:crypto` HS256/RS256), Monid
(`fetch`), HTTP (`node:http`), `.env` (`node --env-file`). Телеметрия lang-core выключена `DO_NOT_TRACK=1`
(CI, `.env.example`; CONFLICTS R-25). `playwright-core` — отдельный ADR (launcher), react-lang — отдельный ADR по S5.

## Последствия

- Зависимости (в deps.allow): `@openuidev/lang-core`, `zod`, `@anthropic-ai/sdk`, `ws`, `@types/ws`.
- knip: пока код их не импортирует, они в `ignoreDependencies` (`knip.json`). Задача, которая начнёт
  импорт пакета, убирает его из списка.
- Затронутые модули: brain, openui, llm, server.
