# ADR-0031: Limits on a worker scan

**Status:** Superseded by [ADR-0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) (2026-12-09)

## Context

The worker runs `/scan` with the Agent SDK, one company per step
([ADR-0029](0029-a-jobs-table-with-durable-steps.md)). Each step costs money and time, and an agent
that loops has no natural end. A trial on 2026-12-08 scanned three companies: 15 to 24 turns,
$0.98 to $1.21 at API prices, and 2 to 3 minutes each. Most of the cost was the reading of the
skill and the vault, so the size of a board changed the cost less than the number of new
listings.

Options: 60 turns and $3 per company with $10 for a job; 40 turns and $2 per company with $5 for
a job; per-company limits only.

## Decision

The worker gives each step `maxTurns: 60` and `maxBudgetUsd: 3`. A job stops before its next step
when its steps together cost $10 or more.

## Consequences

- A first scan of a large board, where each listing is new, fits in the limit of one company.
- A step that hits a limit ends with the listings that it triaged before the limit saved, and the
  page shows that the step stopped at a limit.
- A job of up to about 8 companies that change little fits under the cap of the job.
- The worker reads the cost of each step from the result of the SDK and saves it on the step.
- The tighter limits lost because a first scan of a large board could stop partway. Per-company
  limits only lost because a long job would have no cap.
