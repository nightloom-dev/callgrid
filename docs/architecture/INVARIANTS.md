# Invariants

A rule without a machine check does not go here. Line format:
`- **INV-N** <rule>. check: <check>`, where the check is
`verify:<name>` (built into scripts/verify), `depcruise:<rule>` (rule name in .dependency-cruiser.cjs),
`test:<path>` (arch test file), `deny:<file>` (cargo-deny). `verify` goes red on a rule without a check.

- **INV-1** A worker branch does not change module paths of the other machine (OWNERS). check: verify:owners
- **INV-2** A worker branch does not change SPEC, ACCEPTANCE, e2e, verify, ADR, deps.allow, contracts, CI. check: verify:protected-paths
- **INV-3** Every dependency in the manifests is in deps.allow with a reference to an existing ADR. check: verify:deps-allowlist
- **INV-4** AGENTS.md ≤150 lines, docs within the character limits `[limits]`. check: verify:size-limits
- **INV-5** The test count does not drop relative to main. check: verify:test-count
- **INV-6** A module imports another module only through src/contracts. check: depcruise:no-cross-module
- **INV-7** Contracts do not depend on modules. check: depcruise:contracts-are-leaves
- **INV-8** No circular dependencies. check: depcruise:no-circular
- **INV-9** Production code does not import tests. check: depcruise:no-test-imports-in-src
