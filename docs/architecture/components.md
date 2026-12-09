# Components

The parts inside each of the two services, and the parts of the worker.

## Level 3: components of the API

Which parts make up the API, and which part may call which?

```mermaid
%%{init: {"theme":"base","themeVariables":{"fontFamily":"system-ui, sans-serif","fontSize":"14px","lineColor":"#8b949e","clusterBkg":"#161b22","clusterBorder":"#30363d","edgeLabelBackground":"#0d1117","primaryTextColor":"#e6edf3","titleColor":"#e6edf3"},"flowchart":{"curve":"linear","nodeSpacing":40,"rankSpacing":50}}}%%
flowchart TB
    web["<b>Web</b><br/>[Container: Next.js]<br/><small>Renders pages</small>"]:::container
    claude["<b>Claude Code</b><br/>[External: owner's Mac]<br/><small>Calls the MCP tools</small>"]:::external
    worker["<b>Worker</b><br/>[Container: Agent SDK on Node]<br/><small>Runs /scan and /fit for a job</small>"]:::container

    subgraph api["API"]
        mcp["<b>MCP server</b><br/>[Component: MCP SDK]<br/><small>Task-shaped tools</small>"]:::component
        service["<b>Service layer</b><br/>[Component: TypeScript]<br/><small>Changes and finds data</small>"]:::component
        subgraph http["HTTP layer"]
            routes["<b>Routes</b><br/>[Component: Hono]<br/><small>One file per resource</small>"]:::component
            schemas["<b>Schemas</b><br/>[Component: Zod]<br/><small>Requests and responses</small>"]:::component
            openapi["<b>OpenAPI</b><br/>[Component: zod-openapi]<br/><small>Builds the API document</small>"]:::component
        end
        subgraph vaultmod["Vault module, no HTTP code"]
            queries["<b>Queries</b><br/>[Component: TypeScript]<br/><small>Data for one endpoint</small>"]:::component
            store["<b>Index store</b><br/>[Component: TypeScript]<br/><small>Owns the one index</small>"]:::component
            sync["<b>Sync</b><br/>[Component: git]<br/><small>Runs git pull</small>"]:::component
            parser["<b>Parser</b><br/>[Component: unified]<br/><small>Reads each note</small>"]:::component
            schema["<b>Schema check</b><br/>[Component: Zod]<br/><small>Checks frontmatter</small>"]:::component
            links["<b>Link resolver</b><br/>[Component: TypeScript]<br/><small>Targets and backlinks</small>"]:::component
        end
        subgraph dbmod["Database module"]
            pgstore["<b>Structured store</b><br/>[Component: Drizzle ORM]<br/><small>Saves and loads the structured data</small>"]:::component
            queue["<b>Job queue</b><br/>[Component: Drizzle ORM]<br/><small>Jobs and their steps</small>"]:::component
        end
        events["<b>Job events</b><br/>[Component: TypeScript]<br/><small>Fans out each change of a job</small>"]:::component
    end

    clone[("<b>Vault clone</b><br/>[Container: git clone]<br/><small>The server's copy</small>")]:::store
    db[("<b>Database</b><br/>[Container: PostgreSQL]<br/><small>Structured data</small>")]:::store

    web -- "calls, JSON over HTTP" --> routes
    claude -- "MCP over HTTP, through Web" --> mcp
    worker -- "MCP over HTTP" --> mcp
    routes -- "hands /api/mcp to" --> mcp
    routes -- "calls" --> service
    mcp -- "calls" --> service
    service -- "reads and changes" --> store
    routes -- "validates with" --> schemas
    openapi -- "reads" --> schemas
    routes -- "calls" --> queries
    routes -- "rebuilds" --> store
    queries -- "reads" --> store
    store -- "calls" --> sync
    store -- "calls" --> parser
    parser -- "calls" --> schema
    routes -- "calls" --> links
    links -- "calls" --> queries
    links -- "reads" --> store
    store -- "saves and loads" --> pgstore
    sync -- "runs git pull" --> clone
    parser -- "reads files" --> clone
    pgstore -- "SQL" --> db
    service -- "adds a scan" --> queue
    routes -- "reads jobs" --> queue
    routes -- "follows a job" --> events
    queue -- "SQL" --> db
    db -. "NOTIFY jobs" .-> events

    classDef person fill:#1f6feb,stroke:#58a6ff,color:#ffffff,rx:8,ry:8
    classDef system fill:#1f6feb,stroke:#58a6ff,color:#ffffff,rx:8,ry:8
    classDef container fill:#0c2d6b,stroke:#388bfd,color:#e6edf3,rx:8,ry:8
    classDef component fill:#0c2d6b,stroke:#388bfd,color:#e6edf3,rx:8,ry:8
    classDef store fill:#0c2d6b,stroke:#388bfd,color:#e6edf3
    classDef external fill:#21262d,stroke:#8b949e,color:#c9d1d9,stroke-dasharray:4 3,rx:8,ry:8
```

