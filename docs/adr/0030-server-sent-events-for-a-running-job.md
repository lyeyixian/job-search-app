# ADR-0030: Server-sent events for a running job

**Status:** Superseded by [ADR-0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) (2026-12-09)

## Context

The app shows a scan while the worker runs it, one step after the other
([ADR-0029](0029-a-jobs-table-with-durable-steps.md)). The worker and the API are separate
containers that share Postgres. The browser reaches the API through the proxy of Web and
`tailscale serve`.

Options: the page asks for the state of the job every 2 seconds; the API streams each change to
the page as server-sent events.

## Decision

The API serves the events of a job at one URL as `text/event-stream`. When the worker saves a
step or changes the state of a job, it sends `NOTIFY` on a Postgres channel. The API listens on
that channel and sends an event to each page that follows the job. A new stream starts with the
current state, so a page that connects late or connects again misses nothing.

## Consequences

- The page shows a step the moment the worker saves it.
- The API holds one Postgres connection for `LISTEN`, and one open response for each page that
  follows a job.
- The proxy of Web and `tailscale serve` must pass a stream without a buffer. The API sends a
  comment line at a fixed interval, so that no part of the path closes a quiet stream.
- A dropped stream connects again by itself in the browser, and the first event gives the
  current state.
- Polling lost because the owner chose the events.
