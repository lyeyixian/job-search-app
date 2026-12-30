# ADR-0021: Jobs start from the app or the owner's Mac

**Status:** Accepted (2026-12-05)

## Context

Since [ADR-0017](0017-structured-data-in-a-database.md), `/fit`, `/resume` and `/scan` write to
the database on the home server. Only devices on the tailnet can reach the server. Claude
sessions in the cloud are not on the tailnet, and they made most of the fit analyses and resumes
so far.

Options: cloud sessions join the tailnet with an ephemeral Tailscale key; jobs start only from
the app or the owner's Mac; Tailscale Funnel exposes the job endpoint with a bearer token.

## Decision

A job starts from the home server or from Claude Code on the owner's Mac, as
[ADR-0037](0037-agent-work-runs-on-a-schedule-on-the-home-server.md) says. Cloud sessions do not reach the home server.

## Consequences

- No part of the server is on the public internet, and no Tailscale key is in a cloud
  environment.
- Cloud sessions can still change the app code and the vault prose. They cannot run `/fit`,
  `/resume` or `/scan`.
- The Mac does not connect to Postgres. It starts a job through the API, like the app does.
  [ADR-0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) removes the jobs: the app starts no
  agent work, and the agents save through the MCP tools.
- Funnel lost because it puts part of an app with no sign-in on the internet.
