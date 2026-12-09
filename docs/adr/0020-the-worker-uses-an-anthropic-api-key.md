# ADR-0020: The worker uses an Anthropic API key

**Status:** Superseded by [ADR-0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) (2026-12-09)

## Context

The worker runs the vault skills through the Claude Agent SDK
([ADR-0019](0019-a-worker-runs-the-vault-skills-on-request.md)). The SDK documentation tells apps
built on the SDK to use an API key, not a claude.ai login.

Options: an Anthropic API key; a subscription token from `claude setup-token`.

## Decision

The worker signs in with an Anthropic API key. The key is a file on the server, mounted
read-only into the worker container only. The worker records the token count and the cost of each
run with the job.

## Consequences

- Each run is billed per token, apart from the owner's subscription.
- The cost of each run is visible in the job table and in the traces.
- The key is never in the repo, an image or an environment file that Compose prints.
- The subscription token lost because the SDK documentation asks SDK apps not to use claude.ai
  login.
- This replaces the plan to mount the Claude Code login in
  [ADR-0004](0004-docker-container.md) and [ADR-0009](0009-separate-api-service-with-hono.md).
