# ADR-0022: The worker has no browser

**Status:** Superseded by [ADR-0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) (2026-12-09)

## Context

A scan reads each job board on the watchlist. On 5 Dec 2026 the watchlist had 118 companies.
About 113 have a plain HTTP route: a JSON API, Greenhouse, Lever, or data embedded in the page.
About five need a browser, and one of them returns 403 to `curl`.

Options: no browser in the worker; headless Chromium through Playwright in the worker.

## Decision

The worker has no browser. A scan in the worker sweeps each board that works over plain HTTP. It
skips each board that the watchlist marks as needing a browser, and lists the skipped boards in
the result of the job.

## Consequences

- The worker image holds Claude Code and git only.
- The owner sweeps a skipped board from the Mac with Claude in Chrome. That scan writes its rows
  through the API ([ADR-0021](0021-jobs-start-from-the-app-or-the-mac.md)).
- The watchlist must mark each board that needs a browser.
- Headless Chromium lost because it adds a few hundred MB to the image, and boards that block
  `curl` often block a headless browser too.
