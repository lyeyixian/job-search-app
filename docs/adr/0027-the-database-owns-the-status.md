# ADR-0027: The database owns the status of an application

**Status:** Accepted (2026-12-06)

## Context

The edit step lets the owner change the status of an application from the board and through the
MCP server ([ADR-0026](0026-one-service-layer-and-task-shaped-mcp-tools.md)). On each load, the
API copies the structured data from the vault files over the database
([ADR-0025](0025-copy-the-structured-data-on-each-load.md)), so a status set in the app is lost at
the next load. `/fit`, `/resume` and `/scan` run in Claude sessions in the cloud and write files.
They cannot reach the database until the worker exists
([ADR-0019](0019-a-worker-runs-the-vault-skills-on-request.md)).

Options: the database owns the status only; the database owns all the structured data now, and
the skills write through the MCP server from the owner's Mac; the newer change wins.

## Decision

The database owns the status. On each load, an application that is already in the database keeps
its status. A new application takes the status from its `posting.md` one time. The load copies
all other structured data as before. The full cut-over comes with the worker.

## Consequences

- The skills keep working from cloud sessions with no change.
- A status in `posting.md` is out of date after the first change in the app, and a change to it
  in the vault has no effect.
- An application removed from the vault loses its status in the database.
- All the structured data owned by the database lost because the skills could then run only from
  the owner's Mac until the worker exists.
