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

  it("lists the tools", async () => {
    const { tools } = await (await connect()).listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "add_company",
      "find_applications",
      "get_company_listings",
      "get_listing",
      "get_watchlist",
      "link_application",
      "record_sweep",
      "save_listings",
      "set_application_status",
      "update_watchlist",
    ]);
  });

  it("saves the listings of a sweep and records the sweep, as a scan does", async () => {
    const mcp = await connect();
    const watchlist = await mcp.callTool({ name: "get_watchlist", arguments: { company: "orchard-robotics" } });
    expect(watchlist.structuredContent).toMatchObject({
      companies: [{ slug: "orchard-robotics", mode: "active", lastSweep: { day: "2026-10-16" } }],
    });

    const saved = await mcp.callTool({
      name: "save_listings",
      arguments: {
        company: "orchard-robotics",
        day: "2026-11-05",
        listings: [
          {
            slug: "agent-engineer-3009",
            title: "Agent Engineer",
            level: "Mid",
            triage: "shortlist",
            reason: "Agents",
            body: "Text.",
          },
        ],
      },
    });
    expect(saved.structuredContent).toEqual({ added: ["agent-engineer-3009"], updated: [], skipped: [] });

    const swept = await mcp.callTool({
      name: "record_sweep",
      arguments: { company: "orchard-robotics", day: "2026-11-05", log: "recipe: unchanged.", recipeChanged: false },
    });
    expect(swept.structuredContent).toEqual({ changed: 2 });

    const listings = await mcp.callTool({ name: "get_company_listings", arguments: { company: "orchard-robotics" } });
    const rows = (listings.structuredContent as { listings: { slug: string; state: string }[] }).listings;
    expect(rows.filter((row) => row.state === "open").map((row) => row.slug)).toEqual(["agent-engineer-3009"]);

    const listing = await mcp.callTool({
      name: "get_listing",
      arguments: { company: "orchard-robotics", slug: "agent-engineer-3009" },
    });
    expect(listing.structuredContent).toMatchObject({ listing: { title: "Agent Engineer", body: "Text." } });
  });

  it("refuses a job board that is not a web address", async () => {
    const result = await (await connect()).callTool({
      name: "update_watchlist",
      arguments: { company: "example-co", board: "the careers page" },
    });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("invalid_board");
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
