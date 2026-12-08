# Local development

How to run the app on your machine. Agreed on 14 Nov 2026.

Both services run on your machine with hot reload. Postgres runs in Docker. See
[ADR-0023](../adr/0023-postgres-in-docker-for-development-and-tests.md).

## Run the app

1. Install Node 26, pnpm 12 and Docker.
2. Run `pnpm install`.
3. Run `pnpm dev`.
4. Open `http://localhost:3000`.

`pnpm dev` starts Postgres from `compose.dev.yaml` first, on port 5432 of this machine only.
Web listens on port 3000 and the API on port 3001. The API docs page is at
`http://localhost:3000/api/docs`.

The app shows the made-up vault in `fixtures/vault/`.

`pnpm dev` does not start the worker. To run a scan from the app, run
`pnpm dev:worker` in a second terminal. It runs a stand-in for the agent
that calls the MCP tools with no model and no key, so a scan costs nothing. The recipe of the
company picks the result: `e2e:limit` stops at the turn limit, `e2e:fail` fails, and `e2e:slow`
runs for 8 seconds.

To run the real agent, add these lines to `apps/api/.env.local`. Use absolute paths, because the
file does not expand `~`. Each scan then costs money, up to $3 for each company.

```sh
VAULT_PATH=/absolute/path/to/vault
WORKER_AGENT=sdk
ANTHROPIC_API_KEY_FILE=/absolute/path/to/anthropic-api-key
```

The worker reads `.env.local` only when it starts. After a change to the file, stop
`pnpm dev:worker` and start it again. The `worker ready` line of its log shows the agent:
`"agent":"sdk"` or `"agent":"fixture"`.

## Use your real vault

1. Make a file `apps/api/.env.local`. Git ignores this file.
2. Add the line `VAULT_PATH=` with the full path of your vault clone.
3. Start `pnpm dev` again.

The app shows your real notes, with the changes that you did not push.

## What VAULT_PATH does

| `VAULT_PATH` | The API reads | Refresh |
|---|---|---|
| Not set | `fixtures/vault/` | Reads the files again. No pull. |
| A folder with no git remote | That folder | Reads the files again. No pull. |
| A git clone with a remote | That clone | Runs `git pull`, then reads the files. |

The API also pulls when it starts, by the same rule. The pull uses your own git login and only
moves forward. Changes that you did not commit stay. If the pull fails, the API shows the clone
as it is. To stop the pull, point `VAULT_PATH` at a folder with no git remote.

## Commands

| Command | Result |
|---|---|
| `pnpm dev` | Starts Postgres, then the API and Web with hot reload |
| `pnpm dev:worker` | Starts the worker with the stand-in agent and hot reload |
| `pnpm test` | Runs the unit tests and the API tests. Testcontainers starts Postgres in Docker. |
| `pnpm --filter @job-search/api db:generate` | Writes a SQL migration in `apps/api/drizzle/` for a change to `src/db/schema.ts` |
| `docker compose -f compose.dev.yaml down -v` | Stops the development Postgres and deletes its data |
| `pnpm e2e` | Runs the browser tests |
| `pnpm openapi` | Writes `docs/api/openapi.json` and the Web types again |
| `pnpm lint` | Runs Biome and the type check |
| `pnpm format` | Lets Biome fix the format and the import order |
| `pnpm docs:check` | Checks the links between docs and parses each Mermaid diagram |
| `docker compose up --build` | Builds and runs the three images as the server runs them. The worker needs a key in `./anthropic-api-key`. |

## Browser tests

`pnpm e2e` starts both services and the worker with the stand-in agent if they do not run.
Before the first run, install the browser
with `pnpm --filter @job-search/web exec playwright install chromium`.

## Rules

- Do not put real vault content in the repo. The repo is public.
- Use `docker compose up --build` to check the images before a release. Do not use it for daily
  work.
