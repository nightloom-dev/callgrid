# ADR-0005: brain and server dependencies

- Status: accepted
- Date: 2026-12-19
- Machine/author: naezo
- Task: callgrid-7ab.1

## Context

SPEC §3.4: the server needs an OpenUI Lang parser/runtime, an LLM client and a WS server; Node has the rest.

## Decision

We add (prod): `@openuidev/lang-core` (parser, runtime, `mergeStatements`, `generateSystemPrompt`;
available on npm, 1.3.x), `zod` (lang-core peer, component schemas), `@anthropic-ai/sdk` (streaming, structured
outputs), `ws` (WS server; Node has only a client). Dev: `@types/ws`.

Not dependencies: `lib-jitsi-meet` (loaded from the Jitsi server), JWT (`node:crypto` HS256/RS256), Monid
(`fetch`), HTTP (`node:http`), `.env` (`node --env-file`). lang-core telemetry is turned off with `DO_NOT_TRACK=1`
(CI, `.env.example`; CONFLICTS R-25). `playwright-core` gets a separate ADR (launcher), react-lang a separate ADR after S5.

## Consequences

- Dependencies (in deps.allow): `@openuidev/lang-core`, `zod`, `@anthropic-ai/sdk`, `ws`, `@types/ws`.
- knip: while code does not import them, they stay in `ignoreDependencies` (`knip.json`). The task that starts
  importing a package removes it from the list.
- Affected modules: brain, openui, llm, server.
