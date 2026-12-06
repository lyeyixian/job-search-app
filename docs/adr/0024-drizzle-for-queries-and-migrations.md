# ADR-0024: Drizzle for queries and migrations

**Status:** Accepted (2026-12-06)

## Context

The API needs a schema, migrations and typed queries for Postgres
([ADR-0018](0018-postgres-with-pgvector-on-the-home-server.md)). The API already keeps one
TypeScript definition for each shape with Zod. A later AI feature needs a pgvector column.

Options: Drizzle ORM with drizzle-kit; Kysely with its Migrator and kysely-codegen;
node-pg-migrate with the `postgres` driver; Prisma.

## Decision

The schema is `apps/api/src/db/schema.ts`, written with Drizzle ORM. `drizzle-kit generate`
writes a SQL migration for each change to `apps/api/drizzle/`, in strict mode. The API runs the
pending migrations at start with Drizzle's `migrate`. The driver is `postgres` (Postgres.js).

## Consequences

- The schema gives the migrations and the types of the queries.
- A migration is plain SQL in the pull request, and a reviewer reads it.
- Migrations only go forward. To undo a change, write a new migration.
- Drizzle has a `vector` column type for pgvector. The extension needs a migration written by hand.
- Drizzle 1.0 was a release candidate on 6 Dec 2026, with a new layout of the migrations folder.
  The project uses 0.45 and converts with `drizzle-kit up` after 1.0 is final.
- Kysely lost because its types come from a live database through kysely-codegen, which had no
  release since Feb 2026. node-pg-migrate lost because it gives no types. Prisma lost because its
  migrations need a shadow database and its schema is a separate language.
