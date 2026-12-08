import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadVault } from "../vault/load.js";
import { type AgentResult, runJob, type ScanAgent } from "../worker/run.js";
import type { Database } from "./client.js";
import { PostgresJobQueue } from "./jobs.js";
import { PostgresStructuredStore } from "./structured.js";
import { testDatabase } from "./test-database.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));
const DAY = "2026-11-10";

describe("the jobs table", () => {
  let db: Database;
  let queue: PostgresJobQueue;
  let market: PostgresStructuredStore;
  beforeAll(async () => {
    db = await testDatabase();
    queue = new PostgresJobQueue(db);
    market = new PostgresStructuredStore(db);
    await market.save((await loadVault(fixtureVault)).structured);
  });
  beforeEach(async () => {
    await db.execute(sql`delete from jobs`);
  });

  it("adds a scan with one waiting step for each company, and refuses a second scan of a busy company", async () => {
    const job = await queue.addScan(["example-co"]);

    expect(job).toMatchObject({ kind: "scan", state: "waiting", steps: [{ company: "example-co", state: "waiting" }] });
    expect(await queue.addScan(["kestrel-pay", "example-co"])).toBeNull();
    expect(await queue.addScan(["kestrel-pay"])).not.toBeNull();
    expect((await queue.latestScan("example-co"))?.id).toBe(job?.id);
  });

  it("gives a waiting job to one worker only", async () => {
    await queue.addScan(["example-co"]);
    const [first, second] = await Promise.all([queue.claim(), queue.claim()]);

    expect([first, second].filter(Boolean)).toHaveLength(1);
    expect((first ?? second)?.state).toBe("running");
  });

  it("takes a running job again when its lease ran out, and fails it after three attempts", async () => {
    const job = await queue.addScan(["example-co"]);
    if (!job) throw new Error("no job");
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const claimed = await queue.claim();
      expect(claimed?.attempts).toBe(attempt);
      await db.execute(sql`update jobs set lease_until = now() - interval '1 second'`);
    }

    expect(await queue.claim()).toBeNull();
    expect(await queue.get(job.id)).toMatchObject({
      state: "failed",
      steps: [{ state: "failed", error: "The worker stopped during this scan too many times." }],
    });
  });

  it("runs each step, saves what the sweep changed, and skips a done step on a retry", async () => {
    await queue.addScan(["example-co", "kestrel-pay"]);
    const calls: string[] = [];
    const agent: ScanAgent = async (company) => {
      calls.push(company);
      if (company === "example-co") {
        await market.saveListings(company, DAY, [
          {
            slug: "platform-engineer-1002",
            title: "Platform Engineer",
            level: "Mid",
            triage: "shortlist",
            reason: "r",
          },
          { slug: "new-role-1009", title: "New Role", level: "Mid", triage: "maybe", reason: "r", body: "Text." },
        ]);
        await market.recordSweep(company, DAY, "recipe: unchanged.", "closed");
        return { outcome: "done", turns: 12, costUsd: 0.9, error: null };
      }
      return { outcome: "max-turns", turns: 60, costUsd: 2.1, error: null };
    };
    const job = await queue.claim();
    if (!job) throw new Error("no job");
    const done = await runJob(queue, job, agent, () => DAY);

    expect(done.state).toBe("stopped");
    expect(done.steps[0]).toMatchObject({
      state: "done",
      turns: 12,
      costUsd: 0.9,
      inScope: 2,
      added: 1,
      closed: 2,
      limit: null,
    });
    expect(done.steps[1]).toMatchObject({ state: "stopped", limit: "turns", costUsd: 2.1 });

    // A retry of the same job runs no step again.
    await runJob(queue, done, agent, () => DAY);
    expect(calls).toEqual(["example-co", "kestrel-pay"]);
  });

  it("stops the steps that are left when the job reached its cost limit", async () => {
    await queue.addScan(["example-co", "kestrel-pay", "orchard-robotics"]);
    const budgets: number[] = [];
    const agent: ScanAgent = async (_company, limits): Promise<AgentResult> => {
      budgets.push(limits.maxBudgetUsd);
      return {
        outcome: limits.maxBudgetUsd < 3 ? "max-cost" : "done",
        turns: 50,
        costUsd: limits.maxBudgetUsd,
        error: null,
      };
    };
    const job = await queue.claim();
    if (!job) throw new Error("no job");
    await db.execute(sql`update job_steps set state = 'done', cost_usd = 8 where position = 0`);
    const done = await runJob(queue, { ...job, steps: (await queue.get(job.id))?.steps ?? [] }, agent, () => DAY);

    expect(budgets).toEqual([2]);
    expect(done.steps.map((step) => [step.state, step.limit])).toEqual([
      ["done", null],
      ["stopped", "cost"],
      ["stopped", "job-cost"],
    ]);
  });

  it("saves a failed step with the reason in one sentence", async () => {
    await queue.addScan(["example-co"]);
    const job = await queue.claim();
    if (!job) throw new Error("no job");
    const done = await runJob(
      queue,
      job,
      async () => {
        throw new Error("The job board did not answer.");
      },
      () => DAY,
    );

    expect(done).toMatchObject({
      state: "failed",
      steps: [{ state: "failed", error: "The job board did not answer." }],
    });
  });
});
