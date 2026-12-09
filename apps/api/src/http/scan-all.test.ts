import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../db/client.js";
import { PostgresJobQueue } from "../db/jobs.js";
import { PostgresScanAllRuns } from "../db/scan-all.js";
import { testDatabase, testStructuredStore } from "../db/test-database.js";
import { JobEvents } from "../jobs/events.js";
import { VaultStore } from "../vault/store.js";
import { createApp } from "./app.js";
import { ProblemSchema } from "./problem.js";
import { ScanAllSchema } from "./scan-all.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));

describe("the scan all routes", () => {
  const store = new VaultStore(fixtureVault, testStructuredStore());
  const events = new JobEvents();
  let db: Database;
  let queue: PostgresJobQueue;
  let app: ReturnType<typeof createApp>;
  beforeAll(async () => {
    await store.load();
    db = await testDatabase();
    queue = new PostgresJobQueue(db);
    app = createApp(store, { queue, runs: new PostgresScanAllRuns(db), events });
  });
  beforeEach(async () => {
    await db.execute(sql`delete from jobs`);
    await db.execute(sql`delete from scan_all_jobs`);
  });

  const start = () => app.request("/api/scans/all", { method: "POST" });
  const code = async (response: Response) => ProblemSchema.parse(await response.json()).code;

  it("POST /scans/all scans each active company whose job board needs no browser, and 409 for a second", async () => {
    const response = await start();

    expect(response.status).toBe(202);
    const scan = ScanAllSchema.parse(await response.json());
    // Marlow Freight has the mode `watch`, and the job board of Juniper Labs needs a browser.
    expect(scan.companies.map(({ company }) => company)).toEqual(["example-co", "kestrel-pay", "orchard-robotics"]);
    const second = await start();
    expect(second.status).toBe(409);
    expect(await code(second)).toBe("scan_running");
  });

  it("POST /scans/all returns 409 nothing_to_scan when each company is busy", async () => {
    await queue.addScan(["example-co", "kestrel-pay", "orchard-robotics"]);
    const response = await start();

    expect(response.status).toBe(409);
    expect(await code(response)).toBe("nothing_to_scan");
  });

  it("GET /scans/all/latest gives the newest scan of all companies, or null", async () => {
    expect(await (await app.request("/api/scans/all/latest")).json()).toEqual({ scan: null });
    const started = ScanAllSchema.parse(await (await start()).json());

    const latest = await (await app.request("/api/scans/all/latest")).json();
    expect(latest.scan.id).toBe(started.id);
  });

  it("GET /scans/all/{id}/events sends the current state, each change, and ends with the last scan job", async () => {
    const scan = ScanAllSchema.parse(await (await start()).json());
    const response = await app.request(`/api/scans/all/${scan.id}/events`);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("cache-control")).toContain("no-transform");
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let seen = "";
    const until = async (text: string) => {
      while (!seen.includes(text)) {
        const chunk = await reader.read();
        if (chunk.done) break;
        seen += decoder.decode(chunk.value);
      }
      return seen;
    };

    expect(await until('"ended":0')).toContain("event: scan");
    for (const [index, { id }] of scan.companies.entries()) {
      await queue.startStep(id, 0);
      await queue.finishStep(id, 0, {
        state: "done",
        turns: 10,
        costUsd: 0.5,
        inScope: 3,
        added: 1,
        closed: 0,
        limit: null,
        error: null,
        application: null,
      });
      await queue.finish(id);
      events.changed(id);
      await until(`"ended":${index + 1}`);
    }
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) seen += decoder.decode(chunk.value);
    expect(seen).toContain('"state":"done"');
    expect(seen).toContain('"costUsd":1.5');
  });

  it("GET /scans/all/{id}/events returns 404 job_not_found for an unknown id", async () => {
    const response = await app.request("/api/scans/all/00000000-0000-4000-8000-000000000000/events");
    expect(response.status).toBe(404);
    expect(await code(response)).toBe("job_not_found");
  });
});
