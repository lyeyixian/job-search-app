import { query } from "@anthropic-ai/claude-agent-sdk";
import type { AgentResult, ScanAgent } from "./run.js";

export type AgentSettings = {
  /** The vault, with `.claude/skills/scan` and `search/direction.md`. */
  vaultPath: string;
  /** The MCP server of the API, for example `http://api:3001/api/mcp`. */
  mcpUrl: string;
  apiKey: string;
  model: string;
};

// The tools that `/scan` needs: shell commands such as `curl` and `git log`, reading the vault,
// fetching a job board, and the tools of the app. The worker has no browser (ADR-0022).
const ALLOWED_TOOLS = ["Bash", "Read", "Grep", "Glob", "WebFetch", "mcp__job-search"];

/** Runs `/scan <company>` with the Agent SDK, in the vault, with the tools of the app. */
export function sdkScanAgent(settings: AgentSettings): ScanAgent {
  return async (company, limits): Promise<AgentResult> => {
    let last: AgentResult = { outcome: "error", turns: 0, costUsd: 0, error: "The agent gave no result." };
    for await (const message of query({
      prompt: `/scan ${company}`,
      options: {
        cwd: settings.vaultPath,
        model: settings.model,
        settingSources: ["project"],
        skills: ["scan"],
        mcpServers: { "job-search": { type: "http", url: settings.mcpUrl, alwaysLoad: true } },
        allowedTools: ALLOWED_TOOLS,
        // A tool that is not in the list is refused, with no one to ask.
        permissionMode: "dontAsk",
        maxTurns: limits.maxTurns,
        maxBudgetUsd: limits.maxBudgetUsd,
        persistSession: false,
        env: { ...process.env, ANTHROPIC_API_KEY: settings.apiKey } as Record<string, string>,
      },
    })) {
      if (message.type !== "result") continue;
      const base = { turns: message.num_turns, costUsd: message.total_cost_usd };
      if (message.subtype === "success") last = { outcome: "done", ...base, error: null };
      else if (message.subtype === "error_max_turns") last = { outcome: "max-turns", ...base, error: null };
      else if (message.subtype === "error_max_budget_usd") last = { outcome: "max-cost", ...base, error: null };
      else last = { outcome: "error", ...base, error: firstSentence(message.errors) };
    }
    return last;
  };
}

function firstSentence(errors: string[]): string {
  const text = errors.find(Boolean)?.split("\n")[0]?.trim();
  return text ? `The scan could not finish: ${text}` : "The scan could not finish.";
}
