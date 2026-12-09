import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { streamSSE } from "hono/streaming";
import { JOB_STATES } from "../jobs/jobs.js";
import type { ScanAll } from "../jobs/scan-all.js";
import { today } from "../service/market.js";
import { startScanAll } from "../service/scans.js";
import type { VaultStore } from "../vault/store.js";
import { type AppEnv, problem, problemContent } from "./problem.js";
import type { Scans } from "./scans.js";

// A comment line at this interval keeps a quiet stream open through each proxy. See ADR-0030.
const KEEP_ALIVE_MS = 15_000;

const time = z.iso.datetime({ offset: true }).nullable();
const count = (description: string) => z.int().nullable().openapi({ description });

const ScanAllCompanySchema = z
  .object({
    id: z.uuid().openapi({ description: "The id of the scan job of the company." }),
    company: z.string().openapi({ example: "example-co" }),
    state: z.enum(JOB_STATES),
    costUsd: z.number().nullable().openapi({ description: "The estimated cost in US dollars." }),
    added: count("The listings that the sweep added."),
    closed: count("The listings that the sweep closed or set to `unknown`."),
  })
  .openapi("ScanAllCompany");

export const ScanAllSchema = z
  .object({
    id: z.uuid(),
    createdAt: z.iso.datetime({ offset: true }),
    state: z.enum(["running", "done"]).openapi({ description: "`done` after each scan job ended." }),
    startedAt: time.openapi({ description: "The start of the first scan job that started." }),
    finishedAt: time.openapi({ description: "The end of the last scan job, after each one ended." }),
    ended: z.int().openapi({ description: "The scan jobs that ended." }),
    swept: z.int().openapi({ description: "The scan jobs that ended with the state `done`." }),
    costUsd: z.number().openapi({ description: "The estimated cost of all scan jobs in US dollars." }),
    added: z.int().openapi({ description: "The listings that all sweeps added." }),
    closed: z.int().openapi({ description: "The listings that all sweeps closed or set to `unknown`." }),
    companies: z.array(ScanAllCompanySchema).openapi({ description: "Each company, in the order of the run." }),
  })
  .openapi("ScanAll", { description: "One scan job for each company. See ADR-0035." });

const LatestScanAllSchema = z.object({ scan: ScanAllSchema.nullable() }).openapi("LatestScanAll");

const id = z.uuid().openapi({ param: { name: "id", in: "path" } });
const noJobs = { description: "The API has no database for jobs. Code `internal_error`.", content: problemContent };

const startRoute = createRoute({
  method: "post",
  path: "/scans/all",
  operationId: "startScanAll",
  summary: "Start one scan job for each company that needs a scan today",
  description:
    "Each company on the watchlist with the mode `active`, whose job board needs no browser, that no sweep found today, and that has no scan that is waiting or running.",
  tags: ["Jobs"],
  responses: {
    202: { description: "The scan of all companies.", content: { "application/json": { schema: ScanAllSchema } } },
    409: {
      description:
        "A scan of all companies is waiting or running (`scan_running`), or no company needs a scan today (`nothing_to_scan`).",
      content: problemContent,
    },
    500: noJobs,
    503: { description: "The API has no vault index yet. Code `index_not_ready`.", content: problemContent },
  },
});

const latestRoute = createRoute({
  method: "get",
  path: "/scans/all/latest",
  operationId: "getLatestScanAll",
  summary: "Get the newest scan of all companies",
  tags: ["Jobs"],
  responses: {
    200: {
      description: "The newest scan of all companies, or `null` if there is none.",
      content: { "application/json": { schema: LatestScanAllSchema } },
    },
    500: noJobs,
  },
});

const eventsRoute = createRoute({
  method: "get",
  path: "/scans/all/{id}/events",
  operationId: "getScanAllEvents",
  summary: "Follow one scan of all companies as server-sent events",
  description:
    "Each event is `scan`, with the whole scan of all companies as its data. The first event is the current state. An event comes after each change of one of its scan jobs. The stream ends after each scan job ended. See ADR-0030.",
  tags: ["Jobs"],
  request: { params: z.object({ id }) },
  responses: {
    200: { description: "The stream.", content: { "text/event-stream": { schema: z.string() } } },
    404: { description: "No scan of all companies has the id. Code `job_not_found`.", content: problemContent },
    500: noJobs,
  },
});

export function scanAllRoutes(store: VaultStore, scans: Scans | null) {
  const missing = "The API has no database for jobs.";
  return new OpenAPIHono<AppEnv>()
    .openapi(startRoute, async (c) => {
      if (!scans) return problem(c, "internal_error", missing);
      const result = await startScanAll(store, scans.runs, today());
      if (!result.ok) return problem(c, result.code, result.detail);
      return c.json(result.value, 202);
    })
    .openapi(latestRoute, async (c) => {
      if (!scans) return problem(c, "internal_error", missing);
      return c.json({ scan: await scans.runs.latest() }, 200);
    })
    .openapi(eventsRoute, async (c) => {
      if (!scans) return problem(c, "internal_error", missing);
      const { id: runId } = c.req.valid("param");
      const { runs, events } = scans;
      const first = await runs.get(runId);
      if (!first) return problem(c, "job_not_found", "No scan of all companies has the id.");
      // The scan jobs of a run do not change after the run is added, so the stream follows each of them.
      let dirty = false;
      let wake: () => void = () => {};
      const stops = first.companies.map(({ id: jobId }) =>
        events.follow(jobId, () => {
          dirty = true;
          wake();
        }),
      );
      const stop = () => {
        for (const unfollow of stops) unfollow();
      };
      // Read again after the follow, so that no change between the first read and the follow is lost.
      let scan: ScanAll = (await runs.get(runId)) ?? first;
      const response = streamSSE(c, async (stream) => {
        stream.onAbort(stop);
        try {
          await stream.writeSSE({ event: "scan", data: JSON.stringify(scan) });
          while (scan.state !== "done" && !stream.aborted) {
            if (!dirty) {
              let timer: NodeJS.Timeout | undefined;
              await new Promise<void>((resolve) => {
                wake = resolve;
                timer = setTimeout(resolve, KEEP_ALIVE_MS);
              });
              clearTimeout(timer);
            }
            if (!dirty) {
              await stream.write(": keep-alive\n\n");
              continue;
            }
            dirty = false;
            scan = (await runs.get(runId)) ?? scan;
            await stream.writeSSE({ event: "scan", data: JSON.stringify(scan) });
          }
        } finally {
          stop();
        }
      });
      // A proxy that compresses the stream holds each event back. `no-transform` stops that.
      response.headers.set("Cache-Control", "no-cache, no-transform");
      return response as never;
    });
}
