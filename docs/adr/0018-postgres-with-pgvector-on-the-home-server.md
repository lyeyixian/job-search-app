# ADR-0018: Postgres with pgvector on the home server

**Status:** Accepted (2026-12-05)

## Context

[ADR-0017](0017-structured-data-in-a-database.md) moves the structured data of the vault to a
database. The owner wants the data to stay on the home server. The skills `/fit`, `/resume` and
`/scan` must write to the database, so they run on the home server through the Claude Agent SDK.
Then the API and the agent both write. The planned AI feature needs a vector store.

Options: hosted Postgres; SQLite in the volume of the API; Postgres with pgvector in a container
on the home server.

## Decision

The database is PostgreSQL with the pgvector extension. It runs as a container in the Docker
Compose project on the home server, with its data in a named volume. It has no port on the host.

## Consequences

- Only containers on the Compose network can reach the database. A Claude session in the cloud
  cannot run the skills directly. It asks the home server to run them.
- Two writers, the API and the agent, need no file locks.
- The AI feature can keep its vectors in the same database.
- The server needs a backup: a nightly `pg_dump` to a file outside the volume.
- Hosted Postgres lost because the owner wants the data at home. SQLite lost because it has one
  writer and its vector extension, sqlite-vec, is less known than pgvector.
