# ADR-0005: brain and server dependencies

- Status: accepted
- Date: 2026-12-19

## Context

The server needs an OpenUI Lang parser/runtime, an LLM client, and a WebSocket server; Node provides the rest.

## Decision

We add (prod): `@openuidev/lang-core` (parser, runtime, `mergeStatements`, `generateSystemPrompt`;
available on npm, 1.3.x), `zod` (lang-core peer, component schemas), `@anthropic-ai/sdk` (streaming, structured
outputs), `ws` (WS server; Node has only a client). Dev: `@types/ws`.

Not dependencies: `lib-jitsi-meet` (loaded from the Jitsi server), JWT (`node:crypto` HS256/RS256), Monid
(`fetch`), HTTP (`node:http`), `.env` (`node --env-file`). `lang-core` telemetry is turned off with `DO_NOT_TRACK=1`
(CI, `.env.example`). `playwright-core` is covered separately in ADR-0007.

## Consequences

- Dependencies: `@openuidev/lang-core`, `zod`, `@anthropic-ai/sdk`, `ws`, `@types/ws`.
- Affected modules: `brain`, `openui`, `llm`, `server`.
