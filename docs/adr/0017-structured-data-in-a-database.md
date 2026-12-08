# ADR-0017: Structured data in a database, prose in the vault

**Status:** Accepted (2026-12-05)

## Context

The edit step lets the owner change the status of an application from the board. Version one
keeps all data in vault files, and the API reads them through a read-only deploy key
([ADR-0003](0003-read-only-deploy-key.md)). The structured data of an application is in the
frontmatter of `posting.md` and in the tables of its `## Fit analysis` section. The market scan
keeps its triage in the table of each `search/market/<company>/index.md`. No note in the vault
uses a Dataview or Bases query on this data.

Options: commit each change to the vault; move the structured data to a database and keep the
prose in the vault; save to a database first and commit to the vault later.

## Decision

The structured data moves to a database. The prose stays in the vault. The data that moves:

- The frontmatter of each `applications/<slug>/posting.md`.
- The requirements table and the gaps of each fit analysis.
- The rows and the sweep log of each company index. `search/market/shortlist.md` becomes a query.

These stay in the vault: the posting text, the verdict and direction paragraphs, `resume.yaml`,
the listing records, and all of `experience/`. The listing records move to the database too. See
[ADR-0028](0028-the-database-owns-the-market-scan.md).

## Consequences

- The board writes a status to the database. It does not need write access to the vault.
- `/fit`, `/resume` and `/scan` must read and write the database instead of these files. How they
  reach it is a separate decision.
- The data of one application is in two places, the database and its folder. The application
  slug is the key that joins them.
- Obsidian no longer shows the status, the verdict or the triage of a note.
- The readers in [ADR-0015](0015-api-reads-the-fit-analysis.md) and
  [ADR-0016](0016-shortlist-from-the-company-indexes.md) copy the data from the files on each
  load, until the skills write the database. See
  [ADR-0025](0025-copy-the-structured-data-on-each-load.md).
- Which database, and where it runs, is a separate decision.
