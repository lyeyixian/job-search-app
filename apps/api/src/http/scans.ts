import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { streamSSE } from "hono/streaming";
import { ended, type JobEvents } from "../jobs/events.js";
import { JOB_KINDS, JOB_STATES, type JobQueue, LIMITS } from "../jobs/jobs.js";
import type { ScanAllRuns } from "../jobs/scan-all.js";
import { startFit } from "../service/fits.js";
import { startScan } from "../service/scans.js";
import type { VaultStore } from "../vault/store.js";
import { type AppEnv, problem, problemContent } from "./problem.js";

/** The jobs table, the scans of all companies and the changes of each job. The API has them when it has a database. */
export type Scans = { queue: JobQueue; runs: ScanAllRuns; events: JobEvents };

// A comment line at this interval keeps a quiet stream open through each proxy. See ADR-0030.
const KEEP_ALIVE_MS = 15_000;

const time = z.iso.datetime({ offset: true }).nullable();

const StepSchema = z
  .object({
    position: z.int(),
    company: z.string().openapi({ example: "example-co" }),
    listing: z
      .string()
      .nullable()
      .openapi({ description: "The listing that a fit analysis promotes. `null` for a scan.", example: null }),
    application: z
      .string()
      .nullable()
      .openapi({ description: "The application that a fit analysis made. `null` for a scan.", example: null }),
    state: z.enum(JOB_STATES),
    startedAt: time,
    finishedAt: time,
    turns: z.int().nullable().openapi({ description: "The turns of the agent." }),
    costUsd: z.number().nullable().openapi({ description: "The estimated cost of the agent in US dollars." }),
    inScope: z.int().nullable().openapi({ description: "The listings that the sweep found." }),
    added: z.int().nullable().openapi({ description: "The listings that the sweep added." }),
    closed: z.int().nullable().openapi({ description: "The listings that the sweep closed or set to `unknown`." }),
    limit: z.enum(LIMITS).nullable().openapi({ description: "The limit that stopped the step." }),
    error: z.string().nullable().openapi({ description: "Why the step failed, in one sentence." }),
  })
  .openapi("JobStep");

export const JobSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(JOB_KINDS).openapi({ description: "A scan of companies, or a fit analysis of one listing." }),
    state: z.enum(JOB_STATES),
    createdAt: z.iso.datetime({ offset: true }),
    startedAt: time,
    finishedAt: time,
    attempts: z.int().openapi({ description: "The number of times that a worker took the job." }),
    steps: z.array(StepSchema).openapi({
      description: "One step for each company of a scan, in the order of the run. One step for a fit analysis.",
    }),
  })
  .openapi("Job", { description: "A job of the worker. See ADR-0029." });

const LatestScanSchema = z.object({ job: JobSchema.nullable() }).openapi("LatestScan");

const company = z.string().openapi({ param: { name: "company", in: "path" }, example: "example-co" });
const listing = z.string().openapi({ param: { name: "slug", in: "path" }, example: "platform-engineer-1002" });
const id = z.uuid().openapi({ param: { name: "id", in: "path" } });

const noJobs = { description: "The API has no database for jobs. Code `internal_error`.", content: problemContent };

const startScanRoute = createRoute({
  method: "post",
  path: "/companies/{company}/scans",
  operationId: "startScan",
  summary: "Start a scan of one company in the worker",
  tags: ["Jobs"],
  request: { params: z.object({ company }) },
  responses: {
    202: { description: "The waiting job.", content: { "application/json": { schema: JobSchema } } },
    404: { description: "The watchlist has no such company. Code `note_not_found`.", content: problemContent },
    409: {
      description:
        "A scan of the company is waiting or running (`scan_running`), or its job board needs a browser (`needs_browser`).",
      content: problemContent,
    },
    500: noJobs,
    503: { description: "The API has no vault index yet. Code `index_not_ready`.", content: problemContent },
  },
});

const latestScanRoute = createRoute({
  method: "get",
  path: "/companies/{company}/scans/latest",
  operationId: "getLatestScan",
  summary: "Get the newest scan of one company",
  tags: ["Jobs"],
  request: { params: z.object({ company }) },
  responses: {
    200: {
      description: "The newest scan, or `null` if the company has none.",
      content: { "application/json": { schema: LatestScanSchema } },
    },
    500: noJobs,
  },
});

