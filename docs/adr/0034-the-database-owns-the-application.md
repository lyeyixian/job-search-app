# ADR-0034: The database owns the application

**Status:** Accepted (2026-12-09)

## Context

The owner wants to promote a listing from the app, with `Create application` on the page of the
listing. The worker then runs `/fit` for the listing. `/fit` writes `applications/<slug>/posting.md`
to the vault: the posting text, the frontmatter and the fit analysis.
[ADR-0033](0033-the-worker-reads-the-vault-clone-of-the-api.md) gives the worker the vault clone
of the API, read-only, with no key. It says that a worker skill that writes prose to the vault
needs a new decision.

[ADR-0017](0017-structured-data-in-a-database.md) moved the structured data of an application to
the database and kept the prose in the vault. So the planned step, in which `/fit` saves the
structured data through a tool such as `save_fit_analysis`, still writes the posting text and the
verdict and direction paragraphs to the vault.

Options: the worker gets its own clone and a write key, and pushes the new application to the
vault; the worker pushes a branch and opens a pull request in the vault; the database owns all of
the application, the prose included.

## Decision

The database owns all of each application: the frontmatter, the posting text,
the verdict and direction paragraphs, the requirements table and the gaps. `/fit` saves the
application through tools on the service layer
([ADR-0026](0026-one-service-layer-and-task-shaped-mcp-tools.md)), from the worker or from Claude
Code on the owner's Mac. `/fit` does not write `posting.md`. The worker keeps the read-only
vault clone of ADR-0033, and has no key.

One last import copies each application that is in the vault now into the database. After it,
the load stops reading `applications/*/posting.md`, and a second run of `/fit` reads the
application from the database. The owner chose this on 2026-12-09 over a database for the new
applications only, so that the app reads applications from one place.

## Consequences

- The app shows a new application the moment the fit analysis ends, with no `git pull`.
- The server holds no vault key with write access.
- `/fit` changes in the vault repo. `/resume` reads the posting and the fit analysis through a
  tool, not from `posting.md`.
- Claude sessions in the cloud can no longer run `/fit`, also for a pasted posting, because they
  cannot reach the server ([ADR-0021](0021-jobs-start-from-the-app-or-the-mac.md)).
- Obsidian no longer shows an application or its fit analysis. The `posting.md` files stay in
  the vault after the import, out of date, until the owner removes them.
- The links from the evidence of a fit analysis to an achievement, and the backlinks of a role
  note, come from the database.
- The push to the vault lost because it puts a write key back on the server, one day after
  ADR-0033 took it away. The pull request lost because the application shows only after a merge
  on GitHub and a Refresh.
- This replaces the posting text and the verdict and direction paragraphs in the list of what
  stays in the vault in ADR-0017, and the copy of the frontmatter and the fit analysis on each load in
  [ADR-0025](0025-copy-the-structured-data-on-each-load.md) and
  [ADR-0027](0027-the-database-owns-the-status.md).