| Component | Job |
|---|---|
| Routes | The HTTP endpoints, one file per resource. Holds no vault logic. A change goes through the service layer. |
| MCP server | `apps/api/src/mcp/`. The tools at `/api/mcp`: `find_applications` and `set_application_status` for the applications, `get_watchlist`, `get_company_listings`, `save_listings`, `record_sweep`, `update_watchlist` and `add_company` for `/scan`, `get_listing` for `/fit --listing`, `get_application` and `save_application` for `/fit` and `/resume`, `get_resume` and `save_resume` for a resume, and `link_application`. Over Streamable HTTP with no session. A new server answers each request. Not part of the OpenAPI document. |
| Service layer | `apps/api/src/service/`. Each change and each search that both the routes and the MCP server run. Returns a result with a problem code, so each caller maps it to its own errors. A save of a resume runs the render script of the vault on the YAML in a temporary folder, and saves the YAML and the PDF only if the script makes a PDF. See [ADR-0036](../adr/0036-the-database-owns-the-tailored-resume.md). |
| Schemas | A Zod schema for each request and response. The one source for validation, types and docs. |
| OpenAPI | Builds the OpenAPI document from the routes and the schemas. Serves it with a docs page. |
| Queries | The only way the HTTP layer reads the index. Returns the data for one endpoint. |
| Index store | Owns the one index. Builds a new one, saves its structured data to the structured store, reads the data back into the index, and swaps the index in as one step. Runs each write, such as a status or the listings of a sweep, on the structured store, then reads the data back. A load and a write run one at a time. |
| Sync | Runs `git pull` in `VAULT_PATH` and reports the result. Does not pull a folder that is not a git clone, or a clone with no remote. |
| Parser | Reads each file into frontmatter and a parsed body, and finds the `[[wikilinks]]` of the body. |
| Schema check | Checks the frontmatter of each note that has a page against the vault's rules and returns warnings. Never throws. |
| Link resolver | Resolves each link to a note or an achievement, marks missing targets, builds backlinks. |
| Job queue | `apps/api/src/db/jobs.ts`. Adds a scan job, and refuses a company that has a job that is waiting or running. Reads a job with its steps. The worker uses the same code to take a job, renew its lease and save each step. Each change sends `NOTIFY` on the channel `jobs`. |
| Job events | `apps/api/src/jobs/events.ts`. Holds one Postgres connection for `LISTEN jobs`, and calls each stream that follows the job that changed. |
| Structured store | `apps/api/src/db/`. Replaces the data of the applications in Postgres in one transaction, and reads all the data back from one snapshot. Keeps the status that the database owns. Imports the market scan one time, into an empty database, and writes it after that. The vault module knows it only as the `StructuredStore` interface. |

## What the database holds

The applications and the market scan. The prose of the experience stays in the notes. See
[ADR-0017](../adr/0017-structured-data-in-a-database.md) and
[ADR-0034](../adr/0034-the-database-owns-the-application.md). The schema is
`apps/api/src/db/schema.ts`, and the migrations are in `apps/api/drizzle/`.

