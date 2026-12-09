import { query } from "@anthropic-ai/claude-agent-sdk";
import type { AgentLimits, AgentResult, FitAgent, ScanAgent } from "./run.js";

export type AgentSettings = {
  /** The vault, with `.claude/skills/scan`, `.claude/skills/fit` and the curated notes. */
  vaultPath: string;
  /** The MCP server of the API, for example `http://api:3001/api/mcp`. */
  mcpUrl: string;
  apiKey: string;
  model: string;
};

// The tools that `/scan` needs: shell commands such as `curl` and `git log`, reading the vault,
// fetching a job board, and the tools of the app. The worker has no browser (ADR-0022).
const SCAN_TOOLS = ["Bash", "Read", "Grep", "Glob", "WebFetch", "mcp__job-search"];

// `/fit --listing` reads the curated notes and saves through the tools of the app. It fetches
// nothing and writes no file: the worker's vault is read-only (ADR-0033, ADR-0034).
const FIT_TOOLS = ["Read", "Grep", "Glob", "mcp__job-search"];

/** Runs one skill with the Agent SDK, in the vault, with the tools of the app. */
async function runSkill(
  settings: AgentSettings,
  run: { prompt: string; skill: string; tools: string[]; what: string },
  limits: AgentLimits,
): Promise<AgentResult> {
  let last: AgentResult = { outcome: "error", turns: 0, costUsd: 0, error: "The agent gave no result." };
  for await (const message of query({
    prompt: run.prompt,
    options: {
      cwd: settings.vaultPath,
      model: settings.model,
      settingSources: ["project"],
      skills: [run.skill],
      mcpServers: { "job-search": { type: "http", url: settings.mcpUrl, alwaysLoad: true } },
      allowedTools: run.tools,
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
    else last = { outcome: "error", ...base, error: firstSentence(run.what, message.errors) };
  }
  return last;
}

/** Runs `/scan <company>` with the Agent SDK. */
export function sdkScanAgent(settings: AgentSettings): ScanAgent {
  return (company, limits) =>
    runSkill(settings, { prompt: `/scan ${company}`, skill: "scan", tools: SCAN_TOOLS, what: "scan" }, limits);
}

/** Runs `/fit --listing <company>/<listing>` with the Agent SDK. */
export function sdkFitAgent(settings: AgentSettings): FitAgent {
  return (company, listing, limits) =>
    runSkill(
      settings,
      { prompt: `/fit --listing ${company}/${listing}`, skill: "fit", tools: FIT_TOOLS, what: "fit analysis" },
      limits,
    );
}

function firstSentence(what: string, errors: string[]): string {
  const text = errors.find(Boolean)?.split("\n")[0]?.trim();
  return text ? `The ${what} could not finish: ${text}` : `The ${what} could not finish.`;
}
