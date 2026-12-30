# ADR-0028: The database owns the market scan

**Status:** Accepted (2026-12-08)

## Context

The worker runs `/scan` from the app
([ADR-0019](0019-a-worker-runs-the-vault-skills-on-request.md)). Today the scan writes three kinds
of file in `search/market/`: a listing record for each listing, with the posting text that the
scan fetched; an index for each company, with the triage rows and the sweep log; and
`shortlist.md`. The API copies the rows and the sweep log to Postgres on each load
([ADR-0025](0025-copy-the-structured-data-on-each-load.md)). The listing records stayed in the
vault as prose ([ADR-0017](0017-structured-data-in-a-database.md)). `/fit` copies the posting text
of a promoted listing into the `posting.md` of the application.

Options: the worker writes the files and pushes them; the database owns the rows and the sweep
log, and the listing records stay in the vault; the database owns all of the scan, with the
listing records.

## Decision

The database owns all of the market scan: the listing records with their posting text, the rows
of each company index, and the sweep log. `/scan` reads and saves them through tools on the
service layer, from the worker or from Claude Code on the owner's Mac. After one last import, the
copy on each load stops for this data. The watchlist moves to the database too
([ADR-0032](0032-the-database-owns-the-watchlist.md)).

## Consequences

- A scan writes only to the database. The worker needs no vault key with write access for a scan.
- Nothing of the scan is in two places. The posting text of an application stays in its
  `posting.md`, so `/fit` and `/resume` do not change.
- `/scan` changes in the vault repo. Claude sessions in the cloud can no longer scan, because they
  cannot reach the server ([ADR-0021](0021-jobs-start-from-the-app-or-the-mac.md)).
- A board that needs a browser is scanned with the browser of Infinitary. See [ADR-0037](0037-agent-work-runs-on-a-schedule-on-the-home-server.md).
- Obsidian no longer shows the listings or their triage.
- The files lost because the owner wants the database to own the data. The listing records moved
  too, so that a scan has one place to write.
- This replaces the listing records in the list of what stays in the vault in ADR-0017, and the
  copy of the rows and the sweep log in ADR-0025.