| Table | One row for each |
|---|---|
| `applications` | Application. The keys of its frontmatter, checked, their warnings, and the body: the posting text and the `## Fit analysis` section as markdown. |
| `fit_requirements` | Row of the requirements table of a fit analysis. The evidence cell stays as text. |
| `fit_gaps` | Gap of a fit analysis, with its bridging action |
| `companies` | Company of the market scan, with its watchlist entry |
| `listings` | Listing record: the frontmatter and the posting as the first sweep fetched it |
| `listing_index_rows` | Listing in the index of a company: the triage, the reason, the days and the state |
| `sweeps` | Entry of the sweep log of a company: the day and the text |
| `jobs` | Job of the worker: its state, its lease and the number of attempts ([ADR-0029](../adr/0029-a-jobs-table-with-durable-steps.md)) |
| `job_steps` | Step of a job, one for each company of a scan, or one for the listing of a fit analysis: its state, turns, cost, counts, limit, error and the application that it made |

A value that breaks the vault's rules is `null` in its column, and its warning is in the
`warnings` column. The pages read the data that the database returned, which the index holds in
memory until the next load.

The database owns the applications ([ADR-0034](../adr/0034-the-database-owns-the-application.md)).
The first load into a database with no application that has a body imports each
`applications/<slug>/posting.md` of the vault, with its body and its fit tables. An application
that the database had before keeps its status. After that, a load does not read the `posting.md`
files, and only `save_application` and a change of status change an application. The index builds
the note of each application from the data, so that the links, the backlinks and the fit analysis
work as they did with the files. `save_application` reads the fit tables out of the
`## Fit analysis` section of the body with the reader of
[ADR-0015](../adr/0015-api-reads-the-fit-analysis.md), and links the source listing in the same
transaction.

The database owns the market scan ([ADR-0028](../adr/0028-the-database-owns-the-market-scan.md),
[ADR-0032](../adr/0032-the-database-owns-the-watchlist.md)). The first load into a database with
no row in `companies` imports the watchlist, the listing records, the company indexes and the
sweep logs of the vault. After that, a load does not read `search/market/` of the vault, and only
the MCP tools and the watchlist routes change the market scan. The index builds a note for each
listing record, for each company index and for the watchlist from the data, so that the links,
the backlinks and the warnings work as they did with the files. The import marks a job board as
`needsBrowser` when its rendering says that the board is client-rendered or needs a browser, and
does not say that no browser is needed. It adds the text after the web address of the `board`
item to the rendering.

The status is the exception ([ADR-0027](../adr/0027-the-database-owns-the-status.md)). A load
keeps the status of each application that already has a status in the database, and drops the
warning of the status in the file. An application with no valid status in the database takes
the status of its file. Each write takes the same Postgres advisory lock, so a save never writes
over a status or a scan that a different write made while the save ran.

A write of a scan gives the same result if it runs again. `save_listings` writes a listing record
only for a new listing, and never changes one that is there. `record_sweep` sets each open
listing that the sweep did not find to `closed`, or to `unknown` when the recipe changed, and
replaces the entry of the same day in the sweep log.

## How a link resolves

The link resolver is `apps/api/src/vault/links.ts`. A route adds its result to the response of a
page: `links` is the link table of the markdown in the response, and `backlinks` is the list of
the notes that name the note.

The markdown in a response keeps each `[[wikilink]]` as the note writes it. The Markdown view of
Web finds the link in the table by its `ref`, which is the text of the link without the brackets
and the label. A link has one of three states:

| State | Case | What Web shows |
|---|---|---|
| `found` | The target has a page | A link with the label of the writer, or the title of the achievement or the note |
| `missing` | The vault has no such note, or the role note or project note has no such achievement | Text with a mark |
| `no-page` | The note exists, and the app has no page for it: a journal file, the watchlist | Text |

The resolver finds the target of a name in this order:

1. A listing with that name in the company of the note that has the link, or in the company that
   the link writes as `company/listing`.
2. A role note, a project note, a story, an application, the profile, the skills inventory, the
   direction or the targets with that name. The name of an application is the name of its folder.
