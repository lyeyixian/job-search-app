# Stack

The frameworks and libraries, each with its job. The last column links to the decision record, or
says "Agreed" for a choice made on 14 Nov 2026 with no record of its own. The exact
versions are in each `package.json` and in `pnpm-lock.yaml`. Each package is at its latest
version, with TypeScript 7, Node 26 and pnpm 12.

## Web

| Layer | Choice | Job | Status |
|---|---|---|---|
| Language | TypeScript | All Web code | [ADR-0001](../adr/0001-nextjs-with-typescript.md) |
| Framework | Next.js, App Router | Server rendering and page routes | [ADR-0001](../adr/0001-nextjs-with-typescript.md) |
| Components | shadcn/ui on Radix | Menu, tabs, tables, badges, filters | [ADR-0006](../adr/0006-tailwind-with-shadcn-ui.md) |
| Styling | Tailwind CSS | Layout and phone breakpoints | [ADR-0006](../adr/0006-tailwind-with-shadcn-ui.md) |
| Markdown view | react-markdown, on unified with remark and rehype | Turns a note body into HTML with links | [ADR-0001](../adr/0001-nextjs-with-typescript.md) |
| PDF view | PDF.js | Draws the resume PDF that the database holds | [ADR-0007](../adr/0007-serve-the-committed-resume-pdf.md), [ADR-0036](../adr/0036-the-database-owns-the-tailored-resume.md) |
| API client | Orval | Types and `fetch` functions generated from the OpenAPI document | [ADR-0014](../adr/0014-orval-generates-the-web-client.md) |

## API

| Layer | Choice | Job | Status |
|---|---|---|---|
| Language | TypeScript | All API code | [ADR-0009](../adr/0009-separate-api-service-with-hono.md) |
| Framework | Hono on Node | Routes and middleware | [ADR-0009](../adr/0009-separate-api-service-with-hono.md) |
| Schemas | Zod | Requests, responses and note frontmatter | [ADR-0008](../adr/0008-rest-api-with-generated-openapi-docs.md) |
| OpenAPI | `@hono/zod-openapi` | Builds the OpenAPI document from the schemas | Agreed |
| Docs page | Scalar | Shows the OpenAPI document at `/api/docs` | Agreed |
| MCP server | `@modelcontextprotocol/sdk` 1.32.2 | The MCP server and its tools at `/api/mcp` | Proposed |
| Frontmatter | gray-matter | Splits a note into YAML and body | Agreed |
| Markdown | unified with remark | Parses a note and finds its links | Agreed |
| Logging | pino | One JSON line per request, with the trace id | [ADR-0012](../adr/0012-problem-details-and-json-logs.md) |
| Vault sync | git command line | `git pull` in the vault clone | [ADR-0003](../adr/0003-read-only-deploy-key.md) |
| Database driver | postgres (Postgres.js) | The connection pool to Postgres | [ADR-0024](../adr/0024-drizzle-for-queries-and-migrations.md) |
| Server-sent events | `streamSSE` of Hono | Streams each change of a job to the browser | [ADR-0030](../adr/0030-server-sent-events-for-a-running-job.md) |
| Resume render | uv and Python 3 in the API image | Runs `tools/resume/render.py` of the vault to make a resume PDF | [ADR-0036](../adr/0036-the-database-owns-the-tailored-resume.md) |
| Queries and migrations | Drizzle ORM, drizzle-kit | The schema in TypeScript, typed queries, and the SQL migrations in `apps/api/drizzle/` | [ADR-0024](../adr/0024-drizzle-for-queries-and-migrations.md) |

## Worker

The worker is a second entry point of the API package, `src/worker.ts`, and uses the same database
driver, queries and logging.

| Layer | Choice | Job | Status |
|---|---|---|---|
| Agent | `@anthropic-ai/claude-agent-sdk` 0.3.337, with its Claude Code binary | Runs `/scan` for one company or `/fit --listing` for one listing, with the vault skills and the MCP tools of the API | [ADR-0019](../adr/0019-a-worker-runs-the-vault-skills-on-request.md) |
| Model | `claude-opus-5-5`, set by `WORKER_MODEL` | The model of a scan. The owner chose it on 8 Dec 2026. | Agreed |
| Sign-in | Anthropic API key in a Compose secret | The key of the Agent SDK | [ADR-0020](../adr/0020-the-worker-uses-an-anthropic-api-key.md) |
| Wake-up | Postgres `LISTEN` and `NOTIFY` on the channel `jobs` | Wakes the worker for a new job, and the API for a change of a job | [ADR-0030](../adr/0030-server-sent-events-for-a-running-job.md) |

## Both services

| Layer | Choice | Job | Status |
|---|---|---|---|
| Runtime | Node, current LTS | Runs each service | Agreed |
| Tracing | OpenTelemetry SDK, OTLP export | One trace per page load across both services | [ADR-0013](../adr/0013-opentelemetry-with-optional-viewer.md) |
| Trace viewer | Grafana | Shows traces, only when the tracing profile runs. Not set up yet. | Agreed |
| Package manager | pnpm workspaces | One repo, two apps | [ADR-0010](../adr/0010-monorepo-with-openapi-contract.md) |
| Unit and API tests | Vitest | The vault module and each endpoint | [ADR-0011](../adr/0011-three-test-layers.md) |
| Test database | Testcontainers, `@testcontainers/postgresql` | One Postgres in Docker for each test run | [ADR-0023](../adr/0023-postgres-in-docker-for-development-and-tests.md) |
| Browser tests | Playwright | One test per acceptance criterion | [ADR-0011](../adr/0011-three-test-layers.md) |
| Lint and format | Biome | One tool for lint and format, with its Next.js rule group | Agreed |
| Checks | GitHub Actions | Six required jobs on each pull request, see [checks](checks.md) | Agreed |
| Database | PostgreSQL 18 with pgvector, image `pgvector/pgvector:pg18` | The structured data of the vault | [ADR-0018](../adr/0018-postgres-with-pgvector-on-the-home-server.md) |
| Container | Docker, Docker Compose | Runs the services on the server, and Postgres for development | [ADR-0004](../adr/0004-docker-container.md) |
| Build | GitHub Actions | Builds and pushes the three images | [ADR-0005](../adr/0005-github-builds-the-image.md) |
| Registry | GitHub Container Registry | Holds the public images | [ADR-0005](../adr/0005-github-builds-the-image.md) |
| Network | Tailscale, `tailscale serve` | Private HTTPS access | [ADR-0004](../adr/0004-docker-container.md) |

