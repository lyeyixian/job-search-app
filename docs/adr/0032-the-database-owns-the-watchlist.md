# ADR-0032: The database owns the watchlist

**Status:** Accepted (2026-12-08)

## Context

[ADR-0028](0028-the-database-owns-the-market-scan.md) moved the listing records, the company
indexes and the sweep log to the database, and kept `search/market/watchlist.md` in the vault. A
scan also writes to the watchlist: the day of the sweep, a recipe that it found, and new facts
about a board. The worker would need a deploy key that can push, or a scan would only report
those facts for the owner to copy by hand.

Options: the scan reports the facts and the owner edits the watchlist; the worker pushes its
edits to the vault; the database owns the watchlist.

## Decision

The database owns the watchlist: for each company, the board, the recipe, the rendering, the
quirks, the pay, the remote work, the mode and whether the board needs a browser. A scan saves
its facts through a tool on the service layer. The owner edits the watchlist in the app or through
Claude Code on the Mac. After one import, `search/market/` holds no file in the vault.

## Consequences

- A scan writes only to the database, so the worker needs no deploy key that can push.
- The app needs a form to add a company and to edit the watchlist of a company.
- Obsidian no longer shows the watchlist, and a cloud session cannot read it.
- `git log` no longer shows a change to the watchlist. The app keeps no history of the edits.
- The owner chose the database so that all of the market scan is in one place.
- This replaces the watchlist in what stays in the vault in ADR-0028.