3. A listing with that name, if only one company has it.
4. Each other note with that file name.

An anchor names an achievement of a role note or a project note. The link can write the anchor
or the heading. On each other kind of note, the resolver ignores the anchor.

A note names a second note in four ways, and each one makes a backlink:

- a `[[wikilink]]` in its text
- a slug in its facts: `roles` of a story, `programme` of a role note, `source-listing` of an
  application
- a reference to an achievement in the evidence of its fit analysis
- the application column of a company index, which counts as the listing naming the application

Only a note with a page can be in the list of backlinks. The resolver builds the backlinks of the
whole vault on the first request after a load and keeps them with the index.

## How the direction and the targets are read

The reader is `apps/api/src/vault/plan.ts`. The two notes are free text, so the API returns the
markdown as the note has it, with three things that the page needs:

- `sections` has each `##` heading outside a code block, with an anchor by the same rule as an
  achievement. Two headings with the same text give one section.
- `updated` is a month or a day, as the note writes it. Web decides if the direction is due for a
  review, because the reminder depends on the day of the device. A day is due when it is more
  than three months ago. A month has no day, so it counts in whole months: a direction from
  October is due from February.
- `companies` of the targets has each company that the market scan has. The reader takes the text
  at the start of each list item and each table cell, up to a bracket, a colon, a comma, or a
  hyphen or a dash with spaces. The text names a company if it is the name in a company index, or
  its slug is the folder, or the slug of one part of `Name / Other name` is the folder. The
  Markdown view makes a link only from a name in that position. A name in a sentence stays text.

## Level 3: components of Web

Which parts make up Web, and which part may call which?

```mermaid
%%{init: {"theme":"base","themeVariables":{"fontFamily":"system-ui, sans-serif","fontSize":"14px","lineColor":"#8b949e","clusterBkg":"#161b22","clusterBorder":"#30363d","edgeLabelBackground":"#0d1117","primaryTextColor":"#e6edf3","titleColor":"#e6edf3"},"flowchart":{"curve":"linear","nodeSpacing":40,"rankSpacing":50}}}%%
flowchart TB
    user(["<b>Job seeker</b><br/>[Person]<br/><small>Uses own devices</small>"]):::person

    subgraph web["Web"]
        pages["<b>Pages</b><br/>[Component: React]<br/><small>One per feature</small>"]:::component
        comps["<b>Components</b><br/>[Component: shadcn/ui]<br/><small>Shared UI parts</small>"]:::component
        md["<b>Markdown view</b><br/>[Component: remark]<br/><small>Note body to HTML</small>"]:::component
        client["<b>API client</b><br/>[Component: TypeScript]<br/><small>Typed calls to the API</small>"]:::component
        proxy["<b>API proxy</b><br/>[Component: Next.js]<br/><small>Forwards /api to the API</small>"]:::component
    end

    api["<b>API</b><br/>[Container: Hono on Node]<br/><small>REST API over the vault</small>"]:::container

    user -- "opens a page" --> pages
    user -- "calls /api" --> proxy
    pages -- "renders with" --> comps
    pages -- "renders with" --> md
    pages -- "calls" --> client
    client -- "calls, JSON over HTTP" --> api
    proxy -- "forwards, HTTP" --> api

    classDef person fill:#1f6feb,stroke:#58a6ff,color:#ffffff,rx:8,ry:8
    classDef system fill:#1f6feb,stroke:#58a6ff,color:#ffffff,rx:8,ry:8
    classDef container fill:#0c2d6b,stroke:#388bfd,color:#e6edf3,rx:8,ry:8
    classDef component fill:#0c2d6b,stroke:#388bfd,color:#e6edf3,rx:8,ry:8
    classDef store fill:#0c2d6b,stroke:#388bfd,color:#e6edf3
    classDef external fill:#21262d,stroke:#8b949e,color:#c9d1d9,stroke-dasharray:4 3,rx:8,ry:8
```

