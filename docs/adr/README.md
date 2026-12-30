# Architecture decisions

One file per decision. A decision that changes gets a new file, and the old file's status names the
file that replaces it.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-nextjs-with-typescript.md) | Next.js with TypeScript | Accepted |
| [0002](0002-in-memory-vault-index.md) | One vault index held in memory | Accepted |
| [0003](0003-read-only-deploy-key.md) | A read-only deploy key for the vault | Accepted |
| [0004](0004-docker-container.md) | Run in a Docker container | Accepted |
| [0005](0005-github-builds-the-image.md) | GitHub builds the image | Accepted |
| [0006](0006-tailwind-with-shadcn-ui.md) | Tailwind CSS with shadcn/ui | Accepted |
| [0007](0007-serve-the-committed-resume-pdf.md) | Serve the committed resume PDF | Accepted |
| [0008](0008-rest-api-with-generated-openapi-docs.md) | A REST API with generated OpenAPI docs | Accepted |
| [0009](0009-separate-api-service-with-hono.md) | A separate API service, built with Hono | Accepted |
| [0010](0010-monorepo-with-openapi-contract.md) | One repo, two apps, and the OpenAPI document as the contract | Accepted |
| [0011](0011-three-test-layers.md) | Three test layers, with one browser test per acceptance criterion | Accepted |
| [0012](0012-problem-details-and-json-logs.md) | Problem Details for errors, JSON lines for logs | Accepted |
| [0013](0013-opentelemetry-with-optional-viewer.md) | OpenTelemetry tracing, with an optional viewer | Accepted |
| [0014](0014-orval-generates-the-web-client.md) | Orval generates the Web API client | Accepted |
| [0015](0015-api-reads-the-fit-analysis.md) | The API reads the fit analysis into data | Accepted |
| [0016](0016-shortlist-from-the-company-indexes.md) | The shortlist comes from the company indexes | Accepted |
| [0017](0017-structured-data-in-a-database.md) | Structured data in a database, prose in the vault | Accepted |
| [0018](0018-postgres-with-pgvector-on-the-home-server.md) | Postgres with pgvector on the home server | Accepted |
| [0019](0019-a-worker-runs-the-vault-skills-on-request.md) | A worker container runs the vault skills on request | Superseded by [0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) |
| [0020](0020-the-worker-uses-an-anthropic-api-key.md) | The worker uses an Anthropic API key | Superseded by [0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) |
| [0021](0021-jobs-start-from-the-app-or-the-mac.md) | Jobs start from the app or the owner's Mac | Accepted |
| [0022](0022-the-worker-has-no-browser.md) | The worker has no browser | Superseded by [0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) |
| [0023](0023-postgres-in-docker-for-development-and-tests.md) | Postgres in Docker for development and tests | Accepted |
| [0024](0024-drizzle-for-queries-and-migrations.md) | Drizzle for queries and migrations | Accepted |
| [0025](0025-copy-the-structured-data-on-each-load.md) | Copy the structured data from the vault on each load | Accepted |
| [0026](0026-one-service-layer-and-task-shaped-mcp-tools.md) | One service layer, and task-shaped MCP tools | Accepted |
| [0027](0027-the-database-owns-the-status.md) | The database owns the status of an application | Accepted |
| [0028](0028-the-database-owns-the-market-scan.md) | The database owns the market scan | Accepted |
| [0029](0029-a-jobs-table-with-durable-steps.md) | A jobs table with durable steps | Superseded by [0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) |
| [0030](0030-server-sent-events-for-a-running-job.md) | Server-sent events for a running job | Superseded by [0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) |
| [0031](0031-limits-on-a-worker-scan.md) | Limits on a worker scan | Superseded by [0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) |
| [0032](0032-the-database-owns-the-watchlist.md) | The database owns the watchlist | Accepted |
| [0033](0033-the-worker-reads-the-vault-clone-of-the-api.md) | The worker reads the vault clone of the API | Superseded by [0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) |
| [0034](0034-the-database-owns-the-application.md) | The database owns the application | Accepted |
| [0035](0035-agent-work-runs-in-claude-code-on-the-mac.md) | Agent work runs in Claude Code on the Mac | Superseded by [0037](0037-agent-work-runs-on-a-schedule-on-the-home-server.md) |
| [0037](0037-agent-work-runs-on-a-schedule-on-the-home-server.md) | Agent work runs on a schedule on the home server | Accepted |
