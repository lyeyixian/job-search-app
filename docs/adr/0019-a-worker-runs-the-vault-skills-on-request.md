# ADR-0019: A worker container runs the vault skills on request

**Status:** Superseded by [ADR-0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) (2026-12-09)

## Context

The skills `/fit`, `/resume` and `/scan` write to the database on the home server
([ADR-0018](0018-postgres-with-pgvector-on-the-home-server.md)) and write prose to the vault. A
scan runs for minutes. It needs Claude Code, a browser for some job boards, and a vault key that
can push. The owner wants each skill run to start only when the owner asks for it. The owner
wants the vault data to stay on the home server. Claude Managed Agents runs agents on Anthropic's
servers.

Options: a separate worker container; the Agent SDK inside the API; no worker, with the skills
run only from Claude Code on the owner's Mac; Claude Managed Agents.

## Decision

A third container, the worker, runs the vault skills through the Claude Agent SDK, in its own
clone of the vault. The API writes a job to a table in Postgres. The worker takes the job, runs
the skill, and writes the result and the job state back. The worker runs only jobs that the owner
starts. It has no schedule.

## Consequences

- The app can start a scan and a fit analysis.
- The worker image holds Claude Code and git, with no browser
  ([ADR-0022](0022-the-worker-has-no-browser.md)). The API image does not change.
- The worker holds a second deploy key with write access. The key of the API stays read-only.
  This replaces the last consequence of [ADR-0003](0003-read-only-deploy-key.md).
  [ADR-0033](0033-the-worker-reads-the-vault-clone-of-the-api.md) replaces the own clone and the
  write key: the worker reads the clone of the API and has no key.
- A long or failed run does not stop the pages.
- The project builds and releases a third image.
- The API lost because it would hold the write key and share a process with each page load. No
  worker lost because the app could not start a scan. Claude Managed Agents lost because the
  vault data would leave the home server.