| Component | Job |
|---|---|
| Pages | One server component per feature in the spec. Gets data through the API client. |
| Components | The shared UI parts from shadcn/ui: menu, board, tables, tabs, filters, PDF view. The board is a client component. It moves a card at once, sends the change through the API proxy, and gets the page data again. Each card that moves slides from its old place with the Web Animations API, unless the device asks for reduced motion. |
| Markdown view | Turns a note body into HTML. Uses the link table from the API to make each link. |
| API client | Typed functions for each endpoint. Its types are generated from the OpenAPI document. |
| API proxy | Forwards a request for `/api/*` to the API: Refresh, a change of status, the resume PDF, the docs page, and the MCP requests of Claude Code. |

## Sequence: a page load

What happens when the person opens a page?

```mermaid
sequenceDiagram
    autonumber
    actor User as Job seeker
    participant Page as Pages
    participant Client as API client
    participant Routes
    participant Q as Queries

    User->>Page: opens an application
    Page->>Client: asks for the application by slug
    Client->>Routes: GET the application
    Routes->>Q: asks for the application
    alt no note has that slug
        Q-->>Routes: nothing
        Routes-->>Client: 404
        Page-->>User: a not-found page
    else the note exists
        Q-->>Routes: note, links, backlinks, warnings
        Routes-->>Client: 200 with JSON
        Client-->>Page: typed data
        Page-->>User: HTML with the time of the last update
    end
```

## Sequence: a Refresh

What happens when the person selects Refresh?

```mermaid
sequenceDiagram
    autonumber
    actor User as Job seeker
    participant Web
    participant R as Routes
    participant Store as Index store
    participant Sync
    participant P as Parser
    participant DB as Database

    User->>Web: selects Refresh
    Web->>R: POST refresh
    R->>Store: asks for a rebuild
    Store->>Sync: asks for a pull
    Sync->>Sync: runs git pull in VAULT_PATH
    alt the pull fails
        Sync-->>Store: error
        Store-->>R: error, old index kept
        R-->>Web: an error response with the old time
        Web-->>User: the error and the old time
    else the pull works
        Sync-->>Store: new commit
        Store->>P: asks for a parse of every note
        P-->>Store: new index with warnings
        Store->>DB: replaces the structured data, then reads it back
        DB-->>Store: the structured data
        Store->>Store: swaps the new index in
        Store-->>R: new time
        R-->>Web: 200 with the new time
        Web-->>User: the new data and time
    end
```

How the parts of a Refresh behave:

- The browser sends `POST /api/refresh` through the API proxy of Web. After a `200`, the page
  asks Next.js for its data again, so the page and the time at the top are new.
- The time at the top of each page is `vault.loadedAt` of `GET /api/health`. The browser writes
  it in the time zone of the device.
- The pull is `git pull --ff-only`. It only moves forward. git gets 60 seconds to answer.
- Two Refreshes at the same time share one pull and one parse.
- At start the API pulls too. If that pull fails, the API writes a warning to the log and shows
  the clone as it is.
- If the parse fails on a Refresh, the response is `500` `internal_error` and the old index stays.
- If the save to the database fails, the transaction rolls back, the response is `500`
  `internal_error`, and the old index stays.

## Sequence: a change of status

What happens when the person drags a card to a column, or chooses a status in the menu of a card?

```mermaid
sequenceDiagram
    autonumber
    actor User as Job seeker
    participant Web
    participant R as Routes
    participant S as Service layer
    participant Store as Index store
    participant DB as Database

    User->>Web: drops a card on a column, or chooses a status
    Web->>Web: moves the card at once
    Web->>R: PUT the status of the application
    R->>S: asks for the change
    S->>Store: sets the status
    Store->>DB: updates the status, then reads the structured data back
    alt no application has the slug
        DB-->>Store: no row
        Store-->>S: not found
        S-->>R: note_not_found
        R-->>Web: 404 problem
        Web-->>User: the card goes back, and a message says the status did not change
    else the application is there
        DB-->>Store: the structured data
        Store->>Store: swaps in the index with the new data
        Store-->>S: changed
        S-->>R: the application
        R-->>Web: 200 with the application
        Web->>Web: gets the page data again
        Web-->>User: the card in its new column
    end
```

