import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadVault } from "../vault/load.js";
import type { Database } from "./client.js";
import { PostgresJobQueue } from "./jobs.js";
import { PostgresScanAllRuns } from "./scan-all.js";
import { PostgresStructuredStore } from "./structured.js";
import { testDatabase } from "./test-database.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));

describe("the scans of all companies", () => {
  let db: Database;
  let queue: PostgresJobQueue;
  let runs: PostgresScanAllRuns;
  beforeAll(async () => {
    db = await testDatabase();
    queue = new PostgresJobQueue(db);
    runs = new PostgresScanAllRuns(db);
    await new PostgresStructuredStore(db).save((await loadVault(fixtureVault)).structured);
  });
  beforeEach(async () => {
    await db.execute(sql`delete from jobs`);
    await db.execute(sql`delete from scan_all_jobs`);
  });

  /** Runs the scan job of one company to its end, as the worker does. */
  async function finish(company: string, state: "done" | "stopped" | "failed", costUsd: number, added: number) {
    const job = await queue.latestScan(company);
    if (!job) throw new Error(`no job for ${company}`);
    await queue.startStep(job.id, 0);
    await queue.finishStep(job.id, 0, {
      state,
      turns: 10,
      costUsd,
      inScope: 4,
      added,
      closed: 1,
      limit: state === "stopped" ? "cost" : null,
      error: state === "failed" ? "The job board did not answer." : null,
      application: null,
    });
    await queue.finish(job.id);
  }

  it("adds one scan job for each company, and skips a company whose scan is waiting or running", async () => {
    const single = await queue.addScan(["kestrel-pay"]);
    const run = await runs.add(["example-co", "kestrel-pay", "orchard-robotics"]);

    if (typeof run === "string") throw new Error(run);
    expect(run.companies.map(({ company }) => company)).toEqual(["example-co", "orchard-robotics"]);
    expect(run).toMatchObject({ state: "running", ended: 0, costUsd: 0 });
    expect(new Set(run.companies.map(({ id }) => id)).size).toBe(2);
    expect(run.companies.map(({ id }) => id)).not.toContain(single?.id);
    // A scan of one company in the run is refused, like any other scan of a busy company.
    expect(await queue.addScan(["example-co"])).toBeNull();
  });

  it("refuses a second scan of all companies while one runs, and says when no company is free", async () => {
    await runs.add(["example-co"]);
    expect(await runs.add(["kestrel-pay"])).toBe("running");

    await db.execute(sql`delete from scan_all_jobs`);
    expect(await runs.add(["example-co"])).toBe("empty");
  });

  it("adds up the scan jobs, and is done after each one ended", async () => {
    const run = await runs.add(["example-co", "kestrel-pay", "orchard-robotics"]);
    if (typeof run === "string") throw new Error(run);
    await finish("example-co", "done", 0.25, 2);
    await finish("kestrel-pay", "stopped", 3, 1);

    expect(await runs.get(run.id)).toMatchObject({ state: "running", ended: 2, swept: 1, costUsd: 3.25, added: 3 });

    await finish("orchard-robotics", "failed", 0.5, 0);
    const done = await runs.latest();
    expect(done).toMatchObject({ id: run.id, state: "done", ended: 3, swept: 1, costUsd: 3.75, added: 3, closed: 3 });
    expect(done?.finishedAt).not.toBeNull();
    expect(done?.companies.map(({ state }) => state)).toEqual(["done", "stopped", "failed"]);
    // After the end, a new scan of all companies can start.
    expect(typeof (await runs.add(["example-co"]))).toBe("object");
  });

  it("gives the scan jobs to the worker in the order of the run", async () => {
    await runs.add(["orchard-robotics", "example-co", "kestrel-pay"]);
    const order: string[] = [];
    for (let job = await queue.claim(); job; job = await queue.claim()) {
      order.push(job.steps[0]?.company ?? "");
      await queue.finish(job.id);
    }

    expect(order).toEqual(["orchard-robotics", "example-co", "kestrel-pay"]);
  });

  it("has no latest scan of all companies before the first one", async () => {
    expect(await runs.latest()).toBeNull();
  });
});
