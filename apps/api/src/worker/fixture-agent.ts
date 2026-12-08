import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AgentResult, ScanAgent } from "./run.js";

// A stand-in for the agent, for the browser tests on the fixture vault. It calls the same MCP tools
// as `/scan`, with no model. The recipe of the company picks the result: `e2e:limit` stops at the
// turn limit, `e2e:fail` fails, and any other recipe ends as `done`. `e2e:slow` runs for 8 seconds.

export function fixtureScanAgent(mcpUrl: string, today: () => string): ScanAgent {
  return async (company, limits): Promise<AgentResult> => {
    const client = new Client({ name: "fixture-agent", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl)));
    try {
      const call = async (name: string, args: Record<string, unknown>) => {
        const result = await client.callTool({ name, arguments: args });
        if (result.isError) throw new Error(JSON.stringify(result.content));
        return result.structuredContent as Record<string, unknown>;
      };
      const watchlist = (await call("get_watchlist", { company })) as { companies: { recipe: string }[] };
      const recipe = watchlist.companies[0]?.recipe ?? "";
      // Long enough for a page to show `Scanning`.
      await sleep(recipe.includes("e2e:slow") ? 8000 : 1500);
      const day = today();
      const listing = (n: number) => ({
        slug: `e2e-engineer-100${n}`,
        title: `E2E Engineer ${n}`,
        level: "Mid",
        triage: "shortlist",
        reason: "A listing of the browser tests",
        body: "A made-up listing.",
      });
      await call("save_listings", { company, day, listings: [listing(1)] });
      if (recipe.includes("e2e:fail")) {
        return { outcome: "error", turns: 2, costUsd: 0.05, error: "The job board did not answer." };
      }
      if (recipe.includes("e2e:limit")) {
        return { outcome: "max-turns", turns: limits.maxTurns, costUsd: 0.4, error: null };
      }
      await call("save_listings", { company, day, listings: [listing(2)] });
      await call("record_sweep", { company, day, log: "recipe: e2e. 2 listings.", recipeChanged: false });
      return { outcome: "done", turns: 9, costUsd: 0.31, error: null };
    } finally {
      await client.close();
    }
  };
}
