# Architecture

How the job search app is built. This folder covers version one, the app that reads the vault,
the edit step, and step 3, the market scan in the database. All agent work runs in Claude Code on
the owner's Mac and saves through the MCP tools
([ADR-0035](../adr/0035-agent-work-runs-in-claude-code-on-the-mac.md)). The feature spec is in [`../features/`](../features/README.md) and the reasons for each
choice are in [`../adr/`](../adr/README.md).

| Page | What it shows |
|---|---|
| This page | C4 level 1 and 2: the system and its containers |
| [Components](components.md) | C4 level 3, and what happens on a page load and a Refresh |
| [Code layout](code-layout.md) | Where the code lives and which folder may import which |
| [Errors, logging and tracing](errors-and-logging.md) | How a failure looks to the API, to the person, in the logs and in a trace |
| [Testing](testing.md) | The test layers, and how a test maps to the spec |
| [Pull request checks](checks.md) | What runs on each pull request and after a merge |
| [Local development](development.md) | How to run the app on your machine |
| [Deployment](deployment.md) | Where each part runs, and how a release reaches the server |
| [Server runbook](server-runbook.md) | The commands to install, update and check the app on the server |
| [Routes](routes.md) | The address of each page |
| [API](api.md) | How the REST API is documented |
| [Stack](stack.md) | The frameworks and libraries, each with its job |
| [Diagram templates](diagram-templates.md) | The fixed template for each diagram type |

The diagrams follow the C4 model. Each one starts from a template in
[Diagram templates](diagram-templates.md), so a shape, a colour or an arrow means the same thing
on every page.

## Level 1: system context

Who uses the app, and which outside systems does it depend on?

```mermaid
%%{init: {"theme":"base","themeVariables":{"fontFamily":"system-ui, sans-serif","fontSize":"14px","lineColor":"#8b949e","clusterBkg":"#161b22","clusterBorder":"#30363d","edgeLabelBackground":"#0d1117","primaryTextColor":"#e6edf3","titleColor":"#e6edf3"},"flowchart":{"curve":"linear","nodeSpacing":40,"rankSpacing":50}}}%%
flowchart TB
    user(["<b>Job seeker</b><br/>[Person]<br/><small>Reads the vault</small>"]):::person
    app["<b>Job search app</b><br/>[Software system]<br/><small>Shows the vault</small>"]:::system
    tailnet["<b>Tailscale</b><br/>[External]<br/><small>Private network</small>"]:::external
    vault[("<b>Vault repo</b><br/>[External: GitHub]<br/><small>Private notes and PDFs</small>")]:::external
    writers(["<b>Skills and the person</b><br/>[Person]<br/><small>Write the notes</small>"]):::external
    claude["<b>Claude Code</b><br/>[External: owner's Mac]<br/><small>Runs the skills, calls the MCP tools</small>"]:::external
    boards["<b>Job boards</b><br/>[External]<br/><small>Listings of each company</small>"]:::external

    user -- "opens pages, HTTPS" --> tailnet
    claude -- "MCP, HTTPS" --> tailnet
    tailnet -- "forwards, HTTPS" --> app
    app -- "git pull, SSH" --> vault
    writers -- "git push" --> vault
    claude -- "fetches job boards, HTTPS" --> boards

    classDef person fill:#1f6feb,stroke:#58a6ff,color:#ffffff,rx:8,ry:8
    classDef system fill:#1f6feb,stroke:#58a6ff,color:#ffffff,rx:8,ry:8
    classDef container fill:#0c2d6b,stroke:#388bfd,color:#e6edf3,rx:8,ry:8
    classDef component fill:#0c2d6b,stroke:#388bfd,color:#e6edf3,rx:8,ry:8
    classDef store fill:#0c2d6b,stroke:#388bfd,color:#e6edf3
    classDef external fill:#21262d,stroke:#8b949e,color:#c9d1d9,stroke-dasharray:4 3,rx:8,ry:8
```

## Level 2: containers

Which parts that run or hold data make up the app, and how do they talk?

