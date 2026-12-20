# ADR-0001: Decisions are recorded in ADRs

- Status: accepted
- Date: 2026-12-19
- Machine/author: Longhaul template

## Context

Agents forget decisions after compaction and make contradicting ones. State must live in files.

## Decision

Every architectural decision is a file `adr/NNNN-slug.md` following the template `0000-template.md`.
A worker does not make decisions: it creates a `decision` task, and the lead writes the ADR (skill `write-adr`).
A rule becomes an invariant only if it has a machine check (`check:`).

## Consequences

- `hydrate` shows the lead the titles of all ADRs, and shows a worker the ADRs mentioned in its task.
- A new dependency or a contract change requires an ADR.
