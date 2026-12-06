# ADR-0026: One service layer, and task-shaped MCP tools

**Status:** Accepted (2026-12-06)

## Context

The edit step adds endpoints that change the data, and an MCP server so that Claude Code on the
owner's Mac can change the same data. An agent picks a tool from its name and description, and
each tool call costs a turn. Anthropic's guide "Writing tools for agents" advises a few tools
that each do one whole task, instead of one tool for each API endpoint.

Options: the MCP server calls the REST endpoints, with one tool for each endpoint; the MCP server
and the REST routes call one service layer, and the MCP server has a few tools shaped like tasks.

## Decision

The API has one service layer for each change to the data. The REST routes and the MCP server
both call it. The MCP server has a few tools, each shaped like one task the owner does, such as
saving a fit analysis. It has no tool for each endpoint.

## Consequences

- A rule about a change, such as the permitted statuses, is in one place.
- A tool can do the work of more than one endpoint in one call.
- Each tool needs its own name, description and input schema, apart from the OpenAPI document.
