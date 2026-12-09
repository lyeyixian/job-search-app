# ADR-0033: The worker reads the vault clone of the API

**Status:** Superseded by [ADR-0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) (2026-12-09)

## Context

[ADR-0019](0019-a-worker-runs-the-vault-skills-on-request.md) gave the worker its own clone of
the vault and a second deploy key that can push. Since
[ADR-0028](0028-the-database-owns-the-market-scan.md) and
[ADR-0032](0032-the-database-owns-the-watchlist.md), a scan writes only to the database. The
worker reads the vault for the `/scan` skill and for `search/direction.md`, and writes nothing to
it.

Options: the vault clone of the API, mounted read-only; a clone of its own with a second deploy
key.

## Decision

Compose mounts the vault clone of the API into the worker at `/vault`, read-only. The worker has
no deploy key.

## Consequences

- The server needs no second clone and no second deploy key.
- A scan reads the vault as of the last pull of the API, on its start or on a Refresh.
- A worker skill that writes prose to the vault needs a new decision.
- This replaces the own clone and the write key of the worker in ADR-0019.
