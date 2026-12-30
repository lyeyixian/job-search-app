# ADR-0035: Agent work runs in Claude Code on the Mac

**Status:** Superseded by [ADR-0037](0037-agent-work-runs-on-a-schedule-on-the-home-server.md) (2026-12-30)

## Context

[ADR-0019](0019-a-worker-runs-the-vault-skills-on-request.md) added a worker that runs `/scan`
and `/fit` from the app, and [ADR-0020](0020-the-worker-uses-an-anthropic-api-key.md) gave it an
Anthropic API key, because the Agent SDK asks apps to use a key and not a claude.ai login. A scan
of one company cost about $0.30 and a fit analysis about $1.50 on that key. A scan of all the
companies on the watchlist would cost about $33. Claude Code on the owner's Mac runs the same
skills on the owner's subscription, and it already saves through the MCP tools of the API
([ADR-0026](0026-one-service-layer-and-task-shaped-mcp-tools.md)). The owner wants to change the
data of the app by talking to a coding agent, not by clicking buttons that the app builds for each
need.

Options: the worker for all agent work; Claude Code on the Mac for a scan of all companies and the
worker for one-click actions; Claude Code on the Mac for all agent work.

## Decision

All agent work runs in Claude Code on the owner's Mac, on the owner's subscription, and saves
through the MCP tools. The app has no worker, no jobs table and no API key. An action in the app
that needs an agent gives the command to run in Claude Code.

## Consequences

- Agent work costs nothing on top of the subscription, and counts toward its usage limits.
- The app cannot run an agent. A scan or a fit analysis needs the Mac awake and on the tailnet.
- The page does not follow a running scan. It shows the result after a reload.
- The project builds and releases two images again, and the server holds no API key.
- The owner chose this to run all agent work on the subscription, which costs less than the key.
- A new need becomes a tool, a command or a skill for the agent first, and a page in the app only
  when reading the data needs one.
- This replaces ADR-0019, ADR-0020, ADR-0022, ADR-0029, ADR-0030, ADR-0031 and ADR-0033, and the
  jobs in ADR-0021.
