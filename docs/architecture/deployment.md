# Deployment

Where each part runs, and how a new version gets there.

## Deployment: version one

On which machine does each part run, and what connects the machines?

```mermaid
%%{init: {"theme":"base","themeVariables":{"fontFamily":"system-ui, sans-serif","fontSize":"14px","lineColor":"#8b949e","clusterBkg":"#161b22","clusterBorder":"#30363d","edgeLabelBackground":"#0d1117","primaryTextColor":"#e6edf3","titleColor":"#e6edf3"},"flowchart":{"curve":"linear","nodeSpacing":40,"rankSpacing":50}}}%%
flowchart TB
    subgraph devices["Own devices, device"]
        browser["<b>Browser</b><br/>[Container: web browser]<br/><small>Shows the pages</small>"]:::container
    end

    other(["<b>Any other device</b><br/>[Person]<br/><small>Not on the tailnet</small>"]):::external

    subgraph home["Home server, server"]
        ts["<b>tailscale serve</b><br/>[External: Tailscale]<br/><small>HTTPS on the tailnet</small>"]:::external
        subgraph compose["Docker Compose, runtime"]
            web["<b>Web</b><br/>[Container: Docker image]<br/><small>Port on 127.0.0.1 only</small>"]:::container
            api["<b>API</b><br/>[Container: Docker image]<br/><small>No port on the host</small>"]:::container
            db["<b>Database</b><br/>[Container: pgvector image]<br/><small>No port on the host</small>"]:::container
            worker["<b>Worker</b><br/>[Container: Docker image]<br/><small>No port on the host</small>"]:::container
        end
        dbvol[("<b>Database data</b><br/>[Volume]<br/><small>db-data</small>")]:::store
        vol[("<b>Vault clone</b><br/>[Volume]<br/><small>Mounted at VAULT_PATH</small>")]:::store
        key[("<b>Deploy key</b><br/>[File]<br/><small>Read-only SSH key</small>")]:::store
        akey[("<b>Anthropic API key</b><br/>[File]<br/><small>Compose secret</small>")]:::store
    end

    anthropic["<b>Anthropic API</b><br/>[External]<br/><small>Runs the model</small>"]:::external

    subgraph gh["GitHub, external service"]
        apprepo[("<b>App repo</b><br/>[External: git]<br/><small>Public app code</small>")]:::external
        actions["<b>GitHub Actions</b><br/>[External]<br/><small>Builds the three images</small>"]:::external
        ghcr[("<b>Container registry</b><br/>[External: ghcr.io]<br/><small>Three public images</small>")]:::external
        vaultrepo[("<b>Vault repo</b><br/>[External: git]<br/><small>Private notes</small>")]:::external
    end

    browser -- "opens pages, HTTPS" --> ts
    other -. "no route" .-x ts
    ts -- "forwards, HTTP" --> web
    web -- "calls, HTTP" --> api
    api -- "SQL" --> db
    dbvol -. "mounted" .-> db
    vol -. "mounted" .-> api
    key -. "mounted" .-> api
    api -- "git pull, SSH" --> vaultrepo
    worker -- "SQL" --> db
    worker -- "MCP tools, HTTP" --> api
    vol -. "mounted read-only" .-> worker
    akey -. "mounted read-only" .-> worker
    worker -- "Agent SDK, HTTPS" --> anthropic
    apprepo -- "starts a build" --> actions
    actions -- "pushes images" --> ghcr
    compose -- "pulls images" --> ghcr

    classDef person fill:#1f6feb,stroke:#58a6ff,color:#ffffff,rx:8,ry:8
    classDef system fill:#1f6feb,stroke:#58a6ff,color:#ffffff,rx:8,ry:8
    classDef container fill:#0c2d6b,stroke:#388bfd,color:#e6edf3,rx:8,ry:8
    classDef component fill:#0c2d6b,stroke:#388bfd,color:#e6edf3,rx:8,ry:8
    classDef store fill:#0c2d6b,stroke:#388bfd,color:#e6edf3
    classDef external fill:#21262d,stroke:#8b949e,color:#c9d1d9,stroke-dasharray:4 3,rx:8,ry:8
```

| Node | Runs | Holds |
|---|---|---|
| Home server | Docker, Tailscale | The containers, the vault clone, the deploy key, the Anthropic API key |
| Web container | Node, the built Next.js app | No data. It can be replaced at any time. |
| API container | Node, the built API, git | The vault index in memory. It can be replaced at any time. |
| Worker container | Node, the built worker, the Agent SDK with its Claude Code binary, git | No data. A job that it was running when it stopped runs again in the next worker ([ADR-0029](../adr/0029-a-jobs-table-with-durable-steps.md)). |
| Database container | PostgreSQL 18 with pgvector | No files of its own. Its data is in the database volume. |
| Volume | | The vault clone. It outlives the containers. |
| Database volume | | The data of Postgres. It outlives the containers. |
| GitHub | Actions, the registry | The app code, the three public images, the private vault |

A third container, the trace viewer, runs only with the `tracing` profile and is not in the
diagram. See [Errors, logging and tracing](errors-and-logging.md).

The four containers share a private Docker network. Web calls the API by its service name, and
the API and the worker call the database by its service name. The worker calls the MCP tools of
the API at `http://api:3001/api/mcp`. The API, the worker and the database have no port on the
host. None has a route from the tailnet, except the API through Web.

