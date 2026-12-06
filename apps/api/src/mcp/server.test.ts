import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { testStructuredStore } from "../db/test-database.js";
import { createApp } from "../http/app.js";
import { VaultStore } from "../vault/store.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));

describe("the MCP server at /api/mcp", () => {
  const store = new VaultStore(fixtureVault, testStructuredStore());
  const app = createApp(store);
  let client: Client;
  beforeAll(async () => {
    await store.load();
  });

  async function connect() {
    client = new Client({ name: "test", version: "0.0.0" });
    // The client calls the Hono app in this process, with no network.
    const transport = new StreamableHTTPClientTransport(new URL("http://api.test/api/mcp"), {
      fetch: async (input, init) => app.request(new Request(input, init)),
    });
    await client.connect(transport);
    return client;
  }
  afterEach(async () => {
    await client?.close();
  });

  it("lists the two tools", async () => {
    const { tools } = await (await connect()).listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(["find_applications", "set_application_status"]);
  });

  it("finds applications by words of the company and the title, and by status", async () => {
    const result = await (await connect()).callTool({
      name: "find_applications",
      arguments: { text: "example co platform" },
    });
    expect(result.structuredContent).toEqual({
      applications: [expect.objectContaining({ slug: "example-co-platform-engineer", company: "Example Co" })],
    });

    const applied = await client.callTool({ name: "find_applications", arguments: { status: "applied" } });
    const { applications } = applied.structuredContent as { applications: { status: string }[] };
    expect(applications.length).toBeGreaterThan(0);
    expect(applications.every((application) => application.status === "applied")).toBe(true);
  });

  it("sets a status that the REST API then returns", async () => {
    const result = await (await connect()).callTool({
      name: "set_application_status",
      arguments: { slug: "example-co-platform-engineer", status: "offer" },
    });
    expect(result.isError).toBeFalsy();

    const list = await (await app.request("/api/applications?company=Example%20Co")).json();
    expect(list.applications).toContainEqual(
      expect.objectContaining({ slug: "example-co-platform-engineer", status: "offer" }),
    );
  });

  it("returns a tool error for a slug that no application has", async () => {
    const result = await (await connect()).callTool({
      name: "set_application_status",
      arguments: { slug: "no-such-application", status: "applied" },
    });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("note_not_found");
  });
});
