# Contracts between modules

APIs and types at module boundaries (OpenAPI, `.d.ts`, Rust traits). Fixed in M0.
A contract change = an ADR + tasks for the owners of all affected modules; both leads accept the ADR.
Until another machine's module is ready, we work against a mock of the contract.
