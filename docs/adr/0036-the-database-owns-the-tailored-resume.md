# ADR-0036: The database owns the tailored resume

**Status:** Accepted (2026-12-09)

## Context

The owner wants Claude Code to edit the text of a tailored resume and make the PDF again, through
the MCP tools of the app. The app has no editor. The owner chose this on 2026-12-09. Today `/resume`
writes `applications/<slug>/resume.yaml` and `resume.pdf` to the vault, and the API serves the
committed PDF ([ADR-0007](0007-serve-the-committed-resume-pdf.md)). The API has a read-only
vault clone ([ADR-0003](0003-read-only-deploy-key.md)). All agent work runs in Claude Code on the
Mac ([ADR-0035](0035-agent-work-runs-in-claude-code-on-the-mac.md)), so no worker can render. The vault script `tools/resume/render.py` runs
the bullet check and the one-page cap, then compiles the template with Typst.

Options: the database holds the YAML and the PDF, and the API runs the vault script; the
database holds both, and the API renders with Typst in Node and its own copy of the bullet
check; each save opens a pull request on the vault.

## Decision

The database owns the `resume.yaml` and the `resume.pdf` of each application. The MCP tool
`save_resume` goes through the service layer
([ADR-0026](0026-one-service-layer-and-task-shaped-mcp-tools.md)). The service writes the YAML to
a temporary folder and runs `render.py` from the vault clone of the API. If the script succeeds,
the service saves the YAML and the PDF together. If it fails, the service saves nothing and
returns each problem that the script found.

One last import copies each `resume.yaml` and `resume.pdf` of the vault into the database. After
it, the load stops reading them, and `/resume` saves through the same MCP tool. The owner chose
this on 2026-12-09.

## Consequences

- The app shows a new resume as soon as the save ends, with no `git pull`.
- The checks live in one place, the vault script. The app does not copy them.
- The API image holds Python, `uv` and the pinned Typst package of the script.
- The bullet check reads the vault as of the last pull of the API.
- Git history no longer keeps the earlier versions of a resume.
- Obsidian no longer shows a tailored resume.
- The own renderer lost because the bullet check would exist twice and could drift. The pull
  request lost because the new PDF shows only after a merge on GitHub and a Refresh.
- This replaces `resume.yaml` in the list of what stays in the vault in
  [ADR-0017](0017-structured-data-in-a-database.md), and the committed PDF of ADR-0007.
