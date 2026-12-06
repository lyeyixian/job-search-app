import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { findApplications, type Result, setApplicationStatus } from "../service/applications.js";
import type { ApplicationSummary } from "../vault/applications.js";
import { STATUSES } from "../vault/schema.js";
import type { VaultStore } from "../vault/store.js";

/** The fields of an application that a tool returns. Enough to name it and to pass its slug on. */
function brief({ slug, company, title, status, verdict }: ApplicationSummary) {
  return { slug, company, title, status, verdict };
}

function answer<T>(result: Result<T>, shape: (value: T) => Record<string, unknown>) {
  if (!result.ok) {
    return { isError: true, content: [{ type: "text" as const, text: `${result.code}: ${result.detail}` }] };
  }
  const structured = shape(result.value);
  return { content: [{ type: "text" as const, text: JSON.stringify(structured) }], structuredContent: structured };
}

/** The MCP server, with a few tools that each do one task. See ADR-0026. */
export function createMcpServer(store: VaultStore): McpServer {
  const server = new McpServer({ name: "job-search", version: "0.1.0" });

  server.registerTool(
    "find_applications",
    {
      title: "Find applications",
      description:
        "Find job applications by company, role title or status. Returns each match with its slug, best fit first. " +
        "Use it to get the slug before you change an application. With no input, returns all applications.",
      inputSchema: {
        text: z
          .string()
          .optional()
          .describe("Words that the company or the role title must contain, for example 'example co platform'."),
        status: z.enum(STATUSES).optional().describe("Only applications with this status."),
      },
      annotations: { readOnlyHint: true },
    },
    async (query) =>
      answer(findApplications(store, query), (applications) => ({ applications: applications.map(brief) })),
  );

  server.registerTool(
    "set_application_status",
    {
      title: "Set the status of an application",
      description:
        "Set the status of one job application, for example to 'applied' after the owner sends the application. " +
        "The board in the app shows the new status at once. Get the slug from find_applications.",
      inputSchema: {
        slug: z.string().describe("The slug of the application, from find_applications."),
        status: z.enum(STATUSES).describe("The new status."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ slug, status }) =>
      answer(await setApplicationStatus(store, slug, status), (application) => ({ application: brief(application) })),
  );

  return server;
}

/** Handles one MCP request. A new server and transport for each request, with no session. */
export async function handleMcpRequest(store: VaultStore, request: Request): Promise<Response> {
  const server = createMcpServer(store);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