The worker image is the `worker` stage of `apps/api/Dockerfile`, and the API image is its last
stage. Compose starts the worker after the API is healthy, because the API runs the migrations.
The worker reads the vault clone of the API through a read-only mount
([ADR-0033](../adr/0033-the-worker-reads-the-vault-clone-of-the-api.md)).

## Sequence: a release

What happens when a pull request merges to `main`?

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Job seeker
    participant Repo as App repo
    participant CI as GitHub Actions
    participant Reg as Container registry
    participant Srv as Home server

    Dev->>Repo: merges a pull request to main
    Repo->>CI: starts the build workflow
    alt the build fails
        CI-->>Dev: a failed check, the server keeps the old version
    else the build works
        CI->>Reg: pushes the three images
        Dev->>Srv: runs docker compose pull and up -d
        Srv->>Reg: pulls the new images
        Srv->>Srv: replaces the containers
        Srv->>Srv: the API pulls the vault and builds the index
    end
```

## Settings

| Setting | Where it is set | Purpose |
|---|---|---|
| `VAULT_DIR` | The environment of `docker compose` on the server | The folder of the vault clone on the server. Compose mounts it at `VAULT_PATH`. With no value, Compose mounts `fixtures/vault/`. |
| `WEB_PORT` | The environment of `docker compose` on the server | The port of Web on `127.0.0.1`. The default is 3000. |
| `VAULT_PATH` | Compose file on the server | The folder of the vault clone inside the API container |
| `API_URL` | Compose file on the server | The address of the API on the Docker network, for Web |
| `POSTGRES_PASSWORD` | The environment of `docker compose` on the server | The password of the database user `job_search`. The default is only for a local check of the images. |
| `DATABASE_URL` | Compose file on the server | The address of the database for the API, with the password from `POSTGRES_PASSWORD` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | The `tracing` profile of the Compose file | Where both services send traces. Not set in normal use. |
| `DEPLOY_KEY_DIR` | The environment of `docker compose` on the server | The folder with the deploy key and `known_hosts`. Compose mounts it read-only at `/deploy-key`. The default is `./deploy-key`. |
| `GIT_SSH_COMMAND` | Compose file on the server | Makes `git pull` use the key and the `known_hosts` file in `/deploy-key` |
| `ANTHROPIC_KEY_FILE` | The environment of `docker compose` on the server | The file with the Anthropic API key. Compose gives it to the worker only, as the secret `anthropic_api_key` at `/run/secrets/anthropic_api_key`. The default is `./anthropic-api-key`. |
| `ANTHROPIC_API_KEY_FILE` | The environment of the worker | The path of the key inside the worker. The default is `/run/secrets/anthropic_api_key`. |
| `MCP_URL` | Compose file on the server | The address of the MCP tools of the API, for the worker. The default is `http://localhost:3001/api/mcp` in development. |
| `WORKER_MODEL` | The environment of the worker | The model of a scan. The default is `claude-opus-5-5`. |
| `WORKER_AGENT` | The environment of the worker, or `apps/api/.env.local` in development | `fixture` runs a stand-in for the agent that calls the tools with no model, and `sdk` runs the real agent. The default is `sdk` in production and `fixture` in development. The browser tests always use `fixture`. |

Only `POSTGRES_PASSWORD` and the Anthropic API key hold a secret value. Set the password in the
environment of the server, not in a file in the repo. The two keys are files on the server and are
never in the repo or an image.

## One-time setup on the server

1. Create an SSH key on the server, and save the host key of GitHub next to it.
2. Add the public key to the vault repo as a deploy key. Do not give it write access.
3. Clone the vault into the volume.
4. Create an Anthropic API key for the worker, and save it in a file next to the Compose file.
   Give the file the mode `600`, and set `ANTHROPIC_KEY_FILE` if it is not `./anthropic-api-key`.
5. Copy the Compose file to the server. Set `VAULT_DIR` and `POSTGRES_PASSWORD`.
6. Run `docker compose up -d`.
7. Run `tailscale serve` to forward the tailnet HTTPS address to the Web port.

The commands for each step, and for an update, are in the [Server runbook](server-runbook.md).

The API runs the database migrations when it starts. Then it runs `git pull` in the vault clone,
and it does that again on each Refresh. The first load after the migration `0001_market_scan`
imports the market scan one time. See [ADR-0028](../adr/0028-the-database-owns-the-market-scan.md).
The first load after the migration `0003_application_owned` imports the applications one time,
with their posting text and their fit analysis. After it, the `posting.md` files of the vault do
not count. See [ADR-0034](../adr/0034-the-database-owns-the-application.md). Deploy this before
the vault's `/fit` and `/resume` call `save_application` and `get_application`. The first load
after the migration `0004_tailored_resume` imports each `resume.yaml` and `resume.pdf` of the vault
one time. After it, those files do not count. See
[ADR-0036](../adr/0036-the-database-owns-the-tailored-resume.md). The API makes a resume PDF with
`uv run tools/resume/render.py` in the vault clone. The first render installs the packages of the
script into the volume `uv-cache`, so it needs PyPI and takes longer. `RESUME_RENDER` sets a
different command. The API container
runs as the user with the id 1000. That user must own the vault clone and the deploy key folder.
