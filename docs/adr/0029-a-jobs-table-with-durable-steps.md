# ADR-0029: A jobs table with durable steps

**Status:** Superseded by [ADR-0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) (2026-12-09)

## Context

The API writes a job to Postgres and the worker runs it
([ADR-0019](0019-a-worker-runs-the-vault-skills-on-request.md)). A scan runs for minutes, one
company after the other, and the worker can stop in the middle: a restart, a deploy, a failed
call to the model. Issue 21 asks that a retry does not do the finished work again.

Options: our own jobs table; pg-boss; graphile-worker.

## Decision

Postgres has a `jobs` table with one row for each job, and a `job_steps` table with one row for
each step of a job, such as one company of a scan. The worker takes a job with
`SELECT ... FOR UPDATE SKIP LOCKED`, saves each step when the step is done, and on a retry skips
the steps that are done. Each write of a step gives the same result if it runs again.

## Consequences

- A stop in the middle loses at most the step that was running.
- Two workers never take the same job, so a second worker needs no change.
- The app reads the state of a job and of each step from the same tables.
- The project owns the claim and the retry code, about 150 lines, and its tests.
- The libraries lost because the project needs its own step table with either of them, and the
  libraries add only the claim and the retry, which the owner wants to own.
