# INDEX: map of SPEC and sources

> Link in a card: `read: docs/spec/SPEC.md#5.7` (subsection) or `#5.` (whole section, with a dot). Modules follow
> `OWNERS` (PHASE0 §1): naezo — root, contract, server, brain, openui, llm, monid; unwinned — engine, tiles,
> launcher, jitsi. "all" means every module reads it. Conflicts — `CONFLICTS.md#R-<n>`, scenarios — `ACCEPTANCE.md#AC-<n>`.

## SPEC sections

| § | Topic | Modules |
| --- | --- | --- |
| 1.1 | product, table of Jitsi actions | all |
| 1.2 | hackathon, submission, competitors | all; root (README) |
| 1.3 | deadlines in UTC | all |
| 1.4 | criteria K1–K12 | all |
| 1.5 | P0/P1/P2, what we do not do | all |
| 1.6 | terms | all |
| 2.1 | Jitsi: where it lives, lib-jitsi-meet API | engine, launcher, jitsi |
| 2.2 | Monid: API, prices, billing | monid, brain |
| 2.3 | OpenUI Lang and lang-core | openui, brain |
| 2.4 | LLM, TTS, STT | llm, brain |
| 3.1 | processes, where the engine runs, modes | all |
| 3.2 | data flow of scenario A | all |
| 3.3 | key decisions | all |
| 3.4 | stack and dependencies | root, leads |
| 3.5 | repo layout | all |
| 4.1 | `TileSpec`, `TileProps` | contract, openui, tiles, engine |
| 4.2 | WS protocol | contract, server, brain, engine |
| 4.3 | ports | contract, server, launcher, tiles, engine |
| 4.4 | fixtures, fakes, robot | all |
| 5.1 | session, states, TTL | brain, server |
| 5.2 | planner | llm, brain |
| 5.3 | candidates, knock, run, failover, ledger | monid, brain |
| 5.4 | spend cap, limits, `$0-only` | monid, brain, launcher |
| 5.5 | library, functions, capabilities | openui, llm |
| 5.6 | UI generation prompt | openui, llm |
| 5.7 | runtime host, allocator, host tiles | openui, brain |
| 5.8 | Jitsi events → program | brain, engine |
| 5.9 | voice: TTS, STT | brain, monid, engine |
| 6.1 | engine, bots, frame, mirror, robot | engine |
| 6.2 | operator / Switchboard | engine |
| 6.3 | tiles: style, animations | tiles |
| 6.4 | audio | engine |
| 6.5 | launcher, JWT, EngineHost | launcher |
| 6.6 | Jitsi dev and prod | jitsi |
| 7. | tile catalogue | tiles, openui |
| 8. | scenarios A and B step by step | all |
| 9. | latency budgets | all |
| 10. | keys, public repo | all |
| 11. | tests | all |
| 12. | spikes (→ PHASE0 §3) | leads |
| 13. | video, submission | leads |
| 14. | out of scope | all |
| 15. | risks (→ CONFLICTS) | leads |

## Research (`docs/spec/research/`)

| File | What is there | Modules |
| --- | --- | --- |
| `jitsi.md` | canvas as a camera, Lobby, mute/kick, polls, chat, headless, where to get Jitsi | engine, launcher, jitsi |
| `monid.md` | endpoints, responses, prices, "$0", credits, S7 plan | monid, brain |
| `openui.md` | spec features, lang-core API, library without React, speed | openui, llm |
| `llm-voice-hosting.md` | models, STT/TTS, hosting | llm, brain, launcher, jitsi |
| `competition.md` | Wildcard/Monid competitors, positioning | leads, root (README) |

## Sources (`docs/spec/sources/`)

| File | What is there | Modules |
| --- | --- | --- |
| `IDEA.md` | idea, table of actions, 3×3 grid, scenarios, video storyboard | leads, tiles, openui |
| `DOD.md` | definition of done and stop flags — basis for K1–K12 and AC | leads |
| `sources/research/README.md` | rules, prizes, judges, partners (Monid, Nebius) | leads |
| `sources/research/openui/language.md` | spec 1.0: §2 model, §4 streaming, §5 state, §6 Query/Mutation/@ToAssistant, §7 patches | openui, brain |
| `sources/research/openui/prompt.md` | LibrarySpec, `generateSystemPrompt`, §6.4 edit mode | openui, llm |
| `sources/research/openui/overview.md` | overview of 1.0 features | as needed |
| `sources/research/openui/openui-docs-full.txt` | all docs, 1.1 MB — `rg` only: `createRendererRuntime`, `toolProvider`, `mergeStatements`, `defineComponent` | openui, llm |

Agents do not need: `sources/research/leaderboard.{md,json}`, `sources/research/ideator-vocab.md` (summary — `research/competition.md`).

## By module

| Module | Read first |
| --- | --- |
| root | 3.4, 3.5, 1.3, 10., 11. |
| contract | 4., 3.2, 7. |
| server | 4.2, 5.1, 3.1, 10. |
| brain | 5.1, 5.7, 5.8, 3.2, 8.; language.md §5–§7 |
| openui | 5.5–5.7, 4.1, 7.; research/openui.md; language.md §2–§7, prompt.md §2, §6 |
| llm | 5.2, 5.6, 2.4; research/llm-voice-hosting.md |
| monid | 5.3, 5.4, 2.2; research/monid.md |
| engine | 6.1, 6.2, 6.4, 4.2, 5.8; research/jitsi.md |
| tiles | 7., 6.3, 4.1, 1.4 (K10) |
| launcher | 6.5, 5.4, 10., 9.; research/jitsi.md §8–9 |
| jitsi | 6.6, 2.1; research/jitsi.md §8; CONFLICTS R-2, R-3 |
