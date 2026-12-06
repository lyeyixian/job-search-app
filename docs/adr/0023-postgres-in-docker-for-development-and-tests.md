# ADR-0023: Postgres in Docker for development and tests

**Status:** Accepted (2026-12-06)

## Context

Since [ADR-0018](0018-postgres-with-pgvector-on-the-home-server.md) the API needs Postgres.
Before that, `pnpm dev`, `pnpm test` and the checks needed only Node. The browser tests start the
API on the fixture vault.

Options: PGlite in the Node process for development and tests; real Postgres in Docker for
both.

## Decision

`pnpm dev` and the browser tests start Postgres from `compose.dev.yaml`, with the image of the
server. The unit and API tests start one Postgres for each run with Testcontainers
(`@testcontainers/postgresql`). Each test file makes its own database in it.

## Consequences

- The tests run against the same Postgres as the server.
- Development and every test run need Docker. The first run pulls the image.
- The tests that need no database, such as the vault module tests, still need no database.
- PGlite lost because its Postgres build is not the server's.
- The three test layers of [ADR-0011](0011-three-test-layers.md) stay. The API tests of the
  pages with structured data now go through Postgres.
