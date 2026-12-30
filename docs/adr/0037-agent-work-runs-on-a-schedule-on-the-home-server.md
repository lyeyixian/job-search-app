# ADR-0037: Agent work runs on a schedule on the home server

**Status:** Accepted (2026-12-30)

## Context

[ADR-0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) runs all agent work in Claude Code on
the owner's Mac, and each run starts when the owner asks. The owner wants a look for new roles to
run every day with no help, also when the Mac is closed. Infinitary, which runs the owner's coding
agents, is on the home server. It can start Claude Code on a schedule, on the same subscription.

Options: Infinitary on the home server, on a schedule; a scheduled task in the Claude app on the
Mac; the owner starts each run in Claude Code on the Mac.

## Decision

Infinitary on the home server runs the agent work, on a schedule or when the owner asks. It uses the
owner's subscription and saves through the MCP tools. The app has no worker, no jobs table and no
API key. The owner can still run a skill in Claude Code on the Mac.

## Consequences

- Agent work runs with the Mac closed. It does not run when the home server or Infinitary is off.
- More agent work counts toward the usage limits of the subscription.
- An agent can change the data when nobody watches. So a nightly backup of the database comes
  before the first scheduled run. Each run gives the owner a list of its changes.
- The scheduled task on the Mac lost because it needs the Mac awake.
- The owner as the starter of each run lost because the search then stops when the owner is busy.
- An action in the app that needs an agent still gives a command to run.
- A board that needs a browser is read with the browser of Infinitary, not with Chrome on the Mac.
- This replaces ADR-0035. It also replaces the part of
  [ADR-0021](0021-jobs-start-from-the-app-or-the-mac.md) that says where a job starts, and the
  browser line of [ADR-0028](0028-the-database-owns-the-market-scan.md).