const startFitRoute = createRoute({
  method: "post",
  path: "/companies/{company}/listings/{slug}/fits",
  operationId: "startFit",
  summary: "Start a fit analysis of one listing in the worker",
  description: "The worker runs `/fit --listing`, which creates an application from the listing. See ADR-0034.",
  tags: ["Jobs"],
  request: { params: z.object({ company, slug: listing }) },
  responses: {
    202: { description: "The waiting job.", content: { "application/json": { schema: JobSchema } } },
    404: { description: "The company has no such listing. Code `note_not_found`.", content: problemContent },
    409: {
      description:
        "A fit analysis of the listing is waiting or running (`fit_running`), the listing is closed (`listing_closed`), or the listing has an application (`already_promoted`).",
      content: problemContent,
    },
    500: noJobs,
    503: { description: "The API has no vault index yet. Code `index_not_ready`.", content: problemContent },
  },
});

const latestFitRoute = createRoute({
  method: "get",
  path: "/companies/{company}/listings/{slug}/fits/latest",
  operationId: "getLatestFit",
  summary: "Get the newest fit analysis of one listing",
  tags: ["Jobs"],
  request: { params: z.object({ company, slug: listing }) },
  responses: {
    200: {
      description: "The newest fit analysis, or `null` if the listing has none.",
      content: { "application/json": { schema: LatestScanSchema } },
    },
    500: noJobs,
  },
});

const getJobRoute = createRoute({
  method: "get",
  path: "/jobs/{id}",
  operationId: "getJob",
  summary: "Get one job with its steps",
  tags: ["Jobs"],
  request: { params: z.object({ id }) },
  responses: {
    200: { description: "The job.", content: { "application/json": { schema: JobSchema } } },
    404: { description: "No job has the id. Code `job_not_found`.", content: problemContent },
    500: noJobs,
  },
});

const jobEventsRoute = createRoute({
  method: "get",
  path: "/jobs/{id}/events",
  operationId: "getJobEvents",
  summary: "Follow one job as server-sent events",
  description:
    "Each event is `job`, with the whole job as its data. The first event is the current state. The stream ends after the job ends. See ADR-0030.",
  tags: ["Jobs"],
  request: { params: z.object({ id }) },
  responses: {
    200: { description: "The stream.", content: { "text/event-stream": { schema: z.string() } } },
    404: { description: "No job has the id. Code `job_not_found`.", content: problemContent },
    500: noJobs,
  },
});

export function scanRoutes(store: VaultStore, scans: Scans | null) {
  const missing = "The API has no database for jobs.";
  return new OpenAPIHono<AppEnv>()
    .openapi(startScanRoute, async (c) => {
      if (!scans) return problem(c, "internal_error", missing);
      const result = await startScan(store, scans.queue, c.req.valid("param").company);
      if (!result.ok) return problem(c, result.code, result.detail);
      return c.json(result.value, 202);
    })
    .openapi(latestScanRoute, async (c) => {
      if (!scans) return problem(c, "internal_error", missing);
      return c.json({ job: await scans.queue.latestScan(c.req.valid("param").company) }, 200);
    })
    .openapi(startFitRoute, async (c) => {
      if (!scans) return problem(c, "internal_error", missing);
      const { company: owner, slug } = c.req.valid("param");
      const result = await startFit(store, scans.queue, owner, slug);
      if (!result.ok) return problem(c, result.code, result.detail);
      return c.json(result.value, 202);
    })
    .openapi(latestFitRoute, async (c) => {
      if (!scans) return problem(c, "internal_error", missing);
      const { company: owner, slug } = c.req.valid("param");
      return c.json({ job: await scans.queue.latestFit(owner, slug) }, 200);
    })
    .openapi(getJobRoute, async (c) => {
      if (!scans) return problem(c, "internal_error", missing);
      const job = await scans.queue.get(c.req.valid("param").id);
      if (!job) return problem(c, "job_not_found", "No job has the id.");
      return c.json(job, 200);
    })
    .openapi(jobEventsRoute, async (c) => {
      if (!scans) return problem(c, "internal_error", missing);
      const { id: jobId } = c.req.valid("param");
      const { queue, events } = scans;
      // Follow before the first read, so that no change between the two is lost.
      let dirty = false;
      let wake: () => void = () => {};
      const stop = events.follow(jobId, () => {
        dirty = true;
        wake();
      });
      const first = await queue.get(jobId);
      if (!first) {
        stop();
        return problem(c, "job_not_found", "No job has the id.");
      }
      // The stream is not JSON, so its type is outside the route's typed responses.
      const response = streamSSE(c, async (stream) => {
        stream.onAbort(stop);
        try {
          let job = first;
          await stream.writeSSE({ event: "job", data: JSON.stringify(job) });
          while (!ended(job) && !stream.aborted) {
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
            job = (await queue.get(jobId)) ?? job;
            await stream.writeSSE({ event: "job", data: JSON.stringify(job) });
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
