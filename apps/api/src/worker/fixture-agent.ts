import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AgentResult, FitAgent, ScanAgent } from "./run.js";

// A stand-in for the agent, for the browser tests on the fixture vault. It calls the same MCP tools
// as `/scan` and `/fit --listing`, with no model. The recipe of the company picks the result:
// `e2e:limit` stops at the turn limit, `e2e:fail` fails, and any other recipe ends as `done`.
// `e2e:slow` runs for 8 seconds.

type Call = (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

async function withClient<T>(mcpUrl: string, work: (call: Call) => Promise<T>): Promise<T> {
  const client = new Client({ name: "fixture-agent", version: "0.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl)));
  try {
    return await work(async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      if (result.isError) throw new Error(JSON.stringify(result.content));
      return result.structuredContent as Record<string, unknown>;
    });
  } finally {
    await client.close();
  }
}

async function recipeOf(call: Call, company: string): Promise<string> {
  const watchlist = (await call("get_watchlist", { company }).catch(() => ({ companies: [] }))) as {
    companies: { recipe: string }[];
  };
  return watchlist.companies[0]?.recipe ?? "";
}

export function fixtureFitAgent(mcpUrl: string, today: () => string): FitAgent {
  return (company, listing, limits) =>
    withClient(mcpUrl, async (call): Promise<AgentResult> => {
      const recipe = await recipeOf(call, company);
      const found = (await call("get_listing", { company, slug: listing })) as {
        listing: { title: string; companyName: string; body: string; url: string | null };
      };
      // Long enough for a page to show `Analyzing`.
      await sleep(recipe.includes("e2e:slow") ? 8000 : 1500);
      if (recipe.includes("e2e:fail")) {
        return { outcome: "error", turns: 3, costUsd: 0.12, error: "The fit analysis could not finish." };
      }
      if (recipe.includes("e2e:limit")) {
        return { outcome: "max-turns", turns: limits.maxTurns, costUsd: 1.1, error: null };
      }
      const { title, companyName, body, url } = found.listing;
      const day = today();
      await call("save_application", {
        slug: `${company}-${listing}`,
        company: companyName,
        title,
        region: "sg",
        url,
        sourceListing: `${company}/${listing}`,
        captured: day,
        verdict: "stretch",
        direction: "aligned",
        analyzed: day,
        body: [
          body,
          "",
          "## Fit analysis",
          "",
          "### Verdict: stretch",
          "",
          "A made-up analysis of the browser tests.",
          "",
          "### Direction check: aligned",
          "",
          "In line with the direction.",
          "",
          "### Requirements",
          "",
          "| Requirement | Kind | Firmness | Grade | Evidence |",
          "|---|---|---|---|---|",
          "| Backend services | must-have | likely-firm: the core of the role | met | none |",
          "",
        ].join("\n"),
      });
      return { outcome: "done", turns: 14, costUsd: 1.42, error: null };
    });
}

export function fixtureScanAgent(mcpUrl: string, today: () => string): ScanAgent {
  return (company, limits) =>
    withClient(mcpUrl, async (call): Promise<AgentResult> => {
      const recipe = await recipeOf(call, company);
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
    });
}
