import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { PostgresJobQueue } from "../db/jobs.js";
import { PostgresScanAllRuns } from "../db/scan-all.js";
import { testDatabase, testStructuredStore } from "../db/test-database.js";
import { JobEvents } from "../jobs/events.js";
import { VaultStore } from "../vault/store.js";
import { createApp } from "./app.js";
import { ProblemSchema } from "./problem.js";
import { JobSchema } from "./scans.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));

describe("the scan routes", () => {
  const store = new VaultStore(fixtureVault, testStructuredStore());
  const events = new JobEvents();
  let queue: PostgresJobQueue;
  let app: ReturnType<typeof createApp>;
  beforeAll(async () => {
    await store.load();
    const db = await testDatabase();
    queue = new PostgresJobQueue(db);
    app = createApp(store, { queue, runs: new PostgresScanAllRuns(db), events });
  });

  const start = (company: string) => app.request(`/api/companies/${company}/scans`, { method: "POST" });
  const code = async (response: Response) => ProblemSchema.parse(await response.json()).code;

  it("POST /companies/{company}/scans returns 202 and a waiting job, and 409 for a second scan", async () => {
    const response = await start("example-co");

    expect(response.status).toBe(202);
    expect(JobSchema.parse(await response.json())).toMatchObject({
      state: "waiting",
      steps: [{ company: "example-co", state: "waiting" }],
    });
    const second = await start("example-co");
    expect(second.status).toBe(409);
    expect(await code(second)).toBe("scan_running");
  });

  it("refuses a job board that needs a browser, and a company that is not on the watchlist", async () => {
    const browser = await start("juniper-labs");
    expect(browser.status).toBe(409);
    expect(await code(browser)).toBe("needs_browser");

    const missing = await start("no-such-company");
    expect(missing.status).toBe(404);
    expect(await code(missing)).toBe("note_not_found");
  });

  it("GET /companies/{company}/scans/latest gives the newest scan, or null", async () => {
    const latest = await (await app.request("/api/companies/example-co/scans/latest")).json();
    expect(latest.job).toMatchObject({ steps: [{ company: "example-co" }] });

    const none = await (await app.request("/api/companies/marlow-freight/scans/latest")).json();
    expect(none).toEqual({ job: null });
  });

  const startFit = (company: string, slug: string) =>
    app.request(`/api/companies/${company}/listings/${slug}/fits`, { method: "POST" });

  it("POST /companies/{company}/listings/{slug}/fits starts a fit analysis of a listing with any triage", async () => {
    // `reject`, open.
    const response = await startFit("marlow-freight", "sales-engineer-4002");
    expect(response.status).toBe(202);
    expect(JobSchema.parse(await response.json())).toMatchObject({
      kind: "fit",
      state: "waiting",
      steps: [{ company: "marlow-freight", listing: "sales-engineer-4002" }],
    });
    const second = await startFit("marlow-freight", "sales-engineer-4002");
    expect(second.status).toBe(409);
    expect(await code(second)).toBe("fit_running");

    const latest = await (
      await app.request("/api/companies/marlow-freight/listings/sales-engineer-4002/fits/latest")
    ).json();
    expect(latest.job).toMatchObject({ kind: "fit" });
    const none = await (
      await app.request("/api/companies/marlow-freight/listings/integration-engineer-4001/fits/latest")
    ).json();
    expect(none).toEqual({ job: null });
  });

  it("refuses a fit analysis of a closed listing, a promoted listing and a listing that does not exist", async () => {
    const closed = await startFit("example-co", "data-engineer-1004");
    expect(closed.status).toBe(409);
    expect(await code(closed)).toBe("listing_closed");

    const promoted = await startFit("example-co", "backend-engineer-1001");
    expect(promoted.status).toBe(409);
    expect(await code(promoted)).toBe("already_promoted");

    const missing = await startFit("example-co", "no-such-listing");
    expect(missing.status).toBe(404);
    expect(await code(missing)).toBe("note_not_found");
  });

  it("GET /jobs/{id}/events sends the current state, each change, and ends with the job", async () => {
    const job = await queue.addScan(["orchard-robotics"]);
    if (!job) throw new Error("no job");
    const response = await app.request(`/api/jobs/${job.id}/events`);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    // A proxy that compresses the stream holds each event back.
    expect(response.headers.get("cache-control")).toContain("no-transform");
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let seen = "";
    // Reads the stream until it holds the text. An event can come in more than one chunk.
    const until = async (text: string) => {
      while (!seen.includes(text)) {
        const chunk = await reader.read();
        if (chunk.done) break;
        seen += decoder.decode(chunk.value);
      }
      return seen;
    };

    expect(await until('"state":"waiting"')).toContain("event: job");
    // The first test left an older waiting job, so this step starts by hand.
    await queue.startStep(job.id, 0);
    events.changed(job.id);
    expect(await until('"state":"running"')).toContain('"state":"running"');

    await queue.finishStep(job.id, 0, {
      state: "done",
      turns: 10,
      costUsd: 0.5,
      inScope: 3,
      added: 0,
      closed: 0,
      limit: null,
      error: null,
      application: null,
    });
    await queue.finish(job.id);
    events.changed(job.id);
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) seen += decoder.decode(chunk.value);
    expect(seen).toContain('"state":"done"');
  });

  it("GET /jobs/{id} returns 404 with the code job_not_found for an unknown id", async () => {
    const response = await app.request("/api/jobs/00000000-0000-4000-8000-000000000000");
    expect(response.status).toBe(404);
    expect(await code(response)).toBe("job_not_found");
  });
});
