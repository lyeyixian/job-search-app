# ADR-0025: Copy the structured data from the vault on each load

**Status:** Accepted (2026-12-06)

## Context

[ADR-0017](0017-structured-data-in-a-database.md) moves the structured data to Postgres.
`/fit`, `/resume` and `/scan` still write that data to the vault files. Most runs are in Claude
sessions in the cloud, which cannot reach the database
([ADR-0021](0021-jobs-start-from-the-app-or-the-mac.md)). The worker that runs the skills next
to the database is not built yet.

Options: copy the data from the files on each load until the skills write the database; copy it
one time, remove it from the files, and change the skills now.

## Decision

On start and on each Refresh, the API reads the structured data from the vault files, replaces
all of it in Postgres in one transaction, and reads it back. The pages show the data that
Postgres returned. The files stay the source until the skills write to the database.

## Consequences

- The skills keep working with no change.
- A change that the app makes in the database is lost at the next load. A step that lets the app
  change the data must first end the copy for that data. The status is the first such data. See
  [ADR-0027](0027-the-database-owns-the-status.md). The market scan is the second. See
  [ADR-0028](0028-the-database-owns-the-market-scan.md).
- The cut-over is a later decision: the skills write the database, and the files lose the data.