```mermaid
%%{init: {"theme":"base","themeVariables":{"fontFamily":"system-ui, sans-serif","fontSize":"14px","lineColor":"#8b949e","clusterBkg":"#161b22","clusterBorder":"#30363d","edgeLabelBackground":"#0d1117","primaryTextColor":"#e6edf3","titleColor":"#e6edf3"},"flowchart":{"curve":"linear","nodeSpacing":40,"rankSpacing":50}}}%%
flowchart TB
    user(["<b>Job seeker</b><br/>[Person]<br/><small>Uses own devices</small>"]):::person
    claude["<b>Claude Code</b><br/>[External: owner's Mac]<br/><small>Calls the MCP tools</small>"]:::external
    serve["<b>tailscale serve</b><br/>[External: Tailscale]<br/><small>HTTPS on the tailnet</small>"]:::external

    subgraph system["Job search app"]
        web["<b>Web</b><br/>[Container: Next.js]<br/><small>Renders pages</small>"]:::container
        api["<b>API</b><br/>[Container: Hono on Node]<br/><small>REST API over the vault</small>"]:::container
        index[("<b>Vault index</b><br/>[Container: API memory]<br/><small>All parsed notes</small>")]:::store
        clone[("<b>Vault clone</b><br/>[Container: git clone]<br/><small>The server's copy</small>")]:::store
        db[("<b>Database</b><br/>[Container: PostgreSQL]<br/><small>Structured data</small>")]:::store
    end

    github[("<b>Vault repo</b><br/>[External: GitHub]<br/><small>Private notes and PDFs</small>")]:::external
    boards["<b>Job boards</b><br/>[External]<br/><small>Listings of each company</small>"]:::external

    user -- "opens pages, HTTPS" --> serve
    claude -- "MCP at /api/mcp, HTTPS" --> serve
    serve -- "forwards, HTTP" --> web
    web -- "calls, JSON over HTTP" --> api
    api -- "reads notes" --> index
    clone -. "is parsed into" .-> index
    api -- "saves and loads, SQL" --> db
    api -- "runs git pull" --> clone
    clone -- "git pull, SSH" --> github
    claude -- "fetches, HTTPS" --> boards

    classDef person fill:#1f6feb,stroke:#58a6ff,color:#ffffff,rx:8,ry:8
    classDef system fill:#1f6feb,stroke:#58a6ff,color:#ffffff,rx:8,ry:8
    classDef container fill:#0c2d6b,stroke:#388bfd,color:#e6edf3,rx:8,ry:8
    classDef component fill:#0c2d6b,stroke:#388bfd,color:#e6edf3,rx:8,ry:8
    classDef store fill:#0c2d6b,stroke:#388bfd,color:#e6edf3
    classDef external fill:#21262d,stroke:#8b949e,color:#c9d1d9,stroke-dasharray:4 3,rx:8,ry:8
```

| Container | Technology | Job |
|---|---|---|
| Web | Next.js, TypeScript | Renders each page on the server from API data. Forwards `/api/*` from the browser to the API. Holds no data. |
| API | Hono on Node, TypeScript | The REST API and the MCP server. Owns the vault clone and the vault index. Serves the OpenAPI document and the docs page. |
| Vault index | A TypeScript object in the API's memory | Holds every parsed note, its links, its backlinks and its warnings, and the structured data as the database last returned it |
| Database | PostgreSQL with pgvector | Owns each application: its frontmatter, its status, its posting text and its fit analysis ([ADR-0034](../adr/0034-the-database-owns-the-application.md)). Owns the tailored resume of each application: its YAML and its PDF ([ADR-0036](../adr/0036-the-database-owns-the-tailored-resume.md)). Owns all of the market scan: the watchlist, the listing records, the company indexes and the sweep log. |
| Claude Code | Claude Code on the owner's Mac | Runs all agent work: `/scan`, `/fit`, `/resume` and a change of status. Saves through the MCP tools ([ADR-0035](../adr/0035-agent-work-runs-in-claude-code-on-the-mac.md)). |
| Vault clone | A git working copy on a volume | The server's copy of the vault, pulled with the deploy key |
| tailscale serve | Tailscale on the host | Gives the app HTTPS and keeps it private to the tailnet |

Only the Web container has a port on the host. The browser and Claude Code reach the API through
Web, so the app has one address.

## What stays out of this repo

The repo is public. It holds no vault content, no personal data and no keys. Tests use made-up
notes that follow the vault's schema.

## Later steps

Each step gets its own design and its own decision records before work starts.

1. The read-only app.
2. Edit from the app. The owner chose this order on 5 Dec 2026, because the edit step sets how
   the app writes the data, and the scan step uses the same path.
   - Done: the structured data of the vault is in Postgres
     ([ADR-0017](../adr/0017-structured-data-in-a-database.md),
     [ADR-0025](../adr/0025-copy-the-structured-data-on-each-load.md)).
   - Done: a change of status from the board, and an MCP server for Claude Code on the owner's
     Mac with the tools `find_applications` and `set_application_status`. The REST routes and the
     MCP server share one service layer
     ([ADR-0026](../adr/0026-one-service-layer-and-task-shaped-mcp-tools.md)). The database owns
     the status ([ADR-0027](../adr/0027-the-database-owns-the-status.md)).
   - Done: the database owns each application, with its posting text and its fit analysis
     ([ADR-0034](../adr/0034-the-database-owns-the-application.md)). `/fit` saves through the
     MCP tool `save_application`. The page of a listing gives the `/fit --listing` command to run
     in Claude Code.
   - Done: the database owns each tailored resume
     ([ADR-0036](../adr/0036-the-database-owns-the-tailored-resume.md)). Claude Code reads and
     edits a resume through the MCP tools `get_resume` and `save_resume`. The API makes the PDF
     with the render script of the vault.
3. The market scan in the app.
   - Done: the database owns the market scan and the watchlist
     ([ADR-0028](../adr/0028-the-database-owns-the-market-scan.md),
     [ADR-0032](../adr/0032-the-database-owns-the-watchlist.md)). `/scan` and `/fit --listing`
     read and save through MCP tools. The app edits the watchlist.
   - Done and removed: a worker that ran `/scan` and `/fit` from the app with an API key. All
     agent work now runs in Claude Code on the Mac
     ([ADR-0035](../adr/0035-agent-work-runs-in-claude-code-on-the-mac.md)). The listings page
     of a company gives the `/scan` command to run.
4. Find companies outside the watchlist.

### Backlog

These items have no place in the order yet.

- Evals for `/fit` ([issue 20](https://github.com/lyeyixian/job-search-app/issues/20)): about 20 made-up postings in the fixtures, each with the verdict that `/fit`
  must give. A check in CI runs them.
