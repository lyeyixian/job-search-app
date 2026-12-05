# ADR-0004: Run in a Docker container

**Status:** Accepted (2026-11-14)

## Context

The app runs on a home server and is reached over Tailscale with no sign-in.

Options: a Docker container, a plain systemd service.

## Decision

The app runs in a Docker container managed by Docker Compose. The container publishes its port on `127.0.0.1` only. `tailscale serve` on the host forwards the tailnet HTTPS address to that port.

## Consequences

- Since [ADR-0009](0009-separate-api-service-with-hono.md) there are two containers, Web and API. Only Web has a port on the host. The API image carries git.
- The vault clone lives in a volume. The deploy key is a read-only mount.
- Only devices on the tailnet can open the app.
- The worker container gets an Anthropic API key as a mounted file. See [ADR-0020](0020-the-worker-uses-an-anthropic-api-key.md).
