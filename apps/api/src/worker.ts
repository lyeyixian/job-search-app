import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { config } from "./config.js";
import { connect } from "./db/client.js";
import { JOB_CHANNEL, PostgresJobQueue } from "./db/jobs.js";
import { LEASE_SECONDS } from "./jobs/jobs.js";
import { logger } from "./logger.js";
import { today } from "./service/market.js";
import { sdkFitAgent, sdkScanAgent } from "./worker/agent.js";
import { fixtureFitAgent, fixtureScanAgent } from "./worker/fixture-agent.js";
import { runFit, runJob } from "./worker/run.js";

// The worker: takes a job from Postgres, runs `/scan` for each company of a scan or `/fit --listing`
// for a fit analysis, and saves each step. See ADR-0019, ADR-0029 and ADR-0034.

const apiKeyFile = process.env.ANTHROPIC_API_KEY_FILE ?? "/run/secrets/anthropic_api_key";
if (!config.databaseUrl) {
  logger.error("DATABASE_URL is not set");
  process.exit(1);
}

const database = connect(config.databaseUrl);
const queue = new PostgresJobQueue(database.db);
const production = process.env.NODE_ENV === "production";
const mcpUrl = process.env.MCP_URL ?? (production ? "http://api:3001/api/mcp" : "http://localhost:3001/api/mcp");
// Outside production the worker runs a stand-in for the agent, unless WORKER_AGENT is `sdk`.
// The browser tests always run the stand-in.
const agentName = process.env.WORKER_AGENT ?? (production ? "sdk" : "fixture");
function agents() {
  if (agentName === "fixture") return { scan: fixtureScanAgent(mcpUrl, today), fit: fixtureFitAgent(mcpUrl, today) };
  const settings = {
    vaultPath: config.vaultPath,
    mcpUrl,
    // The key is a file that only the worker mounts (ADR-0020).
    apiKey: readFileSync(apiKeyFile, "utf8").trim(),
    model: process.env.WORKER_MODEL ?? "claude-opus-5-5",
  };
  return { scan: sdkScanAgent(settings), fit: sdkFitAgent(settings) };
}
const agent = agents();

let stopping = false;
// A change of a job that comes during a claim must not be lost, so it waits here.
let pending = false;
let wake: () => void = () => {
  pending = true;
};

async function loop() {
  // The API runs the migrations. Compose starts the worker after the API is healthy.
  // A new job wakes the worker at once. A poll every 30 seconds takes a job whose worker stopped.
  await database.listen(JOB_CHANNEL, () => wake());
  logger.info({ agent: agentName, mcpUrl, vaultPath: config.vaultPath }, "worker ready");
  while (!stopping) {
    pending = false;
    const job = await queue.claim();
    if (!job) {
      if (!pending) {
        const poll = new AbortController();
        await Promise.race([
          sleep(30_000, undefined, { signal: poll.signal }).catch(() => {}),
          new Promise<void>((resolve) => {
            wake = resolve;
          }),
        ]);
        poll.abort();
      }
      wake = () => {
        pending = true;
      };
      continue;
    }
    logger.info({ job: job.id, kind: job.kind, companies: job.steps.map((step) => step.company) }, "job started");
    const lease = setInterval(() => void queue.renew(job.id), (LEASE_SECONDS * 1000) / 4);
    try {
      const done =
        job.kind === "fit" ? await runFit(queue, job, agent.fit) : await runJob(queue, job, agent.scan, today);
      logger.info(
        {
          job: done.id,
          kind: done.kind,
          state: done.state,
          costUsd: done.steps.reduce((sum, step) => sum + (step.costUsd ?? 0), 0),
        },
        "job ended",
      );
    } catch (error) {
      // The lease runs out, and the next claim takes the job again.
      logger.error({ job: job.id, err: { message: (error as Error).message } }, "job broke");
    } finally {
      clearInterval(lease);
    }
  }
}

function shutdown() {
  stopping = true;
  wake();
  void database.close();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

loop().catch((error: Error) => {
  logger.error({ err: { message: error.message } }, "worker failed");
  process.exitCode = 1;
  shutdown();
});
