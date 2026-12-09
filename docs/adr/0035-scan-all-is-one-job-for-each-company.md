# ADR-0035: Scan all is one job for each company

**Status:** Accepted (2026-12-09)

## Context

The owner wants one button that scans all companies, so that `Scan now` on each company is not
necessary. A job can hold many companies, one step for each
([ADR-0029](0029-a-jobs-table-with-durable-steps.md)), but a job stops before its next step when
its steps cost $10 or more ([ADR-0031](0031-limits-on-a-worker-scan.md)). About 110 companies
have the mode `active` today. A scan costs about $0.30 in the middle case, so all of them cost
about $33, and one job would stop after about 30 companies.

Options: one job with a cap of $40; one job with the cap of $10, where a second press goes on
with the companies that no sweep found today; one job for each company; one job of only the
companies that no sweep found in 7 days.

## Decision

`Scan all` adds one scan job for each company, with one step each. Each job keeps the limits of
ADR-0031, so each company has 60 turns and $3. No limit stops the total of one press. A new table,
`scan_all_jobs`, groups the jobs of one press, so that the list of companies can show the
progress and the totals.

## Consequences

- A loop of the agent costs at most $3, as for `Scan now`. A press of `Scan all` costs about $33
  today and has no cap.
- The worker runs the jobs one after the other, so a press takes about 2.5 to 3.5 hours today. A
  `Scan now` after the press waits until the jobs of the press end.
- A company with a scan that is waiting or running is not in the press. A scan of one company in
  the press is refused, as for any busy company.
- The listings page of each company shows its own job with no change.
- One job with a cap of $40 lost because the owner chose no total cap. The cap of $10 with a
  second press lost because it needs about four presses. A scan of only the companies that no
  sweep found in 7 days lost because a first press still stops after about 30 companies.