The MCP tool `set_application_status` runs the same steps from the service layer on. Its answer
is the application with the new status, or a tool error with the problem code.

## Parts of the worker

The worker is `apps/api/src/worker.ts`, a second entry point of the API package. It has no HTTP
server and no index. It reads the vault only for the skills and the curated notes.

| Part | Job |
|---|---|
| Loop | Waits for `NOTIFY jobs`, or for 30 seconds, then takes the oldest waiting job with `FOR UPDATE SKIP LOCKED`. Renews the lease of 120 seconds every 30 seconds while the job runs. |
| Job runner | `apps/api/src/worker/run.ts`. For a scan, runs each step that is not done, one after the other. Gives each step a budget of $3, or less if the job has spent near $10. Counts the listings before and after the step, and saves the step as `done`, `stopped` or `failed`. For a fit analysis, runs its one step with 100 turns and $3. The step is `done` when the listing links to a new application after the run, whatever the agent returned, because `save_application` is the one write of `/fit`. A run that ends with no application is `failed`. |
| Scan agent | `apps/api/src/worker/agent.ts`. Runs `/scan <company>` through the Agent SDK in the vault folder, with 60 turns, the step budget, the tools `Bash`, `Read`, `Grep`, `Glob` and `WebFetch`, and the MCP tools of the API. Keeps no session. |
| Fit agent | `apps/api/src/worker/agent.ts`. Runs `/fit --listing <company>/<listing>` the same way, with the tools `Read`, `Grep` and `Glob` and the MCP tools of the API. It fetches nothing and writes no file. |
| Stand-in agent | `apps/api/src/worker/fixture-agent.ts`. Calls the same MCP tools with no model, for the browser tests, for a scan and for a fit analysis. `WORKER_AGENT=fixture` selects it. |

## Sequence: a scan

What happens when the person selects `Scan now` on the listings page of a company?

```mermaid
sequenceDiagram
    autonumber
    actor User as Job seeker
    participant Web
    participant API
    participant DB as Database
    participant W as Worker
    participant A as Anthropic API

    User->>Web: selects Scan now
    Web->>API: POST a scan of the company
    alt a scan of the company is waiting or running
        API-->>Web: 409 scan_running
        Web-->>User: a message that a scan is already waiting or running
    else no scan of the company is active
        API->>DB: adds the job and its step, and sends NOTIFY
        API-->>Web: 202 with the waiting job
        Web->>API: opens the event stream of the job
        DB-->>W: NOTIFY wakes the worker
        W->>DB: takes the job with a lease
        DB-->>API: NOTIFY, the API sends the job on the stream
        Web-->>User: Scanning, with the minutes
        W->>A: runs /scan with the Agent SDK
        W->>API: calls get_watchlist, save_listings and record_sweep
        API->>DB: saves the listings and the sweep
        W->>DB: saves the step with its counts and cost, and ends the job
        DB-->>API: NOTIFY, the API sends the ended job and closes the stream
        Web->>Web: gets the page data again
        Web-->>User: Done with the counts, or Stopped at a limit, or Failed with the reason
    end
```

A fit analysis runs the same way. `Create application` on the page of a listing posts a fit
analysis of the listing, and the API answers `409` with `fit_running`, `listing_closed` or
`already_promoted` in place of `scan_running`. The worker runs `/fit --listing`, which calls
`get_listing` and then `save_application` one time. The page shows `Analyzing`, then the verdict
and the direction of the new application with the cost and the minutes.

A worker that stops in the middle of a job does not renew the lease. When the lease runs out, the
next claim takes the job again and runs each step that is not done. The writes of a scan give the
same result if they run again. A job that a worker took three times and did not finish is `failed`.

## Data: what the index holds

| Thing | Fields |
|---|---|
| Vault index | The time of the pull, the commit, every note, the path of every file, and the structured data that the database returned |
| Note | Path, slug, type, frontmatter, body, links out |
| Link | The name of the target and the anchor, as the note writes them |
| Backlinks | For each note, the notes that name it. Built on the first request after a load |
