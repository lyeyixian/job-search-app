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
The Compose project of this database is `job-search-app-dev` in every folder, so it is not part of
a running app. All clones on one machine use this one database.
Web listens on port 3000 and the API on port 3001. The API docs page is at
`http://localhost:3000/api/docs`.

The app shows the made-up vault in `fixtures/vault/`.

To run a scan or a fit analysis against the local app, add the MCP tools of the local API to
Claude Code, and run `/scan` or `/fit` in the vault folder:

```sh
claude mcp add --transport http job-search-local http://localhost:3000/api/mcp
```

The app has no worker. Agent work runs in Claude Code, on the home server through Infinitary or
on your Mac ([ADR-0037](../adr/0037-agent-work-runs-on-a-schedule-on-the-home-server.md)).

## A database from before the project name

The development database once had the name of its folder. Its volume is `<folder>_dev-db-data`.
`pnpm dev` does not use it now, and no command on this page deletes it. To list these volumes,
run `docker volume ls --filter name=dev-db-data`.

If `pnpm dev` says that port 5432 is already allocated, the old container can still run. Stop it
by its volume, because its name can be the same as the name of a container of the app:

```sh
docker stop $(docker ps -q --filter volume=<folder>_dev-db-data)
```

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
| `pnpm test` | Runs the unit tests and the API tests. Testcontainers starts Postgres in Docker. |
| `pnpm --filter @job-search/api db:generate` | Writes a SQL migration in `apps/api/drizzle/` for a change to `src/db/schema.ts` |
| `docker compose -f compose.dev.yaml down -v` | Stops the development Postgres and deletes its data, in the project `job-search-app-dev` only |
| `pnpm e2e` | Starts Web, the API and an empty Postgres on ports of their own, and runs the browser tests |
| `pnpm openapi` | Writes `docs/api/openapi.json` and the Web types again |
| `pnpm lint` | Runs Biome and the type check |
| `pnpm format` | Lets Biome fix the format and the import order |
| `pnpm docs:check` | Checks the links between docs and parses each Mermaid diagram |
| `docker compose up --build` | Builds and runs the two images and Postgres as the server runs them, on port 3200. See [Check the images](#check-the-images). |

## Check the images

Use this to check the two images before a release. Do not use it for daily work.

1. Run `docker compose up --build` in the root of the repo.
2. Open `http://localhost:3200`. The app shows the made-up vault in `fixtures/vault/`.
3. Press Ctrl+C to stop the check.
4. Run `docker compose -p job-search-app-check down -v` to remove its containers and its data.

Compose reads `compose.yaml`, which is the file of the server, and then `compose.override.yaml`. The
second file gives the check a project, image names and a port of its own in every folder. Thus you
can run these commands on the machine that runs the app.

- Do not add `-f compose.yaml`. Compose then ignores `compose.override.yaml`, and in a folder named
  `job-search-app` the command replaces the containers of a running app.
- Do not copy `compose.override.yaml` to the server.
- All clones on one machine share the project `job-search-app-check`. Run one check at a time.

## Browser tests

Before the first run, install the browser
with `pnpm --filter @job-search/web exec playwright install chromium`. Docker must run.

`pnpm e2e` always starts its own services, and stops them at the end. It does not use an app that
already runs, so you can run it beside a running app.

| Service | Port | Data |
|---|---|---|
| Web | 3100 | The API on port 3101 |
| API | 3101 | `fixtures/vault/`, also if `apps/api/.env.local` names a different vault |
| Postgres | 3102 | An empty database. The run removes it at the end. |

- If one of these ports is taken, the run stops before the first test. The message names the port.
- Two runs at the same time are not possible on one machine, because they use the same ports.
- Do not start or stop a container during the run, for example for a check of the images. Chromium
  then stops its open requests with `net::ERR_NETWORK_CHANGED`, and a test can fail.
- Stop `pnpm dev` first if it runs in the same folder. Next.js permits one development server for
  each folder.

## Rules

- Do not put real vault content in the repo. The repo is public.
